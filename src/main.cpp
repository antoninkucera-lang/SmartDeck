// ============================================================
//  NovaQ firmware
//  ESP32 DevKit V1 + 4 tlačítka + KY-040 + OLED 128x64
//
//  Struktura projektu:
//    include/config.h  – piny a nastavení hardwaru
//    src/profiles.*    – profily (posílá je NovaQ Studio, ukládají se v ESP)
//    src/actions.*     – Bluetooth klávesnice a provádění akcí
//    src/net.*         – Wi-Fi, síť NovaQ-Setup a spojení se Studiem
//    src/input.*       – tlačítka (krátký/dlouhý/dvojklik) a enkodér
//    src/display.*     – OLED
//    src/main.cpp      – tohle: spojuje všechno dohromady
//
//  Ovládání:
//    tlačítka 1–4        podle profilu (krátký / dlouhý / dvojklik)
//    točení enkodérem    podle profilu (hlasitost)
//    stisk enkodéru      krátce = podle profilu
//                        dlouze  = další profil
//                        2x      = předchozí profil
//    kolečko držené 3 s při zapnutí = zapomenout Wi-Fi (NovaQ-Setup)
//
//  Bez Studia funguje: zkratky, hudba, hlasitost, přepínání profilů
//  a záložní otevírání programů přes hledání.
//  Se Studiem navíc: přímé spouštění programů a makra.
// ============================================================

#include <Arduino.h>
#include <Preferences.h>
#include "config.h"
#include "actions.h"
#include "input.h"
#include "profiles.h"
#include "display.h"
#include "net.h"

static Button buttons[BUTTON_COUNT];
static Button encoderButton;
static Preferences prefs;  // trvalé úložiště v ESP (přežije vypnutí)

static uint8_t currentProfile = 0;
static bool lastConnected = false;

static const Profile& profile() { return profiles[currentProfile]; }

// Kolik volné paměti (RAM) zbývá po spuštění části programu.
// "nejvetsi blok" = největší kus v jednom, který jde najednou zabrat.
static void logRam(const char* after) {
  Serial.printf("[RAM] po %s: volna %u B, nejvetsi blok %u B\n", after, ESP.getFreeHeap(),
                ESP.getMaxAllocHeap());
}

// Přepne profil a nastaví tlačítka podle toho, co profil používá
static void applyProfile(uint8_t index, bool save) {
  currentProfile = profileCount ? index % profileCount : 0;
  const Profile& p = profile();

  for (uint8_t i = 0; i < BUTTON_COUNT; i++) {
    buttons[i].configure(isSet(p.buttons[i].longPress), isSet(p.buttons[i].doublePress));
  }

  displaySetProfile(p, currentProfile, profileCount);
  if (save) prefs.putUChar("profile", currentProfile);
  netSendStatus(bleConnected(), currentProfile);
  Serial.printf("[PROFIL] %u/%u %s\n", currentProfile + 1, profileCount, p.name);
}

static void perform(const Action& a, const char* source) {
  if (!isSet(a)) return;
  Serial.printf("[AKCE] %s -> %s\n", source, a.label);

  switch (a.type) {
    case ActionType::Profile:
      applyProfile(a.profile, true);
      displayFlash(profile().name);
      return;

    case ActionType::Macro:
      // Makro umí provést jen Studio
      if (!netStudioConnected()) {
        Serial.println("       makro potrebuje Studio, neni pripojene");
        displayFlash("Bez Studia");
        return;
      }
      displayFlash(a.label);
      netSendMacro(a.ref);
      return;

    case ActionType::Launch:
      // Studio otevře program přímo. Bez Studia záložně přes hledání.
      if (netStudioConnected()) {
        Serial.printf("       -> posilam Studiu: otevri \"%s\"\n", a.ref);
        displayFlash(a.label);
        netSendLaunch(a.ref, a.name);
        return;
      }
      Serial.printf("       -> Studio neni pripojene, oteviram pres hledani (%s)\n", pc.mac ? "Mac: Cmd+mezernik" : "Windows: klavesa Win");
      break;

    default:
      break;
  }

  if (!bleConnected()) {
    Serial.println("       Bluetooth neni pripojeny, preskakuji");
    displayFlash("Neni BT");
    return;
  }
  displayFlash(a.label);
  displayUpdate();  // ukaž hned (spuštění aplikace chvíli trvá)
  runAction(a);
}

