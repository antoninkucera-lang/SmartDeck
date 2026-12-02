#include "profiles.h"
#include <ArduinoJson.h>
#include <LittleFS.h>

// ============================================================
//  Profily: výchozí hodnoty + načítání/ukládání JSON ze Studia
//
//  Formát JSON, který posílá Studio (zkráceně):
//  {
//    "v": 1, "os": "windows" | "mac", "layout": "cz" | "us",
//    "profiles": [{
//      "name": "DISCORD", "color": "#5865f2",
//      "buttons": [ {"short": AKCE, "long": AKCE, "double": AKCE}, ...4x ],
//      "encoder": {"press": AKCE, "left": AKCE, "right": AKCE}
//    }]
//  }
//  AKCE = {"type": "none"}
//       | {"type": "keys",    "label": "Mikrofon", "keys": ["CTRL","SHIFT","m"]}
//       | {"type": "media",   "label": "Vol +",    "media": "VOL_UP"}
//       | {"type": "launch",  "label": "Discord",  "app": "discord", "name": "Discord"}
//       | {"type": "macro",   "label": "Gaming",   "macro": "gaming"}
//       | {"type": "profile", "label": "SPOTIFY",  "profile": 1}
// ============================================================

static const char* CONFIG_PATH = "/config.json";

Profile profiles[MAX_PROFILES];
uint8_t profileCount = 0;
static bool fromStudio = false;
static bool fsOk = false;

bool profilesFromStudio() { return fromStudio; }

// Bezpečné zkopírování textu (nepřeteče, vždy skončí '\0')
static void copyText(char* dst, size_t size, const char* src) {
  strncpy(dst, src ? src : "", size - 1);
  dst[size - 1] = '\0';
}

// ---------- Výchozí profily (stejné jako dřív v kódu) ----------

static Action keysA(const char* label, const char* k1, const char* k2 = nullptr, const char* k3 = nullptr) {
  Action a;
  a.type = ActionType::Keys;
  copyText(a.label, sizeof(a.label), label);
  const char* names[3] = {k1, k2, k3};
  for (uint8_t i = 0; i < 3; i++) {
    if (names[i]) keyFromName(names[i], a.keys[i]);
  }
  return a;
}

static Action mediaA(const char* label, MediaKey m) {
  Action a;
  a.type = ActionType::Media;
  copyText(a.label, sizeof(a.label), label);
  a.media = m;
  return a;
}

static Action launchA(const char* label, const char* app, const char* name) {
  Action a;
  a.type = ActionType::Launch;
  copyText(a.label, sizeof(a.label), label);
  copyText(a.ref, sizeof(a.ref), app);
  copyText(a.name, sizeof(a.name), name);
  return a;
}

static void defaultProfile(Profile& p, const char* name, uint32_t color, Action b1, Action b2, Action b3, Action b4,
                           Action press) {
  p = Profile();
  copyText(p.name, sizeof(p.name), name);
  p.color = color;
  p.buttons[0].shortPress = b1;
  p.buttons[1].shortPress = b2;
  p.buttons[2].shortPress = b3;
  p.buttons[3].shortPress = b4;
  p.encoderPress = press;
  p.encoderLeft = mediaA("Vol -", MediaKey::VolDown);
  p.encoderRight = mediaA("Vol +", MediaKey::VolUp);
}

