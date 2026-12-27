import { parseDrills, CLASSES, parsePars, parseDelay, shiftPars, ParError, MAX_REPS, MAX_REST } from './drills.js';
import { unlock, runDrill, testBeep, now, voice, SOUNDS, DEFAULT_SOUND } from './timer.js';

// ---------- storage ----------
// Saving can fail (private browsing, storage full). Say so once, and keep going:
// the change still lasts until the app is closed.
let saveWarned = false;
const unsaved = new Map(); // values the phone wouldn't save, kept for this visit
const store = {
  get(k, d) {
    if (unsaved.has(k)) return unsaved.get(k);
    try { const v = localStorage.getItem('df:' + k); return v == null ? d : JSON.parse(v); }
    catch { return d; }
  },
  set(k, v) {
    try { localStorage.setItem('df:' + k, JSON.stringify(v)); unsaved.delete(k); return true; }
    catch {
      unsaved.set(k, v);
      if (!saveWarned) {
        saveWarned = true;
        notice('Couldn\'t save on this phone. Private browsing or full storage? Your changes last until you close the app.', { timeout: 9000 });
      }
      return false;
    }
  },
};

// ---------- notices: a bar at the top of the screen ----------
function notice(text, { action, onAction, timeout } = {}) {
  let bar = document.getElementById('notice');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'notice';
    bar.setAttribute('role', 'status');
    document.body.append(bar);
  }
  clearTimeout(bar._t);
  bar.innerHTML = `<span class="notice-text">${esc(text)}</span>
    ${action ? `<button type="button" class="notice-act">${esc(action)}</button>` : ''}
    <button type="button" class="notice-x" aria-label="Dismiss">✕</button>`;
  bar.hidden = false;
  const hide = () => { bar.hidden = true; };
  bar.querySelector('.notice-x').onclick = hide;
  if (action) bar.querySelector('.notice-act').onclick = () => { hide(); onAction(); };
  if (timeout) bar._t = setTimeout(hide, timeout);
}

// Your own drills and routines as saved on this device. Anything damaged is dropped or
// patched up here, so one bad entry can't stop the app from opening.
function loadCustom() {
  const c = store.get('custom', {}) || {};
  const list = x => (Array.isArray(x) ? x.filter(o => o && typeof o === 'object' && typeof o.id === 'string' && o.id) : []);
  const text = (x, d = '') => (typeof x === 'string' ? x : d);
  const num = (x, lo, hi, d) => (Number.isFinite(x) && x >= lo && x <= hi ? x : d);
  const reps = x => Math.round(num(x, 1, MAX_REPS, 5));
  const okPar = p => Array.isArray(p) && p.length > 0 && p.every(x => Number.isFinite(x) && x > 0);
  return {
    drills: list(c.drills).map(d => ({
      id: d.id, title: text(d.title, 'My drill'), targets: text(d.targets), start: text(d.start), do: text(d.do),
      uses: Array.isArray(d.uses) ? d.uses.filter(t => /^T[1-4]$/.test(t)) : [],
      reps: reps(d.reps), rest: num(d.rest, 0, MAX_REST, 5), par: okPar(d.par) ? d.par : [1.5],
    })),
    routines: list(c.routines).map(r => ({
      id: r.id, title: text(r.title, 'My routine'), about: text(r.about),
      steps: (Array.isArray(r.steps) ? r.steps : []).filter(s => s && typeof s === 'object')
        .map(s => ({ drillId: text(s.drillId), reps: reps(s.reps) })),
    })),
  };
}

const state = {
  book: null,          // what DRILLS.md says
  drills: [],          // your drills first, then the book's
  routines: [],
  custom: loadCustom(),
  cls: store.get('class', null),
  settings: { delay: '2-4', pitch: DEFAULT_SOUND, volume: 0.8, voice: true, ...store.get('settings', {}) },
};
const cls = () => state.cls || 'B';
const MY_DRILLS = 'My drills';

// ---------- your own drills and routines (saved on this device) ----------
function saveCustom() { store.set('custom', state.custom); rebuild(); }
const newId = prefix => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

function customToDrill(c) {
  return {
    id: c.id, title: c.title, category: MY_DRILLS, custom: true,
    targets: c.targets, start: c.start, do: c.do, reps: c.reps, rest: c.rest,
    pars: Object.fromEntries(CLASSES.map(k => [k, c.par])),
    uses: new Set(c.uses),
  };
}

function rebuild() {
  state.drills = [...state.custom.drills.map(customToDrill), ...state.book.drills];
  const byId = new Map(state.drills.map(d => [d.id, d]));
  const mine = state.custom.routines.map(r => ({
    id: r.id, title: r.title, about: r.about, custom: true,
    steps: r.steps.map(s => {
      const d = byId.get(s.drillId);
      return { title: d ? d.title : 'Deleted drill', reps: s.reps, drill: d || null };
    }),
  }));
  state.routines = [...mine, ...state.book.routines];
}

// ---------- helpers ----------
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => n.toFixed(2);
const fmtPars = a => (a && a.length ? a.map(fmt).join(' / ') : '-');
const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < 1e-9);
const drillById = id => state.drills.find(d => d.id === id);
const routineById = id => state.routines.find(r => r.id === id);
const customDrill = id => state.custom.drills.find(c => c.id === id);

// DRILLS.md is checked when it loads, so every drill here has a par for all six classes.
function bookPars(d) { return d.pars[cls()]; }
const goodPars = p => Array.isArray(p) && p.length > 0 && p.every(x => Number.isFinite(x) && x > 0);
function parFor(d) {
  if (d.exercise) return []; // beep-string exercises have no par
  if (d.custom) { const p = customDrill(d.id)?.par; return goodPars(p) ? p : d.pars.GM; }
  const mine = store.get('pars', {})[`${d.id}:${cls()}`];
  return goodPars(mine) ? mine : bookPars(d);
}
function setPar(d, pars) {
  if (d.custom) {
    const c = customDrill(d.id);
    if (c) { c.par = pars; saveCustom(); }
    return;
  }
  const all = store.get('pars', {});
  const key = `${d.id}:${cls()}`;
  if (same(pars, bookPars(d))) delete all[key]; else all[key] = pars;
  store.set('pars', all);
}

// The beep sound from Settings. "soft" is the old name for the classic 1000 Hz beep.
const soundName = p => (p === 'soft' || !SOUNDS[p] ? DEFAULT_SOUND : p);
const beepOpts = () => ({ sound: soundName(state.settings.pitch), vol: Number(state.settings.volume) });
function delayRange() {
  try { return parseDelay(state.settings.delay); } catch { return [2, 4]; }
}

// The paster wall, drawn as vectors so it stays sharp on any screen.
// (DRILLS.md links assets/wall.png for reading on GitHub; the app draws this instead.)
function wallDiagram() {
  const block = x => `<rect x="${x - 18}" y="58" width="36" height="36" fill="#C9A46A" stroke="#7A5A2E" stroke-width="1.5"/>
    <path d="M${x} 58v36M${x - 18} 76h36" stroke="#7A5A2E" stroke-width="1.5"/>`;
  const label = (x, y, t) => `<text x="${x}" y="${y}" class="w-t">${t}</text>`;
  const cap = (x, a, b) => `<text x="${x}" y="116" class="w-c">${a}</text><text x="${x}" y="130" class="w-c dim">${b}</text>`;
  return `<svg class="wall-svg" viewBox="0 0 360 252" role="img"
    aria-label="Paster wall: four targets at eye height, 3 feet apart. T1 and T4 are 2 by 2 paster blocks, T2 is one paster, T3 is one paster with the bottom half taped. Stand 10 feet back.">
    <rect x="4" y="4" width="352" height="172" rx="5" fill="#E8E3D6"/>
    <text x="180" y="24" class="w-c">All 4 targets at eye height</text>
    ${label(60, 50, 'T1')}${block(60)}
    ${label(140, 68, 'T2')}<rect x="131" y="76" width="18" height="18" fill="#C9A46A" stroke="#7A5A2E" stroke-width="1.5"/>
    ${label(220, 68, 'T3')}<rect x="211" y="76" width="18" height="18" fill="#C9A46A" stroke="#7A5A2E" stroke-width="1.5"/>
      <rect x="211" y="85" width="18" height="9" fill="#1E1F22"/>
    ${label(300, 50, 'T4')}${block(300)}
    ${cap(60, '2x2 block', '~10 yd')}${cap(140, '1 paster', '~20 yd')}
    ${cap(220, 'Half taped', 'Hard cover')}${cap(300, '2x2 block', '~10 yd')}
    <path d="M60 158H300M60 152v12M140 152v12M220 152v12M300 152v12" stroke="#5A5E66" stroke-width="1.5"/>
    <text x="100" y="149" class="w-c">3 ft</text><text x="180" y="149" class="w-c">3 ft</text><text x="260" y="149" class="w-c">3 ft</text>
    <path d="M180 222V186" stroke="#F0B232" stroke-width="2.5"/><path d="M173 194l7-10 7 10z" fill="#F0B232"/>
    <circle cx="180" cy="236" r="8" fill="#F0B232"/>
    <text x="196" y="212" class="w-a">Stand 10 ft back</text>
  </svg>`;
}

