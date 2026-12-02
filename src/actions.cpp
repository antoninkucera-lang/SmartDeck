#include "actions.h"
#include <BleKeyboard.h>

// Jediná instance Bluetooth klávesnice v celém programu
static BleKeyboard bleKeyboard(BLE_NAME, BLE_MANUFACTURER, 100);

PcSettings pc;

// ---------- Názvy z JSON -> kódy ----------
// Názvy kláves jsou stejné jako ve Studiu (app.js)

struct NamedKey { const char* name; uint8_t code; };
static const NamedKey NAMED_KEYS[] = {
  {"CTRL", KEY_LEFT_CTRL}, {"SHIFT", KEY_LEFT_SHIFT}, {"ALT", KEY_LEFT_ALT}, {"GUI", KEY_LEFT_GUI},
  {"ENTER", KEY_RETURN}, {"TAB", KEY_TAB}, {"ESC", KEY_ESC}, {"SPACE", ' '},
  {"BACKSPACE", KEY_BACKSPACE}, {"DELETE", KEY_DELETE},
  {"UP", KEY_UP_ARROW}, {"DOWN", KEY_DOWN_ARROW}, {"LEFT", KEY_LEFT_ARROW}, {"RIGHT", KEY_RIGHT_ARROW},
  {"HOME", KEY_HOME}, {"END", KEY_END}, {"PAGE_UP", KEY_PAGE_UP}, {"PAGE_DOWN", KEY_PAGE_DOWN},
  {"F1", KEY_F1}, {"F2", KEY_F2}, {"F3", KEY_F3}, {"F4", KEY_F4}, {"F5", KEY_F5}, {"F6", KEY_F6},
  {"F7", KEY_F7}, {"F8", KEY_F8}, {"F9", KEY_F9}, {"F10", KEY_F10}, {"F11", KEY_F11}, {"F12", KEY_F12},
};

bool keyFromName(const char* name, uint8_t& out) {
  if (!name || !*name) return false;
  // Jedno písmeno nebo číslice
  if (name[1] == '\0') {
    const char c = tolower(name[0]);
    if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')) { out = (uint8_t)c; return true; }
    return false;
  }
  for (const auto& k : NAMED_KEYS) {
    if (strcmp(name, k.name) == 0) { out = k.code; return true; }
  }
  return false;
}

static const char* const MEDIA_NAMES[] = {"PLAY_PAUSE", "NEXT", "PREV", "STOP", "MUTE", "VOL_DOWN", "VOL_UP"};

bool mediaFromName(const char* name, MediaKey& out) {
  for (uint8_t i = 0; i < (uint8_t)MediaKey::Count; i++) {
    if (name && strcmp(name, MEDIA_NAMES[i]) == 0) { out = (MediaKey)i; return true; }
  }
  return false;
}

static const uint8_t* mediaReport(MediaKey m) {
  switch (m) {
    case MediaKey::PlayPause: return KEY_MEDIA_PLAY_PAUSE;
    case MediaKey::Next:      return KEY_MEDIA_NEXT_TRACK;
    case MediaKey::Prev:      return KEY_MEDIA_PREVIOUS_TRACK;
    case MediaKey::Stop:      return KEY_MEDIA_STOP;
    case MediaKey::Mute:      return KEY_MEDIA_MUTE;
    case MediaKey::VolDown:   return KEY_MEDIA_VOLUME_DOWN;
    default:                  return KEY_MEDIA_VOLUME_UP;
  }
}

// ---------- Bluetooth ----------

void actionsBegin() { bleKeyboard.begin(); }

bool bleConnected() { return bleKeyboard.isConnected(); }

// Úprava klávesy podle počítače:
//  - české QWERTZ má prohozené Y a Z (ESP posílá "americké" klávesy)
//  - na Macu se Ctrl pošle jako Cmd
static uint8_t adjustKey(uint8_t k) {
  if (pc.layoutCz) {
    if (k == 'y') return 'z';
    if (k == 'z') return 'y';
    if (k == 'Y') return 'Z';
    if (k == 'Z') return 'Y';
  }
  if (pc.mac && k == KEY_LEFT_CTRL) return KEY_LEFT_GUI;
  return k;
}

static void typeText(const char* text) {
  for (const char* p = text; *p; ++p) {
    bleKeyboard.write(adjustKey((uint8_t)*p));
    delay(15);
  }
}

void launchBySearch(const char* name) {
  if (!bleKeyboard.isConnected() || !name || !*name) return;
  if (pc.mac) {
    // Spotlight: Cmd + mezerník
    bleKeyboard.press(KEY_LEFT_GUI);
    bleKeyboard.press(' ');
    delay(20);
    bleKeyboard.releaseAll();
  } else {
    // Windows: klávesa Win otevře nabídku Start s hledáním
    bleKeyboard.write(KEY_LEFT_GUI);
  }
  delay(LAUNCH_OPEN_DELAY_MS);
  typeText(name);
  delay(LAUNCH_SEARCH_DELAY_MS);
  bleKeyboard.write(KEY_RETURN);
}

// ---------- Provedení akce ----------

void runAction(const Action& a) {
  if (!bleKeyboard.isConnected()) return;

  switch (a.type) {
    case ActionType::Keys:
      // Zmáčkni všechny klávesy najednou, pak je pusť
      for (uint8_t k : a.keys) {
        if (k) bleKeyboard.press(adjustKey(k));
      }
      delay(20);
      bleKeyboard.releaseAll();
      break;

    case ActionType::Media:
      bleKeyboard.write(mediaReport(a.media));
      break;

    case ActionType::Launch:
      // Záložní řešení, když neběží Studio (to spustí program přímo)
      launchBySearch(a.name);
      break;

    default:
      // Macro a Profile řeší main.cpp
      break;
  }
}
