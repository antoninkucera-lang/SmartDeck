#include "net.h"
#include <WiFi.h>
#include <ESPmDNS.h>
#include <DNSServer.h>
#include <WebServer.h>
#include <WebSocketsServer.h>
#include <Preferences.h>
#include <ArduinoJson.h>
#include "config.h"
#include "profiles.h"
#include "display.h"

// ============================================================
//  Zprávy (JSON přes WebSocket, port 81)
//
//  Studio -> ESP
//    {"type":"hello", "token":"..."}       přihlášení uloženým klíčem
//    {"type":"pair", "pin":"1234"}         spárování PINem z displeje
//    {"type":"config", "data":{...}}       nové profily (formát v profiles.cpp)
//    {"type":"press", "action":{...}}      provést akci (krok makra)
//    {"type":"profile", "index":1}         přepnout profil
//    {"type":"search_launch", "name":"X"}  otevřít program přes hledání
//    {"type":"forget_wifi"}                zapomenout Wi-Fi (-> SmartDeck-Setup)
//
//  ESP -> Studio
//    {"type":"pin_required"} / {"type":"pin_wrong"}
//    {"type":"paired", "token":"..."}
//    {"type":"status", "fw":..., "ble":..., "profile":..., ...}
//    {"type":"config_ok", "warning":"..."} / {"type":"config_error", "error":"..."}
//    {"type":"launch", "app":"discord", "name":"Discord"}
//    {"type":"macro", "id":"gaming"}
//    {"type":"error", "error":"..."}
// ============================================================

static NetHandlers handlers;
static Preferences wifiPrefs;  // uložená Wi-Fi (jméno + heslo)
static Preferences pairPrefs;  // klíče spárovaných Studií

static bool setupMode = false;
static bool wifiUp = false;
static uint32_t wifiStartedAt = 0;
static bool wifiTimeoutLogged = false;

// ---------- Stav, který se posílá Studiu ----------
static bool lastBle = false;
static uint8_t lastProfile = 0;

// ============================================================
//  1) Síť SmartDeck-Setup (nastavení Wi-Fi)
// ============================================================

static DNSServer dns;
static WebServer web(80);
static String networkOptions;  // <option> s nalezenými sítěmi

static String htmlEscape(const String& s) {
  String o;
  for (char c : s) {
    if (c == '<') o += "&lt;";
    else if (c == '>') o += "&gt;";
    else if (c == '"') o += "&quot;";
    else if (c == '&') o += "&amp;";
    else o += c;
  }
  return o;
}