// Tiny Markdown for the wall notes: paragraphs, bold, images, hard line breaks.
function md(text) {
  return text.split(/\n\s*\n/).map(block => {
    let h = esc(block.trim());
    h = h.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (m, alt, src) =>
      /wall\.png$/i.test(src) ? wallDiagram() : `<img src="${src}" alt="${alt}">`);
    h = h.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    h = h.replace(/ {2,}\n/g, '<br>').replace(/\n/g, ' ');
    return /^<(img|svg)/.test(h) ? `<figure>${h}</figure>` : `<p>${h}</p>`;
  }).join('');
}

function miniWall(uses) {
  const t = (id, kind) => `<div class="mw-t${uses.has(id) ? ' on' : ''}"><span class="mw-shape ${kind}"></span><span class="mw-label">${id}</span></div>`;
  const label = uses.size ? `Targets used: ${[...uses].join(', ')}` : 'Targets: see notes';
  return `<div class="mini-wall" role="img" aria-label="${label}">${t('T1', 'big')}${t('T2', 'one')}${t('T3', 'half')}${t('T4', 'big')}</div>`;
}

// How an exercise's beeps read: "2 strings of 10 beeps".
const stringsText = (d, reps = d.reps) => `${reps} string${reps === 1 ? '' : 's'} of ${d.beeps.count} beeps`;

// Difficulty levels of a beep-string exercise. The pick is saved per drill; Medium (or the
// middle level) until one is picked.
function levelFor(d) {
  const levels = d.beeps?.levels;
  if (!levels) return null;
  const saved = store.get('levels', {})[d.id];
  return levels.find(l => l.name === saved) || levels.find(l => l.name === 'Medium') || levels[Math.floor(levels.length / 2)];
}
function setLevel(d, name) {
  const all = store.get('levels', {});
  all[d.id] = name;
  store.set('levels', all);
}
// The beeps the timer plays: the chosen level's gap.
function beepsFor(d) {
  const lv = levelFor(d);
  return { count: d.beeps.count, gap: lv ? lv.gap : d.beeps.gap };
}
const levelNote = d => { const lv = levelFor(d); return lv ? `, ${lv.name}` : ''; };

// ---------- header ----------
// The class buttons are grayed out on an exercise, which is the same for every class.
let classLocked = false;
function lockClasses(on) {
  if (on === classLocked) return;
  classLocked = on;
  renderClasses();
}
function renderClasses() {
  const box = $('.classes');
  box.classList.toggle('locked', classLocked);
  box.setAttribute('aria-disabled', String(classLocked));
  box.title = classLocked ? 'This exercise is the same for every class' : '';
  box.innerHTML = CLASSES.map(c =>
    `<button type="button" role="radio" aria-checked="${c === cls()}" data-cls="${c}" ${classLocked ? 'disabled' : ''}>${c}</button>`).join('');
  box.onclick = e => {
    const b = e.target.closest('[data-cls]');
    if (!b || classLocked) return;
    state.cls = b.dataset.cls;
    store.set('class', state.cls);
    renderClasses();
    refresh();
  };
}

// Redraw the page after a class or Settings change. A form being filled in is left alone,
// so nothing typed is lost; only its start delay note is brought up to date.
const delayHint = () => `Start delay is random ${state.settings.delay}s. Change it in Settings.`;
function refresh() {
  if (!$('#view form')) return route(false);
  const hint = $('#view [data-delay-hint]');
  if (hint) hint.textContent = delayHint();
}

// ---------- views ----------
const view = html => { $('#view').innerHTML = html; };

function classHint() {
  return state.cls ? '' : `<p class="hint">Pars below are for class B. Tap your class at the top to set them for you.</p>`;
}

// Mistakes found in DRILLS.md, so whoever edits it can fix them.
function problemsNote() {
  const list = state.book.problems;
  if (!list.length) return '';
  const skipped = new Set(list.filter(p => p.skipped).map(p => p.title)).size;
  return `<details class="problems">
    <summary>DRILLS.md has ${list.length} problem${list.length > 1 ? 's' : ''}${skipped
      ? `. ${skipped} drill${skipped > 1 ? 's are' : ' is'} hidden until fixed` : ''}</summary>
    <ul>${list.map(p => `<li><strong>${esc(p.title)}:</strong> ${esc(p.message)}${p.skipped ? ' <em>Hidden.</em>' : ''}</li>`).join('')}</ul>
  </details>`;
}

function drillRows(list) {
  return `<ul class="rows">${list.map(d => {
    const targets = d.uses.size ? `, ${[...d.uses].join(' ')}` : '';
    if (d.exercise) {
      return `<li><a class="row" href="#/drill/${encodeURIComponent(d.id)}">
        <span class="row-main"><span class="row-title">${esc(d.title)}</span>
        <span class="row-sub">${stringsText(d)}${levelNote(d)}${targets}</span></span>
        <span class="row-par ex">Exercise</span></a></li>`;
    }
    const mine = parFor(d), changed = !d.custom && !same(mine, bookPars(d));
    return `<li><a class="row" href="#/drill/${encodeURIComponent(d.id)}">
      <span class="row-main"><span class="row-title">${esc(d.title)}</span>
      <span class="row-sub">${d.reps} rep${d.reps === 1 ? '' : 's'}${targets}</span></span>
      <span class="row-par${changed ? ' mine' : ''}">${fmtPars(mine)}</span></a></li>`;
  }).join('')}</ul>`;
}

function renderDrills() {
  const groups = [];
  for (const d of state.book.drills) {
    let g = groups.find(x => x.name === d.category);
    if (!g) groups.push(g = { name: d.category, drills: [] });
    g.drills.push(d);
  }
  const mine = state.drills.filter(d => d.custom);
  view(classHint() + problemsNote() + `
    <section class="group">
      <div class="group-head"><h2 class="group-name">${MY_DRILLS}</h2>
        <a class="small-btn" href="#/drill-edit/new">New drill</a></div>
      ${mine.length ? drillRows(mine)
        : '<p class="hint empty">Make your own drill, or open any drill below and copy it to change it.</p>'}
    </section>` + groups.map(g => `
    <section class="group">
      <h2 class="group-name">${esc(g.name)}</h2>
      ${drillRows(g.drills)}
    </section>`).join(''));
}

