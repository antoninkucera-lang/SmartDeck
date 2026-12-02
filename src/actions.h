#pragma once
#include <Arduino.h>
#include "config.h"

// ============================================================
//  actions – CO se má stát (zkratka, mediální klávesa, ...).
//  Akce teď nejsou napevno v kódu: posílá je SmartDeck Studio
//  jako JSON a ESP si je uloží (viz profiles.cpp).
// ============================================================

enum class ActionType : uint8_t {
  None,     // nic
  Keys,     // klávesová zkratka, max 3 klávesy (např. Ctrl+Shift+M)
  Media,    // mediální klávesa (hlasitost, play/pause...)
  Launch,   // otevřít program (spustí Studio, jinak záložně přes hledání)
  Macro,    // makro (provádí Studio)
  Profile,  // přepnout na profil
};

// Mediální klávesy – pořadí odpovídá MEDIA_NAMES v actions.cpp
enum class MediaKey : uint8_t { PlayPause, Next, Prev, Stop, Mute, VolDown, VolUp, Count };

struct Action {
  ActionType type = ActionType::None;
  char label[LABEL_LEN] = "";  // krátký popis pro OLED (bez diakritiky)
  uint8_t keys[3] = {0, 0, 0}; // Keys: kódy kláves pro BLE knihovnu
  MediaKey media = MediaKey::PlayPause;
  char ref[24] = "";           // Launch: ID programu, Macro: ID makra
  char name[24] = "";          // Launch: název pro záložní hledání
  uint8_t profile = 0;         // Profile: index profilu
};

inline bool isSet(const Action& a) { return a.type != ActionType::None; }

// Nastavení počítače (posílá Studio)
struct PcSettings {
  bool mac = false;      // Mac: Ctrl se pošle jako Cmd, hledání přes Spotlight
  bool layoutCz = true;  // české QWERTZ: prohodit Y a Z
};
extern PcSettings pc;

void actionsBegin();   // spustí Bluetooth klávesnici
bool bleConnected();   // je PC připojené?

// Provede akci přes Bluetooth (Keys, Media). Launch = záložní hledání.
void runAction(const Action& a);
// Napíše název do hledání systému a zmáčkne Enter (záložní spuštění)
void launchBySearch(const char* name);

// Převody mezi textem z JSON a kódy (vrací false = neznámý název)
bool keyFromName(const char* name, uint8_t& out);
bool mediaFromName(const char* name, MediaKey& out);