static void loadDefaults() {
  pc = PcSettings();
  profileCount = 3;

  defaultProfile(profiles[0], "DISCORD", 0x5865F2,
                 launchA("Discord", "discord", "Discord"),
                 keysA("Mikrofon", "CTRL", "SHIFT", "m"),
                 keysA("Deafen", "CTRL", "SHIFT", "d"),
                 mediaA("Mute PC", MediaKey::Mute),
                 mediaA("Mute PC", MediaKey::Mute));

  defaultProfile(profiles[1], "SPOTIFY", 0x1DB954,
                 launchA("Spotify", "spotify", "Spotify"),
                 mediaA("Play/Pauza", MediaKey::PlayPause),
                 mediaA("Dalsi", MediaKey::Next),
                 mediaA("Predchozi", MediaKey::Prev),
                 mediaA("Play/Pauza", MediaKey::PlayPause));

  defaultProfile(profiles[2], "BROWSER", 0x0A84FF,
                 launchA("Chrome", "chrome", "Chrome"),
                 keysA("Novy panel", "CTRL", "t"),
                 keysA("Zavrit", "CTRL", "w"),
                 keysA("Obnovit", "F5"),
                 mediaA("Mute PC", MediaKey::Mute));
  // krátce = nový panel, dlouze = anonymní okno / vrátit zavřený panel
  profiles[2].buttons[1].longPress = keysA("Anonym", "CTRL", "SHIFT", "n");
  profiles[2].buttons[2].longPress = keysA("Vratit", "CTRL", "SHIFT", "t");

  fromStudio = false;
}

// ---------- Čtení JSON ----------

// Načte jednu akci. Při chybě vrátí false a popíše ji do error.
static bool parseAction(JsonVariantConst j, Action& a, const String& where, String& error) {
  a = Action();
  if (j.isNull()) return true;  // chybí = nic
  const char* type = j["type"] | "none";
  copyText(a.label, sizeof(a.label), j["label"] | "");

  if (strcmp(type, "none") == 0) {
    a.type = ActionType::None;
  } else if (strcmp(type, "keys") == 0) {
    a.type = ActionType::Keys;
    JsonArrayConst keys = j["keys"].as<JsonArrayConst>();
    if (keys.size() == 0 || keys.size() > 3) {
      error = where + ": zkratka musi mit 1 az 3 klavesy";
      return false;
    }
    uint8_t i = 0;
    for (JsonVariantConst k : keys) {
      if (!keyFromName(k.as<const char*>(), a.keys[i++])) {
        error = where + ": neznama klavesa " + String(k.as<const char*>() ? k.as<const char*>() : "?");
        return false;
      }
    }
  } else if (strcmp(type, "media") == 0) {
    a.type = ActionType::Media;
    if (!mediaFromName(j["media"] | "", a.media)) {
      error = where + ": neznama medialni klavesa";
      return false;
    }
  } else if (strcmp(type, "launch") == 0) {
    a.type = ActionType::Launch;
    copyText(a.ref, sizeof(a.ref), j["app"] | "");
    copyText(a.name, sizeof(a.name), j["name"] | "");
  } else if (strcmp(type, "macro") == 0) {
    a.type = ActionType::Macro;
    copyText(a.ref, sizeof(a.ref), j["macro"] | "");
  } else if (strcmp(type, "profile") == 0) {
    a.type = ActionType::Profile;
    a.profile = j["profile"] | 0;
  } else {
    error = where + ": neznamy typ akce " + type;
    return false;
  }
  return true;
}

bool actionFromJson(JsonVariantConst j, Action& a, String& error) {
  return parseAction(j, a, "Akce", error);
}

// Rozbalí JSON do dočasných profilů. Do skutečných se zkopíruje,
// až když je VŠECHNO v pořádku (chybná konfigurace nic nerozbije).
static Profile tmp[MAX_PROFILES];  // static: velké, na zásobník se nevejde