static const char PAGE_HEAD[] PROGMEM = R"HTML(<!DOCTYPE html><html lang="cs"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>SmartDeck</title>
<style>body{font-family:-apple-system,Segoe UI,sans-serif;background:#000;color:#f5f5f7;margin:0;padding:24px}
.c{max-width:380px;margin:auto;background:#161618;border:1px solid #2c2c30;border-radius:14px;padding:22px}
h1{font-size:20px;margin:0 0 6px}p{color:#98989f;font-size:14px;line-height:1.5}
label{display:block;font-size:13px;color:#98989f;margin:14px 0 6px}
select,input{width:100%;box-sizing:border-box;padding:11px;border-radius:9px;border:1px solid #2c2c30;background:#1e1e21;color:#f5f5f7;font-size:15px}
button{margin-top:18px;width:100%;padding:12px;border:0;border-radius:9px;background:#0a84ff;color:#fff;font-size:15px;font-weight:600}
</style></head><body><div class="c">)HTML";

static void pageRoot() {
  String html = FPSTR(PAGE_HEAD);
  html += F("<h1>SmartDeck – Wi-Fi</h1><p>Vyber svoji Wi-Fi a napiš heslo. Uloží se jen ve SmartDecku.</p>"
            "<form method='POST' action='/save'><label>Síť</label><select name='ssid'>");
  html += networkOptions;
  html += F("</select><label>Nebo napiš název sítě ručně</label><input name='ssid2' placeholder='(nepovinné)'>"
            "<label>Heslo</label><input name='pass' type='password'>"
            "<button>Uložit a připojit</button></form></div></body></html>");
  web.send(200, "text/html; charset=utf-8", html);
}

static void pageSave() {
  String ssid = web.arg("ssid2");
  ssid.trim();
  if (ssid.isEmpty()) ssid = web.arg("ssid");
  const String pass = web.arg("pass");
  if (ssid.isEmpty()) {
    web.send(400, "text/plain; charset=utf-8", "Chybí název sítě.");
    return;
  }
  wifiPrefs.putString("ssid", ssid);
  wifiPrefs.putString("pass", pass);
  Serial.printf("[WIFI] ulozena sit \"%s\", restartuji\n", ssid.c_str());

  String html = FPSTR(PAGE_HEAD);
  html += F("<h1>Uloženo ✓</h1><p>SmartDeck se teď restartuje a připojí k síti <b>");
  html += htmlEscape(ssid);
  html += F("</b>.<br><br>Připoj počítač zpátky do své Wi-Fi a otevři SmartDeck Studio.</p></div></body></html>");
  web.send(200, "text/html; charset=utf-8", html);
  delay(1500);
  ESP.restart();
}

static void startSetupMode() {
  setupMode = true;
  WiFi.mode(WIFI_AP_STA);  // STA jen kvůli hledání okolních sítí

  // Najdi okolní sítě (trvá pár sekund)
  const int n = WiFi.scanNetworks();
  networkOptions = "";
  for (int i = 0; i < n; i++) {
    const String s = WiFi.SSID(i);
    if (s.isEmpty() || networkOptions.indexOf(">" + htmlEscape(s) + "<") >= 0) continue;  // bez duplicit
    networkOptions += "<option>" + htmlEscape(s) + "</option>";
  }
  WiFi.scanDelete();

  WiFi.softAP(SETUP_AP_NAME);
  const IPAddress ip = WiFi.softAPIP();
  dns.start(53, "*", ip);  // všechny adresy -> SmartDeck (stránka se otevře sama)
  web.on("/", HTTP_GET, pageRoot);
  web.on("/save", HTTP_POST, pageSave);
  web.onNotFound([ip]() {
    web.sendHeader("Location", String("http://") + ip.toString() + "/");
    web.send(302, "text/plain", "");
  });
  web.begin();

  Serial.printf("[WIFI] nastaveni: pripoj se k siti \"%s\" a otevri http://%s\n", SETUP_AP_NAME,
                ip.toString().c_str());
  displaySetup(true, SETUP_AP_NAME, ip.toString().c_str());
}

// ============================================================
//  2) Párování se Studiem
// ============================================================

constexpr uint8_t MAX_TOKENS = 4;     // kolik počítačů si ESP pamatuje
constexpr uint8_t MAX_PIN_TRIES = 5;  // po tolika chybách nový PIN

static uint16_t pin = 0;  // 0 = žádné párování neprobíhá
static uint8_t pinTries = 0;

static void newPin() {
  pin = 1000 + esp_random() % 9000;
  pinTries = 0;
  Serial.printf("[STUDIO] PIN pro sparovani: %u\n", pin);
  displayShowPin(pin);
}

static String newToken() {
  char t[33];
  for (uint8_t i = 0; i < 16; i++) snprintf(t + i * 2, 3, "%02x", (uint8_t)(esp_random() & 0xFF));
  return String(t);
}

// Klíče jsou uložené jako "abc...,def...,..." (nejnovější na začátku)
static bool tokenKnown(const char* token) {
  if (!token || strlen(token) != 32) return false;
  const String all = pairPrefs.getString("tokens", "");
  return all.indexOf(token) >= 0;
}

static void storeToken(const String& token) {
  String all = token;
  const String old = pairPrefs.getString("tokens", "");
  uint8_t kept = 1;
  int start = 0;
  while (start < (int)old.length() && kept < MAX_TOKENS) {
    int end = old.indexOf(',', start);
    if (end < 0) end = old.length();
    all += "," + old.substring(start, end);
    kept++;
    start = end + 1;
  }
  pairPrefs.putString("tokens", all);
}

// ============================================================
//  3) WebSocket se Studiem
// ============================================================

static WebSocketsServer ws(STUDIO_PORT);
static bool authed[WEBSOCKETS_SERVER_CLIENT_MAX] = {false};

static void sendJson(uint8_t client, JsonDocument& doc) {
  String out;
  serializeJson(doc, out);
  ws.sendTXT(client, out);
}

static void sendSimple(uint8_t client, const char* type, const char* key = nullptr, const String& value = "") {
  JsonDocument doc;
  doc["type"] = type;
  if (key) doc[key] = value;
  sendJson(client, doc);
}

// Pošle zprávu všem přihlášeným Studiím
static void broadcast(JsonDocument& doc) {
  String out;
  serializeJson(doc, out);
  for (uint8_t i = 0; i < WEBSOCKETS_SERVER_CLIENT_MAX; i++) {
    if (authed[i]) ws.sendTXT(i, out);
  }
}

static void fillStatus(JsonDocument& doc) {
  doc["type"] = "status";
  doc["fw"] = FW_VERSION;
  doc["ble"] = lastBle;
  doc["profile"] = lastProfile;
  doc["profiles"] = profileCount;
  doc["profileName"] = profiles[lastProfile < profileCount ? lastProfile : 0].name;
  doc["fromStudio"] = profilesFromStudio();
  doc["ssid"] = WiFi.SSID();
  doc["ip"] = WiFi.localIP().toString();
  doc["rssi"] = WiFi.RSSI();
  doc["heap"] = ESP.getFreeHeap();  // volná RAM (pro hledání chyb)
}

static void sendStatusTo(uint8_t client) {
  JsonDocument doc;
  fillStatus(doc);
  sendJson(client, doc);
}

static void login(uint8_t client) {
  authed[client] = true;
  if (pin) {
    pin = 0;
    displayShowPin(0);
  }
  displaySetStudio(true);
  Serial.printf("[STUDIO] pripojeno (klient %u)\n", client);
  sendStatusTo(client);
}

static void handleMessage(uint8_t client, uint8_t* payload, size_t length) {
  // (char*) = ArduinoJson nekopíruje texty, ale použije rovnou přijatou
  // zprávu. Ušetří to hodně RAM (Bluetooth + Wi-Fi jí zaberou většinu).
  JsonDocument doc;
  const DeserializationError err = deserializeJson(doc, (char*)payload, length);
  if (err) {
    Serial.printf("[STUDIO] zpravu nejde precist: %s (volna RAM %u B, nejvetsi blok %u B)\n", err.c_str(),
                  ESP.getFreeHeap(), ESP.getMaxAllocHeap());
    sendSimple(client, "error", "error", String("zpravu nejde precist: ") + err.c_str());
    return;
  }
  const char* type = doc["type"] | "";

  // --- Přihlášení ---
  if (strcmp(type, "hello") == 0) {
    if (tokenKnown(doc["token"] | "")) return login(client);
    if (!pin) newPin();
    sendSimple(client, "pin_required");
    return;
  }
  if (strcmp(type, "pair") == 0) {
    const String tried = doc["pin"] | "";
    if (pin && tried.toInt() == pin) {
      const String token = newToken();
      storeToken(token);
      sendSimple(client, "paired", "token", token);
      Serial.println("[STUDIO] sparovano");
      return login(client);
    }
    if (++pinTries >= MAX_PIN_TRIES) newPin();
    sendSimple(client, "pin_wrong");
    return;
  }

  // --- Všechno ostatní jen po přihlášení ---
  if (!authed[client]) {
    sendSimple(client, "error", "error", "nejdriv je potreba sparovat");
    return;
  }

  if (strcmp(type, "config") == 0) {
    String error;
    if (profilesApply(doc["data"], error)) {
      JsonDocument reply;
      reply["type"] = "config_ok";
      if (error.length()) reply["warning"] = error;
      sendJson(client, reply);
      Serial.printf("[CONFIG] nova konfigurace: %u profilu (volna RAM %u B)\n", profileCount, ESP.getFreeHeap());
      if (handlers.configChanged) handlers.configChanged();
    } else {
      sendSimple(client, "config_error", "error", error);
      Serial.println("[CONFIG] odmitnuto: " + error);
    }
  } else if (strcmp(type, "press") == 0) {
    Action a;
    String error;
    if (actionFromJson(doc["action"], a, error)) {
      if (handlers.press) handlers.press(a);
    } else {
      sendSimple(client, "error", "error", error);
    }
  } else if (strcmp(type, "profile") == 0) {
    const uint8_t i = doc["index"] | 0;
    if (i < profileCount && handlers.selectProfile) handlers.selectProfile(i);
  } else if (strcmp(type, "search_launch") == 0) {
    const char* name = doc["name"] | "";
    Serial.printf("[STUDIO] otevri pres hledani: \"%s\" (%s, BT %s)\n", name, pc.mac ? "Mac" : "Windows",
                  bleConnected() ? "ok" : "NEPRIPOJENY");
    launchBySearch(name);
  } else if (strcmp(type, "forget_wifi") == 0) {
    Serial.println("[WIFI] Studio: zapomenout Wi-Fi, restartuji");
    wifiPrefs.clear();
    sendSimple(client, "wifi_forgotten");
    delay(500);
    ESP.restart();
  } else {
    sendSimple(client, "error", "error", String("neznamy prikaz ") + type);
  }
}

static void onWsEvent(uint8_t client, WStype_t type, uint8_t* payload, size_t length) {
  if (client >= WEBSOCKETS_SERVER_CLIENT_MAX) return;
  switch (type) {
    case WStype_CONNECTED:
      authed[client] = false;
      break;
    case WStype_DISCONNECTED: {
      authed[client] = false;
      bool any = false;
      for (bool a : authed) any |= a;
      displaySetStudio(any);
      Serial.printf("[STUDIO] odpojeno (klient %u)\n", client);
      break;
    }
    case WStype_TEXT:
      handleMessage(client, payload, length);
      break;
    default:
      break;
  }
}

// ============================================================
//  Veřejné funkce
// ============================================================

void netBegin(const NetHandlers& h, bool forgetWifi) {
  handlers = h;
  wifiPrefs.begin("wifi", false);
  pairPrefs.begin("pair", false);

  if (forgetWifi) {
    wifiPrefs.clear();
    Serial.println("[WIFI] ulozena Wi-Fi smazana");
  }

  const String ssid = wifiPrefs.getString("ssid", "");
  if (ssid.isEmpty()) {
    startSetupMode();
    return;
  }

  WiFi.mode(WIFI_STA);
  WiFi.setHostname(MDNS_NAME);
  WiFi.setAutoReconnect(true);
  WiFi.begin(ssid.c_str(), wifiPrefs.getString("pass", "").c_str());
  wifiStartedAt = millis();
  Serial.printf("[WIFI] pripojuji k \"%s\"...\n", ssid.c_str());
  displaySetWifi(false);

  ws.onEvent(onWsEvent);
  ws.begin();
}

void netLoop() {
  if (setupMode) {
    dns.processNextRequest();
    web.handleClient();
    return;
  }

  const bool up = WiFi.status() == WL_CONNECTED;
  if (up != wifiUp) {
    wifiUp = up;
    displaySetWifi(up);
    if (up) {
      Serial.printf("[WIFI] pripojeno, IP %s, adresa %s.local\n", WiFi.localIP().toString().c_str(), MDNS_NAME);
      MDNS.end();
      if (MDNS.begin(MDNS_NAME)) MDNS.addService("smartdeck", "tcp", STUDIO_PORT);
      wifiTimeoutLogged = false;
    } else {
      Serial.println("[WIFI] odpojeno, zkousim znovu...");
    }
  }
  if (!up && !wifiTimeoutLogged && millis() - wifiStartedAt > WIFI_CONNECT_TIMEOUT_MS) {
    wifiTimeoutLogged = true;
    Serial.println("[WIFI] nejde se pripojit. Spatne heslo nebo sit mimo dosah?");
    Serial.println("       Pro nove nastaveni drz pri zapnuti kolecko 3 s.");
  }

  ws.loop();
}

bool netSetupMode() { return setupMode; }
bool netWifiConnected() { return wifiUp; }
bool netStudioConnected() {
  for (bool a : authed) if (a) return true;
  return false;
}

void netSendStatus(bool ble, uint8_t profile) {
  lastBle = ble;
  lastProfile = profile;
  if (setupMode || !netStudioConnected()) return;
  JsonDocument doc;
  fillStatus(doc);
  broadcast(doc);
}

void netSendLaunch(const char* app, const char* name) {
  JsonDocument doc;
  doc["type"] = "launch";
  doc["app"] = app;
  doc["name"] = name;
  broadcast(doc);
}

void netSendMacro(const char* id) {
  JsonDocument doc;
  doc["type"] = "macro";
  doc["id"] = id;
  broadcast(doc);
}