function renderDrill(id) {
  const d = drillById(id);
  if (!d) return notFound('That drill isn\'t in the list anymore.', '#/drills', 'All drills');
  const pars = parFor(d), book = bookPars(d), changed = !same(pars, book);
  const level = levelFor(d);
  const [gLo, gHi] = d.beeps ? beepsFor(d).gap : [];
  view(`
    <a class="back" href="#/drills">‹ All drills</a>
    <h2 class="title">${esc(d.title)}</h2>
    ${miniWall(d.uses)}
    ${d.exercise ? `<section class="par exercise">
      <div class="par-read"><div class="par-num ex">Exercise</div>
      <div class="par-cap">Not timed. The same for every class.</div></div>
      ${level ? `<div class="levels" role="radiogroup" aria-label="Difficulty">${d.beeps.levels.map(l =>
        `<button type="button" role="radio" aria-checked="${l === level}" data-level="${esc(l.name)}">
          <span class="lv-name">${esc(l.name)}</span><span class="lv-gap">${l.gap[0]}–${l.gap[1]}s</span></button>`).join('')}</div>` : ''}
    </section>` : `<section class="par" aria-live="polite">
      <button type="button" class="adj" data-adj="-0.1" aria-label="Lower par by a tenth">−0.1</button>
      <div class="par-read">
        <div class="par-num${pars.length > 1 ? ' multi' : ''}">${fmtPars(pars)}</div>
        <div class="par-cap">${d.custom ? 'Your par' : `Your par, class ${cls()}${changed
          ? `<br>Book par ${fmtPars(book)} <button type="button" class="link" data-reset>Reset</button>` : ''}`}</div>
      </div>
      <button type="button" class="adj" data-adj="0.1" aria-label="Raise par by a tenth">+0.1</button>
    </section>`}
    <dl class="panel">
      ${d.targets ? `<dt>Targets</dt><dd>${esc(d.targets)}</dd>` : ''}
      ${d.start ? `<dt>Start</dt><dd>${esc(d.start)}</dd>` : ''}
      ${d.do ? `<dt>Do</dt><dd>${esc(d.do)}</dd>` : ''}
      ${d.exercise
        ? `<dt>Beeps</dt><dd>${stringsText(d)}, ${gLo}–${gHi}s apart at random${level ? ` (${esc(level.name)})` : ''}, ${d.rest}s rest between strings</dd>`
        : `<dt>Reps</dt><dd>${d.reps} reps, ${d.rest}s rest between reps</dd>`}
    </dl>
    ${d.exercise ? '' : `<p class="actions">${d.custom
      ? `<a class="small-btn" href="#/drill-edit/${encodeURIComponent(d.id)}">Edit drill</a>`
      : `<a class="small-btn" href="#/drill-edit/new/${encodeURIComponent(d.id)}">Copy to ${MY_DRILLS}</a>`}</p>`}
    ${voiceRow()}<div class="cta"><button type="button" class="go" data-start>Start drill</button></div>`);
  $('#view').onclick = e => {
    const lv = e.target.closest('[data-level]');
    if (lv) { setLevel(d, lv.dataset.level); return renderDrill(id); }
    const adj = e.target.closest('[data-adj]');
    if (adj) { setPar(d, shiftPars(parFor(d), Number(adj.dataset.adj))); return renderDrill(id); }
    if (e.target.closest('[data-reset]')) { setPar(d, bookPars(d)); return renderDrill(id); }
    if (e.target.closest('[data-start]')) openRun({ title: d.title, steps: [drillStep(d, d.reps)] });
  };
}

function drillStep(d, reps) {
  return {
    title: d.title, drill: d, reps, rest: d.rest, beeps: d.beeps || null,
    getPars: () => parFor(d),
    adjust: delta => setPar(d, shiftPars(parFor(d), delta)),
  };
}

function routineRows(list) {
  return `<ul class="rows">${list.map(r => {
    // Steps whose drill is missing are skipped when it runs, so they aren't counted.
    const live = r.steps.filter(s => s.drill);
    const reps = live.reduce((n, s) => n + (s.drill.exercise ? 0 : s.reps), 0);
    const strings = live.reduce((n, s) => n + (s.drill.exercise ? s.reps : 0), 0);
    const count = [reps && `${reps} rep${reps > 1 ? 's' : ''}`, strings && `${strings} string${strings > 1 ? 's' : ''}`].filter(Boolean).join(', ');
    return `<li><a class="row" href="#/routine/${encodeURIComponent(r.id)}">
      <span class="row-main"><span class="row-title">${esc(r.title)}</span>
      <span class="row-sub">${esc(r.about)}</span></span>
      <span class="row-count">${live.length} drill${live.length === 1 ? '' : 's'}<br>${count}</span></a></li>`;
  }).join('')}</ul>`;
}

function renderRoutines() {
  const mine = state.routines.filter(r => r.custom);
  view(classHint() + `
    <section class="group">
      <div class="group-head"><h2 class="group-name">My routines</h2>
        <a class="small-btn" href="#/routine-edit/new">New routine</a></div>
      ${mine.length ? routineRows(mine)
        : '<p class="hint empty">Put any drills together in your own order, or copy a routine below to change it.</p>'}
    </section>
    <section class="group">
      <h2 class="group-name">Routines</h2>
      ${routineRows(state.book.routines)}
    </section>`);
}

function renderRoutine(id) {
  const r = routineById(id);
  if (!r) return notFound('That routine isn\'t in the list anymore.', '#/routines', 'All routines');
  const missing = r.steps.filter(s => !s.drill);
  view(`
    <a class="back" href="#/routines">‹ All routines</a>
    <h2 class="title">${esc(r.title)}</h2>
    <p class="lede">${esc(r.about)}</p>
    <ol class="steps">${r.steps.map(s => s.drill
      ? `<li><a href="#/drill/${encodeURIComponent(s.drill.id)}"><span>${esc(s.title)}</span>
          <span class="step-meta">${s.drill.exercise ? stringsText(s.drill, s.reps) + levelNote(s.drill) : `× ${s.reps}, par ${fmtPars(parFor(s.drill))}`}</span></a></li>`
      : `<li class="missing"><span>${esc(s.title)}</span><span class="step-meta">Not in the drill list</span></li>`).join('')}
    </ol>
    ${missing.length ? `<p class="hint">Crossed-out steps will be skipped. ${r.custom
      ? 'Their drill was deleted.' : 'Check their names in DRILLS.md.'}</p>` : ''}
    <p class="actions">${r.custom
      ? `<a class="small-btn" href="#/routine-edit/${encodeURIComponent(r.id)}">Edit routine</a>`
      : `<a class="small-btn" href="#/routine-edit/new/${encodeURIComponent(r.id)}">Copy to My routines</a>`}</p>
    ${voiceRow()}<div class="cta"><button type="button" class="go" data-start>Start routine</button></div>`);
  $('#view').onclick = e => {
    if (!e.target.closest('[data-start]')) return;
    const steps = r.steps.filter(s => s.drill).map(s => drillStep(s.drill, s.reps));
    if (steps.length) openRun({ title: r.title, routine: true, steps });
  };
}

function renderTimer() {
  const saved = store.get('timer', { par: '2.5', reps: 1, rest: 5 });
  view(`
    <h2 class="title">Par timer</h2>
    <p class="lede">Set your own par. Random delay, start beep, then a double beep at each par.</p>
    <form class="form" id="timer-form" novalidate>
      <label>Par times, in seconds
        <input name="par" inputmode="decimal" autocomplete="off" value="${esc(saved.par)}">
        <small>One par like 2.5, or up to five like 1.5, 3</small></label>
      <div class="two">
        <label>Reps<input name="reps" type="number" inputmode="numeric" min="1" max="${MAX_REPS}" value="${saved.reps}"></label>
        <label>Rest, seconds<input name="rest" type="number" inputmode="decimal" min="0" max="${MAX_REST}" step="0.5" value="${saved.rest}"></label>
      </div>
      <p class="hint" data-delay-hint>${esc(delayHint())}</p>
      <p class="error" role="alert" hidden></p>
      <div class="cta"><button class="go">Start timer</button></div>
    </form>`);
  $('#timer-form').onsubmit = e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const err = $('.error');
    try {
      let pars = parsePars(f.get('par'));
      const reps = Number(f.get('reps')), rest = Number(f.get('rest'));
      if (!Number.isInteger(reps) || reps < 1 || reps > MAX_REPS) throw new ParError(`Reps must be between 1 and ${MAX_REPS}.`);
      if (!(rest >= 0 && rest <= MAX_REST)) throw new ParError(`Rest must be between 0 and ${MAX_REST} seconds.`);
      store.set('timer', { par: pars.join(', '), reps, rest });
      err.hidden = true;
      openRun({
        title: 'Par timer',
        steps: [{
          title: 'Par timer', reps, rest,
          getPars: () => pars,
          adjust: delta => {
            pars = shiftPars(pars, delta);
            store.set('timer', { par: pars.join(', '), reps, rest });
          },
        }],
      });
    } catch (ex) {
      if (!(ex instanceof ParError)) throw ex;
      err.textContent = ex.message;
      err.hidden = false;
    }
  };
}

