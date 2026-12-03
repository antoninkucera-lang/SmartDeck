/* ============================================================
   NovaQ Studio – vzhled a ovládání (dva sloupce)

   index.html načte nejdřív app.js (data, ukládání, spojení
   s NovaQ, odeslání, Vyzkoušet, makra, programy) a pak tenhle
   soubor. Tady jsou funkce, které KRESLÍ obrazovku (renderAll,
   renderDevice, renderProps, renderMacros…), a obsluha kliknutí.
   app.js je volá, když se něco změní (např. přijde stav z NovaQ).

   Rozložení:
   - vlevo profily, Makra / Počítač / Připojení a stav spojení
   - vpravo model NovaQ a pod ním nastavení vybraného tlačítka:
     všechny 3 vrstvy naráz (ťuknutí, podržení, dvojklik)
   - akce se vybírá v jednom okně s hledáním a doporučenými
   - přetažení tlačítka na jiné prohodí celé tlačítko
   ============================================================ */

// ---------- 1. Stav vzhledu ----------

const uiState = {
  picker: null, // otevřený výběr akce: { title, sub, mode: 'profile'|'macro', onPick(itemId) }
};

// Co umí tlačítko a co kolečko (label = text na displeji)
const BUTTON_SLOTS = [
  { id: 'short',  name: 'Ťuknutí',  hint: 'krátce zmáčknout', label: true },
  { id: 'long',   name: 'Podržení', hint: 'držet asi 0,6 s' },
  { id: 'double', name: 'Dvojklik', hint: '2× rychle za sebou' },
];
const ENCODER_SLOTS = [
  { id: 'left',  name: 'Doleva',    hint: 'otočení ↺' },
  { id: 'right', name: 'Doprava',   hint: 'otočení ↻' },
  { id: 'press', name: 'Zmáčknutí', hint: 'krátce zmáčknout', label: true },
];

const isEncoder = () => ui.control === 'enc';
const slotsFor = () => (isEncoder() ? ENCODER_SLOTS : BUTTON_SLOTS);
const buttonIndex = () => Number(ui.control.slice(1));

// Akce na místě (slot) vybraného tlačítka/kolečka
function slotGet(slot) {
  const p = currentProfile();
  return isEncoder() ? p.encoder[slot] : p.buttons[buttonIndex()][slot];
}
function slotSet(slot, action) {
  const p = currentProfile();
  if (isEncoder()) p.encoder[slot] = action;
  else p.buttons[buttonIndex()][slot] = action;
}
function controlName() {
  return isEncoder() ? 'Kolečko' : `Tlačítko ${buttonIndex() + 1}`;
}

// Ikona akce (SVG z index.html)
function actionIcon(a) {
  if (!a || a.type === 'none') return '';
  const id = a.type === 'media' ? a.media : a.type;
  return `<svg><use href="#i-${esc(id)}"/></svg>`;
}
// Ikona položky ve výběru akcí (podle jejího ID, např. "media:NEXT")
function itemIcon(itemId) {
  const [kind, val] = itemId.split(':');
  const map = { media: val, preset: 'keys', custom: 'keys', app: 'launch', macro: 'macro', profile: 'profile', delay: 'delay' };
  return `<svg><use href="#i-${esc(map[kind] || 'keys')}"/></svg>`;
}

// ---------- 2. Vykreslování (nahrazuje funkce z app.js) ----------

function renderAll() {
  renderStatus();
  renderProfiles();
  renderMacros();
  renderApps();
  renderCompat();
  renderConnection();
  renderNav();
  renderSendButton();
}

// Přepne viditelnou obrazovku
function renderNav() {
  if (ui.view === 'connection') renderConnection();
  document.querySelectorAll('.nq-main .view').forEach((el) =>
    el.classList.toggle('active', el.id === 'view-' + ui.view));
  document.querySelectorAll('.nq-side [data-view]').forEach((el) =>
    el.classList.toggle('on', el.dataset.view === ui.view));
  renderProfileList();
}

// Když se změní spojení s NovaQ
function renderLink() {
  renderStatus();
  renderProfileList();
  if (ui.view === 'connection') renderConnection();
}

