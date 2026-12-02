#pragma once
#include <ArduinoJson.h>
#include "actions.h"
#include "config.h"

// ============================================================
//  profiles – profily SmartDecku.
//  Posílá je SmartDeck Studio, ESP si je uloží do paměti
//  (soubor /config.json) a načte je po zapnutí.
//  Když žádné uložené nejsou, použijí se výchozí (DISCORD,
//  SPOTIFY, BROWSER) z profiles.cpp.
// ============================================================

struct ButtonActions {
  Action shortPress;
  Action longPress;
  Action doublePress;
};

struct Profile {
  char name[NAME_LEN] = "";             // max 10 znaků, bez diakritiky
  uint32_t color = 0x0A84FF;            // barva pro LED pásek (zatím nevyužitá)
  ButtonActions buttons[BUTTON_COUNT];  // tlačítka 1–4
  Action encoderPress;                  // krátký stisk enkodéru
  Action encoderLeft;                   // otočení doleva
  Action encoderRight;                  // otočení doprava
  // Dlouhý stisk enkodéru = další profil, dvojklik = předchozí profil
  // (platí pro všechny profily, řeší main.cpp)
};

extern Profile profiles[MAX_PROFILES];
extern uint8_t profileCount;

// Načte uložené profily, nebo nastaví výchozí. Volat jednou v setup().
void profilesBegin();

// Konfigurace ze Studia (už přečtený JSON). Když je v pořádku, použije se
// a uloží. Při chybě vrátí false a do `error` napíše, co je špatně.
// Při úspěchu může v `error` být varování (např. nejde uložit).
bool profilesApply(JsonVariantConst config, String& error);

// Smaže uloženou konfiguraci -> po restartu výchozí profily
void profilesReset();

// Jedna akce z JSON (pro kroky maker, které posílá Studio)
bool actionFromJson(JsonVariantConst j, Action& a, String& error);

// true = profily přišly ze Studia, false = výchozí z firmwaru
bool profilesFromStudio();