// ---------- make or change your own drill ----------
function intIn(v, lo, hi, what) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < lo || n > hi) throw new ParError(`${what} must be a whole number from ${lo} to ${hi}.`);
  return n;
}
function restIn(v) {
  const n = Number(v);
  if (!(n >= 0 && n <= MAX_REST)) throw new ParError(`Rest must be between 0 and ${MAX_REST} seconds.`);
  return n;
}
function showError(form, ex) {
  if (!(ex instanceof ParError)) throw ex;
  const err = $('.error', form);
  err.textContent = ex.message;
  err.hidden = false;
  err.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

function renderDrillEdit(id, fromId) {
  const raw = id === 'new' ? null : customDrill(id);
  if (id !== 'new' && !raw) return notFound('That drill was deleted.', '#/drills', 'All drills');
  const from = !raw && fromId ? drillById(fromId) : null;
  const v = raw || (from
    ? { title: `${from.title} (mine)`, targets: from.targets, uses: [...from.uses], start: from.start,
        do: from.do, reps: from.reps, rest: from.rest, par: from.exercise ? [1.5] : parFor(from) }
    : { title: '', targets: 'Standard wall.', uses: [], start: '', do: '', reps: 8, rest: 5, par: [1.5] });
  const back = raw ? `#/drill/${encodeURIComponent(raw.id)}` : from ? `#/drill/${encodeURIComponent(from.id)}` : '#/drills';
  view(`
    <a class="back" href="${back}">‹ Back</a>
    <h2 class="title">${raw ? 'Edit drill' : from ? 'Copy drill' : 'New drill'}</h2>
    <form class="form" id="drill-form" novalidate>
      <label>Name<input name="title" maxlength="60" autocomplete="off" value="${esc(v.title)}"></label>
      <fieldset><legend>Targets it uses</legend>
        <div class="pick-targets">${['T1', 'T2', 'T3', 'T4'].map(t => `<label class="check">
          <input type="checkbox" name="uses" value="${t}" ${v.uses.includes(t) ? 'checked' : ''}> ${t}</label>`).join('')}</div>
      </fieldset>
      <label>Setup notes<input name="targets" autocomplete="off" value="${esc(v.targets)}">
        <small>Anything about the targets or where to stand</small></label>
      <label>Start position<input name="start" autocomplete="off" value="${esc(v.start)}"
        placeholder="Holstered, hands relaxed at sides"></label>
      <label>What to do<textarea name="do" rows="4" placeholder="At the beep, draw and press once on T1.">${esc(v.do)}</textarea></label>
      <div class="two">
        <label>Reps<input name="reps" type="number" inputmode="numeric" min="1" max="${MAX_REPS}" value="${v.reps}"></label>
        <label>Rest, seconds<input name="rest" type="number" inputmode="decimal" min="0" max="${MAX_REST}" step="0.5" value="${v.rest}"></label>
      </div>
      <label>Par, in seconds<input name="par" inputmode="decimal" autocomplete="off" value="${esc(v.par.join(', '))}">
        <small>One par like 1.5, or one for each beep like 1.0, 2.35</small></label>
      <p class="error" role="alert" hidden></p>
      <div class="form-actions">
        ${raw ? '<button type="button" class="ghost danger" data-delete>Delete drill</button>' : ''}
        <button class="go">Save drill</button>
      </div>
    </form>`);
  const form = $('#drill-form');
  form.onsubmit = e => {
    e.preventDefault();
    const f = new FormData(form);
    try {
      const title = String(f.get('title')).trim();
      if (!title) throw new ParError('Give the drill a name.');
      const next = {
        title,
        uses: f.getAll('uses'),
        targets: String(f.get('targets')).trim(),
        start: String(f.get('start')).trim(),
        do: String(f.get('do')).trim(),
        reps: intIn(f.get('reps'), 1, MAX_REPS, 'Reps'),
        rest: restIn(f.get('rest')),
        par: parsePars(f.get('par')),
      };
      let saved = raw;
      if (raw) Object.assign(raw, next);
      else state.custom.drills.unshift(saved = { id: newId('my-'), ...next });
      saveCustom();
      location.hash = `#/drill/${encodeURIComponent(saved.id)}`;
    } catch (ex) { showError(form, ex); }
  };
  form.onclick = e => {
    if (!e.target.closest('[data-delete]')) return;
    if (!confirm(`Delete "${raw.title}"? Your routines that use it will skip it.`)) return;
    state.custom.drills = state.custom.drills.filter(c => c.id !== raw.id);
    saveCustom();
    location.hash = '#/drills';
  };
}

// ---------- make or change your own routine ----------
function renderRoutineEdit(id, fromId) {
  const raw = id === 'new' ? null : state.custom.routines.find(r => r.id === id);
  if (id !== 'new' && !raw) return notFound('That routine was deleted.', '#/routines', 'All routines');
  const from = !raw && fromId ? routineById(fromId) : null;
  const v = raw
    ? { title: raw.title, about: raw.about, steps: raw.steps.map(s => ({ ...s })) }
    : from
      ? { title: `${from.title} (mine)`, about: from.about,
          steps: from.steps.filter(s => s.drill).map(s => ({ drillId: s.drill.id, reps: s.reps })) }
      : { title: '', about: '', steps: [] };
  const steps = v.steps;
  const back = raw ? `#/routine/${encodeURIComponent(raw.id)}` : from ? `#/routine/${encodeURIComponent(from.id)}` : '#/routines';

  const groups = [];
  for (const d of state.drills) {
    let g = groups.find(x => x.name === d.category);
    if (!g) groups.push(g = { name: d.category, drills: [] });
    g.drills.push(d);
  }
  // A step whose drill was deleted says so, instead of looking like the first drill in the list.
  const options = sel => (drillById(sel) ? '' : `<option value="${esc(sel)}" selected disabled>Deleted drill: pick another</option>`)
    + groups.map(g => `<optgroup label="${esc(g.name)}">${g.drills.map(d =>
    `<option value="${esc(d.id)}" ${d.id === sel ? 'selected' : ''}>${esc(d.title)}</option>`).join('')}</optgroup>`).join('');

  view(`
    <a class="back" href="${back}">‹ Back</a>
    <h2 class="title">${raw ? 'Edit routine' : from ? 'Copy routine' : 'New routine'}</h2>
    <form class="form" id="routine-form" novalidate>
      <label>Name<input name="title" maxlength="60" autocomplete="off" value="${esc(v.title)}"></label>
      <label>Description<input name="about" maxlength="120" autocomplete="off" value="${esc(v.about)}"
        placeholder="What this session is for"></label>
      <fieldset><legend>Drills, in order</legend>
        <ol class="step-list"></ol>
        <button type="button" class="ghost" data-add>Add a drill</button>
      </fieldset>
      <p class="error" role="alert" hidden></p>
      <div class="form-actions">
        ${raw ? '<button type="button" class="ghost danger" data-delete>Delete routine</button>' : ''}
        <button class="go">Save routine</button>
      </div>
    </form>`);
  const form = $('#routine-form');
  const list = $('.step-list', form);
  const drawSteps = () => {
    list.innerHTML = steps.length ? steps.map((s, i) => `
      <li class="step-edit">
        <select data-i="${i}" aria-label="Drill ${i + 1}">${options(s.drillId)}</select>
        <label class="reps-in">×<input type="number" data-reps="${i}" min="1" max="${MAX_REPS}" value="${s.reps}" aria-label="${drillById(s.drillId)?.exercise ? 'Strings' : 'Reps'} for drill ${i + 1}"></label>
        <span class="step-btns">
          <button type="button" data-move="${i}" data-by="-1" aria-label="Move drill ${i + 1} up" ${i ? '' : 'disabled'}>↑</button>
          <button type="button" data-move="${i}" data-by="1" aria-label="Move drill ${i + 1} down" ${i < steps.length - 1 ? '' : 'disabled'}>↓</button>
          <button type="button" data-remove="${i}" aria-label="Remove drill ${i + 1}">✕</button>
        </span>
      </li>`).join('') : '<li class="hint empty">No drills yet. Add one below.</li>';
  };
  drawSteps();
  list.onchange = e => {
    const t = e.target;
    if (t.dataset.i != null) steps[t.dataset.i].drillId = t.value;
    if (t.dataset.reps != null) steps[t.dataset.reps].reps = Number(t.value);
  };
  form.onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.add != null) {
      const d = state.drills[0];
      if (!d) return;
      steps.push({ drillId: d.id, reps: Math.min(d.reps, 5) });
      drawSteps();
      list.lastElementChild.querySelector('select').focus();
    } else if (b.dataset.move != null) {
      const i = Number(b.dataset.move), j = i + Number(b.dataset.by);
      [steps[i], steps[j]] = [steps[j], steps[i]];
      drawSteps();
    } else if (b.dataset.remove != null) {
      steps.splice(Number(b.dataset.remove), 1);
      drawSteps();
    } else if (b.dataset.delete != null) {
      if (!confirm(`Delete "${raw.title}"?`)) return;
      state.custom.routines = state.custom.routines.filter(r => r.id !== raw.id);
      saveCustom();
      location.hash = '#/routines';
    }
  };
  form.onsubmit = e => {
    e.preventDefault();
    const f = new FormData(form);
    try {
      const title = String(f.get('title')).trim();
      if (!title) throw new ParError('Give the routine a name.');
      if (!steps.length) throw new ParError('Add at least one drill.');
      steps.forEach((s, i) => {
        if (!drillById(s.drillId)) throw new ParError(`Drill ${i + 1} was deleted. Pick another drill or remove it.`);
        s.reps = intIn(s.reps, 1, MAX_REPS, `Reps for drill ${i + 1}`);
      });
      const next = { title, about: String(f.get('about')).trim(), steps: steps.map(s => ({ drillId: s.drillId, reps: s.reps })) };
      let saved = raw;
      if (raw) Object.assign(raw, next);
      else state.custom.routines.unshift(saved = { id: newId('myr-'), ...next });
      saveCustom();
      location.hash = `#/routine/${encodeURIComponent(saved.id)}`;
    } catch (ex) { showError(form, ex); }
  };
}

