#pragma once
#include <Arduino.h>
#include <functional>
#include "actions.h"

// ============================================================
//  net – Wi-Fi a spojení se SmartDeck Studiem
//
//  1) ESP nezná Wi-Fi -> vytvoří síť "SmartDeck-Setup".
//     Připojíš se k ní, otevře se stránka (192.168.4.1),
//     vybereš svoji Wi-Fi a napíšeš heslo. Heslo se uloží
//     jen v ESP (Preferences), nikdy není v kódu.
//  2) ESP zná Wi-Fi -> připojí se a ozve se jako smartdeck.local.
//     Studio se připojí přes WebSocket (port 81).
//  3) Párování: poprvé ESP ukáže 4místný PIN (OLED + Serial),
//     ten se opíše do Studia. Studio pak dostane "klíč" (token)
//     a příště se přihlásí samo.
//
//  Zprávy jsou JSON s polem "type" (popis v net.cpp).
// ============================================================

// Co má main.cpp udělat, když přijde něco ze Studia
struct NetHandlers {
  std::function<void()> configChanged;              // nové profily
  std::function<void(uint8_t)> selectProfile;        // přepnout profil
  std::function<void(const Action&)> press;          // provést akci (krok makra)
};

// forgetWifi = true -> smaže uloženou Wi-Fi a spustí SmartDeck-Setup
void netBegin(const NetHandlers& handlers, bool forgetWifi);
void netLoop();  // volat v každém loop()

bool netSetupMode();       // běží síť SmartDeck-Setup?
bool netWifiConnected();   // připojeno k domácí Wi-Fi?
bool netStudioConnected(); // je připojené (a spárované) Studio?

// Hlášení pro Studio
void netSendStatus(bool ble, uint8_t profile);         // stav (při změně)
void netSendLaunch(const char* app, const char* name); // spusť program
void netSendMacro(const char* id);                     // spusť makro