static const Action& pick(const ButtonActions& b, PressEvent e) {
  switch (e) {
    case PressEvent::Long:   return b.longPress;
    case PressEvent::Double: return b.doublePress;
    default:                 return b.shortPress;
  }
}

// Drží se při zapnutí kolečko? (3 s = zapomenout Wi-Fi)
static bool wifiResetRequested() {
  if (digitalRead(ENC_SW_PIN) != LOW) return false;
  Serial.println("[WIFI] kolecko drzene - pro reset Wi-Fi drz dal...");
  displayFlash("Reset WiFi?");
  displayUpdate();
  const uint32_t start = millis();
  while (millis() - start < WIFI_RESET_HOLD_MS) {
    if (digitalRead(ENC_SW_PIN) != LOW) return false;  // pustil dřív -> nic
    delay(10);
  }
  displayFlash("WiFi smaz.");
  displayUpdate();
  return true;
}

void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println();
  Serial.println("=== NovaQ firmware " FW_VERSION " ===");

  for (uint8_t i = 0; i < BUTTON_COUNT; i++) buttons[i].begin(BUTTON_PINS[i]);
  encoderButton.begin(ENC_SW_PIN);
  encoderButton.configure(true, true);  // dlouhý i dvojklik = přepínání profilů
  encoderBegin();

  if (displayBegin()) Serial.println("[OLED] OK");
  else                Serial.println("[OLED] nenalezen - pokracuji bez displeje");

  profilesBegin();  // uložené profily ze Studia, nebo výchozí
  logRam("profily");

  // Načti naposledy použitý profil
  // Jméno úložiště zůstává "smartdeck" (starý název projektu), aby ESP
  // nezapomněl uložený profil. Nikde se neukazuje.
  prefs.begin("smartdeck", false);
  const uint8_t saved = prefs.getUChar("profile", 0);
  applyProfile(saved < profileCount ? saved : 0, false);

  // Wi-Fi a Studio
  NetHandlers h;
  h.configChanged = []() {
    applyProfile(currentProfile < profileCount ? currentProfile : 0, true);
    displayFlash("Ulozeno");
  };
  h.selectProfile = [](uint8_t i) {
    applyProfile(i, true);
    displayFlash(profile().name);
  };
  h.press = [](const Action& a) { perform(a, "Studio"); };
  netBegin(h, wifiResetRequested());
  logRam("Wi-Fi");

  // Bluetooth až po Wi-Fi. Při nastavování Wi-Fi (síť NovaQ-Setup) se
  // nezapíná: potřebuje hodně paměti a stránka pro nastavení by se pak
  // nenačetla. Po uložení Wi-Fi se NovaQ restartuje a Bluetooth naběhne.
  if (netSetupMode()) {
    Serial.println("[BT] vypnuto, dokud se nenastavi Wi-Fi");
  } else {
    actionsBegin();
    Serial.printf("[BT] ceka na pripojeni jako \"%s\"\n", BLE_NAME);
    logRam("Bluetooth");
  }
}

void loop() {
  // --- Stav Bluetooth ---
  const bool connected = bleConnected();
  if (connected != lastConnected) {
    lastConnected = connected;
    Serial.println(connected ? "[BT] pripojeno" : "[BT] odpojeno");
    displaySetConnected(connected);
    netSendStatus(connected, currentProfile);
  }

  // --- Tlačítka 1–4 ---
  for (uint8_t i = 0; i < BUTTON_COUNT; i++) {
    const PressEvent e = buttons[i].update();
    if (e == PressEvent::None) continue;
    char source[24];
    snprintf(source, sizeof(source), "T%u %s", i + 1, pressEventName(e));
    perform(pick(profile().buttons[i], e), source);
  }

  // --- Stisk enkodéru ---
  switch (encoderButton.update()) {
    case PressEvent::Short:
      perform(profile().encoderPress, "Enc kratky");
      break;
    case PressEvent::Long:
      applyProfile(currentProfile + 1, true);
      displayFlash(profile().name);
      break;
    case PressEvent::Double:
      applyProfile(currentProfile + profileCount - 1, true);
      displayFlash(profile().name);
      break;
    default:
      break;
  }

  // --- Otáčení enkodéru ---
  int8_t clicks = encoderRead();
  for (; clicks > 0; clicks--) perform(profile().encoderRight, "Enc vpravo");
  for (; clicks < 0; clicks++) perform(profile().encoderLeft, "Enc vlevo");

  netLoop();
  displayUpdate();
  delay(1);
}