// ---------- instructions ----------
function renderInstructions() {
  view(`
    <h2 class="title">Instructions</h2>
    <p class="safety"><strong>Dry fire only.</strong> Unload the gun and check it twice. No live ammo in the room. Point it only at the wall.</p>

    <nav class="toc" aria-label="On this page">
      <a href="#/instructions/wall">Set up the wall</a>
      <a href="#/instructions/run">Run a drill</a>
      <a href="#/instructions/par">Set your par</a>
      <a href="#/instructions/mine">Your own drills</a>
      <a href="#/instructions/stages">Shoot a stage</a>
      <a href="#/instructions/phone">Phone tips</a>
    </nav>

    <section id="how-wall" class="howto">
      <h3>Set up the wall</h3>
      <div class="prose">${md(state.book.wall)}</div>
    </section>

    <section id="how-run" class="howto">
      <h3>Run a drill</h3>
      <ol class="prose">
        <li>Tap your USPSA class at the top. Every par is set for that class. Not classified yet? Start at C or D.</li>
        <li>Open a drill. The little wall shows which targets it uses, and the panel says where to start and what to do.</li>
        <li>Set the phone down nearby and press <strong>Start drill</strong>. The screen stays on while it runs.</li>
        <li>Each rep: you hear the rep number and "Standby" (if voice callouts are on). After a random 2 to 4 seconds comes the <strong>start beep</strong>: go. The <strong>double beep</strong> is your par. Finish before it.</li>
        <li>Between reps the screen counts down your rest. <strong>Stop</strong> ends the drill any time.</li>
        <li>A routine runs several drills in a row and pauses between them so you can set up for the next one. Press <strong>Start</strong> when ready, or <strong>Skip</strong>.</li>
      </ol>
      <p class="hint">Drills with two pars, like the bill drill, give a double beep at each par.</p>
      <p class="hint">Some drills are exercises, not timed, like Trigger press. Each string is a run of single beeps at random gaps with no par. Press on every beep. The class buttons are grayed out there because it's the same for every class; pick Easy, Medium or Hard instead.</p>
    </section>

    <section id="how-par" class="howto">
      <h3>Set your par</h3>
      <div class="prose">${md(state.book.howto)}</div>
      <p class="hint">Use −0.1 and +0.1 on the drill page, or while it runs: the change applies from the next rep.
        Your par is saved for that drill and class. <strong>Reset</strong> puts the book par back.</p>
    </section>

    <section id="how-mine" class="howto">
      <h3>Your own drills and routines</h3>
      <ul class="prose">
        <li><strong>New drill</strong> at the top of Drills makes one from scratch. Or open any drill and tap <strong>Copy to My drills</strong> to start from it.</li>
        <li><strong>New routine</strong> on the Routines tab strings any drills together, yours or the book's, in any order with your own rep counts.</li>
        <li>They're saved on this phone only. Clearing the browser's data deletes them.</li>
        <li>The <strong>Timer</strong> tab is a plain par timer for anything not in the list.</li>
      </ul>
    </section>

    <section id="how-stages" class="howto">
      <h3>Shoot a stage</h3>
      <ol class="prose">
        <li>Open the app on a laptop and plug it into a TV or monitor with a cable. Wireless casting adds delay.</li>
        <li>On the <strong>Stages</strong> tab, pick a stage. Its page shows the floor you need. Choose whether you start 6 or 10 feet from the screen. Deep stages need 10. Each foot you move is 4 feet on the stage.</li>
        <li>Press <strong>Open the stage</strong>. Turn on the camera and point it so it sees your shoulders and hips, then press <strong>Set my start spot</strong> and go stand there with your hands at your sides. When it says to, aim at the middle of the screen: everything is measured from there with your gun up. A piece of tape on the floor helps you find it again. The arrow keys work too.</li>
        <li>You only do that once. The next stage turns the camera on and uses the same start spot, also after you close the app. If the camera has moved a little, stand still on your spot when you start a run and it's set again. If it has moved a lot, press <strong>Set my start spot</strong>.</li>
        <li>If the view doesn't follow you well, run the <strong>Movement test</strong> at the top of the <strong>Stages</strong> tab. Put a second piece of tape 2 feet in front of your start spot, then do what the screen says for about a minute. It shows how closely the view followed you and offers settings that fit you better. They're kept separately for 6 and 10 feet.</li>
        <li>The view tilts down by itself when you get close to a low target, like steel behind a barrel. Press <strong>F</strong> to look farther down and <strong>R</strong> to look up.</li>
        <li>The view turns toward the targets you can shoot from where you stand. To see farther to a side, point your gun past that edge of the screen. The view turns while you do, and stays there when you aim back at the screen. <strong>Q</strong> and <strong>E</strong> do the same.</li>
        <li>White targets are no-shoots, and black paint is hard cover: treat it as a wall. Every target leaves at least USPSA's minimum of A-zone open.</li>
        <li>Read the stage brief, on the stage's page or under <strong>Brief</strong>. It covers where you start, what you do and how it's scored.</li>
        <li>Walls are solid. Press <strong>Mesh walls</strong> for the see-through orange kind most clubs use.</li>
        <li>Walk the stage, then press <strong>Plan</strong> to choose your positions, target order and reloads.</li>
        <li>Press <strong>Start run</strong> and go to your start spot. After the start beep, shoot your plan. The double beep is your par.</li>
        <li>See your path drawn over your plan, and mark the run clean or not.</li>
      </ol>
      <h4>Build your own stage</h4>
      <ul class="prose">
        <li>On the <strong>Stages</strong> tab, tap <strong>New stage</strong>, or open a stage and tap <strong>Copy it to change it</strong>.</li>
        <li>Tap a button above the map to add a target, no-shoot, wall, barrel or shooting box, then drag it into place. Tap anything on the map to change it. The arrow keys move what's selected, and Delete removes it.</li>
        <li>Select a paper target to paint hard cover on it or hang no-shoots in front.</li>
        <li>Drag the blue dot around the shooting area to see which targets you can shoot from each spot.</li>
        <li>Tap an empty part of the map to set the name, the size of the shooting area and the stage brief.</li>
        <li><strong>Walk it</strong> opens the stage before you save it. Your stages are saved on this device only.</li>
      </ul>
      <p class="hint">A slide clicker's forward button starts and stops a run from where you stand. Camera pictures stay on your computer and are never saved. The camera's first use downloads about 20 MB.</p>
    </section>

    <section id="how-phone" class="howto">
      <h3>Phone tips</h3>
      <ul class="prose">
        <li><strong>Install it:</strong> Android Chrome menu, then Add to Home screen. iPhone Safari Share, then Add to Home Screen. It then works with no signal.</li>
        <li><strong>No sound on iPhone?</strong> Turn the ring switch off silent, and turn the volume up.</li>
        <li><strong>Settings</strong> (button at the top right): start delay, beep sound, volume, and voice callouts on or off. The <strong>Voice Callouts</strong> switch at the bottom of a drill or routine page, and on the run screen, turns callouts on or off in one tap.</li>
        <li><strong>Beep sounds:</strong> pick one in Settings; tapping a sound plays it. Every drill and the Timer use it.
          <ul>
            <li><strong>Classic</strong>, 1000 Hz. The default.</li>
            <li><strong>Low and mellow</strong>, 520 Hz. The softest on the ears.</li>
            <li><strong>Chime</strong>, 880 Hz. Rings and fades out.</li>
            <li><strong>Wood block</strong>. A short tap.</li>
            <li><strong>Sharp</strong>, 3000 Hz, like a shot timer. The easiest to hear over noise or ear protection.</li>
          </ul></li>
        <li>On a computer it works in any browser too.</li>
      </ul>
    </section>`);
}