static bool parseConfig(const char* json, size_t len, String& error) {
  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, json, len);
  if (err) {
    error = String("JSON nejde precist: ") + err.c_str();
    return false;
  }

  JsonArrayConst list = doc["profiles"].as<JsonArrayConst>();
  if (list.size() == 0) { error = "chybi profily"; return false; }
  if (list.size() > MAX_PROFILES) { error = "moc profilu (max " + String(MAX_PROFILES) + ")"; return false; }

  uint8_t count = 0;
  for (JsonVariantConst jp : list) {
    Profile& p = tmp[count];
    p = Profile();
    copyText(p.name, sizeof(p.name), jp["name"] | "PROFIL");
    const char* color = jp["color"] | "#0a84ff";
    if (color[0] == '#') p.color = strtoul(color + 1, nullptr, 16);

    const String pn = String("Profil ") + p.name;
    JsonArrayConst buttons = jp["buttons"].as<JsonArrayConst>();
    for (uint8_t i = 0; i < BUTTON_COUNT; i++) {
      JsonVariantConst b = buttons[i];
      const String w = pn + " tl. " + String(i + 1);
      if (!parseAction(b["short"], p.buttons[i].shortPress, w, error)) return false;
      if (!parseAction(b["long"], p.buttons[i].longPress, w + " podrzeni", error)) return false;
      if (!parseAction(b["double"], p.buttons[i].doublePress, w + " 2x", error)) return false;
    }
    JsonVariantConst enc = jp["encoder"];
    if (!parseAction(enc["press"], p.encoderPress, pn + " kolecko", error)) return false;
    if (!parseAction(enc["left"], p.encoderLeft, pn + " kolecko vlevo", error)) return false;
    if (!parseAction(enc["right"], p.encoderRight, pn + " kolecko vpravo", error)) return false;
    count++;
  }

  // Odkazy na profily musí mířit na existující profil
  for (uint8_t i = 0; i < count; i++) {
    Profile& p = tmp[i];
    Action* all[] = {&p.encoderPress, &p.encoderLeft, &p.encoderRight};
    for (Action* a : all) if (a->type == ActionType::Profile && a->profile >= count) a->type = ActionType::None;
    for (auto& b : p.buttons) {
      Action* bs[] = {&b.shortPress, &b.longPress, &b.doublePress};
      for (Action* a : bs) if (a->type == ActionType::Profile && a->profile >= count) a->type = ActionType::None;
    }
  }

  // Vše v pořádku -> použít
  for (uint8_t i = 0; i < count; i++) profiles[i] = tmp[i];
  profileCount = count;
  pc.mac = strcmp(doc["os"] | "windows", "mac") == 0;
  pc.layoutCz = strcmp(doc["layout"] | "cz", "us") != 0;
  return true;
}

// ---------- Veřejné funkce ----------

void profilesBegin() {
  loadDefaults();

  // LittleFS = malý souborový systém v paměti ESP (oddíl "spiffs")
  fsOk = LittleFS.begin(true);  // true = při prvním spuštění naformátovat
  if (!fsOk) {
    Serial.println("[CONFIG] pamet nejde otevrit, pouzivam vychozi profily");
    return;
  }
  File f = LittleFS.open(CONFIG_PATH, "r");
  if (!f) {
    Serial.println("[CONFIG] zadna ulozena konfigurace, pouzivam vychozi profily");
    return;
  }
  String json = f.readString();
  f.close();

  String error;
  if (parseConfig(json.c_str(), json.length(), error)) {
    fromStudio = true;
    Serial.printf("[CONFIG] nacteno %u profilu ze Studia\n", profileCount);
  } else {
    loadDefaults();
    Serial.println("[CONFIG] ulozena konfigurace je vadna (" + error + "), pouzivam vychozi");
  }
}

bool profilesApplyJson(const char* json, size_t len, String& error) {
  if (!parseConfig(json, len, error)) return false;
  fromStudio = true;

  if (!fsOk) {
    error = "profily jsou nastavene, ale nejdou ulozit (po restartu zmizi)";
    return true;
  }
  File f = LittleFS.open(CONFIG_PATH, "w");
  if (!f || f.write((const uint8_t*)json, len) != len) {
    error = "profily jsou nastavene, ale nejdou ulozit (po restartu zmizi)";
  }
  if (f) f.close();
  return true;
}

void profilesReset() {
  if (fsOk) LittleFS.remove(CONFIG_PATH);
  loadDefaults();
}