// Stav vlevo dole
function renderStatus() {
  $('#app-version').textContent = `${isApp() ? 'Aplikace' : 'Prohlížeč'} · verze ${STUDIO_VERSION}`;
  const s = link.status;
  const online = link.state === 'online' && s;
  const sub = online
    ? `${esc(config.settings.address)} · FW ${esc(s.fw)}${fwCheck(s.fw) ? ' ⚠' : ''}`
    : esc(config.settings.address || 'adresa není nastavená');
  $('#status-card').innerHTML = `
    <span class="dot ${linkDot()}"></span>
    <span><b>${LINK_TEXT[link.state]}</b><small>${sub}</small></span>`;
}

// Profily vlevo
function renderProfileList() {
  const live = link.state === 'online' && link.status?.fromStudio ? link.status.profile : -1;
  $('#nq-profiles').innerHTML = config.profiles.map((p, i) => `
    <button class="nq-item ${ui.view === 'mapping' && p.id === ui.profileId ? 'on' : ''}" data-profile="${esc(p.id)}">
      <span class="sw" style="--c:${esc(p.color)}"></span>
      <span class="name">${esc(p.name)}</span>
      ${i === live ? '<span class="live" title="Tenhle profil je teď zapnutý na NovaQ">zapnutý</span>' : ''}
    </button>`).join('');
}

// ----- Obrazovka profilu -----

function renderProfiles() {
  renderProfileList();
  const p = currentProfile();
  const i = config.profiles.indexOf(p);

  const name = $('#nq-profile-name');
  if (document.activeElement !== name || name.dataset.pid !== p.id) name.value = p.name;
  name.dataset.pid = p.id;

  $('#nq-color').style.setProperty('--c', p.color);
  $('#nq-color-pop').innerHTML = `
    <div class="nq-colors-title">Barva profilu</div>
    <div class="swatches">${PROFILE_COLORS.map(([c, n]) =>
      `<button class="swatch ${c === p.color ? 'on' : ''}" data-color="${c}" title="${n}" style="--c:${c}"></button>`).join('')}</div>
    <p class="nq-colors-note">Až bude LED pásek, rozsvítí se touhle barvou.</p>`;

  $('#nq-profile-sub').textContent =
    `Profil ${i + 1} z ${config.profiles.length} · na NovaQ přepneš podržením kolečka, zpátky 2× zmáčknutím`;

  renderDevice();
  renderProps();
}

// Model NovaQ (4 tlačítka + kolečko)
function renderDevice() {
  const p = currentProfile();
  const keys = p.buttons.map((b, i) => {
    const a = b.short;
    const empty = a.type === 'none';
    const control = 'b' + i;
    const problem = BUTTON_SLOTS.some((s) => b[s.id].type !== 'none' && actionProblem(b[s.id]));
    const dots = BUTTON_SLOTS.map((s) => `<i class="${b[s.id].type !== 'none' ? 'on' : ''}"></i>`).join('');
    return `
      <button class="nq-key ${ui.control === control ? 'sel' : ''} ${empty ? 'blank' : ''}"
              data-control="${control}" draggable="true" title="Tlačítko ${i + 1}">
        <span class="n">${i + 1}</span>
        ${problem ? '<span class="warn" title="Něco tu není dokončené">!</span>' : ''}
        ${empty ? '<span class="plus">+</span>' : actionIcon(a)}
        <span class="lbl">${empty ? 'Prázdné' : esc(a.label || actionTitle(a))}</span>
        <span class="dots" title="ťuknutí · podržení · dvojklik">${dots}</span>
      </button>`;
  }).join('');

  const encProblem = ENCODER_SLOTS.some((s) => p.encoder[s.id].type !== 'none' && actionProblem(p.encoder[s.id]));
  $('#nq-device').innerHTML = `
    <div class="nq-device" style="--c:${esc(p.color)}">
      ${keys}
      <button class="nq-knob ${isEncoder() ? 'sel' : ''}" data-control="enc" title="Kolečko">
        ${encProblem ? '<span class="warn">!</span>' : ''}
      </button>
    </div>
    <p class="nq-device-hint">Klikni na tlačítko nebo kolečko a níž nastav, co dělá. Tlačítka můžeš prohodit přetažením.</p>`;
}