function notFound(msg, href, label) {
  view(`<p class="hint">${esc(msg)}</p><a class="back" href="${href}">‹ ${esc(label)}</a>`);
}

// ---------- stages ----------
// Loaded the first time you open the tab, so the drills start just as fast without it.
let stagesLoading = null;
function renderStagesTab(show) {
  const hash = location.hash;
  stagesLoading ??= import('./stages/ui.js').then(ui => {
    ui.init({
      store, view, notice, notFound, route, keepAwake, beepOpts, delayRange, cls, esc,
      talk: () => state.settings.voice && voice.supported,
    });
    return ui;
  });
  stagesLoading.then(ui => { if (location.hash === hash) show(ui); }, () => {
    stagesLoading = null;
    if (location.hash === hash) view('<p class="hint">Couldn\'t load the stages. Check your connection, then open this tab again.</p>');
  });
}

// ---------- router ----------
let lastHash = '';
function route(scroll = true) {
  if (!state.book) return;
  const [, name = 'drills', a = '', b = ''] = (location.hash || '#/drills').split('/');
  // A mangled link (a cut-off %XX) can't be decoded: use it as written, which finds nothing.
  const decode = x => { try { return decodeURIComponent(x); } catch { return x; } };
  const id = decode(a), id2 = decode(b);
  const tab = {
    drill: 'drills', 'drill-edit': 'drills', routine: 'routines', 'routine-edit': 'routines', wall: 'instructions', stage: 'stages', 'stage-edit': 'stages',
  }[name] || name;
  document.querySelectorAll('.tabs a').forEach(t => t.setAttribute('aria-current', t.dataset.tab === tab ? 'page' : 'false'));
  $('#view').onclick = null;
  lockClasses(name === 'drill' && !!drillById(id)?.exercise);
  ({
    drills: renderDrills, drill: () => renderDrill(id), 'drill-edit': () => renderDrillEdit(id, id2),
    routines: renderRoutines, routine: () => renderRoutine(id), 'routine-edit': () => renderRoutineEdit(id, id2),
    stages: () => renderStagesTab(ui => ui.renderStages()), stage: () => renderStagesTab(ui => ui.renderStage(id)),
    'stage-edit': () => renderStagesTab(ui => ui.renderStageEdit(id, id2)),
    timer: renderTimer, instructions: renderInstructions, wall: renderInstructions,
  }[name] || renderDrills)();
  const section = tab === 'instructions' && id && document.getElementById('how-' + id);
  if (section) section.scrollIntoView({ block: 'start' });
  else if (scroll && location.hash !== lastHash) window.scrollTo(0, 0);
  lastHash = location.hash;
}

// ---------- voice callouts on/off, one tap ----------
// The same setting as the checkbox in Settings. Takes effect from the next callout.
function voiceBtn() {
  if (!voice.supported) return '';
  const on = !!state.settings.voice;
  return `<button type="button" class="voice-switch" role="switch" data-voice aria-checked="${on}">
    <span class="vs-label">Voice Callouts</span>
    <span class="vs-state">${on ? 'On' : 'Off'}</span>
    <span class="vs-track" aria-hidden="true"><span class="vs-thumb"></span></span></button>`;
}
const voiceRow = () => (voice.supported ? `<div class="voice-row">${voiceBtn()}</div>` : '');
function toggleVoice() {
  const on = !state.settings.voice;
  state.settings = { ...state.settings, voice: on };
  store.set('settings', state.settings);
  if (on) voice.prime(); // inside the tap, so the phone allows the next callout
  else voice.stop();
  document.querySelectorAll('[data-voice]').forEach(b => {
    b.setAttribute('aria-checked', String(on));
    b.querySelector('.vs-state').textContent = on ? 'On' : 'Off';
  });
}
document.addEventListener('click', e => { if (e.target.closest('[data-voice]')) toggleVoice(); });

