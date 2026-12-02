#pragma once
#include "profiles.h"

// ============================================================
//  display – malý OLED 128x64. Když displej chybí nebo nejde,
//  všechny funkce se tiše přeskočí a SmartDeck funguje dál.
// ============================================================

bool displayBegin();  // true = displej nalezen
void displaySetProfile(const Profile& p, uint8_t index, uint8_t count);
void displaySetConnected(bool connected);  // Bluetooth
void displaySetWifi(bool connected);       // domácí Wi-Fi
void displaySetStudio(bool connected);     // spárované Studio
void displayShowPin(uint16_t pin);         // PIN pro párování (0 = schovat)
// Obrazovka nastavení Wi-Fi (síť SmartDeck-Setup)
void displaySetup(bool on, const char* apName, const char* ip);
void displayFlash(const char* text);  // na chvíli ukáže provedenou akci
void displayUpdate();                 // volat v loop()