// Nastavení vybraného tlačítka / kolečka
function renderProps() {
  const rows = slotsFor().map((s) => slotHtml(s, slotGet(s.id))).join('');
  const late = !isEncoder() && slotGet('double').type !== 'none' && slotGet('short').type !== 'none';
  $('#nq-editor').innerHTML = `
    <div class="nq-editor-head">
      <h2>${controlName()}</h2>
      <span>${isEncoder()
        ? 'Podržení kolečka a 2× zmáčknutí přepínají profily, to změnit nejde.'
        : 'Každé tlačítko umí tři věci. Nastav jen ty, které chceš.'}</span>
    </div>
    <div class="nq-slots" data-where="device">${rows}</div>
    ${late ? '<p class="nq-note">Tlačítko má i dvojklik, takže ťuknutí se provede o chvilku později (NovaQ čeká, jestli neťukneš podruhé).</p>' : ''}`;
}

// Jeden řádek: název vrstvy + vybraná akce + podrobnosti
function slotHtml(s, a) {
  const empty = a.type === 'none';
  const details = detailsHtml(a, { label: s.label });
  return `
    <div class="nq-slot ${empty ? 'blank' : ''}" data-slot="${s.id}">
      <div class="nq-slot-name">${s.name}<small>${s.hint}</small></div>
      <div class="nq-slot-body">
        <div class="nq-slot-main">
          ${pickButton(a)}
          ${empty ? '' : `
            <button class="btn small" data-act="test" title="Provede akci hned, jako bys zmáčkl tlačítko na NovaQ">▶ Vyzkoušet</button>
            <button class="icon-btn danger" data-act="clear" title="Odebrat akci">✕</button>`}
        </div>
        ${details}
      </div>
    </div>`;
}

// Tlačítko, které otevře výběr akce (a ukazuje tu vybranou)
function pickButton(a) {
  if (a.type === 'none') return '<button class="nq-pick blank" data-act="pick">+ Vybrat akci</button>';
  return `
    <button class="nq-pick" data-act="pick" title="Změnit akci">
      <span class="ic">${actionIcon(a)}</span>
      <span class="t"><b>${esc(actionTitle(a))}</b><small>${esc(ACTION_TYPES[a.type].name)}</small></span>
      <span class="chev"></span>
    </button>`;
}

// Podrobnosti akce: zkratka, text na displeji, upozornění…
function detailsHtml(a, opts = {}) {
  if (a.type === 'none') return '';
  const rows = [];
  if (a.type === 'keys') {
    const rec = ui.recording === a;
    rows.push(`
      <div class="nq-detail">
        <span class="k">Zkratka</span>
        <span class="v">
          ${a.keys.length ? kbdHtml(a.keys) : '<span class="combo-empty">zatím žádná</span>'}
          <button class="btn small ${rec ? 'recording' : ''}" data-act="record">
            ${rec ? 'Zmáčkni zkratku na klávesnici… (Esc = zrušit)' : a.keys.length ? 'Nahrát jinou' : '⏺ Nahrát z klávesnice'}
          </button>
        </span>
      </div>`);
  }
  if (a.type === 'delay') {
    rows.push(`
      <div class="nq-detail">
        <span class="k">Délka</span>
        <select class="nq-select" data-f="ms">
          ${[250, 500, 1000, 2000, 5000].map((ms) => `<option value="${ms}" ${ms === a.ms ? 'selected' : ''}>${fmtSec(ms)}</option>`).join('')}
        </select>
      </div>`);
  }
  if (opts.label) {
    rows.push(`
      <div class="nq-detail">
        <span class="k">Text na displeji</span>
        <span class="v">
          <input class="nq-input" data-f="label" maxlength="${LABEL_MAX}" value="${esc(a.label || '')}" placeholder="(prázdné)" spellcheck="false">
          <small>max ${LABEL_MAX} znaků, bez háčků</small>
        </span>
      </div>`);
  }
  if (a.type === 'launch') {
    const app = appById(a.app);
    if (app && !app.path) rows.push(`<p class="nq-hint-row">Na tomhle počítači chybí cesta k programu, NovaQ ho zatím otevře přes hledání. <button class="lib-link" data-goto="compat">Doplnit cestu →</button></p>`);
  }
  if (a.type === 'macro' && macroById(a.macro)) {
    rows.push(`<p class="nq-hint-row"><button class="lib-link" data-goto="macro" data-macro="${esc(a.macro)}">Upravit kroky makra →</button></p>`);
  }
  const problem = actionProblem(a);
  if (problem) rows.push(`<p class="nq-warn">⚠ ${esc(problem)}</p>`);
  if (ACTION_TYPES[a.type].needsStudio) rows.push('<p class="nq-hint-row faint">Funguje jen, když na počítači běží Studio.</p>');
  return rows.length ? `<div class="nq-details">${rows.join('')}</div>` : '';
}