// ---------- run screen ----------
function keepAwake() {
  let lock = null, live = true;
  const get = async () => {
    try {
      if (!live || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
      const l = await navigator.wakeLock.request('screen');
      if (live) lock = l; else l.release().catch(() => {}); // closed while asking
    } catch { /* not allowed; the screen may dim */ }
  };
  const onVis = () => { if (document.visibilityState === 'visible') get(); };
  document.addEventListener('visibilitychange', onVis);
  get();
  return { release() { live = false; document.removeEventListener('visibilitychange', onVis); lock?.release().catch(() => {}); } };
}

function openRun(plan) {
  const el = $('#run');
  const run = { step: 0, ctrl: null, phase: null, raf: 0, shown: '', starting: null };
  history.pushState({ run: true }, '');
  el.hidden = false;
  document.body.classList.add('running');
  const wake = keepAwake();
  const onPop = () => close(true);
  addEventListener('popstate', onPop);

  const talk = () => state.settings.voice && voice.supported;
  const say = text => { if (talk()) voice.say(text); };

  function close(fromPop = false) {
    run.ctrl?.abort();
    voice.stop();
    cancelAnimationFrame(run.raf);
    removeEventListener('popstate', onPop);
    wake.release();
    el.hidden = true;
    el.innerHTML = '';
    document.body.classList.remove('running');
    if (!fromPop) history.back();
    route(false);
  }

  function screen(html, handlers) {
    cancelAnimationFrame(run.raf);
    el.innerHTML = html;
    el.querySelector('.run-top')?.insertAdjacentHTML('beforeend', voiceBtn());
    const shownAt = performance.now();
    el.onclick = e => {
      // The second tap of a double tap would land on this new screen's buttons (like Stop).
      if (performance.now() - shownAt < 400) return;
      const b = e.target.closest('[data-act]');
      if (b && handlers[b.dataset.act]) handlers[b.dataset.act]();
    };
    el.querySelector('[data-focus]')?.focus({ preventScroll: true });
  }

  // Routines pause between drills so you can set up for the next one.
  function upNext(heading, speak = true) {
    const s = plan.steps[run.step];
    const d = s.drill;
    screen(`
      <div class="run-top"><span>${esc(plan.title)}</span><span>Drill ${run.step + 1} of ${plan.steps.length}</span></div>
      <div class="next">
        <p class="next-head">${esc(heading)}</p>
        <h2 class="title">${esc(s.title)} <span class="times">× ${s.reps}</span></h2>
        ${d ? miniWall(d.uses) : ''}
        ${d ? `<dl class="panel"><dt>Start</dt><dd>${esc(d.start)}</dd><dt>Do</dt><dd>${esc(d.do)}</dd></dl>` : ''}
        <p class="next-par">${s.beeps ? `${stringsText(s)}${levelNote(s.drill)}, no par` : `Par ${fmtPars(s.getPars())}`}</p>
      </div>
      <div class="run-actions">
        <button type="button" class="ghost" data-act="end">End routine</button>
        <button type="button" class="ghost" data-act="skip">Skip</button>
        <button type="button" class="go" data-act="start" data-focus>Start</button>
      </div>`, {
      end: () => close(),
      skip: () => advance(),
      start: () => go(),
    });
    if (run.step > 0 && speak) say(`Next: ${s.title}. ${s.reps} ${s.beeps ? 'strings' : 'reps'}.`);
  }

  function advance() {
    run.step++;
    if (run.step < plan.steps.length) upNext('Up next');
    else finished();
  }

  function finished(stopped = false) {
    const routine = plan.routine;
    screen(`
      <div class="run-top"><span>${esc(plan.title)}</span><span></span></div>
      <div class="next">
        <p class="next-head">${stopped ? 'Stopped' : routine ? 'Routine done' : 'Drill done'}</p>
        <h2 class="title">${esc(plan.title)}</h2>
        ${routine ? '' : plan.steps[0].beeps
          ? `${stopped ? '' : '<p class="hint">Did the dot stay still on every press? Run it again until it does.</p>'}`
          : `<p class="next-par">Par ${fmtPars(plan.steps[0].getPars())}</p>
          ${stopped ? '' : '<p class="hint">Made 7 or 8 of 10 clean? Drop the par 0.1 next time.</p>'}`}
      </div>
      <div class="run-actions">
        <button type="button" class="ghost" data-act="close" ${routine ? 'data-focus' : ''}>Close</button>
        ${routine ? '' : '<button type="button" class="go" data-act="again" data-focus>Run again</button>'}
      </div>`, {
      close: () => close(),
      again: () => { run.step = 0; go(); },
    });
    if (!stopped) say(routine ? 'Routine done.' : 'Drill done.');
  }

  // The sound was cut off mid-drill (a call, Siri, the screen locking). Pick up the same rep.
  function paused(rep) {
    const s = plan.steps[run.step];
    screen(`
      <div class="run-top"><span>${esc(s.title)}</span><span>${s.beeps ? 'String' : 'Rep'} ${rep} of ${s.reps}</span></div>
      <div class="next">
        <p class="next-head">Paused</p>
        <h2 class="title">The sound was cut off</h2>
        <p class="lede">A call, Siri, locking the screen or switching apps stops the beeps. Tap Resume to run ${s.beeps ? 'string' : 'rep'} ${rep} again.</p>
      </div>
      <div class="run-actions">
        <button type="button" class="ghost" data-act="close">${plan.routine ? 'End routine' : 'Close'}</button>
        <button type="button" class="go" data-act="resume" data-focus>Resume</button>
      </div>`, {
      close: () => close(),
      resume: () => go(rep),
    });
  }

  function problem(heading, text, retryRep) {
    screen(`
      <div class="run-top"><span>${esc(plan.title)}</span><span></span></div>
      <div class="next">
        <p class="next-head">${esc(heading)}</p>
        <p class="lede">${esc(text)}</p>
      </div>
      <div class="run-actions">
        <button type="button" class="ghost" data-act="close" ${retryRep ? '' : 'data-focus'}>Close</button>
        ${retryRep ? '<button type="button" class="go" data-act="retry" data-focus>Try again</button>' : ''}
      </div>`, {
      close: () => close(),
      retry: () => go(retryRep),
    });
  }

  async function go(fromRep = 1) {
    // A second tap while the sound is still turning on. (If that start was stopped, go ahead.)
    if (run.starting && !run.starting.signal.aborted) return;
    const s = plan.steps[run.step];
    if (talk()) voice.prime(); // must happen inside the tap, before any await
    run.ctrl?.abort();
    const ctrl = run.ctrl = run.starting = new AbortController();
    run.phase = null;
    run.shown = '';
    screen(`
      <div class="run-top"><span>${esc(s.title)}</span></div>
      <div class="stage">
        <div class="paster" data-phase="lead">
          <span class="big">Ready</span>
        </div>
        <p class="cap">Hold still for the beep</p>
      </div>
      <p class="rep">Get set</p>
      ${s.beeps
        ? `<p class="run-par">No par. Press on every beep.</p>
      <div class="run-actions">
        <button type="button" class="stop" data-act="stop" data-focus>Stop</button>
      </div>`
        : `<p class="run-par">Par <strong>${fmtPars(s.getPars())}</strong></p>
      <div class="run-actions three">
        <button type="button" class="adj" data-act="down" aria-label="Lower par by a tenth">−0.1</button>
        <button type="button" class="stop" data-act="stop" data-focus>Stop</button>
        <button type="button" class="adj" data-act="up" aria-label="Raise par by a tenth">+0.1</button>
      </div>`}`, {
      down: () => { s.adjust(-0.1); showPar(); },
      up: () => { s.adjust(0.1); showPar(); },
      stop: () => { ctrl.abort(); voice.stop(); plan.routine ? upNext('Stopped. Run it again or move on', false) : finished(true); },
    });
    // A par change applies from the next rep's start beep.
    const showPar = () => { el.querySelector('.run-par strong').textContent = fmtPars(s.getPars()); };
    draw();
    try {
      try { await unlock(); } finally { if (run.starting === ctrl) run.starting = null; }
      if (ctrl.signal.aborted) return; // stopped or closed while the sound turned on
      await runDrill({
        getPars: s.getPars, delay: delayRange(), reps: s.reps, rest: s.rest, fromRep,
        beep: beepOpts(), signal: ctrl.signal, onPhase: p => { run.phase = p; }, beeps: s.beeps ? beepsFor(s.drill) : null,
        // Checked at every rep, so the Voice Callouts switch takes effect from the next callout.
        announce: voice.supported ? (rep, reps) => {
          if (!talk()) return Promise.resolve();
          const unit = s.beeps ? 'string' : 'rep';
          return voice.say(rep === 1 ? `${s.title}. ${reps > 1 ? `${reps} ${unit}s. ` : ''}Standby.`
            : rep === reps ? `Last ${unit}. Standby.` : `${s.beeps ? 'String' : 'Rep'} ${rep}. Standby.`);
        } : null,
      });
    } catch (e) {
      if (e.name === 'AbortError' || ctrl.signal.aborted) return;
      ctrl.abort();
      voice.stop();
      if (e.name === 'AudioInterrupted') return paused(run.phase?.rep || fromRep);
      if (e.name === 'AudioUnavailable') {
        return problem('No sound', 'The phone wouldn\'t turn the sound on. Tap Try again. If it still won\'t, close the app fully and reopen it.', run.phase?.rep || fromRep);
      }
      if (e.name === 'BadPars') return problem('Can\'t time this drill', `${s.title} has no par time the timer can use. Fix its par, then start it again.`);
      throw e;
    }
    if (ctrl.signal.aborted) return;
    if (plan.routine) advance(); else finished();
  }

  function draw() {
    const p = run.phase;
    const box = el.querySelector('.paster');
    if (!box) return;
    let big = 'Ready', cap = 'Hold still for the beep', phase = 'lead';
    if (p) {
      const t = now();
      phase = p.phase;
      el.querySelector('.rep').textContent = `${plan.steps[run.step].beeps ? 'String' : 'Rep'} ${p.rep} of ${p.reps}`;
      if (p.phase === 'announce') { big = 'Ready'; cap = 'Standby'; phase = 'ready'; }
      else if (p.phase === 'ready') { big = 'Ready'; cap = 'Wait for the beep'; }
      else if (p.phase === 'beeps') {
        const n = p.beepTimes.length;
        const heard = p.beepTimes.filter(x => x <= t).length;
        const done = t >= p.beepTimes[n - 1] + 0.2; // after the last beep has played
        big = String(heard);
        cap = done ? 'String done' : `Beep ${heard} of ${n}`;
        phase = done ? 'par' : 'go';
      }
      else if (p.phase === 'go') {
        const last = p.pars[p.pars.length - 1];
        const e = Math.min(Math.max(0, t - p.start), last);
        big = fmt(e);
        cap = e >= last ? 'Call your shot' : 'Go';
        if (e >= last) phase = 'par';
      } else if (p.phase === 'rest') { big = String(Math.max(0, Math.ceil(p.until - t))); cap = 'Rest'; }
    }
    const key = phase + big + cap;
    if (key !== run.shown) {
      run.shown = key;
      box.dataset.phase = phase;
      box.querySelector('.big').textContent = big;
      el.querySelector('.cap').textContent = cap;
    }
    run.raf = requestAnimationFrame(draw);
  }

  if (plan.routine) upNext('First up'); else go();
}

// ---------- settings ----------
function openSettings() {
  const dlg = $('#settings');
  const s = state.settings;
  const CLEAR_LABEL = 'Reset all my pars to the book';
  let clearPars = false;
  dlg.innerHTML = `
    <form method="dialog" class="form" id="settings-form" novalidate>
      <h2 class="title">Settings</h2>
      <label>Start delay, seconds
        <input name="delay" inputmode="decimal" autocomplete="off" value="${esc(s.delay)}">
        <small>A range like 2-4 picks a random delay each rep. One number like 3 is fixed.</small></label>
      <fieldset><legend>Beep</legend>
        ${Object.entries(SOUNDS).map(([k, v]) => `<label class="radio"><input type="radio" name="pitch" value="${k}" ${soundName(s.pitch) === k ? 'checked' : ''}> ${esc(v.label)}${k === DEFAULT_SOUND ? ' (default)' : ''}</label>`).join('')}
        <small>Tap a sound to hear it.</small>
      </fieldset>
      <label>Volume<input name="volume" type="range" min="0.1" max="1" step="0.05" value="${s.volume}"></label>
      <div><button type="button" class="voice-switch" role="switch" data-voice-setting aria-checked="${!!s.voice && voice.supported}" ${voice.supported ? '' : 'disabled'}>
        <span class="vs-label">Voice Callouts</span>
        <span class="vs-state">${s.voice && voice.supported ? 'On' : 'Off'}</span>
        <span class="vs-track" aria-hidden="true"><span class="vs-thumb"></span></span></button>
        <small>Says the rep number and "Standby" before each rep.</small></div>
      ${voice.supported ? '' : '<p class="hint">This browser can\'t speak, so voice callouts are off.</p>'}
      <button type="button" class="ghost" data-test>Play test beep</button>
      <p class="hint">No sound on iPhone? Turn the ring switch off silent.</p>
      <button type="button" class="ghost danger" data-clear aria-pressed="false">${CLEAR_LABEL}</button>
      <p class="error" role="alert" hidden></p>
      <div class="dialog-actions">
        <button type="button" class="ghost" data-cancel>Cancel</button>
        <button type="submit" class="go">Save</button>
      </div>
    </form>`;
  const form = $('#settings-form');
  const err = $('.error', form);
  const voiceSw = $('[data-voice-setting]', form);
  const read = () => {
    const f = new FormData(form);
    return { delay: String(f.get('delay')).trim() || '2-4', pitch: f.get('pitch'), volume: Number(f.get('volume')),
      voice: voice.supported ? voiceSw.getAttribute('aria-checked') === 'true' : !!s.voice };
  };
  const fail = text => { err.textContent = text; err.hidden = false; };
  // Picking a sound plays it, so you can compare them.
  form.onchange = e => {
    if (e.target.name !== 'pitch') return;
    const r = read();
    testBeep({ sound: soundName(r.pitch), vol: r.volume }).catch(() => {});
  };
  form.onclick = e => {
    if (e.target.closest('[data-cancel]')) { dlg.close(); return; }
    // Like the rest of Settings, the switch here only takes effect on Save.
    if (e.target.closest('[data-voice-setting]')) {
      const on = voiceSw.getAttribute('aria-checked') !== 'true';
      voiceSw.setAttribute('aria-checked', String(on));
      $('.vs-state', voiceSw).textContent = on ? 'On' : 'Off';
      return;
    }
    if (e.target.closest('[data-test]')) {
      const r = read();
      const talkToo = r.voice && voice.supported;
      err.hidden = true;
      if (talkToo) voice.prime();
      unlock() // starts inside the tap, which phones require
        .then(() => talkToo && voice.say('Rep 1. Standby.'))
        .then(() => testBeep({ sound: soundName(r.pitch), vol: r.volume }))
        .catch(() => fail('The phone wouldn\'t turn the sound on. Try again, or close the app fully and reopen it.'));
    }
    // Like everything else here, the reset happens on Save, so Cancel still cancels it.
    const clear = e.target.closest('[data-clear]');
    if (clear) {
      clearPars = !clearPars;
      clear.textContent = clearPars ? 'Your pars will reset when you tap Save. Tap to undo' : CLEAR_LABEL;
      clear.setAttribute('aria-pressed', String(clearPars));
    }
  };
  // Save is the form's only submit button, so Enter in the delay box saves too.
  form.onsubmit = e => {
    e.preventDefault();
    const next = read();
    try {
      const [lo, hi] = parseDelay(next.delay);
      next.delay = lo === hi ? String(lo) : `${lo}-${hi}`;
    } catch (ex) {
      return fail(ex.message);
    }
    state.settings = next;
    store.set('settings', next);
    if (clearPars) store.set('pars', {});
    dlg.close();
  };
  dlg.onclose = refresh;
  dlg.showModal();
}

// ---------- start ----------
async function start() {
  renderClasses();
  $('#settings-btn').onclick = openSettings;
  addEventListener('hashchange', () => route());
  try {
    const res = await fetch('DRILLS.md', { cache: 'no-cache' });
    if (!res.ok) throw new Error(res.status);
    state.book = parseDrills(await res.text());
  } catch {
    view(`<p class="hint">Couldn't load the drill list. Check your connection, then reopen the app.</p>`);
    return;
  }
  for (const p of state.book.problems) console.warn(`DRILLS.md: ${p.title}: ${p.message}`);
  rebuild();
  route();
}

start();

// Offline support. A new version downloads in the background as a full set,
// then waits until you tap Reload, so the app never mixes old and new files.
if ('serviceWorker' in navigator) {
  addEventListener('load', async () => {
    let reg;
    try { reg = await navigator.serviceWorker.register('sw.js'); } catch { return; }
    let asked = false;
    const offer = w => {
      if (!w || !navigator.serviceWorker.controller) return; // first install: nothing old to replace
      notice('Update available.', {
        action: 'Tap to reload',
        onAction: () => { asked = true; w.postMessage('skip-waiting'); },
      });
    };
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (asked) location.reload(); });
    if (reg.waiting) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
    });
    // An installed app can stay open for days: look for a new version when it comes back.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  });
}
