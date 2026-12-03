'use strict';
/* =============================================================
   SmartDeck Studio – logika UI (zatím BEZ spojení se SmartDeckem)

   Soubor má 6 částí:
     1. Konstanty
     2. Výchozí data (profily převzaté z firmwaru, src/profiles.cpp)
     3. Stav aplikace a ukládání (localStorage = paměť prohlížeče)
     4. Pomocné funkce
     5. Vykreslování obrazovek (render...)
     6. Ovládání (kliknutí, psaní, klávesy)

   Celá konfigurace je jeden objekt `config`. Ten se jednou bude
   posílat do ESP32 jako JSON.
   ============================================================= */

// ---------- 1. Konstanty ----------

// Verze: při každé změně zvýšit. FIRMWARE = verze firmwaru, ke které
// tohle Studio patří (FW_VERSION v include/config.h).
const STUDIO_VERSION = '0.3.3';
const FIRMWARE_VERSION = '0.3.1';
const STORAGE_KEY = 'smartdeck-studio-config-v1';
const BUTTON_COUNT = 4;
const PROFILE_NAME_MAX = 10; // víc se na OLED velkým písmem nevejde
const LABEL_MAX = 9;         // popis tlačítka na OLED
const MAX_KEYS = 3;          // firmware umí zkratku max ze 3 kláves

// Typy akcí: název a ikonka
// needsStudio = funguje jen, když na počítači běží Studio
// needsFirmware = firmware to zatím neumí (přijde s Wi-Fi verzí)
const ACTION_TYPES = {
  none:    { name: 'Nic', icon: '○' },
  keys:    { name: 'Zkratka', icon: '⌘' },
  media:   { name: 'Hudba a zvuk', icon: '♫' },
  launch:  { name: 'Otevřít program', icon: '▶', needsStudio: true },
  macro:   { name: 'Makro', icon: '☰', needsStudio: true },
  profile: { name: 'Přepnout profil', icon: '⇄', needsFirmware: true },
  delay:   { name: 'Pauza', icon: '⏱' },
};

// Barvy profilů (pro LED pásek)
const PROFILE_COLORS = [
  ['#5865f2', 'Fialová'], ['#1db954', 'Zelená'], ['#0a84ff', 'Modrá'], ['#ff9f0a', 'Oranžová'],
  ['#ff375f', 'Růžová'], ['#ff453a', 'Červená'], ['#64d2ff', 'Tyrkysová'], ['#f5f5f7', 'Bílá'],
];

const MEDIA_KEYS = {
  PLAY_PAUSE: { name: 'Play / Pauza',       short: 'Play/Pauza', icon: '⏯' },
  NEXT:       { name: 'Další písnička',     short: 'Dalsi',      icon: '⏭' },
  PREV:       { name: 'Předchozí písnička', short: 'Predchozi',  icon: '⏮' },
  STOP:       { name: 'Stop',               short: 'Stop',       icon: '⏹' },
  MUTE:       { name: 'Ztlumit zvuk',       short: 'Mute PC',    icon: '🔇' },
  VOL_DOWN:   { name: 'Hlasitost −',        short: 'Vol -',      icon: '🔉' },
  VOL_UP:     { name: 'Hlasitost +',        short: 'Vol +',      icon: '🔊' },
};

// Hotové zkratky: [název v seznamu, popis na displeji, klávesy]
// os = jen pro Windows / jen pro Mac
const KEY_PRESETS = [
  { group: 'Běžné', items: [
    ['Kopírovat', 'Kopirovat', ['CTRL', 'c']],
    ['Vložit', 'Vlozit', ['CTRL', 'v']],
    ['Vyjmout', 'Vyjmout', ['CTRL', 'x']],
    ['Uložit', 'Ulozit', ['CTRL', 's']],
    ['Vybrat vše', 'Vse', ['CTRL', 'a']],
    ['Najít', 'Najit', ['CTRL', 'f']],
  ] },
  { group: 'Prohlížeč', items: [
    ['Nový panel', 'Novy tab', ['CTRL', 't']],
    ['Zavřít panel', 'Zavrit', ['CTRL', 'w']],
    ['Vrátit zavřený panel', 'Vratit', ['CTRL', 'SHIFT', 't']],
    ['Anonymní okno', 'Anonym', ['CTRL', 'SHIFT', 'n']],
    ['Obnovit stránku', 'Obnovit', ['F5']],
  ] },
  { group: 'Discord', items: [
    ['Ztlumit mikrofon', 'Mikrofon', ['CTRL', 'SHIFT', 'm']],
    ['Ztlumit zvuk (deafen)', 'Deafen', ['CTRL', 'SHIFT', 'd']],
    ['Rychlé přepnutí (hledat)', 'Hledat', ['CTRL', 'k']],
    ['Předchozí kanál', 'Kanal -', ['ALT', 'UP']],
    ['Další kanál', 'Kanal +', ['ALT', 'DOWN']],
  ] },
  { group: 'Windows', os: 'windows', items: [
    ['Zobrazit plochu', 'Plocha', ['GUI', 'd']],
    ['Zamknout počítač', 'Zamknout', ['GUI', 'l']],
    ['Snímek obrazovky', 'Snimek', ['GUI', 'SHIFT', 's']],
    ['Průzkumník souborů', 'Soubory', ['GUI', 'e']],
    ['Správce úloh', 'Spravce', ['CTRL', 'SHIFT', 'ESC']],
  ] },
  { group: 'Mac', os: 'mac', items: [
    ['Snímek části obrazovky', 'Snimek', ['GUI', 'SHIFT', '4']],
  ] },
];

// Zaměření profilu: které akce knihovna ukáže jako doporučené.
// items = ID položek knihovny (viz libraryCategories), null = ukázat vše
const PROFILE_FOCUS = {
  discord: { name: 'Discord', items: [
    'preset:CTRL+SHIFT+m', 'preset:CTRL+SHIFT+d', 'preset:CTRL+k', 'preset:ALT+UP', 'preset:ALT+DOWN',
    'app:discord', 'media:MUTE', 'media:VOL_DOWN', 'media:VOL_UP', 'custom'] },
  music: { name: 'Hudba', items: [
    'media:PLAY_PAUSE', 'media:NEXT', 'media:PREV', 'media:STOP', 'media:MUTE', 'media:VOL_DOWN', 'media:VOL_UP',
    'app:spotify', 'custom'] },
  browser: { name: 'Prohlížeč', items: [
    'preset:CTRL+t', 'preset:CTRL+w', 'preset:CTRL+SHIFT+t', 'preset:CTRL+SHIFT+n', 'preset:F5',
    'preset:CTRL+f', 'app:chrome', 'media:MUTE', 'media:VOL_DOWN', 'media:VOL_UP', 'custom'] },
  all: { name: 'Vše', items: null },
};

const MODIFIERS = ['CTRL', 'SHIFT', 'ALT', 'GUI'];
const SPECIAL_KEYS = {
  ENTER: 'Enter', TAB: 'Tab', ESC: 'Esc', SPACE: 'Mezerník', BACKSPACE: 'Backspace',
  DELETE: 'Delete', UP: '↑', DOWN: '↓', LEFT: '←', RIGHT: '→',
  HOME: 'Home', END: 'End', PAGE_UP: 'Page Up', PAGE_DOWN: 'Page Down',
};
// Jedna věta pod nadpisem: k čemu obrazovka je
const VIEW_DESCS = {
  connection: 'Stav SmartDecku a jak se Studio se SmartDeckem spojí.',
  profiles: 'Nastav, co dělá které tlačítko a kolečko v každém profilu.',
  macros: 'Makro = víc akcí za sebou, spuštěných jedním tlačítkem.',
  compat: 'Nastavení, které se liší podle počítače. Na každém počítači zvlášť.',
};

const VIEW_TITLES = {
  connection: 'Připojení', mapping: 'Mapování', compat: 'Kompatibilita',
};

// ---------- 2. Výchozí data ----------
// Stejné profily jako v src/profiles.cpp, jen zapsané jako data.

const A = {
  none:   () => ({ type: 'none' }),
  keys:   (label, ...keys) => ({ type: 'keys', label, keys }),
  media:  (label, media) => ({ type: 'media', label, media }),
  launch: (label, app) => ({ type: 'launch', label, app }),
};
const btn = (short, long = A.none(), double = A.none()) => ({ short, long, double });
const volumeEncoder = (press) => ({
  press, left: A.media('Vol -', 'VOL_DOWN'), right: A.media('Vol +', 'VOL_UP'),
});

function defaultConfig() {
  return {
    version: 1,
    // os = 'windows' | 'mac' (dnes PC_IS_MAC), layout = 'cz' | 'us' (dnes PC_LAYOUT_CZ)
    settings: { address: 'smartdeck.local', os: 'windows', layout: 'cz' },
    apps: [
      { id: 'discord', name: 'Discord', path: '' },
      { id: 'spotify', name: 'Spotify', path: '' },
      { id: 'chrome',  name: 'Chrome',  path: '' },
    ],
    profiles: [
      {
        id: 'discord', name: 'DISCORD', focus: 'discord', color: '#5865f2',
        buttons: [
          btn(A.launch('Discord', 'discord')),
          btn(A.keys('Mikrofon', 'CTRL', 'SHIFT', 'm')),
          btn(A.keys('Deafen', 'CTRL', 'SHIFT', 'd')),
          btn(A.media('Mute PC', 'MUTE')),
        ],
        encoder: volumeEncoder(A.media('Mute PC', 'MUTE')),
      },
      {
        id: 'spotify', name: 'SPOTIFY', focus: 'music', color: '#1db954',
        buttons: [
          btn(A.launch('Spotify', 'spotify')),
          btn(A.media('Play/Pauza', 'PLAY_PAUSE')),
          btn(A.media('Dalsi', 'NEXT')),
          btn(A.media('Predchozi', 'PREV')),
        ],
        encoder: volumeEncoder(A.media('Play/Pauza', 'PLAY_PAUSE')),
      },
      {
        id: 'browser', name: 'BROWSER', focus: 'browser', color: '#0a84ff',
        buttons: [
          btn(A.launch('Chrome', 'chrome')),
          btn(A.keys('Novy panel', 'CTRL', 't'), A.keys('Anonym', 'CTRL', 'SHIFT', 'n')),
          btn(A.keys('Zavrit', 'CTRL', 'w'), A.keys('Vratit', 'CTRL', 'SHIFT', 't')),
          btn(A.keys('Obnovit', 'F5')),
        ],
        encoder: volumeEncoder(A.media('Mute PC', 'MUTE')),
      },
    ],
    // Plánovaná makra – zatím prázdná, kroky si doplníš sám
    macros: [
      { id: 'gaming',    name: 'Gaming Mode',    steps: [] },
      { id: 'study',     name: 'Study Mode',     steps: [] },
      { id: 'goodnight', name: 'Good Night',     steps: [] },
      { id: 'recording', name: 'Recording Mode', steps: [] },
    ],
  };
}