// ----- Výběr akce (okno) -----

function openPicker(opts) {
  uiState.picker = opts;
  ui.recording = null;
  // libraryCategories() z app.js se řídí tím, jestli jsme v makrech
  ui.mapTab = opts.mode === 'macro' ? 'macros' : 'profiles';
  $('#nq-picker-title').textContent = opts.title;
  $('#nq-picker-sub').textContent = opts.sub || '';
  $('#nq-picker-search').value = '';
  $('#nq-picker').hidden = false;
  renderPicker();
  setTimeout(() => $('#nq-picker-search').focus(), 0);
}

function closePicker() {
  $('#nq-picker').hidden = true;
  uiState.picker = null;
}

function pickerItemHtml(it) {
  return `
    <button class="nq-pitem" data-item="${esc(it.id)}">
      <span class="ic"${it.color ? ` style="color:${esc(it.color)}"` : ''}>${itemIcon(it.id)}</span>
      <span class="t">${esc(it.name)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span>
      ${it.kbd ? `<span class="kbds">${kbdHtml(it.kbd)}</span>` : ''}
    </button>`;
}

function renderPicker() {
  if (!uiState.picker) return;
  const q = stripDiacritics($('#nq-picker-search').value.toLowerCase().trim());
  const match = (s) => stripDiacritics(String(s).toLowerCase()).includes(q);
  const cats = libraryCategories();
  let html = '';

  // Doporučené pro profil (jen bez hledání)
  if (uiState.picker.mode === 'profile' && !q) {
    const p = currentProfile();
    const focus = PROFILE_FOCUS[p.focus] || PROFILE_FOCUS.all;
    const byId = new Map(cats.flatMap((c) => c.items.map((it) => [it.id, it])));
    const items = (focus.items || []).map((id) => byId.get(id)).filter(Boolean);
    html += `
      <div class="nq-psection">
        <div class="nq-psection-head">
          <span>Doporučené</span>
          <label class="nq-focus">pro
            <select id="nq-focus">
              ${Object.entries(PROFILE_FOCUS).map(([k, f]) => `<option value="${k}" ${k === p.focus ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}
            </select>
          </label>
        </div>
        ${items.length
          ? `<div class="nq-pgrid">${items.map(pickerItemHtml).join('')}</div>`
          : '<p class="nq-pempty">U „Vše“ se nic nedoporučuje, vyber si níž.</p>'}
      </div>
      <div class="nq-pall">Všechny akce</div>`;
  }

  for (const cat of cats) {
    const items = q ? cat.items.filter((it) => match(it.name) || match(cat.name)) : cat.items;
    if (!items.length && (q || !cat.extra)) continue;
    html += `
      <div class="nq-psection">
        <div class="nq-psection-head"><span>${esc(cat.name)}</span></div>
        <div class="nq-pgrid">${items.map(pickerItemHtml).join('')}</div>
        ${!q && cat.extra ? `<div class="nq-pextra">${cat.extra}</div>` : ''}
      </div>`;
  }
  $('#nq-picker-list').innerHTML = html || '<p class="nq-pempty">Nic nenalezeno. Zkus jiné slovo.</p>';
}

// ----- Makra -----

function renderMacros() {
  $('#nq-macro-tabs').innerHTML = config.macros.map((m) => `
    <button class="nq-tab ${m.id === ui.macroId ? 'on' : ''}" data-macro="${esc(m.id)}">
      ${esc(m.name)}<em>${m.steps.length}</em>
    </button>`).join('');

  const m = currentMacro();
  if (!m) {
    $('#nq-macro').innerHTML = '<div class="empty">Zatím žádné makro. Vytvoř ho tlačítkem „+ Nové makro“.</div>';
    return;
  }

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

  const steps = m.steps.map((s, i) => `
    <div class="nq-step" data-step="${i}">
      <span class="nq-step-num">${i + 1}</span>
      <div class="nq-slot-body">
        <div class="nq-slot-main">
          ${pickButton(s)}
          <button class="icon-btn" data-sact="up" title="Posunout nahoru">↑</button>
          <button class="icon-btn" data-sact="down" title="Posunout dolů">↓</button>
          <button class="icon-btn danger" data-sact="del" title="Odebrat krok">✕</button>
        </div>
        ${detailsHtml(s)}
      </div>
    </div>`).join('');

  $('#nq-macro').innerHTML = `
    <div class="nq-macro-head">
      <input class="nq-title small" id="nq-macro-name" value="${esc(m.name)}" spellcheck="false" title="Název makra – klikni a přepiš">
      <div class="nq-grow"></div>
      <button class="btn" data-mact="run" title="Provede všechny kroky hned">▶ Spustit</button>
      <button class="btn subtle danger" data-mact="delete">Smazat makro</button>
    </div>
    <p class="nq-sub">${usedIn.length ? 'Použito: ' + esc(usedIn.join(', ')) : 'Zatím není na žádném tlačítku. Přidáš ho u tlačítka přes „Vybrat akci“ → Makra.'}</p>
    <div class="nq-steps">
      ${steps || '<p class="nq-pempty left">Makro je zatím prázdné. Kroky se provedou postupně shora dolů.</p>'}
      <button class="nq-pick blank" data-mact="add">+ Přidat krok</button>
    </div>`;
}

// ---------- 3. Ovládání ----------

function selectProfile(id) {
  ui.profileId = id;
  ui.view = 'mapping';
  ui.recording = null;
  renderProfiles();
  renderNav();
}

// Po výběru akce: vlastní zkratka se rovnou začne nahrávat
function afterPick(action, rerender) {
  if (action.type === 'keys' && !action.keys.length) {
    ui.recording = action;
    ui.recordingDone = rerender;
  }
  save();
  rerender();
}

function initUi() {
  const rerenderDevice = () => { renderDevice(); renderProps(); };

  // Rozbalovací menu (⋯, barva): klik na tlačítko otevře, jinam zavře
  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-menu]');
    document.querySelectorAll('.menu.open').forEach((m) => {
      if (!trigger || m !== trigger.parentElement) m.classList.remove('open');
    });
    if (trigger) trigger.parentElement.classList.toggle('open');
  });

  // ----- Levý sloupec -----
  $('#nq-profiles').addEventListener('click', (e) => {
    const b = e.target.closest('[data-profile]');
    if (b) selectProfile(b.dataset.profile);
  });
  document.querySelectorAll('.nq-side [data-view]').forEach((el) => el.addEventListener('click', () => {
    ui.view = el.dataset.view;
    ui.recording = null;
    if (ui.view === 'macros') renderMacros();
    renderNav();
  }));
  $('#status-card').addEventListener('click', () => { ui.view = 'connection'; renderNav(); });

  // Nový profil (prázdný) / kopie
  const addProfile = (copy) => {
    const src = currentProfile();
    const p = copy
      ? { ...JSON.parse(JSON.stringify(src)), id: uid('p'), name: shortLabel(src.name).slice(0, 7) + '2' }
      : {
          id: uid('p'), name: 'NOVY', focus: 'all',
          color: PROFILE_COLORS[config.profiles.length % PROFILE_COLORS.length][0],
          buttons: Array.from({ length: BUTTON_COUNT }, () => btn(A.none())),
          encoder: volumeEncoder(A.media('Mute PC', 'MUTE')),
        };
    config.profiles.push(p);
    save();
    ui.control = 'b0';
    selectProfile(p.id);
    toast(copy ? 'Kopie hotová. Přejmenuj ji nahoře.' : 'Nový profil. Napiš název a pak nastav tlačítka.');
    $('#nq-profile-name').focus();
    $('#nq-profile-name').select();
  };
  $('#nq-add-profile').addEventListener('click', () => addProfile(false));
  $('#nq-copy-profile').addEventListener('click', () => addProfile(true));

  // ----- Hlavička profilu -----
  $('#nq-profile-name').addEventListener('input', (e) => {
    const clean = stripDiacritics(e.target.value).slice(0, PROFILE_NAME_MAX);
    if (clean !== e.target.value) e.target.value = clean;
    currentProfile().name = clean;
    save();
    renderProfileList();
  });
  $('#nq-profile-name').addEventListener('blur', (e) => {
    if (!e.target.value.trim()) {
      currentProfile().name = 'PROFIL';
      save();
      renderProfiles();
    }
  });
  $('#nq-profile-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });

  $('#nq-color-pop').addEventListener('click', (e) => {
    const sw = e.target.closest('[data-color]');
    if (!sw) return;
    currentProfile().color = sw.dataset.color;
    save();
    renderProfiles();
  });

  const moveProfile = (dir) => {
    const i = config.profiles.indexOf(currentProfile());
    const j = i + dir;
    if (j < 0 || j >= config.profiles.length) return;
    [config.profiles[i], config.profiles[j]] = [config.profiles[j], config.profiles[i]];
    save();
    renderProfiles();
  };
  $('#nq-profile-up').addEventListener('click', () => moveProfile(-1));
  $('#nq-profile-down').addEventListener('click', () => moveProfile(1));

  $('#nq-delete-profile').addEventListener('click', () => {
    if (config.profiles.length <= 1) return toast('Aspoň jeden profil musí zůstat.');
    const p = currentProfile();
    ask(`Opravdu smazat profil ${p.name}?`, 'Smazat', () => {
      const i = config.profiles.indexOf(p);
      config.profiles.splice(i, 1);
      forEachAction((a) => { if (a.type === 'profile' && a.profile === p.id) setActionType(a, 'none'); });
      save();
      selectProfile(config.profiles[Math.max(0, i - 1)].id);
      toast(`Profil ${p.name} smazán.`);
    });
  });

  $('#btn-send').addEventListener('click', sendToDevice);

  // ----- Model: výběr tlačítka / kolečka -----
  $('#nq-device').addEventListener('click', (e) => {
    const el = e.target.closest('[data-control]');
    if (!el) return;
    ui.control = el.dataset.control;
    ui.recording = null;
    rerenderDevice();
  });

  // Přetažení tlačítka na jiné = prohodit celá tlačítka (všechny vrstvy)
  let dragFrom = null;
  $('#nq-device').addEventListener('dragstart', (e) => {
    const k = e.target.closest('.nq-key');
    if (!k) return;
    dragFrom = k.dataset.control;
    e.dataTransfer.setData('text/plain', dragFrom);
    e.dataTransfer.effectAllowed = 'move';
  });
  $('#nq-device').addEventListener('dragover', (e) => {
    const k = e.target.closest('.nq-key');
    if (!k || !dragFrom) return;
    e.preventDefault();
    document.querySelectorAll('.nq-key.drop').forEach((x) => x !== k && x.classList.remove('drop'));
    k.classList.add('drop');
  });
  $('#nq-device').addEventListener('dragend', () => {
    dragFrom = null;
    document.querySelectorAll('.nq-key.drop').forEach((x) => x.classList.remove('drop'));
  });
  $('#nq-device').addEventListener('drop', (e) => {
    const k = e.target.closest('.nq-key');
    if (!k || !dragFrom) return;
    e.preventDefault();
    const i = Number(dragFrom.slice(1)), j = Number(k.dataset.control.slice(1));
    dragFrom = null;
    if (i === j) return rerenderDevice();
    const p = currentProfile();
    [p.buttons[i], p.buttons[j]] = [p.buttons[j], p.buttons[i]];
    ui.control = 'b' + j;
    save();
    rerenderDevice();
    toast(`Tlačítka ${i + 1} a ${j + 1} prohozena.`);
  });

  // ----- Nastavení tlačítka / kolečka -----
  $('#nq-editor').addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    const row = e.target.closest('[data-slot]');
    if (!el || !row) return;
    const slot = row.dataset.slot;
    const a = slotGet(slot);
    const slotInfo = slotsFor().find((s) => s.id === slot);
    switch (el.dataset.act) {
      case 'pick':
        return openPicker({
          mode: 'profile',
          title: `${controlName()} · ${slotInfo.name}`,
          sub: `Profil ${currentProfile().name}`,
          onPick: (itemId) => {
            const action = actionFromItem(itemId);
            if (!action) return;
            slotSet(slot, action);
            afterPick(action, rerenderDevice);
          },
        });
      case 'test': return testAction(a);
      case 'clear':
        ui.recording = null;
        slotSet(slot, A.none());
        save();
        return rerenderDevice();
      case 'record':
        ui.recording = ui.recording === a ? null : a;
        ui.recordingDone = rerenderDevice;
        return renderProps();
    }
  });
  $('#nq-editor').addEventListener('input', (e) => {
    if (e.target.dataset.f !== 'label') return;
    const a = slotGet(e.target.closest('[data-slot]').dataset.slot);
    const clean = shortLabel(e.target.value);
    if (clean !== e.target.value) e.target.value = clean;
    a.label = clean;
    save();
    renderDevice(); // jen model, ať se nepřekreslí políčko, do kterého píšeš
  });

  // ----- Výběr akce -----
  $('#nq-picker-search').addEventListener('input', renderPicker);
  $('#nq-picker-close').addEventListener('click', closePicker);
  $('#nq-picker').addEventListener('click', (e) => {
    if (e.target.id === 'nq-picker') return closePicker(); // klik vedle okna
    const item = e.target.closest('[data-item]');
    if (!item) return;
    const pick = uiState.picker.onPick;
    closePicker();
    pick(item.dataset.item);
  });
  $('#nq-picker').addEventListener('change', (e) => {
    if (e.target.id !== 'nq-focus') return;
    currentProfile().focus = e.target.value;
    save();
    renderPicker();
  });

  // Odkazy "Doplnit cestu →", "Upravit kroky makra →", "+ Přidat program"
  document.addEventListener('click', (e) => {
    const go = e.target.closest('[data-goto]');
    if (!go) return;
    closePicker();
    ui.recording = null;
    if (go.dataset.goto === 'compat') ui.view = 'compat';
    if (go.dataset.goto === 'macro' || go.dataset.goto === 'macros') {
      ui.view = 'macros';
      if (go.dataset.macro && macroById(go.dataset.macro)) ui.macroId = go.dataset.macro;
      renderMacros();
    }
    renderNav();
  });

  // ----- Makra -----
  $('#nq-macro-tabs').addEventListener('click', (e) => {
    const t = e.target.closest('[data-macro]');
    if (!t) return;
    ui.macroId = t.dataset.macro;
    ui.recording = null;
    renderMacros();
  });
  $('#nq-add-macro').addEventListener('click', () => {
    const m = { id: uid('m'), name: 'Nové makro', steps: [] };
    config.macros.push(m);
    ui.macroId = m.id;
    save();
    renderMacros();
    $('#nq-macro-name').focus();
    $('#nq-macro-name').select();
  });
  $('#nq-macro').addEventListener('input', (e) => {
    if (e.target.id === 'nq-macro-name') {
      currentMacro().name = e.target.value;
      save();
      const tab = document.querySelector(`#nq-macro-tabs [data-macro="${CSS.escape(ui.macroId)}"]`);
      if (tab) tab.firstChild.textContent = e.target.value; // jen záložka, ať se nepřekreslí políčko
      return;
    }
    if (e.target.dataset.f === 'label') return;
  });
  $('#nq-macro').addEventListener('change', (e) => {
    const m = currentMacro();
    if (e.target.id === 'nq-macro-name') {
      if (!m.name.trim()) m.name = 'Makro';
      save();
      return renderMacros();
    }
    if (e.target.dataset.f === 'ms') {
      m.steps[Number(e.target.closest('[data-step]').dataset.step)].ms = Number(e.target.value);
      save();
      renderMacros();
    }
  });
  $('#nq-macro').addEventListener('click', (e) => {
    const m = currentMacro();
    if (!m) return;
    const mact = e.target.closest('[data-mact]')?.dataset.mact;
    if (mact === 'add') {
      return openPicker({
        mode: 'macro',
        title: 'Přidat krok',
        sub: `Makro ${m.name}`,
        onPick: (itemId) => {
          const action = actionFromItem(itemId);
          if (!action) return;
          m.steps.push(action);
          afterPick(action, renderMacros);
        },
      });
    }
    if (mact === 'run') {
      if (!m.steps.length) return toast('Makro je prázdné. Přidej nejdřív kroky.');
      return testAction({ type: 'macro', macro: m.id });
    }
    if (mact === 'delete') {
      return ask(`Opravdu smazat makro ${m.name}?`, 'Smazat', () => {
        forEachAction((a) => { if (a.type === 'macro' && a.macro === m.id) setActionType(a, 'none'); });
        config.macros = config.macros.filter((x) => x !== m);
        ui.macroId = config.macros[0]?.id;
        save();
        renderMacros();
        renderProfiles();
        toast('Makro smazáno.');
      });
    }

    const row = e.target.closest('[data-step]');
    if (!row) return;
    const i = Number(row.dataset.step);
    const step = m.steps[i];
    const sact = e.target.closest('[data-sact]')?.dataset.sact;
    if (sact === 'up' || sact === 'down') {
      const j = sact === 'up' ? i - 1 : i + 1;
      if (j < 0 || j >= m.steps.length) return;
      [m.steps[i], m.steps[j]] = [m.steps[j], m.steps[i]];
      save();
      return renderMacros();
    }
    if (sact === 'del') {
      m.steps.splice(i, 1);
      ui.recording = null;
      save();
      return renderMacros();
    }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'pick') {
      return openPicker({
        mode: 'macro',
        title: `Krok ${i + 1}`,
        sub: `Makro ${m.name}`,
        onPick: (itemId) => {
          const action = actionFromItem(itemId);
          if (!action) return;
          m.steps[i] = action;
          afterPick(action, renderMacros);
        },
      });
    }
    if (act === 'record') {
      ui.recording = ui.recording === step ? null : step;
      ui.recordingDone = renderMacros;
      renderMacros();
    }
  });

  // ----- Počítač: programy (stejné jako ve starém vzhledu) -----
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
      ? `Program ${app.name} používá ${used} tlačítek/kroků. Ty se nastaví na „Nic“. Pokračovat?`
      : `Odebrat program ${app.name}?`;
    ask(msg, 'Odebrat', () => {
      forEachAction((a) => { if (a.type === 'launch' && a.app === app.id) setActionType(a, 'none'); });
      config.apps = config.apps.filter((x) => x !== app);
      config.macros.forEach((m) => { m.steps = m.steps.filter((s) => s.type !== 'none'); });
      save();
      renderAll();
    });
  });

  // ----- Počítač: systém a klávesnice -----
  $('#compat-system').addEventListener('click', (e) => {
    const osBtn = e.target.closest('[data-os]');
    const layoutBtn = e.target.closest('[data-layout]');
    if (osBtn) config.settings.os = osBtn.dataset.os;
    if (layoutBtn) config.settings.layout = layoutBtn.dataset.layout;
    if (!osBtn && !layoutBtn) return;
    save();
    renderAll();
    // NovaQ to potřebuje vědět hned (Ctrl/Cmd, Y/Z), posílá se celá konfigurace
    if (link.state === 'online') sendToDevice();
    else toast('Uloženo. Do NovaQ se to dostane, až ho připojíš a dáš Odeslat.');
  });

  // ----- Počítač: záloha -----
  $('#btn-export').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'novaq-config.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    toast('Záloha uložena do Stažených souborů jako novaq-config.json');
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
      ui.control = 'b0';
      save();
      renderAll();
      toast('Konfigurace načtena.');
    } catch (err) {
      toast('Soubor se nepodařilo načíst: ' + err.message);
    }
  });
  $('#btn-reset').addEventListener('click', () => {
    ask('Přepsat profily, makra i programy výchozími hodnotami z firmwaru? Tvoje změny se ztratí (pokud nemáš zálohu v souboru).', 'Přepsat', () => {
      const settings = config.settings;
      config = defaultConfig();
      config.settings = settings;
      ui.profileId = config.profiles[0].id;
      ui.macroId = config.macros[0].id;
      ui.control = 'b0';
      save();
      renderAll();
      toast('Obnoveno.');
    });
  });

  // ----- Připojení (stejné jako ve starém vzhledu) -----
  $('#connection').addEventListener('input', (e) => {
    if (e.target.id === 'pin-input') e.target.value = e.target.value.replace(/\D/g, '');
    if (e.target.id !== 'set-address') return;
    config.settings.address = e.target.value.trim();
    save();
    renderStatus();
  });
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
      ask('NovaQ zapomene Wi-Fi a restartuje se. Pak ho nastavíš přes síť NovaQ-Setup. Pokračovat?', 'Zapomenout', () => {
        linkSend({ type: 'forget_wifi' });
      });
    }
  });

  // ----- Klávesnice: nahrávání zkratky, Esc zavře výběr -----
  document.addEventListener('keydown', (e) => {
    if (!ui.recording) {
      if (e.key === 'Escape' && uiState.picker) closePicker();
      return;
    }
    e.preventDefault();
    const noMods = !e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey;
    if (e.key === 'Escape' && noMods) {
      ui.recording = null;
      return ui.recordingDone?.();
    }
    const main = mainKeyFromEvent(e);
    if (!main) return; // zatím jen Ctrl/Shift…, čekáme na zbytek
    const keys = [];
    if (e.ctrlKey) keys.push('CTRL');
    if (e.shiftKey) keys.push('SHIFT');
    if (e.altKey) keys.push('ALT');
    if (e.metaKey) keys.push('GUI');
    keys.push(main);
    if (keys.length > MAX_KEYS) return toast(`Zkratka může mít nejvýš ${MAX_KEYS} klávesy.`);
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

initUi();
