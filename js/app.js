import { parseDrills, CLASSES, parsePars, parseDelay, shiftPars, ParError, MAX_REPS, MAX_REST } from './drills.js';
import { unlock, runDrill, testBeep, now } from './timer.js';

// ---------- storage ----------
const store = {
  get(k, d) {
    try { const v = localStorage.getItem('df:' + k); return v == null ? d : JSON.parse(v); }
    catch { return d; }
  },
  set(k, v) { localStorage.setItem('df:' + k, JSON.stringify(v)); },
};

const state = {
  doc: null,
  cls: store.get('class', null),
  settings: { delay: '2-4', pitch: 'soft', volume: 0.8, ...store.get('settings', {}) },
};
const cls = () => state.cls || 'B';

// ---------- helpers ----------
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => n.toFixed(2);
const fmtPars = a => (a && a.length ? a.map(fmt).join(' / ') : '-');
const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < 1e-9);
const drillById = id => state.doc.drills.find(d => d.id === id);
const routineById = id => state.doc.routines.find(r => r.id === id);

function bookPars(d) { return d.pars[cls()] || d.pars.GM || [1]; }
function parFor(d) {
  const mine = store.get('pars', {})[`${d.id}:${cls()}`];
  return mine || bookPars(d);
}
function setPar(d, pars) {
  const all = store.get('pars', {});
  const key = `${d.id}:${cls()}`;
  if (same(pars, bookPars(d))) delete all[key]; else all[key] = pars;
  store.set('pars', all);
}

const beepOpts = () => ({ freq: state.settings.pitch === 'sharp' ? 3000 : 1000, vol: Number(state.settings.volume) });
function delayRange() {
  try { return parseDelay(state.settings.delay); } catch { return [2, 4]; }
}

// Tiny Markdown for the wall notes: paragraphs, bold, images, hard line breaks.
function md(text) {
  return text.split(/\n\s*\n/).map(block => {
    let h = esc(block.trim());
    h = h.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1">');
    h = h.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    h = h.replace(/ {2,}\n/g, '<br>').replace(/\n/g, ' ');
    return h.startsWith('<img') ? `<figure>${h}</figure>` : `<p>${h}</p>`;
  }).join('');
}

function miniWall(uses) {
  const t = (id, kind) => `<div class="mw-t${uses.has(id) ? ' on' : ''}"><span class="mw-shape ${kind}"></span><span class="mw-label">${id}</span></div>`;
  const label = uses.size ? `Targets used: ${[...uses].join(', ')}` : 'Targets: see notes';
  return `<div class="mini-wall" role="img" aria-label="${label}">${t('T1', 'big')}${t('T2', 'one')}${t('T3', 'half')}${t('T4', 'big')}</div>`;
}

// ---------- header ----------
function renderClasses() {
  const box = $('.classes');
  box.innerHTML = CLASSES.map(c =>
    `<button type="button" role="radio" aria-checked="${c === state.cls}" data-cls="${c}">${c}</button>`).join('');
  box.onclick = e => {
    const b = e.target.closest('[data-cls]');
    if (!b) return;
    state.cls = b.dataset.cls;
    store.set('class', state.cls);
    renderClasses();
    route(false);
  };
}

// ---------- views ----------
const view = html => { $('#view').innerHTML = html; };

function classHint() {
  return state.cls ? '' : `<p class="hint">Pars below are for class B. Tap your class at the top to set them for you.</p>`;
}

function renderDrills() {
  const groups = [];
  for (const d of state.doc.drills) {
    let g = groups.find(x => x.name === d.category);
    if (!g) groups.push(g = { name: d.category, drills: [] });
    g.drills.push(d);
  }
  view(classHint() + groups.map(g => `
    <section class="group">
      <h2 class="group-name">${esc(g.name)}</h2>
      <ul class="rows">${g.drills.map(d => {
        const mine = parFor(d), changed = !same(mine, bookPars(d));
        return `<li><a class="row" href="#/drill/${encodeURIComponent(d.id)}">
          <span class="row-main"><span class="row-title">${esc(d.title)}</span>
          <span class="row-sub">${d.reps} reps${d.uses.size ? `, ${[...d.uses].join(' ')}` : ''}</span></span>
          <span class="row-par${changed ? ' mine' : ''}">${fmtPars(mine)}</span></a></li>`;
      }).join('')}</ul>
    </section>`).join(''));
}