// ---------- 3. Stav a ukládání ----------

let config = loadConfig();

// Co je zrovna vybrané v UI (tohle se neukládá)
const ui = {
  view: 'mapping',
  mapTab: 'profiles', // podzáložka Mapování: profiles | macros
  profileId: config.profiles[0]?.id,
  control: null,     // b0–b3 = tlačítka, enc-left/enc-right/enc-press = kolečko, null = nic
  layer: 'short',    // vrstva tlačítek: short | long | double
  stepIndex: null,   // vybraný krok makra
  libClosed: {},     // zavřené kategorie v knihovně akcí
  libShowAll: false, // true = knihovna ukazuje všechny akce, ne jen doporučené
  macroId: config.macros[0]?.id,
  recording: null,   // akce, do které se právě nahrává zkratka
  recordingDone: null,
};

function loadConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (isValidConfig(saved)) return upgradeConfig(saved);
  } catch (e) { /* poškozená data -> použijeme výchozí */ }
  return defaultConfig();
}

// Doplní věci, které ve starší uložené konfiguraci ještě nebyly
function upgradeConfig(c) {
  c.settings = { ...defaultConfig().settings, ...c.settings };
  const guess = { discord: 'discord', spotify: 'music', browser: 'browser' };
  c.profiles.forEach((p, i) => {
    if (!PROFILE_FOCUS[p.focus]) p.focus = guess[p.id] || 'all';
    if (!p.color) p.color = PROFILE_COLORS[i % PROFILE_COLORS.length][0];
  });
  return c;
}

function isValidConfig(c) {
  return c && Array.isArray(c.profiles) && c.profiles.length > 0 &&
         Array.isArray(c.apps) && Array.isArray(c.macros) && c.settings;
}

// Uloží konfiguraci do prohlížeče (přežije zavření okna)
let savedTimer;
function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch (e) {
    toast('Nepodařilo se uložit! Zálohuj si konfiguraci přes Záloha → Uložit do souboru.');
    return;
  }
  renderSendButton();
  // nahoře na chvíli ukáže "✓ Uloženo"
  const el = document.getElementById('saved');
  if (!el) return;
  el.classList.add('show');
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => el.classList.remove('show'), 1500);
}

// ---------- 4. Pomocné funkce ----------

const $ = (sel) => document.querySelector(sel);

// Ochrana proti tomu, aby text od uživatele "rozbil" HTML
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const uid = (prefix) => prefix + '_' + Math.random().toString(36).slice(2, 8);
const stripDiacritics = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const shortLabel = (s) => stripDiacritics(s).slice(0, LABEL_MAX);
const isMod = (k) => MODIFIERS.includes(k);

