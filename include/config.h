#pragma once
#include <Arduino.h>

// ============================================================
//  config.h – nastavení HARDWARU na jednom místě
//  Když něco přepojíš nebo chceš změnit časy, měníš jen tady.
//
//  Profily, Mac/Windows a CZ/US klávesnice se tu NEnastavují,
//  posílá je SmartDeck Studio (uloží se v ESP).
// ============================================================

#define FW_VERSION "0.3.1"  // zvýšit i FIRMWARE_VERSION ve studio/app.js

// ---------- Piny ----------
constexpr uint8_t BUTTON_COUNT = 4;
constexpr uint8_t BUTTON_PINS[BUTTON_COUNT] = {13, 14, 25, 26};

constexpr uint8_t ENC_CLK_PIN = 32;
constexpr uint8_t ENC_DT_PIN  = 33;
constexpr uint8_t ENC_SW_PIN  = 27;

constexpr uint8_t OLED_SDA_PIN = 21;
constexpr uint8_t OLED_SCL_PIN = 22;
constexpr uint8_t OLED_ADDRESS = 0x3C;   // některé displeje mají 0x3D

// ---------- Časování tlačítek (ms) ----------
constexpr uint16_t DEBOUNCE_MS     = 25;   // filtr zákmitů kontaktu
constexpr uint16_t LONG_PRESS_MS   = 600;  // od kdy je to dlouhý stisk
constexpr uint16_t DOUBLE_CLICK_MS = 300;  // max. mezera mezi 2 kliky

// ---------- Enkodér ----------
// KY-040 dělá většinou 4 změny signálu na 1 cvaknutí.
// Když jedno cvaknutí udělá 2 kroky hlasitosti, dej 4 -> 2 se nestane,
// když jedno cvaknutí nedělá nic / jen každé druhé, zkus 2.
constexpr int8_t ENCODER_STEPS_PER_CLICK = 4;
constexpr bool   ENCODER_REVERSE = false;  // otočí směr

// ---------- Bluetooth klávesnice ----------
constexpr const char* BLE_NAME         = "SmartDeck";
constexpr const char* BLE_MANUFACTURER = "Tonda";

// Záložní spouštění aplikací přes vyhledávání (Win / Cmd+Mezerník),
// když na počítači neběží Studio
constexpr uint16_t LAUNCH_OPEN_DELAY_MS   = 400;  // čekání na otevření hledání
constexpr uint16_t LAUNCH_SEARCH_DELAY_MS = 700;  // čekání na výsledky hledání

// ---------- Wi-Fi a spojení se Studiem ----------
constexpr const char* SETUP_AP_NAME = "SmartDeck-Setup";  // síť pro první nastavení Wi-Fi
constexpr const char* MDNS_NAME     = "smartdeck";        // -> smartdeck.local
constexpr uint16_t    STUDIO_PORT   = 81;                 // WebSocket pro Studio
constexpr uint32_t    WIFI_CONNECT_TIMEOUT_MS = 20000;

// Když při zapnutí držíš zmáčknuté kolečko 3 s, ESP zapomene Wi-Fi
// a spustí znovu síť SmartDeck-Setup
constexpr uint16_t WIFI_RESET_HOLD_MS = 3000;

// ---------- Profily ----------
constexpr uint8_t MAX_PROFILES = 10;
constexpr uint8_t LABEL_LEN    = 10;  // 9 znaků + konec textu
constexpr uint8_t NAME_LEN     = 11;  // 10 znaků + konec textu