function renderDrill(id) {
  const d = drillById(id);
  if (!d) return notFound('That drill isn\'t in the list anymore.', '#/drills', 'All drills');
  const pars = parFor(d), book = bookPars(d), changed = !same(pars, book);
  view(`
    <a class="back" href="#/drills">‹ All drills</a>
    <h2 class="title">${esc(d.title)}</h2>
    ${miniWall(d.uses)}
    <section class="par" aria-live="polite">
      <button type="button" class="adj" data-adj="-0.1" aria-label="Lower par by a tenth">−0.1</button>
      <div class="par-read">
        <div class="par-num${pars.length > 1 ? ' multi' : ''}">${fmtPars(pars)}</div>
        <div class="par-cap">Your par, class ${cls()}${changed
          ? `<br>Book par ${fmtPars(book)} <button type="button" class="link" data-reset>Reset</button>` : ''}</div>
      </div>
      <button type="button" class="adj" data-adj="0.1" aria-label="Raise par by a tenth">+0.1</button>
    </section>
    <dl class="panel">
      <dt>Targets</dt><dd>${esc(d.targets)}</dd>
      <dt>Start</dt><dd>${esc(d.start)}</dd>
      <dt>Do</dt><dd>${esc(d.do)}</dd>
      <dt>Reps</dt><dd>${d.reps} reps, ${d.rest}s rest between reps</dd>
    </dl>
    <div class="cta"><button type="button" class="go" data-start>Start drill</button></div>`);
  $('#view').onclick = e => {
    const adj = e.target.closest('[data-adj]');
    if (adj) { setPar(d, shiftPars(parFor(d), Number(adj.dataset.adj))); return renderDrill(id); }
    if (e.target.closest('[data-reset]')) { setPar(d, bookPars(d)); return renderDrill(id); }
    if (e.target.closest('[data-start]')) openRun({ title: d.title, steps: [drillStep(d, d.reps)] });
  };
}

function drillStep(d, reps) {
  return {
    title: d.title, drill: d, reps, rest: d.rest,
    getPars: () => parFor(d),
    adjust: delta => setPar(d, shiftPars(parFor(d), delta)),
  };
}

function renderRoutines() {
  view(classHint() + `<ul class="rows">${state.doc.routines.map(r => {
    const reps = r.steps.reduce((n, s) => n + s.reps, 0);
    return `<li><a class="row" href="#/routine/${encodeURIComponent(r.id)}">
      <span class="row-main"><span class="row-title">${esc(r.title)}</span>
      <span class="row-sub">${esc(r.about)}</span></span>
      <span class="row-count">${r.steps.length} drills<br>${reps} reps</span></a></li>`;
  }).join('')}</ul>`);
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
          <span class="step-meta">× ${s.reps}, par ${fmtPars(parFor(s.drill))}</span></a></li>`
      : `<li class="missing"><span>${esc(s.title)}</span><span class="step-meta">Not found in the drill list</span></li>`).join('')}
    </ol>
    ${missing.length ? `<p class="hint">Steps marked "not found" will be skipped. Check their names in DRILLS.md.</p>` : ''}
    <div class="cta"><button type="button" class="go" data-start>Start routine</button></div>`);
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
    <p class="lede">Your own par, like the bot's <code>/par</code>. Random delay, start beep, then a double beep at each par.</p>
    <form class="form" id="timer-form" novalidate>
      <label>Par times, in seconds
        <input name="par" inputmode="decimal" autocomplete="off" value="${esc(saved.par)}">
        <small>One par like 2.5, or up to five like 1.5, 3</small></label>
      <div class="two">
        <label>Reps<input name="reps" type="number" inputmode="numeric" min="1" max="${MAX_REPS}" value="${saved.reps}"></label>
        <label>Rest, seconds<input name="rest" type="number" inputmode="decimal" min="0" max="${MAX_REST}" step="0.5" value="${saved.rest}"></label>
      </div>
      <p class="hint">Start delay is random ${esc(state.settings.delay)}s. Change it in Settings.</p>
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

