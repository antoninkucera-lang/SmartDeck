'use strict';
/* =============================================================
   NovaQ Studio – logika (data, ukládání, spojení s NovaQ)

   Studio má dva skripty:
     app.js – tenhle: data, ukládání, spojení s NovaQ, odeslání,
              Vyzkoušet, makra, programy, obrazovky Připojení
              a Počítač
     ui.js  – vykreslení hlavní obrazovky (profily, model NovaQ,
              nastavení tlačítka, výběr akce, makra) a ovládání

   Části tohohle souboru:
     1. Konstanty
     2. Výchozí data (profily převzaté z firmwaru, src/profiles.cpp)
     3. Stav aplikace a ukládání (localStorage = paměť prohlížeče)
     4. Pomocné funkce
     5. Spojení s NovaQ a obrazovky Připojení / Počítač

   Celá konfigurace je jeden objekt `config`. Do NovaQ se posílá
   jako JSON (buildDeviceConfig).
   ============================================================= */

// ---------- 1. Konstanty ----------

// Verze: při každé změně zvýšit. FIRMWARE = verze firmwaru, ke které
// tohle Studio patří (FW_VERSION v include/config.h).
const STUDIO_VERSION = '0.5.4';
const FIRMWARE_VERSION = '0.4.1';
// Klíče v localStorage mají starý název projektu (SmartDeck) schválně:
// při přejmenování by Studio ztratilo uložené profily, makra a spárování.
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
// Tlumené barvy, ať ladí s tmavým vzhledem (0.5.4)
const PROFILE_COLORS = [
  ['#7f86c8', 'Fialová'], ['#6aa984', 'Zelená'], ['#6b95cf', 'Modrá'], ['#c9a06a', 'Oranžová'],
  ['#c27f97', 'Růžová'], ['#c47570', 'Červená'], ['#79b0bf', 'Tyrkysová'], ['#a1a1a8', 'Šedá'],
];
// Staré syté barvy (do 0.5.3) -> nové tlumené
const OLD_PROFILE_COLORS = {
  '#5865f2': '#7f86c8', '#1db954': '#6aa984', '#0a84ff': '#6b95cf', '#ff9f0a': '#c9a06a',
  '#ff375f': '#c27f97', '#ff453a': '#c47570', '#64d2ff': '#79b0bf', '#f5f5f7': '#a1a1a8',
};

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
  // VS Code: stejné zkratky na Windows i Macu (Ctrl se na Macu pošle jako Cmd)
  { group: 'VS Code', items: [
    ['Příkazová paleta', 'Prikazy', ['CTRL', 'SHIFT', 'p']],
    ['Rychle otevřít soubor', 'Soubor', ['CTRL', 'p']],
    ['Hledat ve všech souborech', 'Hledat', ['CTRL', 'SHIFT', 'f']],
    ['Průzkumník souborů', 'Soubory', ['CTRL', 'SHIFT', 'e']],
    ['Rozšíření', 'Rozsireni', ['CTRL', 'SHIFT', 'x']],
    ['Boční panel', 'Panel', ['CTRL', 'b']],
    ['Spodní panel (terminál)', 'Terminal', ['CTRL', 'j']],
    ['Formátovat dokument', 'Format', ['SHIFT', 'ALT', 'f']],
    ['Přejmenovat', 'Prejmenuj', ['F2']],
    ['Přejít na definici', 'Definice', ['F12']],
  ] },
  // Claude Code (docs: code.claude.com/docs/en/vs-code a /interactive-mode)
  { group: 'Claude', items: [
    ['Vložit odkaz na soubor (VS Code)', '@soubor', ['ALT', 'k']],
    ['Přepnout režim (Claude Code)', 'Rezim', ['SHIFT', 'TAB']],
    ['Zastavit Clauda', 'Stop', ['ESC']],
    ['Odeslat zprávu', 'Odeslat', ['ENTER']],
  ] },
  { group: 'Claude · Windows', os: 'windows', items: [
    ['Přepnout do Claude Code (VS Code)', 'Claude', ['ALT', 'y']],
    ['Claude Code přes celé okno (VS Code)', 'Fokus', ['CTRL', 'ALT', 'f']],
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
  vscode: { name: 'VS Code', items: [
    'preset:CTRL+SHIFT+p', 'preset:CTRL+p', 'preset:CTRL+SHIFT+f', 'preset:CTRL+b', 'preset:CTRL+j',
    'preset:SHIFT+ALT+f', 'preset:F2', 'preset:F12', 'preset:CTRL+s', 'preset:ALT+k', 'app:vscode', 'custom'] },
  claude: { name: 'Claude', items: [
    'preset:SHIFT+TAB', 'preset:ESC', 'preset:ENTER', 'preset:ALT+k', 'preset:ALT+y', 'preset:CTRL+ALT+f',
    'preset:CTRL+c', 'preset:CTRL+v', 'app:claude', 'app:vscode', 'custom'] },
  all: { name: 'Vše', items: null },
};

// Programy, které přibyly později (doplní se i do už uložených dat)
const EXTRA_APPS = [
  { id: 'claude', name: 'Claude', macPath: '/Applications/Claude.app' },
  { id: 'vscode', name: 'VS Code', macPath: '/Applications/Visual Studio Code.app' },
];

const MODIFIERS = ['CTRL', 'SHIFT', 'ALT', 'GUI'];
const SPECIAL_KEYS = {
  ENTER: 'Enter', TAB: 'Tab', ESC: 'Esc', SPACE: 'Mezerník', BACKSPACE: 'Backspace',
  DELETE: 'Delete', UP: '↑', DOWN: '↓', LEFT: '←', RIGHT: '→',
  HOME: 'Home', END: 'End', PAGE_UP: 'Page Up', PAGE_DOWN: 'Page Down',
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
    settings: { address: 'novaq.local', os: 'windows', layout: 'cz' },
    apps: [
      { id: 'discord', name: 'Discord', path: '' },
      { id: 'spotify', name: 'Spotify', path: '' },
      { id: 'chrome',  name: 'Chrome',  path: '' },
      ...EXTRA_APPS.map((x) => ({ id: x.id, name: x.name, path: '' })),
    ],
    profiles: [
      {
        id: 'discord', name: 'DISCORD', focus: 'discord', color: '#7f86c8',
        buttons: [
          btn(A.launch('Discord', 'discord')),
          btn(A.keys('Mikrofon', 'CTRL', 'SHIFT', 'm')),
          btn(A.keys('Deafen', 'CTRL', 'SHIFT', 'd')),
          btn(A.media('Mute PC', 'MUTE')),
        ],
        encoder: volumeEncoder(A.media('Mute PC', 'MUTE')),
      },
      {
        id: 'spotify', name: 'SPOTIFY', focus: 'music', color: '#6aa984',
        buttons: [
          btn(A.launch('Spotify', 'spotify')),
          btn(A.media('Play/Pauza', 'PLAY_PAUSE')),
          btn(A.media('Dalsi', 'NEXT')),
          btn(A.media('Predchozi', 'PREV')),
        ],
        encoder: volumeEncoder(A.media('Play/Pauza', 'PLAY_PAUSE')),
      },
      {
        id: 'browser', name: 'BROWSER', focus: 'browser', color: '#6b95cf',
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
  view: 'mapping',    // mapping | macros | compat | connection
  mapTab: 'profiles', // pro výběr akce: profiles (akce tlačítka) | macros (krok makra)
  profileId: config.profiles[0]?.id,
  control: 'b0',      // b0–b3 = tlačítko, enc = kolečko
  macroId: config.macros[0]?.id,
  recording: null,    // akce, do které se právě nahrává zkratka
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
  // 0.5.3: přibyly programy Claude a VS Code. Doplní se, jen když chybí
  // (na Macu s obvyklou cestou, na Windows se cesta doplní v části Počítač).
  for (const x of EXTRA_APPS) {
    if (c.apps.some((a) => a.id === x.id)) continue;
    c.apps.push({ id: x.id, name: x.name, path: c.settings.os === 'mac' ? x.macPath : '' });
  }
  // 0.4.0: projekt se přejmenoval ze SmartDeck na NovaQ -> nová adresa
  if (c.settings.address === 'smartdeck.local') c.settings.address = 'novaq.local';
  const guess = { discord: 'discord', spotify: 'music', browser: 'browser' };
  c.profiles.forEach((p, i) => {
    if (!PROFILE_FOCUS[p.focus]) p.focus = guess[p.id] || 'all';
    if (!p.color) p.color = PROFILE_COLORS[i % PROFILE_COLORS.length][0];
    p.color = OLD_PROFILE_COLORS[p.color.toLowerCase()] || p.color; // 0.5.4: tlumené barvy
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

// ---------- 5. Spojení a obrazovky Připojení / Počítač ----------

// ----- Spojení s NovaQ (Wi-Fi, WebSocket) -----
// NovaQ běží jako server na adrese novaq.local, port 81.
// Studio se připojí, přihlásí se uloženým klíčem (token), nebo
// se poprvé spáruje PINem z displeje NovaQ.

const DEVICE_PORT = 81;
const TOKEN_KEY = 'smartdeck-token'; // klíč pro tenhle počítač (není v záloze)
const SENT_KEY = 'smartdeck-sent-config'; // co naposledy dostal NovaQ (pro tečku u Odeslat)
const isApp = () => !!window.__TAURI__; // běží Studio jako aplikace (Tauri)?

const link = {
  ws: null,
  state: 'off',   // off | connecting | pin | online | offline
  status: null,   // poslední stav od NovaQ (verze, Bluetooth, profil…)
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
      toast('Spáruj Studio: opiš PIN z displeje NovaQ (Připojení).');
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
      toast(msg.warning ? 'Odesláno, ale: ' + msg.warning : 'Odesláno do NovaQ ✓');
      break;
    case 'config_error':
      toast('NovaQ konfiguraci odmítl: ' + msg.error);
      break;
    case 'launch':
      launchApp(msg.app, msg.name);
      break;
    case 'macro':
      runMacro(msg.id);
      break;
    case 'error':
      toast('NovaQ: ' + msg.error);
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

// Celá konfigurace pro NovaQ: jen to, co ESP potřebuje (bez cest k programům)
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
      ? 'Nejdřív Studio spáruj: zadej PIN z displeje NovaQ.'
      : 'NovaQ není připojený. Podívej se do Připojení.');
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
  btn.textContent = dirty ? 'Odeslat změny' : 'Odeslat do NovaQ';
  btn.title = dirty
    ? 'Máš změny, které NovaQ ještě nemá.'
    : 'NovaQ má stejnou konfiguraci jako Studio (podle posledního odeslání z tohoto počítače).';
}

// ----- Vyzkoušet akci -----
// Provede akci hned, jako by se zmáčklo tlačítko na NovaQ.
function testAction(a) {
  if (link.state !== 'online') {
    return toast(link.state === 'pin'
      ? 'Nejdřív Studio spáruj: zadej PIN z displeje NovaQ (Připojení).'
      : 'Vyzkoušet jde jen s připojeným NovaQ. Podívej se do Připojení.');
  }
  switch (a.type) {
    case 'launch': {
      const app = appById(a.app);
      if (!app) return toast('Nejdřív vyber program.');
      return launchApp(app.id, app.name); // stejně jako při stisku na NovaQ
    }
    case 'macro':
      if (!macroById(a.macro)) return toast('Nejdřív vyber makro.');
      if (link.macroRunning) return toast('Jiné makro ještě běží.');
      toast('Spouštím makro ' + macroById(a.macro).name);
      return runMacro(a.macro);
    case 'profile': {
      const i = config.profiles.findIndex((p) => p.id === a.profile);
      if (i < 0) return toast('Nejdřív vyber profil.');
      // Index profilu musí sedět s tím, co má NovaQ
      if (hasUnsentChanges()) return toast('Nejdřív odešli změny do NovaQ, ať má stejné profily jako Studio.');
      linkSend({ type: 'profile', index: i });
      return toast('NovaQ přepíná na ' + config.profiles[i].name);
    }
    default: {
      const d = deviceAction(a);
      if (!d) return toast('Akce ještě není hotová (třeba zkratka bez klávesy).');
      linkSend({ type: 'press', action: d });
      toast('Posláno: NovaQ to teď zmáčkne přes Bluetooth.');
    }
  }
}

// Otevře program. V aplikaci přímo podle cesty, jinak (nebo bez cesty)
// ho NovaQ otevře přes hledání systému.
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
    ? `${name}: v prohlížeči nejde otevřít přímo, NovaQ ho otevře přes hledání.`
    : `${name}: chybí cesta (Kompatibilita), NovaQ ho otevře přes hledání.`);
  linkSend({ type: 'search_launch', name });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Provede makro krok po kroku. Zkratky a hudbu zmáčkne NovaQ.
async function runMacro(id) {
  const m = macroById(id);
  if (!m) return toast('Makro na NovaQ už ve Studiu neexistuje. Odešli konfiguraci znovu.');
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
    text: `NovaQ má starší firmware (${fw}). Nahraj do něj verzi ${FIRMWARE_VERSION} (Pull → Upload).` };
  if (c > 0) return { short: 'novější než Studio, aktualizuj Studio',
    text: `NovaQ má novější firmware (${fw}) než Studio čeká (${FIRMWARE_VERSION}). Aktualizuj Studio.` };
  return null;
}

const LINK_TEXT = {
  off: 'Nepřipojeno', connecting: 'Hledám NovaQ…', pin: 'Čeká na PIN',
  online: 'Připojeno', offline: 'Nepřipojeno',
};
const linkDot = () => ({ online: 'ok', pin: 'warn', connecting: 'warn' }[link.state] || '');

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
          <div class="hero-title">NovaQ</div>
          <div class="status-row muted"><span class="dot ${linkDot()}"></span>${LINK_TEXT[link.state]}</div>
        </div>
      </div>
      <button class="btn" id="btn-connect">${online ? 'Připojit znovu' : 'Zkusit připojit'}</button>
    </div>

    ${link.state === 'pin' ? `
    <div class="card pin-card">
      <div class="card-head"><span>Spárování</span></div>
      <p class="hint">Na displeji NovaQ je 4místný PIN (bez displeje ho najdeš v Serial Monitoru). Opiš ho sem. Studio si pak spárování pamatuje.</p>
      <form class="pin-form" id="pin-form">
        <input id="pin-input" inputmode="numeric" maxlength="4" placeholder="0000" autocomplete="off">
        <button class="btn primary">Spárovat</button>
      </form>
    </div>` : ''}

    ${online ? `
    <div class="card">
      <div class="card-head"><span>NovaQ</span></div>
      <div class="kv">
        ${row('Bluetooth', 'Zkratky a hudba. Funguje i bez Studia.',
          `<span class="dot ${s.ble ? 'ok' : ''}"></span>${s.ble ? 'Připojeno k počítači' : 'Nepřipojeno'}`)}
        ${row('Wi-Fi', 'Spojení se Studiem.', `${esc(s.ssid)} · signál ${signal(s.rssi)}`)}
        ${row('Profil', 'Který profil je na NovaQ zrovna zapnutý.',
          `${esc(s.profileName)} (${s.profile + 1}/${s.profiles})`)}
        ${row('Profily v zařízení', 'Odkud jsou profily, které NovaQ používá.',
          s.fromStudio ? 'Odeslané ze Studia' : 'Výchozí z firmwaru')}
        ${row('Firmware', 'Verze programu v ESP32.', fwCheck(s.fw)
          ? `<span class="dot warn"></span>${esc(s.fw)} · ${fwCheck(s.fw).short}` : `${esc(s.fw)} ✓`)}
        ${row('IP adresa', 'Kdyby nefungovalo novaq.local.', esc(s.ip))}
      </div>
    </div>` : ''}

    ${!isApp() ? `<div class="card note-card">Běžíš ve <b>webovém prohlížeči</b>: programy tu Studio nemůže otevírat přímo, NovaQ je otevře přes hledání. Přímo to umí aplikace NovaQ Studio.</div>` : ''}

    ${online ? `<div class="card danger-zone">
      <div><b>Jiná Wi-Fi?</b><div class="kv-desc">NovaQ zapomene Wi-Fi a spustí znovu síť NovaQ-Setup.</div></div>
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
      <div class="card-head"><span>Adresa NovaQ</span></div>
      <p class="hint">Jméno, pod kterým se NovaQ ozve v síti. Když nefunguje, napiš sem IP adresu (ukáže ji Serial Monitor).</p>
      <label class="field">
        <span class="field-label">Adresa</span>
        <input id="set-address" value="${esc(config.settings.address)}" spellcheck="false">
      </label>
    </div>

    <details class="card setup-help">
      <summary>Nový NovaQ? Jak ho připojit k Wi-Fi</summary>
      <ol class="setup-steps">
        <li>Zapni NovaQ. Když ještě nezná Wi-Fi, vytvoří síť <b>NovaQ-Setup</b>.</li>
        <li>Připoj se k ní počítačem nebo mobilem. Otevře se stránka (jinak jdi na <b>http://192.168.4.1</b>).</li>
        <li>Vyber svoji Wi-Fi a napiš heslo. Uloží se jen v NovaQ.</li>
        <li>Připoj počítač zpátky do své Wi-Fi. Studio NovaQ najde samo a zeptá se na PIN.</li>
      </ol>
      <p class="hint small">Jiná Wi-Fi: drž při zapnutí NovaQ zmáčknuté kolečko 3 sekundy.</p>
    </details>`;
}

// ----- Kompatibilita -----

function renderCompat() {
  const { os, layout } = config.settings;
  $('#compat-system').innerHTML = `
    <div class="card-head"><span>Tento počítač ${info('Podle tohohle NovaQ upravuje zkratky a hledání programů. Nastavení se posílá do NovaQ spolu s profily, takže kvůli jinému počítači nemusíš znovu nahrávat firmware.', 'left')}</span></div>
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
            ? 'České QWERTZ: NovaQ při psaní prohodí Y a Z.'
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
        <th class="col-id">ID pro NovaQ</th>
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

// Převede stisk klávesy v prohlížeči na název klávesy pro NovaQ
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