function slugify(s) {
  return stripDiacritics(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'app';
}

function keyName(k) {
  if (k === 'CTRL') return 'Ctrl';
  if (k === 'SHIFT') return 'Shift';
  if (k === 'ALT') return config.settings.os === 'mac' ? 'Option' : 'Alt';
  if (k === 'GUI') return config.settings.os === 'mac' ? 'Cmd' : 'Win';
  if (SPECIAL_KEYS[k]) return SPECIAL_KEYS[k];
  return k.length === 1 ? k.toUpperCase() : k;
}

const currentProfile = () => config.profiles.find((p) => p.id === ui.profileId) || config.profiles[0];
const currentMacro = () => config.macros.find((m) => m.id === ui.macroId);
const appById = (id) => config.apps.find((a) => a.id === id);
const macroById = (id) => config.macros.find((m) => m.id === id);
const profileById = (id) => config.profiles.find((p) => p.id === id);

// Projde všechny akce v profilech a krocích maker
function forEachAction(fn) {
  for (const p of config.profiles) {
    for (const b of p.buttons) ['short', 'long', 'double'].forEach((s) => fn(b[s]));
    ['press', 'left', 'right'].forEach((s) => fn(p.encoder[s]));
  }
  for (const m of config.macros) m.steps.forEach(fn);
}

// Změní typ akce "na místě" (objekt zůstane stejný, jen se přepíše obsah).
// Popis na displeji se nastaví nový podle typu, ať tam nezůstane starý.
function setActionType(a, type) {
  for (const k of Object.keys(a)) delete a[k];
  a.type = type;
  if (type === 'none') return;
  if (type !== 'delay') a.label = '';

  if (type === 'keys') a.keys = [];
  if (type === 'media') {
    a.media = 'PLAY_PAUSE';
    a.label = MEDIA_KEYS.PLAY_PAUSE.short;
  }
  if (type === 'launch') {
    a.app = config.apps[0]?.id || '';
    if (config.apps[0]) a.label = shortLabel(config.apps[0].name);
  }
  if (type === 'macro') {
    a.macro = config.macros[0]?.id || '';
    if (config.macros[0]) a.label = shortLabel(config.macros[0].name);
  }
  if (type === 'delay') a.ms = 500;
  if (type === 'profile') a.profile = '';
}

// Vlastní okno "Opravdu…?" (místo confirm(), které v aplikaci Tauri na Macu nefunguje)
function ask(message, okLabel, onYes) {
  const back = document.createElement('div');
  back.className = 'dialog-backdrop';
  back.innerHTML = `
    <div class="dialog" role="dialog">
      <p>${esc(message)}</p>
      <div class="dialog-actions">
        <button class="btn" data-dialog="no">Zrušit</button>
        <button class="btn primary danger-fill" data-dialog="yes">${esc(okLabel)}</button>
      </div>
    </div>`;
  const close = () => { back.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    if (e.key === 'Enter') { e.stopPropagation(); e.preventDefault(); close(); onYes(); }
  };
  back.addEventListener('click', (e) => {
    const b = e.target.closest('[data-dialog]');
    if (b) { close(); if (b.dataset.dialog === 'yes') onYes(); }
    else if (e.target === back) close();
  });
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(back);
  back.querySelector('[data-dialog="yes"]').focus();
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
}

// ---------- 5. Vykreslování ----------

function renderAll() {
  renderSendButton();
  renderNav();
  renderStatus();
  renderProfiles();
  renderMacros();
  renderApps();
  renderLibrary();
  renderConnection();
  renderCompat();
}

function renderNav() {
  if (ui.view === 'connection') renderConnection();
  document.querySelectorAll('.nav-item').forEach((el) =>
    el.classList.toggle('active', el.dataset.view === ui.view));
  document.querySelectorAll('.view').forEach((el) =>
    el.classList.toggle('active', el.id === 'view-' + ui.view));
  $('#view-title').textContent = VIEW_TITLES[ui.view];
  $('#view-desc').textContent = VIEW_DESCS[ui.view === 'mapping' ? ui.mapTab : ui.view];

  // Podzáložky v Mapování
  document.querySelectorAll('#map-tabs .seg').forEach((el) =>
    el.classList.toggle('active', el.dataset.tab === ui.mapTab));
  document.querySelectorAll('#view-mapping .tab').forEach((el) =>
    el.classList.toggle('active', el.id === 'tab-' + ui.mapTab));
  renderLibrary(); // knihovna se trochu liší pro profily a makra
}

// ----- Spojení se SmartDeckem (Wi-Fi, WebSocket) -----
// SmartDeck běží jako server na adrese smartdeck.local, port 81.
// Studio se připojí, přihlásí se uloženým klíčem (token), nebo
// se poprvé spáruje PINem z displeje SmartDecku.

const DEVICE_PORT = 81;
const TOKEN_KEY = 'smartdeck-token'; // klíč pro tenhle počítač (není v záloze)
const SENT_KEY = 'smartdeck-sent-config'; // co naposledy dostal SmartDeck (pro tečku u Odeslat)
const isApp = () => !!window.__TAURI__; // běží Studio jako aplikace (Tauri)?

const link = {
  ws: null,
  state: 'off',   // off | connecting | pin | online | offline
  status: null,   // poslední stav od SmartDecku (verze, Bluetooth, profil…)
  retry: null,
  macroRunning: false,
  pendingSent: null, // odeslaná konfigurace, čeká na config_ok
};

function linkConnect() {
  clearTimeout(link.retry);
  if (link.ws) { link.ws.onclose = null; link.ws.close(); }
  const address = config.settings.address.trim();
  if (!address) { link.state = 'off'; return renderLink(); }

  let ws;
  try {
    // Adresa může mít i vlastní port (např. 192.168.1.50:81)
    const host = /:\d+$/.test(address) ? address : `${address}:${DEVICE_PORT}`;
    ws = new WebSocket(`ws://${host}`);
  } catch (e) {
    link.state = 'offline';
    return renderLink();
  }
  link.ws = ws;
  link.state = 'connecting';
  renderLink();

  ws.onopen = () => linkSend({ type: 'hello', token: localStorage.getItem(TOKEN_KEY) || '' });
  ws.onmessage = (e) => {
    let msg;
    try { msg = JSON.parse(e.data); } catch { return; }
    onDeviceMessage(msg);
  };
  ws.onclose = () => {
    link.ws = null;
    link.state = 'offline';
    link.status = null;
    renderLink();
    link.retry = setTimeout(linkConnect, 5000); // zkoušej to znovu
  };
}

function linkSend(msg) {
  if (link.ws?.readyState !== WebSocket.OPEN) return false;
  link.ws.send(JSON.stringify(msg));
  return true;
}

function onDeviceMessage(msg) {
  switch (msg.type) {
    case 'pin_required':
      link.state = 'pin';
      renderLink();
      toast('Spáruj Studio: opiš PIN z displeje SmartDecku (Připojení).');
      break;
    case 'pin_wrong':
      toast('Špatný PIN. Zkus to znovu.');
      break;
    case 'paired':
      localStorage.setItem(TOKEN_KEY, msg.token);
      toast('Spárováno ✓ Příště se Studio připojí samo.');
      break;
    case 'status': {
      const first = link.state !== 'online';
      link.state = 'online';
      link.status = msg;
      renderLink();
      if (first && fwCheck(msg.fw)) toast(fwCheck(msg.fw).text);
      break;
    }
    case 'config_ok':
      if (link.pendingSent) {
        localStorage.setItem(SENT_KEY, link.pendingSent);
        link.pendingSent = null;
        renderSendButton();
      }
      toast(msg.warning ? 'Odesláno, ale: ' + msg.warning : 'Odesláno do SmartDecku ✓');
      break;
    case 'config_error':
      toast('SmartDeck konfiguraci odmítl: ' + msg.error);
      break;
    case 'launch':
      launchApp(msg.app, msg.name);
      break;
    case 'macro':
      runMacro(msg.id);
      break;
    case 'error':
      toast('SmartDeck: ' + msg.error);
      break;
  }
}

// Akce ve formátu pro firmware (viz src/profiles.cpp). Nedokončené se vynechají.
function deviceAction(a) {
  if (!a || a.type === 'none') return undefined;
  const label = a.label || '';
  switch (a.type) {
    case 'keys': return a.keys.some((k) => !isMod(k)) ? { type: 'keys', label, keys: a.keys } : undefined;
    case 'media': return { type: 'media', label, media: a.media };
    case 'launch': {
      const app = appById(a.app);
      return app ? { type: 'launch', label, app: app.id, name: app.name } : undefined;
    }
    case 'macro': return macroById(a.macro) ? { type: 'macro', label, macro: a.macro } : undefined;
    case 'profile': {
      const i = config.profiles.findIndex((p) => p.id === a.profile);
      return i >= 0 ? { type: 'profile', label, profile: i } : undefined;
    }
    default: return undefined;
  }
}

// Celá konfigurace pro SmartDeck: jen to, co ESP potřebuje (bez cest k programům)
function buildDeviceConfig() {
  return {
    v: 1,
    os: config.settings.os,
    layout: config.settings.layout,
    profiles: config.profiles.map((p) => ({
      name: p.name,
      color: p.color,
      buttons: p.buttons.map((b) => ({
        short: deviceAction(b.short), long: deviceAction(b.long), double: deviceAction(b.double),
      })),
      encoder: {
        press: deviceAction(p.encoder.press), left: deviceAction(p.encoder.left), right: deviceAction(p.encoder.right),
      },
    })),
  };
}

function sendToDevice() {
  if (link.state !== 'online') {
    toast(link.state === 'pin'
      ? 'Nejdřív Studio spáruj: zadej PIN z displeje SmartDecku.'
      : 'SmartDeck není připojený. Podívej se do Připojení.');
    ui.view = 'connection';
    return renderNav();
  }
  const data = buildDeviceConfig();
  link.pendingSent = JSON.stringify(data); // uloží se až po config_ok
  linkSend({ type: 'config', data });
}

// ----- Neodeslané změny -----
// Studio si pamatuje, co naposledy úspěšně poslalo (SENT_KEY). Když se to liší
// od současné konfigurace, tlačítko Odeslat ukáže tečku. Porovnává se jen to,
// co jde do ESP (buildDeviceConfig), takže třeba cesty k programům se nepočítají.
// Co v ESP opravdu je, Studio nezjistí (stažení konfigurace z ESP zatím nejde).
const hasUnsentChanges = () =>
  localStorage.getItem(SENT_KEY) !== JSON.stringify(buildDeviceConfig());

function renderSendButton() {
  const btn = document.getElementById('btn-send');
  if (!btn) return;
  const dirty = hasUnsentChanges();
  btn.classList.toggle('dirty', dirty);
  btn.textContent = dirty ? 'Odeslat změny' : 'Odeslat do SmartDecku';
  btn.title = dirty
    ? 'Máš změny, které SmartDeck ještě nemá.'
    : 'SmartDeck má stejnou konfiguraci jako Studio (podle posledního odeslání z tohoto počítače).';
}

// ----- Vyzkoušet akci -----
// Provede akci hned, jako by se zmáčklo tlačítko na SmartDecku.
function testAction(a) {
  if (link.state !== 'online') {
    return toast(link.state === 'pin'
      ? 'Nejdřív Studio spáruj: zadej PIN z displeje SmartDecku (Připojení).'
      : 'Vyzkoušet jde jen s připojeným SmartDeckem. Podívej se do Připojení.');
  }
  switch (a.type) {
    case 'launch': {
      const app = appById(a.app);
      if (!app) return toast('Nejdřív vyber program.');
      return launchApp(app.id, app.name); // stejně jako při stisku na SmartDecku
    }
    case 'macro':
      if (!macroById(a.macro)) return toast('Nejdřív vyber makro.');
      if (link.macroRunning) return toast('Jiné makro ještě běží.');
      toast('Spouštím makro ' + macroById(a.macro).name);
      return runMacro(a.macro);
    case 'profile': {
      const i = config.profiles.findIndex((p) => p.id === a.profile);
      if (i < 0) return toast('Nejdřív vyber profil.');
      // Index profilu musí sedět s tím, co má SmartDeck
      if (hasUnsentChanges()) return toast('Nejdřív odešli změny do SmartDecku, ať má stejné profily jako Studio.');
      linkSend({ type: 'profile', index: i });
      return toast('SmartDeck přepíná na ' + config.profiles[i].name);
    }
    default: {
      const d = deviceAction(a);
      if (!d) return toast('Akce ještě není hotová (třeba zkratka bez klávesy).');
      linkSend({ type: 'press', action: d });
      toast('Posláno: SmartDeck to teď zmáčkne přes Bluetooth.');
    }
  }
}

// Otevře program. V aplikaci přímo podle cesty, jinak (nebo bez cesty)
// ho SmartDeck otevře přes hledání systému.
async function launchApp(appId, fallbackName) {
  const app = appById(appId);
  const name = app?.name || fallbackName || appId;
  if (app?.path && isApp()) {
    try {
      await window.__TAURI__.core.invoke('launch_app', { path: app.path });
      toast(`Otevírám ${name}`);
      return;
    } catch (e) {
      toast(`${app.name} se nepodařilo otevřít (${e}). Zkouším přes hledání.`);
    }
  }
  toast(!isApp()
    ? `${name}: v prohlížeči nejde otevřít přímo, SmartDeck ho otevře přes hledání.`
    : `${name}: chybí cesta (Kompatibilita), SmartDeck ho otevře přes hledání.`);
  linkSend({ type: 'search_launch', name });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Provede makro krok po kroku. Zkratky a hudbu zmáčkne SmartDeck.
async function runMacro(id) {
  const m = macroById(id);
  if (!m) return toast('Makro na SmartDecku už ve Studiu neexistuje. Odešli konfiguraci znovu.');
  if (link.macroRunning) return;
  link.macroRunning = true;
  try {
    for (const step of m.steps) {
      if (step.type === 'delay') await sleep(step.ms);
      else if (step.type === 'launch') await launchApp(step.app);
      else {
        const a = deviceAction(step);
        if (a) linkSend({ type: 'press', action: a });
        await sleep(150);
      }
    }
  } finally {
    link.macroRunning = false;
  }
}

// Porovná verze "0.3.1" (výsledek: -1 menší, 0 stejné, 1 větší)
function cmpVersion(a, b) {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) < (pb[i] || 0) ? -1 : 1;
  return 0;
}
// Sedí firmware v ESP k tomuhle Studiu? null = sedí, jinak upozornění.
function fwCheck(fw) {
  const c = cmpVersion(fw, FIRMWARE_VERSION);
  if (c < 0) return { short: `starší, nahraj ${FIRMWARE_VERSION}`,
    text: `SmartDeck má starší firmware (${fw}). Nahraj do něj verzi ${FIRMWARE_VERSION} (Pull → Upload).` };
  if (c > 0) return { short: 'novější než Studio, aktualizuj Studio',
    text: `SmartDeck má novější firmware (${fw}) než Studio čeká (${FIRMWARE_VERSION}). Aktualizuj Studio.` };
  return null;
}

// Překreslí všechno, co ukazuje stav spojení
function renderLink() {
  renderStatus();
  if (ui.view === 'connection') renderConnection();
  renderProfileList();
}

const LINK_TEXT = {
  off: 'Nepřipojeno', connecting: 'Hledám SmartDeck…', pin: 'Čeká na PIN',
  online: 'Připojeno', offline: 'Nepřipojeno',
};
const linkDot = () => ({ online: 'ok', pin: 'warn', connecting: 'warn' }[link.state] || '');

function renderStatus() {
  $('#app-version').textContent = `${isApp() ? 'Aplikace' : 'Prohlížeč'} · verze ${STUDIO_VERSION}`;
  $('#status-card').innerHTML = `
    <div class="status-row"><span class="dot ${linkDot()}"></span>${LINK_TEXT[link.state]}</div>
    <div class="status-sub">${esc(config.settings.address)}</div>`;
}

// ----- Připojení -----

function renderConnection() {
  const s = link.status;
  const online = link.state === 'online';
  const row = (name, desc, val) => `
    <div class="kv-row">
      <div><div class="kv-name">${name}</div><div class="kv-desc">${desc}</div></div>
      <div class="kv-val">${val}</div>
    </div>`;
  const signal = (rssi) => (rssi > -60 ? 'výborný' : rssi > -70 ? 'dobrý' : rssi > -80 ? 'slabý' : 'velmi slabý');

  // Horní část se mění podle stavu, spodní (adresa, návod) zůstává,
  // ať se nepřekreslí políčko, do kterého zrovna píšeš.
  const live = `
    <div class="card hero">
      <div class="hero-device">
        <div class="hero-icon"><i></i><i></i><i></i><i></i></div>
        <div>
          <div class="hero-title">SmartDeck</div>
          <div class="status-row muted"><span class="dot ${linkDot()}"></span>${LINK_TEXT[link.state]}</div>
        </div>
      </div>
      <button class="btn" id="btn-connect">${online ? 'Připojit znovu' : 'Zkusit připojit'}</button>
    </div>

    ${link.state === 'pin' ? `
    <div class="card pin-card">
      <div class="card-head"><span>Spárování</span></div>
      <p class="hint">Na displeji SmartDecku je 4místný PIN (bez displeje ho najdeš v Serial Monitoru). Opiš ho sem. Studio si pak spárování pamatuje.</p>
      <form class="pin-form" id="pin-form">
        <input id="pin-input" inputmode="numeric" maxlength="4" placeholder="0000" autocomplete="off">
        <button class="btn primary">Spárovat</button>
      </form>
    </div>` : ''}

    ${online ? `
    <div class="card">
      <div class="card-head"><span>SmartDeck</span></div>
      <div class="kv">
        ${row('Bluetooth', 'Zkratky a hudba. Funguje i bez Studia.',
          `<span class="dot ${s.ble ? 'ok' : ''}"></span>${s.ble ? 'Připojeno k počítači' : 'Nepřipojeno'}`)}
        ${row('Wi-Fi', 'Spojení se Studiem.', `${esc(s.ssid)} · signál ${signal(s.rssi)}`)}
        ${row('Profil', 'Který profil je na SmartDecku zrovna zapnutý.',
          `${esc(s.profileName)} (${s.profile + 1}/${s.profiles})`)}
        ${row('Profily v zařízení', 'Odkud jsou profily, které SmartDeck používá.',
          s.fromStudio ? 'Odeslané ze Studia' : 'Výchozí z firmwaru')}
        ${row('Firmware', 'Verze programu v ESP32.', fwCheck(s.fw)
          ? `<span class="dot warn"></span>${esc(s.fw)} · ${fwCheck(s.fw).short}` : `${esc(s.fw)} ✓`)}
        ${row('IP adresa', 'Kdyby nefungovalo smartdeck.local.', esc(s.ip))}
      </div>
    </div>` : ''}

    ${!isApp() ? `<div class="card note-card">Běžíš ve <b>webovém prohlížeči</b>: programy tu Studio nemůže otevírat přímo, SmartDeck je otevře přes hledání. Přímo to umí aplikace SmartDeck Studio.</div>` : ''}

    ${online ? `<div class="card danger-zone">
      <div><b>Jiná Wi-Fi?</b><div class="kv-desc">SmartDeck zapomene Wi-Fi a spustí znovu síť SmartDeck-Setup.</div></div>
      <button class="btn subtle danger" id="btn-forget-wifi">Zapomenout Wi-Fi</button>
    </div>` : ''}`;

  const liveBox = $('#conn-live');
  if (liveBox) {
    const pinValue = $('#pin-input')?.value || '';
    liveBox.innerHTML = live;
    if ($('#pin-input')) $('#pin-input').value = pinValue;
    return;
  }
  $('#connection').innerHTML = `<div class="stack" id="conn-live">${live}</div>
    <div class="card">
      <div class="card-head"><span>Adresa SmartDecku</span></div>
      <p class="hint">Jméno, pod kterým se SmartDeck ozve v síti. Když nefunguje, napiš sem IP adresu (ukáže ji Serial Monitor).</p>
      <label class="field">
        <span class="field-label">Adresa</span>
        <input id="set-address" value="${esc(config.settings.address)}" spellcheck="false">
      </label>
    </div>

    <details class="card setup-help">
      <summary>Nový SmartDeck? Jak ho připojit k Wi-Fi</summary>
      <ol class="setup-steps">
        <li>Zapni SmartDeck. Když ještě nezná Wi-Fi, vytvoří síť <b>SmartDeck-Setup</b>.</li>
        <li>Připoj se k ní počítačem nebo mobilem. Otevře se stránka (jinak jdi na <b>http://192.168.4.1</b>).</li>
        <li>Vyber svoji Wi-Fi a napiš heslo. Uloží se jen ve SmartDecku.</li>
        <li>Připoj počítač zpátky do své Wi-Fi. Studio SmartDeck najde samo a zeptá se na PIN.</li>
      </ol>
      <p class="hint small">Jiná Wi-Fi: drž při zapnutí SmartDecku zmáčknuté kolečko 3 sekundy.</p>
    </details>`;
}

// ----- Kompatibilita -----

function renderCompat() {
  const { os, layout } = config.settings;
  $('#compat-system').innerHTML = `
    <div class="card-head"><span>Tento počítač ${info('Podle tohohle SmartDeck upravuje zkratky a hledání programů. Nastavení se posílá do SmartDecku spolu s profily, takže kvůli jinému počítači nemusíš znovu nahrávat firmware.', 'left')}</span></div>
    <div class="kv">
      <div class="kv-row">
        <div>
          <div class="kv-name">Systém</div>
          <div class="kv-desc">${os === 'mac'
            ? 'Mac: zkratky s Ctrl se pošlou jako Cmd, aplikace se hledají přes Spotlight.'
            : 'Windows: zkratky se pošlou s Ctrl, aplikace se hledají přes nabídku Start.'}</div>
        </div>
        <div class="segmented inline">
          <button class="seg ${os === 'windows' ? 'active' : ''}" data-os="windows">Windows</button>
          <button class="seg ${os === 'mac' ? 'active' : ''}" data-os="mac">Mac</button>
        </div>
      </div>
      <div class="kv-row">
        <div>
          <div class="kv-name">Rozložení klávesnice</div>
          <div class="kv-desc">${layout === 'cz'
            ? 'České QWERTZ: SmartDeck při psaní prohodí Y a Z.'
            : 'Anglické QWERTY: písmena se posílají beze změny.'}</div>
        </div>
        <div class="segmented inline">
          <button class="seg ${layout === 'cz' ? 'active' : ''}" data-layout="cz">České</button>
          <button class="seg ${layout === 'us' ? 'active' : ''}" data-layout="us">Anglické</button>
        </div>
      </div>
    </div>`;
}

// ----- Profily -----
// Koncept jako u Stream Decku: vpravo KNIHOVNA AKCÍ, akce se
// přetáhnou (nebo kliknou) na tlačítko. Pod modelem jsou
// VLASTNOSTI vybraného tlačítka.

// Vrstvy tlačítek – co tlačítka dělají při ťuknutí / podržení / 2× ťuknutí
const LAYERS = [
  { id: 'short',  icon: '•',  name: 'Ťuknutí' },
  { id: 'long',   icon: '━',  name: 'Podržení' },
  { id: 'double', icon: '••', name: 'Dvojité ťuknutí' },
];
const LAYER_HINT = {
  short: 'Co se stane, když tlačítko krátce zmáčkneš.',
  long: 'Co se stane, když tlačítko podržíš (asi 0,6 s).',
  double: 'Co se stane, když tlačítko 2× rychle ťukneš.',
};
// Kolečko má 3 vlastní místa
const ENC_SLOTS = [
  { id: 'left',  icon: '↺', name: 'Otočení doleva' },
  { id: 'right', icon: '↻', name: 'Otočení doprava' },
  { id: 'press', icon: '●', name: 'Zmáčknutí' },
];

// Malá ikonka (i) – vysvětlení se ukáže po najetí myší
const info = (text, cls = '') => `<span class="info ${cls}" tabindex="0" data-tip="${esc(text)}">i</span>`;
const plural = (n, one, few, many) => (n === 1 ? one : n >= 2 && n <= 4 ? few : many);
const fmtSec = (ms) => (ms / 1000).toLocaleString('cs-CZ') + ' s';
const kbdHtml = (keys) => keys.map((k) => `<kbd>${esc(keyName(k))}</kbd>`).join('<span class="plus">+</span>');

// Je akce nedokončená? Vrátí vysvětlení, nebo null.
function actionProblem(a) {
  if (a.type === 'keys' && !a.keys.some((k) => !isMod(k))) {
    return a.keys.length
      ? 'Chybí hlavní klávesa (písmeno, číslo…). Samotné Ctrl nebo Shift nic neudělá.'
      : 'Zkratka je prázdná. Klikni na „Nahrát“ a zmáčkni ji na klávesnici.';
  }
  if (a.type === 'launch' && !appById(a.app)) return 'Program už neexistuje. Vyber jiný.';
  if (a.type === 'profile' && !profileById(a.profile)) return 'Profil už neexistuje. Vyber jiný.';
  if (a.type === 'macro') {
    const m = macroById(a.macro);
    if (!m) return 'Makro už neexistuje. Vyber jiné.';
    if (!m.steps.length) return `Makro ${m.name} zatím nemá žádné kroky.`;
  }
  return null;
}

function findPreset(keys) {
  for (const g of KEY_PRESETS) {
    for (const item of g.items) {
      if (item[2].join('+') === keys.join('+')) return item;
    }
  }
  return null;
}

// Lidský název akce (bez HTML)
function actionTitle(a) {
  switch (a.type) {
    case 'keys': { const p = findPreset(a.keys); return p ? p[0] : 'Vlastní zkratka'; }
    case 'media': return MEDIA_KEYS[a.media]?.name || 'Hudba a zvuk';
    case 'launch': { const app = appById(a.app); return app ? 'Otevřít ' + app.name : 'Otevřít program'; }
    case 'macro': { const m = macroById(a.macro); return m ? 'Makro ' + m.name : 'Makro'; }
    case 'delay': return 'Počkat ' + fmtSec(a.ms);
    case 'profile': { const p = profileById(a.profile); return p ? 'Přepnout na ' + p.name : 'Přepnout profil'; }
    default: return 'Nic';
  }
}

// ----- Výběr: co je zrovna vybrané -----
// ui.control = 'b0'..'b3' (tlačítka) | 'enc-left' | 'enc-right' | 'enc-press' | null

function slotAction(p, control) {
  if (control.startsWith('b')) return p.buttons[Number(control.slice(1))][ui.layer];
  return p.encoder[control.slice(4)];
}
function setSlotAction(p, control, action) {
  if (control.startsWith('b')) p.buttons[Number(control.slice(1))][ui.layer] = action;
  else p.encoder[control.slice(4)] = action;
}
function controlName(control) {
  if (control.startsWith('b')) {
    const layer = LAYERS.find((l) => l.id === ui.layer);
    return `Tlačítko ${Number(control.slice(1)) + 1} · ${layer.name}`;
  }
  return 'Kolečko · ' + ENC_SLOTS.find((s) => s.id === control.slice(4)).name;
}

// ----- Knihovna akcí -----

function libraryCategories() {
  const os = config.settings.os;
  const cats = [{
    id: 'media', name: 'Hudba a zvuk', icon: '♫',
    items: Object.entries(MEDIA_KEYS).map(([k, v]) => ({ id: 'media:' + k, icon: v.icon, name: v.name })),
  }];
  for (const g of KEY_PRESETS.filter((x) => !x.os || x.os === os)) {
    cats.push({
      id: 'keys-' + g.group, name: 'Zkratky · ' + g.group, icon: '⌘',
      items: g.items.map((it) => ({ id: 'preset:' + it[2].join('+'), icon: '⌘', name: it[0], kbd: it[2] })),
    });
  }
  cats.push({
    id: 'custom', name: 'Vlastní zkratka', icon: '✎',
    items: [{ id: 'custom', icon: '✎', name: 'Vlastní zkratka', sub: 'nahraješ ji z klávesnice' }],
  });
  cats.push({
    id: 'apps', name: 'Otevřít program', icon: '▶',
    items: config.apps.map((x) => ({ id: 'app:' + x.id, icon: '▶', name: x.name, sub: x.path ? '' : 'cesta zatím chybí' })),
    extra: '<button class="lib-link" data-goto="compat">+ Přidat program</button>',
  });
  if (ui.mapTab === 'profiles') {
    cats.push({
      id: 'macros', name: 'Makra', icon: '☰',
      items: config.macros.map((m) => ({
        id: 'macro:' + m.id, icon: '☰', name: m.name,
        sub: `${m.steps.length} ${plural(m.steps.length, 'krok', 'kroky', 'kroků')}`,
      })),
      extra: '<button class="lib-link" data-goto="macros">Upravit makra →</button>',
    });
    cats.push({
      id: 'profiles', name: 'Přepnout profil', icon: '⇄',
      items: config.profiles.filter((p) => p !== currentProfile()).map((p) => ({
        id: 'profile:' + p.id, icon: '⇄', name: 'Přepnout na ' + p.name, color: p.color,
      })),
    });
  } else {
    cats.push({
      id: 'delay', name: 'Pauza', icon: '⏱',
      items: [250, 500, 1000, 2000, 5000].map((ms) => ({ id: 'delay:' + ms, icon: '⏱', name: 'Počkat ' + fmtSec(ms) })),
    });
  }
  return cats;
}

// Z položky knihovny vyrobí novou akci
function actionFromItem(itemId) {
  const i = itemId.indexOf(':');
  const kind = i < 0 ? itemId : itemId.slice(0, i);
  const val = i < 0 ? '' : itemId.slice(i + 1);
  if (kind === 'media') return { type: 'media', media: val, label: MEDIA_KEYS[val].short };
  if (kind === 'preset') {
    const p = findPreset(val.split('+'));
    return { type: 'keys', keys: [...p[2]], label: p[1] };
  }
  if (kind === 'custom') return { type: 'keys', keys: [], label: '' };
  if (kind === 'app') return { type: 'launch', app: val, label: shortLabel(appById(val).name) };
  if (kind === 'macro') return { type: 'macro', macro: val, label: shortLabel(macroById(val).name) };
  if (kind === 'delay') return { type: 'delay', ms: Number(val) };
  if (kind === 'profile') return { type: 'profile', profile: val, label: shortLabel(profileById(val).name) };
  return null;
}

function libItemHtml(it) {
  return `
    <div class="lib-item" draggable="true" data-item="${esc(it.id)}">
      <span class="lib-icon"${it.color ? ` style="color:${esc(it.color)}"` : ''}>${it.icon}</span>
      <span class="lib-name">${esc(it.name)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span>
      ${it.kbd ? `<span class="kbds">${kbdHtml(it.kbd)}</span>` : ''}
    </div>`;
}

function renderLibrary() {
  const q = stripDiacritics(($('#lib-search')?.value || '').toLowerCase().trim());
  const match = (s) => stripDiacritics(String(s).toLowerCase()).includes(q);
  $('#lib-hint').textContent = ui.mapTab === 'profiles'
    ? 'Přetáhni akci na tlačítko, nebo klikni na tlačítko a pak sem.'
    : 'Přetáhni akci do makra, nebo na ni klikni a přidá se na konec.';

  const cats = libraryCategories();
  const total = cats.reduce((n, c) => n + c.items.length, 0);
  // Doporučené jen u profilů (makra nepatří k žádnému profilu)
  const focus = ui.mapTab === 'profiles' ? PROFILE_FOCUS[currentProfile().focus] : null;

  // --- Jen doporučené pro zaměření profilu ---
  if (focus?.items && !ui.libShowAll && !q) {
    const byId = new Map(cats.flatMap((c) => c.items.map((it) => [it.id, it])));
    const items = focus.items.map((id) => byId.get(id)).filter(Boolean);
    $('#lib-list').innerHTML = `
      <div class="lib-focus">Doporučené pro <b>${esc(focus.name)}</b></div>
      <div class="lib-items flat">${items.map(libItemHtml).join('')}</div>
      <button class="btn full lib-more" data-lib="all">Zobrazit všechny akce (${total})</button>`;
    return;
  }

  // --- Všechny akce po kategoriích ---
  const html = cats.map((cat) => {
    const items = q ? cat.items.filter((it) => match(it.name) || match(cat.name)) : cat.items;
    if (q && !items.length) return '';
    const open = q || !ui.libClosed[cat.id];
    return `
      <div class="lib-cat ${open ? 'open' : ''}">
        <button class="lib-cat-head" data-cat="${esc(cat.id)}">
          <span class="lib-cat-icon">${cat.icon}</span>
          <span class="lib-cat-name">${esc(cat.name)}</span>
          <span class="lib-chev">›</span>
        </button>
        <div class="lib-items">
          ${items.map(libItemHtml).join('')}
          ${!q && cat.extra ? cat.extra : ''}
        </div>
      </div>`;
  }).join('');
  const back = focus?.items && !q
    ? `<button class="lib-back" data-lib="focus">← Jen doporučené pro ${esc(focus.name)}</button>` : '';
  const searchNote = q && focus?.items ? '<div class="lib-focus">Hledá se ve všech akcích</div>' : '';
  $('#lib-list').innerHTML = back + searchNote + (html || '<p class="hint small">Nic nenalezeno.</p>');
}

// ----- Profil: seznam, model, vlastnosti -----

function renderProfiles() {
  renderProfileList();
  const p = currentProfile();
  const nameInput = $('#profile-name');
  if (document.activeElement !== nameInput || nameInput.dataset.pid !== p.id) nameInput.value = p.name;
  nameInput.dataset.pid = p.id;
  $('#profile-focus').value = p.focus || 'all';
  $('#profile-color').style.setProperty('--c', p.color);
  $('#color-pop').innerHTML = `
    <div class="color-title">Barva LED pásku ${info('Až bude LED pásek, rozsvítí se touhle barvou, abys poznal, ve kterém profilu jsi. Zatím jen v návrhu, firmware to ještě neumí.', 'left')}</div>
    <div class="swatches">${PROFILE_COLORS.map(([c, n]) =>
      `<button class="swatch ${c === p.color ? 'on' : ''}" data-color="${c}" title="${n}" style="--c:${c}"></button>`).join('')}</div>`;
  renderLayerBar();
  renderDevice();
  renderProps();
}

function renderProfileList() {
  $('#profile-list').innerHTML = config.profiles.map((p, i) => `
    <li class="list-item ${p.id === ui.profileId ? 'active' : ''}" data-id="${esc(p.id)}">
      <span class="list-index" style="--c:${esc(p.color)}">${i + 1}</span>
      <span class="list-name">${esc(p.name)}</span>
      ${link.state === 'online' && link.status?.fromStudio && link.status.profile === i
        ? '<span class="live-dot" title="Tenhle profil je teď zapnutý na SmartDecku"></span>' : ''}
    </li>`).join('');
}

function renderLayerBar() {
  $('#layer-bar').innerHTML = `
    <div class="segmented inline layers">
      ${LAYERS.map((l) => `<button class="seg ${l.id === ui.layer ? 'active' : ''}" data-layer="${l.id}"><span class="layer-icon">${l.icon}</span> ${l.name}</button>`).join('')}
    </div>
    <div class="layer-hint">${LAYER_HINT[ui.layer]}</div>`;
}

function renderDevice() {
  const p = currentProfile();
  const index = config.profiles.indexOf(p);

  // OLED náhled – stejné rozložení jako v src/display.cpp (ukazuje vždy ťuknutí)
  const oledGrid = p.buttons.map((b, i) =>
    `<span>${i + 1} ${esc((b.short.type === 'none' ? '' : b.short.label || '').slice(0, 8))}</span>`).join('');

  const keys = p.buttons.map((b, i) => {
    const a = b[ui.layer];
    const empty = a.type === 'none';
    const control = 'b' + i;
    const warn = actionProblem(a) ? '<span class="key-warn" title="Něco tu není dokončené">!</span>' : '';
    const dots = LAYERS.map((l) =>
      `<i class="${b[l.id].type !== 'none' ? 'on' : ''} ${l.id === ui.layer ? 'cur' : ''}"></i>`).join('');
    return `
      <button class="key ${ui.control === control ? 'selected' : ''} ${empty ? 'empty' : ''}"
              data-control="${control}" data-drop="${control}" draggable="${empty ? 'false' : 'true'}">
        <span class="key-num">${i + 1}</span>
        ${warn}
        ${empty
          ? '<span class="key-plus">+</span>'
          : `<span class="key-icon">${ACTION_TYPES[a.type].icon}</span>
             <span class="key-label">${esc(a.label || ACTION_TYPES[a.type].name)}</span>`}
        <span class="key-dots" title="ťuknutí · podržení · dvojité ťuknutí">${dots}</span>
      </button>`;
  }).join('');

  const zones = ENC_SLOTS.map((s) => {
    const a = p.encoder[s.id];
    const control = 'enc-' + s.id;
    const empty = a.type === 'none';
    return `
      <button class="enc-zone ${ui.control === control ? 'selected' : ''} ${empty ? 'empty' : ''}"
              data-control="${control}" data-drop="${control}">
        <span class="enc-ico">${s.icon}</span>
        <span class="enc-txt">
          <small>${s.name}</small>
          <b>${empty ? '+ přetáhni sem' : esc(a.label || actionTitle(a))}</b>
        </span>
        ${actionProblem(a) ? '<span class="key-warn small" title="Něco tu není dokončené">!</span>' : ''}
      </button>`;
  }).join('');

  $('#device').innerHTML = `
    <div class="device-body" style="--c:${esc(p.color)}">
      <div class="led-strip" title="LED pásek (zatím jen náhled)"></div>
      <div class="oled" title="Náhled OLED displeje">
        <div class="oled-top"><span>${index + 1}/${config.profiles.length}</span><span>BT  --</span></div>
        <div class="oled-name">${esc(p.name)}</div>
        <div class="oled-line"></div>
        <div class="oled-grid">${oledGrid}</div>
      </div>
      <div class="controls">
        <div class="keys">${keys}</div>
        <div class="enc-col">
          <div class="knob ${ui.control?.startsWith('enc') ? 'selected' : ''}"></div>
          <div class="enc-zones">${zones}</div>
          <div class="enc-fixed">Podržení kolečka = další profil<br>2× zmáčknutí = předchozí profil</div>
        </div>
      </div>
    </div>`;
}

// Panel "Vlastnosti" pod modelem
function renderProps() {
  const box = $('#props');
  if (!ui.control) {
    box.innerHTML = `
      <div class="props-empty">
        <b>Jak na to:</b> přetáhni akci z knihovny vpravo na tlačítko.
        Když na tlačítko klikneš, uvidíš tady jeho nastavení.
      </div>`;
    return;
  }
  const p = currentProfile();
  const a = slotAction(p, ui.control);
  if (a.type === 'none') {
    box.innerHTML = `
      <div class="props-head">
        <span class="when-type empty">+</span>
        <div><b>${esc(controlName(ui.control))}</b><small>Prázdné. Přetáhni sem akci z knihovny vpravo, nebo na ni klikni.</small></div>
      </div>`;
    return;
  }
  const isButton = ui.control.startsWith('b');
  const late = isButton && ui.layer === 'short' &&
    p.buttons[Number(ui.control.slice(1))].double.type !== 'none';
  box.innerHTML = propsHtml(a, {
    where: controlName(ui.control),
    label: ui.layer === 'short' || ui.control === 'enc-press',
    late,
  });
}

// HTML vlastností jedné akce (používá se u tlačítek i u kroků makra)
function propsHtml(a, opts) {
  const recording = ui.recording === a;
  const rows = [];

  if (a.type === 'keys') {
    rows.push(`
      <div class="prop">
        <span class="prop-name">Zkratka</span>
        <div class="prop-val">
          ${a.keys.length ? kbdHtml(a.keys) : '<span class="combo-empty">zatím žádná</span>'}
          <button class="btn small ${recording ? 'recording' : ''}" data-prop="record">
            ${recording ? 'Zmáčkni zkratku… (Esc = zrušit)' : '⏺ Nahrát' + (a.keys.length ? ' jinou' : '')}
          </button>
        </div>
      </div>`);
  }
  if (a.type === 'media') {
    rows.push(`
      <div class="prop">
        <span class="prop-name">Klávesa</span>
        <select class="prop-select" data-prop="media">
          ${Object.entries(MEDIA_KEYS).map(([k, v]) => `<option value="${k}" ${k === a.media ? 'selected' : ''}>${v.icon}  ${v.name}</option>`).join('')}
        </select>
      </div>`);
  }
  if (a.type === 'launch') {
    const app = appById(a.app);
    rows.push(`
      <div class="prop">
        <span class="prop-name">Program</span>
        <select class="prop-select" data-prop="app">
          ${app ? '' : '<option value="" selected>vyber…</option>'}
          ${config.apps.map((x) => `<option value="${esc(x.id)}" ${x.id === a.app ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}
        </select>
      </div>`);
    if (app && !app.path) {
      rows.push(`<div class="prop-note">Na tomhle počítači chybí cesta k programu. Dokud nebude, SmartDeck ho otevře přes vyhledávání. <button class="lib-link" data-goto="compat">Doplnit →</button></div>`);
    }
  }
  if (a.type === 'macro') {
    rows.push(`
      <div class="prop">
        <span class="prop-name">Makro</span>
        <select class="prop-select" data-prop="macro">
          ${macroById(a.macro) ? '' : '<option value="" selected>vyber…</option>'}
          ${config.macros.map((m) => `<option value="${esc(m.id)}" ${m.id === a.macro ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}
        </select>
        <button class="lib-link" data-goto="macros" data-macro="${esc(a.macro)}">Upravit kroky →</button>
      </div>`);
  }
  if (a.type === 'profile') {
    rows.push(`
      <div class="prop">
        <span class="prop-name">Na profil</span>
        <select class="prop-select" data-prop="profile">
          ${profileById(a.profile) ? '' : '<option value="" selected>vyber…</option>'}
          ${config.profiles.map((p) => `<option value="${esc(p.id)}" ${p.id === a.profile ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
        </select>
      </div>`);
  }
  if (a.type === 'delay') {
    rows.push(`
      <div class="prop">
        <span class="prop-name">Délka</span>
        <select class="prop-select" data-prop="ms">
          ${[250, 500, 1000, 2000, 5000].map((ms) => `<option value="${ms}" ${ms === a.ms ? 'selected' : ''}>${fmtSec(ms)}</option>`).join('')}
        </select>
      </div>`);
  }
  if (opts.label) {
    rows.push(`
      <div class="prop">
        <span class="prop-name">Text na displeji ${info(`Krátký text u tlačítka na OLED displeji. Max ${LABEL_MAX} znaků, bez háčků a čárek.`)}</span>
        <input class="prop-input" data-prop="label" maxlength="${LABEL_MAX}" value="${esc(a.label || '')}" placeholder="(prázdné)" spellcheck="false">
      </div>`);
  }

  const problem = actionProblem(a);
  return `
    <div class="props-head">
      <span class="when-type">${ACTION_TYPES[a.type].icon}</span>
      <div><b>${esc(actionTitle(a))}</b><small>${esc(opts.where)}</small></div>
      ${a.type !== 'delay' ? '<button class="btn small" data-prop="test" title="Provede akci hned, jako bys zmáčkl tlačítko na SmartDecku">▶ Vyzkoušet</button>' : ''}
      <button class="btn small subtle danger" data-prop="remove">Odebrat</button>
    </div>
    <div class="props-rows">${rows.join('')}</div>
    ${problem ? `<div class="when-warn">⚠ ${esc(problem)}</div>` : ''}
    ${ACTION_TYPES[a.type].needsStudio ? '<div class="when-note">Funguje jen, když na počítači běží Studio.</div>' : ''}
    ${ACTION_TYPES[a.type].needsFirmware ? '<div class="when-note">Tohle zatím firmware neumí, přijde s verzí s Wi-Fi.</div>' : ''}
    ${opts.late ? '<div class="when-note">Tlačítko má i dvojité ťuknutí, takže ťuknutí se provede o chvilku později.</div>' : ''}`;
}

// Napojí panel vlastností. getAction() vrátí akci, onRemove() ji odebere, rerender() překreslí.
function bindProps(box, getAction, onRemove, rerender) {
  box.addEventListener('click', (e) => {
    const el = e.target.closest('[data-prop]');
    if (!el) return;
    const a = getAction();
    if (!a) return;
    if (el.dataset.prop === 'remove') { ui.recording = null; onRemove(); save(); return rerender(); }
    if (el.dataset.prop === 'test') return testAction(a);
    if (el.dataset.prop === 'record') {
      ui.recording = ui.recording === a ? null : a;
      ui.recordingDone = rerender;
      return rerender();
    }
  });
  box.addEventListener('change', (e) => {
    const f = e.target.dataset.prop;
    const a = getAction();
    if (!a || !f) return;
    if (f === 'media') { a.media = e.target.value; a.label = MEDIA_KEYS[a.media].short; }
    if (f === 'app') { a.app = e.target.value; a.label = shortLabel(appById(a.app).name); }
    if (f === 'macro') { a.macro = e.target.value; a.label = shortLabel(macroById(a.macro).name); }
    if (f === 'ms') a.ms = Number(e.target.value);
    if (f === 'profile') { a.profile = e.target.value; a.label = shortLabel(profileById(a.profile).name); }
    if (f === 'label') return;
    save();
    rerender();
  });
  box.addEventListener('input', (e) => {
    if (e.target.dataset.prop !== 'label') return;
    const a = getAction();
    const clean = shortLabel(e.target.value);
    if (clean !== e.target.value) e.target.value = clean;
    a.label = clean;
    save();
    renderDevice();
  });
}

// Přiřadí akci z knihovny na místo (tlačítko / kolečko)
function assignToControl(control, itemId) {
  const action = actionFromItem(itemId);
  if (!action) return;
  setSlotAction(currentProfile(), control, action);
  ui.control = control;
  ui.recording = action.type === 'keys' && !action.keys.length ? action : null; // vlastní zkratka -> rovnou nahrávat
  ui.recordingDone = () => { renderDevice(); renderProps(); };
  save();
  renderDevice();
  renderProps();
}

// ----- Makra -----

function renderMacros() {
  $('#macro-list').innerHTML = config.macros.map((m) => `
    <li class="list-item ${m.id === ui.macroId ? 'active' : ''}" data-id="${esc(m.id)}">
      <span class="list-name">${esc(m.name)}</span>
      <span class="list-meta">${m.steps.length}</span>
    </li>`).join('') || '<li class="hint small">Žádná makra</li>';

  const m = currentMacro();
  const editor = $('#macro-editor');
  if (!m) {
    editor.innerHTML = '<div class="empty">Vytvoř makro tlačítkem +</div>';
    return;
  }
  if (ui.stepIndex != null && ui.stepIndex >= m.steps.length) ui.stepIndex = null;

  // Kde se makro používá
  const usedIn = [];
  for (const p of config.profiles) {
    p.buttons.forEach((b, i) => LAYERS.forEach((l) => {
      if (b[l.id].type === 'macro' && b[l.id].macro === m.id) usedIn.push(`${p.name} / tlačítko ${i + 1}`);
    }));
    ENC_SLOTS.forEach((s) => {
      if (p.encoder[s.id].type === 'macro' && p.encoder[s.id].macro === m.id) usedIn.push(`${p.name} / kolečko`);
    });
  }

  const step = ui.stepIndex != null ? m.steps[ui.stepIndex] : null;
  editor.innerHTML = `
    <div class="macro-head">
      <input class="title-input" id="macro-name" value="${esc(m.name)}" spellcheck="false">
      <button class="btn subtle danger" id="btn-delete-macro">Smazat</button>
    </div>
    <div class="used-in">${usedIn.length ? 'Použito: ' + esc(usedIn.join(', ')) : 'Zatím není na žádném tlačítku.'}</div>
    ${m.steps.length ? `
      <ol class="steps" data-drop="steps">
        ${m.steps.map((s, i) => `
          <li class="step ${i === ui.stepIndex ? 'selected' : ''}" data-i="${i}">
            <div class="step-num">${i + 1}</div>
            <div class="step-main">
              <span class="when-type">${ACTION_TYPES[s.type].icon}</span>
              <div><b>${esc(actionTitle(s))}</b>${s.type === 'keys' && s.keys.length ? `<small>${kbdHtml(s.keys)}</small>` : ''}</div>
              ${actionProblem(s) ? '<span class="key-warn static" title="Něco tu není dokončené">!</span>' : ''}
            </div>
            <div class="step-tools">
              <button class="icon-btn" data-step="up" title="Posunout nahoru">↑</button>
              <button class="icon-btn" data-step="down" title="Posunout dolů">↓</button>
            </div>
          </li>`).join('')}
        <li class="drop-more" data-drop="steps">+ přetáhni sem další krok</li>
      </ol>` : `
      <div class="empty drop" data-drop="steps">
        Přetáhni sem první krok z knihovny vpravo →<br>
        <small>Kroky se provedou postupně shora dolů.</small>
      </div>`}
    <div class="card props inner" id="step-props">
      ${step ? propsHtml(step, { where: `Krok ${ui.stepIndex + 1}`, label: false })
        : m.steps.length ? '<div class="props-empty">Klikni na krok a uvidíš tady jeho nastavení.</div>' : ''}
    </div>
    <p class="hint small">Makro spouští Studio, takže musí na počítači běžet.</p>`;
}

function addStep(itemId) {
  const m = currentMacro();
  if (!m) return toast('Nejdřív vytvoř makro tlačítkem +');
  const action = actionFromItem(itemId);
  if (!action) return;
  m.steps.push(action);
  ui.stepIndex = m.steps.length - 1;
  ui.recording = action.type === 'keys' && !action.keys.length ? action : null;
  ui.recordingDone = renderMacros;
  save();
  renderMacros();
  renderLibrary();
}

// ----- Aplikace -----

function renderApps() {
  const box = $('#app-table');
  if (!config.apps.length) {
    box.innerHTML = '<div class="empty">Žádné aplikace. Přidej je tlačítkem +</div>';
    return;
  }
  const placeholder = config.settings.os === 'mac'
    ? '/Applications/Discord.app'
    : 'C:\\Users\\…\\Desktop\\Discord.lnk';
  box.innerHTML = `
    <table class="table">
      <thead><tr>
        <th class="col-name">Název</th>
        <th class="col-id">ID pro SmartDeck</th>
        <th>Cesta na tomto počítači</th>
        <th class="col-del"></th>
      </tr></thead>
      <tbody>
        ${config.apps.map((a, i) => `
          <tr data-i="${i}">
            <td><input data-f="name" value="${esc(a.name)}" spellcheck="false"></td>
            <td class="id">${esc(a.id)}</td>
            <td><input data-f="path" class="${a.path ? '' : 'path-missing'}" value="${esc(a.path)}" placeholder="${esc(placeholder)}" spellcheck="false"></td>
            <td><button class="icon-btn danger" data-f="del" title="Odebrat">✕</button></td>
          </tr>`).join('')}
      </tbody>
    </table>`;
}

// ---------- 6. Ovládání ----------

function selectProfile(id) {
  ui.profileId = id;
  ui.libShowAll = false;
  renderLibrary();
  renderProfiles();
}

function init() {
  // Menu
  document.querySelectorAll('.nav-item').forEach((el) => el.addEventListener('click', () => {
    ui.view = el.dataset.view;
    ui.recording = null;
    if (ui.view === 'mapping') { renderProfiles(); renderMacros(); }
    renderNav();
  }));

  // Rozbalovací menu: klik na tlačítko otevře, klik kamkoliv jinam zavře
  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-menu]');
    document.querySelectorAll('.menu.open').forEach((m) => {
      if (!trigger || m !== trigger.parentElement) m.classList.remove('open');
    });
    if (trigger) trigger.parentElement.classList.toggle('open');
  });

  // Malá karta stavu vlevo dole -> otevře Připojení
  $('#status-card').addEventListener('click', () => {
    ui.view = 'connection';
    renderNav();
  });

  // Podzáložky Mapování (Profily / Makra)
  $('#map-tabs').addEventListener('click', (e) => {
    const seg = e.target.closest('[data-tab]');
    if (!seg) return;
    ui.mapTab = seg.dataset.tab;
    ui.recording = null;
    renderProfiles(); // ať jsou vykřičníky aktuální (např. po přidání kroků makra)
    renderMacros();
    renderNav();
  });

  // Seznam profilů
  $('#profile-list').addEventListener('click', (e) => {
    const li = e.target.closest('.list-item');
    if (li) selectProfile(li.dataset.id);
  });

  // Nový profil: prázdný, nebo kopie aktuálního
  const addProfile = (copy) => {
    const src = currentProfile();
    const p = copy
      ? { ...JSON.parse(JSON.stringify(src)), id: uid('p'), name: shortLabel(src.name).slice(0, 7) + '2' }
      : {
          id: uid('p'),
          name: 'NOVY',
          focus: 'all',
          buttons: Array.from({ length: BUTTON_COUNT }, () => btn(A.none())),
          encoder: volumeEncoder(A.media('Mute PC', 'MUTE')),
        };
    config.profiles.push(p);
    save();
    ui.control = null;
    ui.layer = 'short';
    selectProfile(p.id);
    toast(copy ? 'Profil zkopírován. Přejmenuj ho nahoře.' : 'Nový profil je prázdný: přetáhni na tlačítka akce z knihovny vpravo →');
    $('#profile-name').focus();
    $('#profile-name').select();
  };
  $('#btn-add-empty').addEventListener('click', () => addProfile(false));
  $('#btn-add-copy').addEventListener('click', () => addProfile(true));

  // Přejmenování profilu
  $('#profile-name').addEventListener('input', (e) => {
    const clean = stripDiacritics(e.target.value).slice(0, PROFILE_NAME_MAX);
    if (clean !== e.target.value) e.target.value = clean;
    currentProfile().name = clean;
    save();
    renderProfileList();
    renderDevice();
    renderLibrary();
  });
  $('#profile-name').addEventListener('blur', (e) => {
    if (!e.target.value.trim()) {
      currentProfile().name = 'PROFIL';
      save();
      renderProfiles();
    }
  });

  // Zaměření profilu -> co knihovna doporučí
  $('#profile-focus').addEventListener('change', (e) => {
    currentProfile().focus = e.target.value;
    ui.libShowAll = false;
    save();
    renderLibrary();
  });

  // Barva profilu
  $('#color-pop').addEventListener('click', (e) => {
    const sw = e.target.closest('[data-color]');
    if (!sw) return;
    currentProfile().color = sw.dataset.color;
    save();
    renderProfiles();
    renderLibrary();
  });

  // Posun profilu nahoru/dolů
  const moveProfile = (dir) => {
    const i = config.profiles.indexOf(currentProfile());
    const j = i + dir;
    if (j < 0 || j >= config.profiles.length) return;
    [config.profiles[i], config.profiles[j]] = [config.profiles[j], config.profiles[i]];
    save();
    renderProfiles();
  };
  $('#btn-profile-up').addEventListener('click', () => moveProfile(-1));
  $('#btn-profile-down').addEventListener('click', () => moveProfile(1));

  $('#btn-delete-profile').addEventListener('click', () => {
    if (config.profiles.length <= 1) return toast('Aspoň jeden profil musí zůstat.');
    const p = currentProfile();
    ask(`Opravdu smazat profil ${p.name}?`, 'Smazat', () => {
      const i = config.profiles.indexOf(p);
      config.profiles.splice(i, 1);
      forEachAction((a) => { if (a.type === 'profile' && a.profile === p.id) setActionType(a, 'none'); });
      save();
      ui.control = null;
      selectProfile(config.profiles[Math.max(0, i - 1)].id);
      toast(`Profil ${p.name} smazán.`);
    });
  });

  // Vrstvy: Ťuknutí / Podržení / Dvojité ťuknutí
  $('#layer-bar').addEventListener('click', (e) => {
    const b = e.target.closest('[data-layer]');
    if (!b) return;
    ui.layer = b.dataset.layer;
    ui.recording = null;
    renderLayerBar();
    renderDevice();
    renderProps();
  });

  // Klik na tlačítko / místo u kolečka = vybrat
  $('#device').addEventListener('click', (e) => {
    const el = e.target.closest('[data-control]');
    if (!el) return;
    ui.control = el.dataset.control;
    ui.recording = null;
    renderDevice();
    renderProps();
  });

  // Vlastnosti vybraného tlačítka
  bindProps($('#props'),
    () => (ui.control ? slotAction(currentProfile(), ui.control) : null),
    () => setSlotAction(currentProfile(), ui.control, A.none()),
    () => { renderDevice(); renderProps(); });

  // ----- Knihovna akcí -----
  $('#lib-search').addEventListener('input', renderLibrary);

  $('#lib-list').addEventListener('click', (e) => {
    const toggle = e.target.closest('[data-lib]');
    if (toggle) {
      ui.libShowAll = toggle.dataset.lib === 'all';
      return renderLibrary();
    }
    const head = e.target.closest('[data-cat]');
    if (head) {
      ui.libClosed[head.dataset.cat] = !ui.libClosed[head.dataset.cat];
      return renderLibrary();
    }
    const item = e.target.closest('[data-item]');
    if (!item) return;
    // Klik = přiřadit vybranému tlačítku / přidat krok do makra
    if (ui.mapTab === 'macros') return addStep(item.dataset.item);
    if (!ui.control) return toast('Nejdřív klikni na tlačítko, kam to má jít. Nebo akci přetáhni myší.');
    assignToControl(ui.control, item.dataset.item);
  });

  // Odkazy "+ Přidat program", "Upravit makra →", "Upravit kroky →"
  document.addEventListener('click', (e) => {
    const link = e.target.closest('[data-goto]');
    if (!link) return;
    ui.recording = null;
    if (link.dataset.goto === 'compat') ui.view = 'compat';
    if (link.dataset.goto === 'macros') {
      ui.view = 'mapping';
      ui.mapTab = 'macros';
      if (link.dataset.macro && macroById(link.dataset.macro)) ui.macroId = link.dataset.macro;
      ui.stepIndex = null;
      renderMacros();
    }
    renderNav();
  });

  // ----- Přetahování (drag & drop) -----
  // Co se táhne: "lib:<položka knihovny>" nebo "key:b0" (prohození tlačítek)
  let dragging = null;
  document.addEventListener('dragstart', (e) => {
    const item = e.target.closest?.('[data-item]');
    const key = e.target.closest?.('.key[draggable="true"]');
    if (item) dragging = 'lib:' + item.dataset.item;
    else if (key) dragging = 'key:' + key.dataset.control;
    else return;
    e.dataTransfer.setData('text/plain', dragging);
    e.dataTransfer.effectAllowed = 'copyMove';
    document.body.classList.add(dragging.startsWith('key:') ? 'dragging-key' : 'dragging');
  });
  document.addEventListener('dragend', () => {
    dragging = null;
    document.body.classList.remove('dragging', 'dragging-key');
    document.querySelectorAll('.drop-over').forEach((el) => el.classList.remove('drop-over'));
  });
  const dropTarget = (e) => {
    const t = e.target.closest?.('[data-drop]');
    if (!t || !dragging) return null;
    if (dragging.startsWith('key:') && !t.dataset.drop.startsWith('b')) return null; // tlačítko jen na tlačítko
    if (t.dataset.drop === 'steps' && !dragging.startsWith('lib:')) return null;
    return t;
  };
  document.addEventListener('dragover', (e) => {
    const t = dropTarget(e);
    if (!t) return;
    e.preventDefault();
    document.querySelectorAll('.drop-over').forEach((el) => el !== t && el.classList.remove('drop-over'));
    t.classList.add('drop-over');
  });
  document.addEventListener('drop', (e) => {
    const t = dropTarget(e);
    if (!t) return;
    e.preventDefault();
    const what = e.dataTransfer.getData('text/plain') || dragging;
    const where = t.dataset.drop;
    document.body.classList.remove('dragging', 'dragging-key');
    t.classList.remove('drop-over');
    dragging = null;

    if (where === 'steps') return addStep(what.slice(4));
    if (what.startsWith('lib:')) return assignToControl(where, what.slice(4));
    if (what.startsWith('key:')) {
      // Prohození dvou tlačítek v aktuální vrstvě
      const p = currentProfile();
      const from = what.slice(4);
      if (from === where) return;
      const a = slotAction(p, from);
      setSlotAction(p, from, slotAction(p, where));
      setSlotAction(p, where, a);
      ui.control = where;
      save();
      renderDevice();
      renderProps();
      toast('Tlačítka prohozena.');
    }
  });

  // ----- Makra -----
  $('#macro-list').addEventListener('click', (e) => {
    const li = e.target.closest('.list-item');
    if (!li) return;
    ui.macroId = li.dataset.id;
    ui.stepIndex = null;
    ui.recording = null;
    renderMacros();
  });

  $('#btn-add-macro').addEventListener('click', () => {
    const m = { id: uid('m'), name: 'Nové makro', steps: [] };
    config.macros.push(m);
    ui.macroId = m.id;
    ui.stepIndex = null;
    save();
    renderMacros();
    renderLibrary();
    $('#macro-name').focus();
    $('#macro-name').select();
  });

  $('#macro-editor').addEventListener('input', (e) => {
    if (e.target.id !== 'macro-name') return;
    currentMacro().name = e.target.value;
    save();
    // jen seznam, ať se nepřekreslí políčko, do kterého se píše
    const li = document.querySelector(`#macro-list .list-item[data-id="${CSS.escape(ui.macroId)}"] .list-name`);
    if (li) li.textContent = e.target.value;
  });
  $('#macro-editor').addEventListener('change', (e) => {
    if (e.target.id === 'macro-name') renderLibrary();
  });

  $('#macro-editor').addEventListener('click', (e) => {
    const m = currentMacro();
    if (!m) return;

    if (e.target.id === 'btn-delete-macro') {
      return ask(`Opravdu smazat makro ${m.name}?`, 'Smazat', () => {
        // Tlačítka, která makro používala, nastavíme na "Nic"
        forEachAction((a) => { if (a.type === 'macro' && a.macro === m.id) setActionType(a, 'none'); });
        config.macros = config.macros.filter((x) => x !== m);
        ui.macroId = config.macros[0]?.id;
        ui.stepIndex = null;
        save();
        renderMacros();
        renderProfiles();
        renderLibrary();
        toast('Makro smazáno.');
      });
    }

    const li = e.target.closest('.step');
    if (!li || e.target.closest('[data-prop]')) return;
    const i = Number(li.dataset.i);
    const tool = e.target.closest('[data-step]');
    if (tool) {
      const j = tool.dataset.step === 'up' ? i - 1 : i + 1;
      if (j < 0 || j >= m.steps.length) return;
      [m.steps[i], m.steps[j]] = [m.steps[j], m.steps[i]];
      ui.stepIndex = j;
      save();
    } else {
      ui.stepIndex = i; // klik na krok = vybrat
    }
    ui.recording = null;
    renderMacros();
  });

  // Vlastnosti vybraného kroku
  bindProps($('#macro-editor'),
    () => (ui.stepIndex != null ? currentMacro()?.steps[ui.stepIndex] : null),
    () => { currentMacro().steps.splice(ui.stepIndex, 1); ui.stepIndex = null; },
    () => { renderMacros(); renderLibrary(); renderProfiles(); });

  // ----- Aplikace -----
  $('#btn-add-app').addEventListener('click', () => {
    let id = 'nova-aplikace', n = 2;
    while (appById(id)) id = 'nova-aplikace-' + n++;
    config.apps.push({ id, name: 'Nová aplikace', path: '' });
    save();
    renderApps();
    const inputs = document.querySelectorAll('#app-table input[data-f="name"]');
    inputs[inputs.length - 1]?.select();
  });

  $('#app-table').addEventListener('input', (e) => {
    const tr = e.target.closest('tr');
    if (!tr) return;
    const app = config.apps[Number(tr.dataset.i)];
    if (e.target.dataset.f === 'path') {
      app.path = e.target.value.trim();
      e.target.classList.toggle('path-missing', !app.path);
    }
    if (e.target.dataset.f === 'name') app.name = e.target.value;
    save();
  });

  // Po dopsání názvu se podle něj přegeneruje ID (a opraví se odkazy v profilech)
  $('#app-table').addEventListener('change', (e) => {
    if (e.target.dataset.f !== 'name') return;
    const app = config.apps[Number(e.target.closest('tr').dataset.i)];
    app.name = e.target.value.trim() || 'Aplikace';
    let id = slugify(app.name), base = id, n = 2;
    while (config.apps.some((x) => x !== app && x.id === id)) id = base + '-' + n++;
    if (id !== app.id) {
      forEachAction((a) => { if (a.type === 'launch' && a.app === app.id) a.app = id; });
      app.id = id;
    }
    save();
    renderApps();
    renderProfiles();
  });

  $('#app-table').addEventListener('click', (e) => {
    if (e.target.dataset.f !== 'del') return;
    const app = config.apps[Number(e.target.closest('tr').dataset.i)];
    let used = 0;
    forEachAction((a) => { if (a.type === 'launch' && a.app === app.id) used++; });
    const msg = used
      ? `Aplikaci ${app.name} používá ${used} tlačítek/kroků. Ty se nastaví na "Nic". Pokračovat?`
      : `Odebrat aplikaci ${app.name}?`;
    ask(msg, 'Odebrat', () => {
      forEachAction((a) => { if (a.type === 'launch' && a.app === app.id) setActionType(a, 'none'); });
      config.apps = config.apps.filter((x) => x !== app);
      // smazat i prázdné kroky maker, které po aplikaci zůstaly
      config.macros.forEach((m) => { m.steps = m.steps.filter((s) => s.type !== 'none'); });
      save();
      renderAll();
    });
  });

  // ----- Připojení -----
  $('#connection').addEventListener('input', (e) => {
    if (e.target.id === 'pin-input') e.target.value = e.target.value.replace(/\D/g, '');
    if (e.target.id !== 'set-address') return;
    config.settings.address = e.target.value.trim();
    save();
    renderStatus();
  });
  // Po dopsání adresy se připoj znovu
  $('#connection').addEventListener('change', (e) => {
    if (e.target.id === 'set-address') linkConnect();
  });
  $('#connection').addEventListener('submit', (e) => {
    if (e.target.id !== 'pin-form') return;
    e.preventDefault();
    const pin = $('#pin-input').value.trim();
    if (pin.length !== 4) return toast('PIN má 4 číslice.');
    linkSend({ type: 'pair', pin });
  });
  $('#connection').addEventListener('click', (e) => {
    if (e.target.id === 'btn-connect') linkConnect();
    if (e.target.id === 'btn-forget-wifi') {
      ask('SmartDeck zapomene Wi-Fi a restartuje se. Pak ho nastavíš přes síť SmartDeck-Setup. Pokračovat?', 'Zapomenout', () => {
        linkSend({ type: 'forget_wifi' });
      });
    }
  });

  // ----- Kompatibilita -----
  $('#compat-system').addEventListener('click', (e) => {
    const osBtn = e.target.closest('[data-os]');
    const layoutBtn = e.target.closest('[data-layout]');
    if (osBtn) config.settings.os = osBtn.dataset.os;
    if (layoutBtn) config.settings.layout = layoutBtn.dataset.layout;
    if (!osBtn && !layoutBtn) return;
    save();
    renderAll(); // názvy kláves (Win/Cmd) se mění i v Mapování
    // SmartDeck to potřebuje vědět hned (Ctrl/Cmd, Y/Z, hledání programů),
    // jinak by posílal zkratky pro jiný systém. Posílá se celá konfigurace.
    if (link.state === 'online') sendToDevice();
    else toast('Uloženo. Do SmartDecku se to dostane, až ho připojíš a dáš Odeslat.');
  });

  // ----- Obnovení výchozích profilů -----
  $('#btn-reset').addEventListener('click', () => {
    ask('Přepsat profily, makra i aplikace výchozími hodnotami z firmwaru? Tvoje změny se ztratí (pokud nemáš zálohu v souboru).', 'Přepsat', () => {
      const settings = config.settings; // nastavení počítače necháme
      config = defaultConfig();
      config.settings = settings;
      ui.profileId = config.profiles[0].id;
      ui.macroId = config.macros[0].id;
      ui.control = null;
      save();
      renderAll();
      toast('Obnoveno.');
    });
  });

  // ----- Horní lišta -----
  $('#btn-send').addEventListener('click', sendToDevice);

  $('#btn-export').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'smartdeck-config.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    toast('Záloha uložena do Stažených souborů jako smartdeck-config.json');
  });

  $('#btn-import').addEventListener('click', () => $('#file-import').click());
  $('#file-import').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!isValidConfig(data)) throw new Error('špatný formát');
      config = upgradeConfig(data);
      ui.profileId = config.profiles[0].id;
      ui.macroId = config.macros[0]?.id;
      ui.control = null;
      save();
      renderAll();
      toast('Konfigurace načtena.');
    } catch (err) {
      toast('Soubor se nepodařilo načíst: ' + err.message);
    }
  });

  // ----- Nahrávání zkratky z klávesnice -----
  document.addEventListener('keydown', (e) => {
    if (!ui.recording) return;
    e.preventDefault();
    const noMods = !e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey;
    if (e.key === 'Escape' && noMods) {
      ui.recording = null;
      return ui.recordingDone?.();
    }
    const main = mainKeyFromEvent(e);
    if (!main) return; // zatím jen modifikátor, čekáme na zbytek

    const keys = [];
    if (e.ctrlKey) keys.push('CTRL');
    if (e.shiftKey) keys.push('SHIFT');
    if (e.altKey) keys.push('ALT');
    if (e.metaKey) keys.push('GUI');
    keys.push(main);
    if (keys.length > MAX_KEYS) {
      toast(`Zkratka může mít nejvýš ${MAX_KEYS} klávesy.`);
      return;
    }
    ui.recording.keys = keys;
    if (!ui.recording.label) {
      const label = keys.map(keyName).join('+');
      ui.recording.label = label.length <= LABEL_MAX ? label : 'Zkratka';
    }
    ui.recording = null;
    save();
    ui.recordingDone?.();
  });

  renderAll();
  linkConnect();
}

// Převede stisk klávesy v prohlížeči na název klávesy pro SmartDeck
function mainKeyFromEvent(e) {
  if (['Control', 'Shift', 'Alt', 'Meta', 'OS', 'AltGraph'].includes(e.key)) return null;
  if (/^F([1-9]|1[0-2])$/.test(e.key)) return e.key;
  const special = {
    Enter: 'ENTER', Tab: 'TAB', Escape: 'ESC', Backspace: 'BACKSPACE', Delete: 'DELETE',
    ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT',
    Home: 'HOME', End: 'END', PageUp: 'PAGE_UP', PageDown: 'PAGE_DOWN', ' ': 'SPACE',
  };
  if (special[e.key]) return special[e.key];
  if (/^[a-z0-9]$/i.test(e.key)) return e.key.toLowerCase();
  // Se Shiftem/Altem dá e.key jiný znak -> vezmeme fyzickou klávesu
  if (e.code.startsWith('Key')) return e.code.slice(3).toLowerCase();
  if (e.code.startsWith('Digit')) return e.code.slice(5);
  return null;
}

init();
