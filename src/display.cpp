#include "display.h"
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include "config.h"

static Adafruit_SSD1306 oled(128, 64, &Wire, -1);
static bool oledOk = false;

static const Profile* curProfile = nullptr;
static uint8_t curIndex = 0;
static uint8_t curCount = 0;
static bool btConnected = false;
static bool wifiConnected = false;
static bool studioConnected = false;

static uint16_t pairPin = 0;
static bool setupOn = false;
static char setupAp[24] = "";
static char setupIp[16] = "";

static char flashText[16] = "";
static bool flashActive = false;
static uint32_t flashAt = 0;
constexpr uint16_t FLASH_MS = 1200;

static bool dirty = true;  // je potřeba překreslit?

bool displayBegin() {
  Wire.begin(OLED_SDA_PIN, OLED_SCL_PIN);
  oledOk = oled.begin(SSD1306_SWITCHCAPVCC, OLED_ADDRESS);
  if (oledOk) {
    oled.clearDisplay();
    oled.setTextColor(SSD1306_WHITE);
    oled.setTextSize(2);
    oled.setCursor(4, 24);
    oled.print("SmartDeck");
    oled.display();
  }
  return oledOk;
}

void displaySetProfile(const Profile& p, uint8_t index, uint8_t count) {
  curProfile = &p;
  curIndex = index;
  curCount = count;
  dirty = true;
}

void displaySetConnected(bool c) { btConnected = c; dirty = true; }
void displaySetWifi(bool c) { wifiConnected = c; dirty = true; }
void displaySetStudio(bool c) { studioConnected = c; dirty = true; }
void displayShowPin(uint16_t pin) { pairPin = pin; dirty = true; }

void displaySetup(bool on, const char* apName, const char* ip) {
  setupOn = on;
  strncpy(setupAp, apName ? apName : "", sizeof(setupAp) - 1);
  strncpy(setupIp, ip ? ip : "", sizeof(setupIp) - 1);
  dirty = true;
}

void displayFlash(const char* text) {
  strncpy(flashText, text, sizeof(flashText) - 1);
  flashText[sizeof(flashText) - 1] = '\0';
  flashActive = true;
  flashAt = millis();
  dirty = true;
}

// Vypíše text, ale nejvýš maxChars znaků (ať nepřeteče do vedlejšího sloupce)
static void printClipped(const char* text, uint8_t maxChars) {
  for (uint8_t i = 0; i < maxChars && text[i]; i++) oled.print(text[i]);
}

// Horní řádek: číslo profilu vlevo, stav vpravo ("BT WIFI ST")
static void drawTopBar() {
  oled.setTextSize(1);
  oled.setCursor(0, 0);
  oled.printf("%u/%u", curIndex + 1, curCount);
  // BT = Bluetooth, W = Wi-Fi, S = Studio; tečka = nepřipojeno
  oled.setCursor(86, 0);
  oled.print(btConnected ? "BT" : "..");
  oled.print(' ');
  oled.print(wifiConnected ? 'W' : '.');
  oled.print(' ');
  oled.print(studioConnected ? 'S' : '.');
}

static void drawSetup() {
  oled.setTextSize(1);
  oled.setCursor(0, 0);
  oled.print("Nastaveni Wi-Fi");
  oled.drawLine(0, 10, 127, 10, SSD1306_WHITE);
  oled.setCursor(0, 16);
  oled.print("1. Pripoj se k siti:");
  oled.setCursor(0, 28);
  oled.print(setupAp);
  oled.setCursor(0, 42);
  oled.print("2. Otevri stranku:");
  oled.setCursor(0, 54);
  oled.print("http://");
  oled.print(setupIp);
}

static void drawPin() {
  drawTopBar();
  oled.setTextSize(1);
  oled.setCursor(0, 14);
  oled.print("Parovani se Studiem");
  oled.setCursor(0, 26);
  oled.print("Opis PIN do Studia:");
  oled.setTextSize(3);
  oled.setCursor(28, 40);
  oled.print(pairPin);
}

static void draw() {
  oled.clearDisplay();

  if (setupOn) {
    drawSetup();
  } else if (pairPin) {
    drawPin();
  } else {
    drawTopBar();

    // Název profilu (velký, když se vejde)
    if (curProfile) {
      const bool big = strlen(curProfile->name) <= 10;
      oled.setTextSize(big ? 2 : 1);
      oled.setCursor(0, big ? 12 : 16);
      oled.print(curProfile->name);
    }
    oled.drawLine(0, 31, 127, 31, SSD1306_WHITE);

    if (flashActive) {
      // Právě provedená akce
      oled.setTextSize(2);
      oled.setCursor(0, 40);
      printClipped(flashText, 10);
    } else if (curProfile) {
      // Mřížka 2x2 s popisy tlačítek
      oled.setTextSize(1);
      for (uint8_t i = 0; i < BUTTON_COUNT; i++) {
        oled.setCursor((i % 2) * 64, 36 + (i / 2) * 14);
        oled.print(i + 1);
        oled.print(' ');
        const Action& a = curProfile->buttons[i].shortPress;
        printClipped(isSet(a) ? a.label : "", 8);
      }
    }
  }

  oled.display();
}

void displayUpdate() {
  if (!oledOk) return;
  if (flashActive && millis() - flashAt >= FLASH_MS) {
    flashActive = false;
    dirty = true;
  }
  if (!dirty) return;
  dirty = false;
  draw();
}