function renderWall() {
  view(`
    <h2 class="title">Standard wall</h2>
    <div class="prose">${md(state.doc.wall)}</div>
    <h2 class="title small">Setting your par</h2>
    <div class="prose">${md(state.doc.howto)}</div>`);
}

function notFound(msg, href, label) {
  view(`<p class="hint">${esc(msg)}</p><a class="back" href="${href}">‹ ${esc(label)}</a>`);
}

// ---------- router ----------
let lastHash = '';
function route(scroll = true) {
  if (!state.doc) return;
  const [, name = 'drills', arg = ''] = (location.hash || '#/drills').split('/');
  const id = decodeURIComponent(arg);
  const tab = { drill: 'drills', routine: 'routines' }[name] || name;
  document.querySelectorAll('.tabs a').forEach(a => a.setAttribute('aria-current', a.dataset.tab === tab ? 'page' : 'false'));
  $('#view').onclick = null;
  ({
    drills: renderDrills, drill: () => renderDrill(id),
    routines: renderRoutines, routine: () => renderRoutine(id),
    timer: renderTimer, wall: renderWall,
  }[name] || renderDrills)();
  if (scroll && location.hash !== lastHash) window.scrollTo(0, 0);
  lastHash = location.hash;
}

// ---------- run screen ----------
function keepAwake() {
  let lock = null, live = true;
  const get = async () => {
    try { if (live && 'wakeLock' in navigator && document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen'); }
    catch { /* not allowed; the screen may dim */ }
  };
  const onVis = () => { if (document.visibilityState === 'visible') get(); };
  document.addEventListener('visibilitychange', onVis);
  get();
  return { release() { live = false; document.removeEventListener('visibilitychange', onVis); lock?.release().catch(() => {}); } };
}

function openRun(plan) {
  const el = $('#run');
  const run = { step: 0, ctrl: null, phase: null, raf: 0, shown: '' };
  history.pushState({ run: true }, '');
  el.hidden = false;
  document.body.classList.add('running');
  const wake = keepAwake();
  const onPop = () => close(true);
  addEventListener('popstate', onPop);

  function close(fromPop = false) {
    run.ctrl?.abort();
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
    el.onclick = e => {
      const b = e.target.closest('[data-act]');
      if (b && handlers[b.dataset.act]) handlers[b.dataset.act]();
    };
    el.querySelector('[data-focus]')?.focus();
  }

  // Routines pause between drills so you can set up for the next one.
  function upNext(heading) {
    const s = plan.steps[run.step];
    const d = s.drill;
    screen(`
      <div class="run-top"><span>${esc(plan.title)}</span><span>Drill ${run.step + 1} of ${plan.steps.length}</span></div>
      <div class="next">
        <p class="next-head">${esc(heading)}</p>
        <h2 class="title">${esc(s.title)} <span class="times">× ${s.reps}</span></h2>
        ${d ? miniWall(d.uses) : ''}
        ${d ? `<dl class="panel"><dt>Start</dt><dd>${esc(d.start)}</dd><dt>Do</dt><dd>${esc(d.do)}</dd></dl>` : ''}
        <p class="next-par">Par ${fmtPars(s.getPars())}</p>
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
        ${routine ? '' : `<p class="next-par">Par ${fmtPars(plan.steps[0].getPars())}</p>
          ${stopped ? '' : '<p class="hint">Made 7 or 8 of 10 clean? Drop the par 0.1 next time.</p>'}`}
      </div>
      <div class="run-actions">
        <button type="button" class="ghost" data-act="close" ${routine ? 'data-focus' : ''}>Close</button>
        ${routine ? '' : '<button type="button" class="go" data-act="again" data-focus>Run again</button>'}
      </div>`, {
      close: () => close(),
      again: () => { run.step = 0; go(); },
    });
  }

  async function go() {
    const s = plan.steps[run.step];
    await unlock();
    run.ctrl = new AbortController();
    run.phase = null;
    run.shown = '';
    screen(`
      <div class="run-top"><span>${esc(s.title)}</span><span class="rep">Get set</span></div>
      <div class="stage">
        <div class="paster" data-phase="lead">
          <span class="big">Ready</span>
        </div>
        <p class="cap">Hold still for the beep</p>
      </div>
      <p class="run-par">Par <strong>${fmtPars(s.getPars())}</strong></p>
      <div class="run-actions three">
        <button type="button" class="adj" data-act="down" aria-label="Lower par by a tenth">−0.1</button>
        <button type="button" class="stop" data-act="stop" data-focus>Stop</button>
        <button type="button" class="adj" data-act="up" aria-label="Raise par by a tenth">+0.1</button>
      </div>`, {
      down: () => { s.adjust(-0.1); showPar(); },
      up: () => { s.adjust(0.1); showPar(); },
      stop: () => { run.ctrl.abort(); plan.routine ? upNext('Stopped. Run it again or move on') : finished(true); },
    });
    // A par change applies from the next rep's start beep.
    const showPar = () => { el.querySelector('.run-par strong').textContent = fmtPars(s.getPars()); };
    draw();
    try {
      await runDrill({
        getPars: s.getPars, delay: delayRange(), reps: s.reps, rest: s.rest,
        beep: beepOpts(), signal: run.ctrl.signal, onPhase: p => { run.phase = p; },
      });
    } catch (e) {
      if (e.name === 'AbortError') return;
      throw e;
    }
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
      el.querySelector('.rep').textContent = `Rep ${p.rep} of ${p.reps}`;
      if (p.phase === 'ready') { big = 'Ready'; cap = 'Wait for the beep'; }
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
  dlg.innerHTML = `
    <form method="dialog" class="form" id="settings-form" novalidate>
      <h2 class="title">Settings</h2>
      <label>Start delay, seconds
        <input name="delay" inputmode="decimal" autocomplete="off" value="${esc(s.delay)}">
        <small>A range like 2-4 picks a random delay each rep. One number like 3 is fixed.</small></label>
      <fieldset><legend>Beep</legend>
        <label class="radio"><input type="radio" name="pitch" value="soft" ${s.pitch !== 'sharp' ? 'checked' : ''}> Soft, 1000 Hz, same as the bot</label>
        <label class="radio"><input type="radio" name="pitch" value="sharp" ${s.pitch === 'sharp' ? 'checked' : ''}> Sharp, 3000 Hz, like a shot timer</label>
      </fieldset>
      <label>Volume<input name="volume" type="range" min="0.1" max="1" step="0.05" value="${s.volume}"></label>
      <button type="button" class="ghost" data-test>Play test beep</button>
      <p class="hint">No sound on iPhone? Turn the ring switch off silent.</p>
      <button type="button" class="ghost danger" data-clear>Reset all my pars to the book</button>
      <p class="error" role="alert" hidden></p>
      <div class="dialog-actions">
        <button value="cancel" class="ghost" formnovalidate>Cancel</button>
        <button value="save" class="go" data-save>Save</button>
      </div>
    </form>`;
  const form = $('#settings-form');
  const read = () => {
    const f = new FormData(form);
    return { delay: String(f.get('delay')).trim() || '2-4', pitch: f.get('pitch'), volume: Number(f.get('volume')) };
  };
  form.onclick = e => {
    if (e.target.closest('[data-test]')) testBeep({ freq: read().pitch === 'sharp' ? 3000 : 1000, vol: read().volume });
    if (e.target.closest('[data-clear]') && confirm('Reset every par you changed back to the book par for its class?')) {
      store.set('pars', {});
      e.target.closest('[data-clear]').textContent = 'All pars reset';
    }
    if (e.target.closest('[data-save]')) {
      e.preventDefault();
      const next = read();
      try {
        const [lo, hi] = parseDelay(next.delay);
        next.delay = lo === hi ? String(lo) : `${lo}-${hi}`;
      } catch (ex) {
        $('.error', form).textContent = ex.message;
        $('.error', form).hidden = false;
        return;
      }
      state.settings = next;
      store.set('settings', next);
      dlg.close();
      route(false);
    }
  };
  dlg.onclose = () => route(false);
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
    state.doc = parseDrills(await res.text());
  } catch {
    view(`<p class="hint">Couldn't load the drill list. Check your connection, then reopen the app.</p>`);
    return;
  }
  route();
}

start();

if ('serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
