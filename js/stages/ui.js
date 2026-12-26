// The Stages tab: the list, each stage's page, and the full-screen stage with its
// walkthrough, plan, run and review. app.js loads this file the first time it's needed
// and passes in `app`: saved data, settings and helpers it shares with the drills.
import { STAGES } from './stages.js';
import { CLASSIFIERS } from './classifiers.js';
import { briefFor } from './brief.js';
import { cleanStages, isMine, refitPlan } from './custom.js';
import { renderBuilder } from './builder.js';
import {
  wallEnds, visibleFrom, keepInside, reach, heading, spanOf, lookDown, uncovered, roundCount, planFeet, cleanPlan, arrivals, stagePar, stageRounds, roundsFor, roomNeeded, wallBoxes, BARREL_R, mirrorWidth,
} from './rules.js';
import { castSteps } from './cast.js';
import { unlock, runDrill, now, voice } from '../timer.js';

const MAX_RUNS = 50;        // kept for each stage
const AFTER_PAR = 2;        // seconds a run keeps recording past the par
const WALK_SECONDS = 300;
const WALK_SPEED = 9;       // stage feet a second with the arrow keys
const LOOK_MS = 250;        // how quickly the view turns and tilts
const LOOK_SPEED = 0.35;    // radians a second with R and F, and twice that with Q and E
const NEAR_HOME = 2.5;      // real feet from it that mean the camera or the spot has moved a bit
const STILL = 0.25;         // real feet you can sway and still be standing still
const TURN_SPEED = 1.5;     // radians a second, the fastest the view turns by itself
const LOOK_PAST = 0.17;     // radians past the last target you can turn
const DRAG_FEET = 14;       // stage feet for a finger dragged across the whole screen
const QUIET_MS = 5000;      // on a phone, the buttons hide this long after your last touch
const HOME_FEET = 0.6;      // real feet from your start spot that count as on it

const SETUP = {
  size: { label: 'Screen size, corner to corner (inches)', note: 'A TV or any monitor.', min: 10, max: 150, step: 1, start: 65 },
  distance: { label: 'How far back you start (feet)', note: 'From the screen to your eyes.', min: 2, max: 30, step: 0.5, start: 10 },
  gain: { label: 'Stage feet for each foot you move', note: '1 is real life. At 4, a 3-foot step covers 12 feet of the stage.', min: 1, max: 10, step: 0.5, start: 4 },
  mag: { label: 'Rounds per mag', note: 'Used to work out your reloads.', min: 5, max: 40, step: 1, start: 10 },
};

let app = null;
export const init = a => { app = a; };

// The list's sections, in order.
const mine = () => cleanStages(app.store.get('my-stages', []));
const groups = () => [
  { title: 'My stages', stages: mine(), action: '<a class="small-btn" href="#/stage-edit/new">New stage</a>', empty: 'Build your own stage, or open any stage below and copy it to change it.' },
  { title: 'Built-in stages', stages: STAGES },
  { title: 'USPSA classifiers', note: 'Laid out from USPSA\'s official stage sheets, for practice. This app isn\'t made or endorsed by USPSA, and runs here don\'t count toward a classification.', stages: CLASSIFIERS },
];
const stageById = id => groups().flatMap(g => g.stages).find(s => s.id === id);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const sec = n => (Number.isInteger(n) ? String(n) : n.toFixed(1));

// ---------- saved data ----------
const object = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
function setup() {
  const saved = object(app.store.get('stage-setup', {}));
  const out = { limit: !!saved.limit, marks: saved.marks !== false, mesh: !!saved.mesh, turn: saved.turn !== false, wide: saved.wide !== false };
  for (const [k, f] of Object.entries(SETUP)) out[k] = Number.isFinite(saved[k]) && saved[k] >= f.min && saved[k] <= f.max ? saved[k] : f.start;
  return out;
}
// How much wider than true size the wide view is drawn. It shows as much as a 65-inch TV does
// from 10 feet, so it does nothing on a screen that already shows that much.
const TV = { width: 4.72, distance: 10 }; // feet
const wideBy = (width, distance) => Math.max(1, TV.width / TV.distance * distance / width);
const saveSetup = change => app.store.set('stage-setup', { ...setup(), ...change });
// The camera and your start spot carry over from stage to stage:
// {on, camera, distance, home: {u, l, turn}}, see track.js.
const savedCamera = () => object(app.store.get('stage-camera', {}));
const saveCamera = change => app.store.set('stage-camera', { ...savedCamera(), ...change });
function savedHome(camera, distance) {
  const s = savedCamera(), { u, l, turn } = object(s.home);
  return s.camera === camera && s.distance === distance && [u, l, turn].every(Number.isFinite) && l > 0 ? { u, l, turn } : null;
}
// Your own stages can change after you plan them, so their plans are checked against the layout.
const planFor = stage => (isMine(stage.id) ? refitPlan : cleanPlan)(stage, object(app.store.get('stage-plans', {}))[stage.id]);
function savePlan(stage, plan) {
  app.store.set('stage-plans', { ...object(app.store.get('stage-plans', {})), [stage.id]: plan });
}
function runsFor(stage) {
  const list = object(app.store.get('stage-runs', {}))[stage.id];
  return (Array.isArray(list) ? list : []).filter(r => r && Number.isFinite(r.par) && Number.isFinite(r.at));
}
function saveRun(stage, run) {
  app.store.set('stage-runs', { ...object(app.store.get('stage-runs', {})), [stage.id]: [run, ...runsFor(stage)].slice(0, MAX_RUNS) });
}
// A classifier shot in strings is a stage for each string. These are all of them, in order.
const stringsOf = stage => (stage.whole ? groups().flatMap(g => g.stages).filter(s => s.whole === stage.whole) : [stage]);
const bestPar = stage => runsFor(stage).filter(r => r.clean).reduce((b, r) => Math.min(b, r.par), Infinity);
function parFor(stage) {
  const p = object(app.store.get('stage-pars', {}))[`${stage.id}:${app.cls()}`];
  return Number.isFinite(p) && p >= 1 && p <= 120 ? p : stagePar(stage, app.cls());
}
function setPar(stage, par) {
  const all = { ...object(app.store.get('stage-pars', {})) }, key = `${stage.id}:${app.cls()}`;
  if (par === stagePar(stage, app.cls())) delete all[key]; else all[key] = par;
  app.store.set('stage-pars', all);
}

// A phone's own screen is too small to shoot at, so it's shown on a TV and the phone is the
// camera and the buttons.
const onPhone = () => Math.min(screen.width, screen.height) < 600;

// ---------- the list ----------
export function renderStages() {
  app.view(`
    <h2 class="title">Stages</h2>
    <p class="lede">Walk a stage on your TV or monitor, make a plan, then shoot your plan on the beep.</p>
    ${onPhone() ? '<p class="panel-note">Show your phone\'s screen on a TV, stand the phone by it, and shoot the stage there. Each stage\'s page has the steps.</p>' : ''}
    ${groups().filter(g => g.stages.length || g.empty).map(g => `<div class="group-head"><h3 class="group-name">${g.title}</h3>${g.action || ''}</div>${g.note ? `<p class="hint">${g.note}</p>` : ''}${g.stages.length ? '' : `<p class="hint empty">${g.empty}</p>`}<ul class="rows">${g.stages.filter(s => !(s.string > 1)).map(s => {
      const best = stringsOf(s).reduce((n, x) => n + bestPar(x), 0), whole = s.whole ?? s;
      return `<li><a class="row" href="#/stage/${s.id}">
        <span class="row-main"><span class="row-title">${app.esc(s.title)}</span><span class="row-sub">${plural(stageRounds(whole), 'round')}, ${plural(s.targets.length, 'target')}${s.strings ? `, ${s.strings} strings` : ''}</span></span>
        <span class="row-count">${best < Infinity ? `Best clean par<br><strong>${sec(best)}s</strong>` : 'Not shot clean yet'}</span></a></li>`;
    }).join('')}</ul>`).join('')}`);
}

// ---------- one stage's page ----------
const briefHtml = stage => `<dl class="brief">${briefFor(stage.whole ?? stage).map(p => `<div><dt>${p.name}</dt><dd>${app.esc(p.text)}</dd></div>`).join('')}</dl>`;
export function renderStage(id) {
  const stage = stageById(id);
  if (!stage) return app.notFound('That stage isn\'t in the list.', '#/stages', 'Stages');
  const s = setup(), runs = runsFor(stage), plan = planFor(stage);
  app.view(`
    <a class="back" href="#/stages">‹ Stages</a>
    <h2 class="title">${app.esc(stage.title)}</h2>
    <p class="lede">${app.esc((stage.whole ?? stage).about)}</p>
    ${stage.strings ? `<nav class="strings" aria-label="Strings">${stringsOf(stage).map(s => `<a href="#/stage/${s.id}"${s === stage ? ' aria-current="page"' : ''}>String ${s.string}</a>`).join('')}</nav>
    <p class="hint">${app.esc(stage.about)} Each string has its own plan, par and runs.</p>` : ''}
    <svg class="stage-map small" role="img" aria-label="The stage from above"></svg>
    <p class="map-key"><span class="k-cover"></span> Hard cover <span class="k-noshoot"></span> No-shoot in front</p>
    <p class="hint">${plural(stageRounds(stage), 'round')}, ${plural(stage.targets.filter(roundsFor).length, 'target')}. ${plan.length ? `Your plan: ${plural(plan.length, 'position')}.` : 'No plan yet. You make one on the stage.'}</p>
    <p class="actions b-item-actions">${isMine(stage.id) ? `<a class="small-btn" href="#/stage-edit/${stage.id}">Edit stage</a>` : ''}
      <a class="small-btn" href="#/stage-edit/new/${stage.id}">Copy it to change it</a></p>
    <h3 class="group-name">Stage brief</h3>
    ${briefHtml(stage)}
    ${stage.source ? `<p class="hint">Written for this app from classifier ${stage.source.number}. <a href="${stage.source.url}" target="_blank" rel="noopener">Official USPSA stage sheet (PDF)</a></p>` : ''}
    <h3 class="group-name">Par time</h3>
    <div class="par">
      <button type="button" class="adj" data-par="-0.5" aria-label="Lower par by half a second">−0.5</button>
      <div class="par-read"><div class="par-num" aria-live="polite">${sec(parFor(stage))}</div><div class="par-cap">Par, seconds. A starting point: change it to suit you.</div></div>
      <button type="button" class="adj" data-par="0.5" aria-label="Raise par by half a second">+0.5</button>
    </div>
    ${onPhone() ? `<h3 class="group-name">Put it on your TV</h3>${castSteps()}` : ''}
    <h3 class="group-name">${onPhone() ? 'Your TV and room' : 'Your screen and room'}</h3>
    <div class="form stage-setup">
      ${Object.entries(SETUP).map(([k, f]) => `<label>${f.label}<input type="number" inputmode="decimal" data-setup="${k}" min="${f.min}" max="${f.max}" step="${f.step}" value="${s[k]}"><small>${f.note}</small></label>`).join('')}
      <label class="check"><input type="checkbox" data-flag="limit" ${s.limit ? 'checked' : ''}> Limit the walkthrough to 5 minutes</label>
      <label class="check"><input type="checkbox" data-flag="marks" ${s.marks ? 'checked' : ''}> Show position numbers on the ground during a run</label>
      <label class="check"><input type="checkbox" data-flag="turn" ${s.turn ? 'checked' : ''}> Turn the view when I turn my upper body</label>
      <label class="check"><input type="checkbox" data-flag="wide" ${s.wide ? 'checked' : ''}> Wide view on a small screen</label>
      <p class="hint" data-wide></p>
      ${stage.walls?.length ? `<label class="check"><input type="checkbox" data-flag="mesh" ${s.mesh ? 'checked' : ''}> See-through orange mesh walls</label>
      <p class="hint">Mesh lets you see what's behind a wall, like at most matches. It still counts as a wall, so you can't shoot through it.</p>` : ''}
      <p class="hint" data-room></p>
    </div>
    <p class="safety"><strong>Dry fire only.</strong> Unloaded gun, checked twice. No live ammo in the room. Clear the floor where you'll be moving.</p>
    ${runs.length ? `<h3 class="group-name">Your runs</h3><ul class="rows">${runs.slice(0, 10).map(r => `<li class="row"><span class="row-main"><span class="row-title">${r.clean ? 'Clean' : 'Not clean'}</span><span class="row-sub">${new Date(r.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}${r.of ? `, reached ${r.reached} of ${plural(r.of, 'position')}` : ''}</span></span><span class="row-count">Par ${sec(r.par)}s</span></li>`).join('')}</ul>` : ''}
    <div class="cta"><button type="button" class="go" data-open>Open the stage</button></div>`);

  const box = document.getElementById('view');
  drawMap(box.querySelector('.stage-map'), stage, { plan });
  const room = () => {
    const now = setup(), wider = wideBy(now.size / 12 * 16 / Math.hypot(16, 9), now.distance);
    box.querySelector('[data-wide]').textContent = wider < 1.05 ? 'Your screen already shows enough of the stage at true size.'
      : `At true size your screen shows only a thin slice of the stage. The wide view shows as much as a 65-inch TV, with targets at about ${Math.round(100 / wider)}% of their true size.`;
    const r = roomNeeded(stage, now.gain), left = now.distance - r.deep;
    box.querySelector('[data-room]').textContent = `You'll need clear floor about ${Math.ceil(r.wide)} by ${Math.ceil(r.deep)} feet, side to side by front to back.`
      + (left < 2 ? ' That brings you too close to the screen. Start farther back or raise the stage feet.' : '');
  };
  room();
  box.querySelector('.stage-setup').onchange = e => {
    const f = e.target;
    if (f.dataset.flag) { saveSetup({ [f.dataset.flag]: f.checked }); return; }
    const rule = SETUP[f.dataset.setup], v = Number(f.value);
    if (f.value !== '' && v >= rule.min && v <= rule.max) saveSetup({ [f.dataset.setup]: v });
    else { f.value = setup()[f.dataset.setup]; app.notice(`Use a number from ${rule.min} to ${rule.max}.`, { timeout: 4000 }); }
    room();
  };
  box.onclick = e => {
    const b = e.target.closest('[data-par]');
    if (b) {
      setPar(stage, Math.max(1, Math.min(120, parFor(stage) + Number(b.dataset.par))));
      box.querySelector('.par-num').textContent = sec(parFor(stage));
    } else if (e.target.closest('[data-open]')) openStage(stage);
  };
}

// ---------- build or change your own stage ----------
export function renderStageEdit(id, fromId) {
  const own = id === 'new' ? null : mine().find(s => s.id === id), from = id === 'new' && fromId ? stageById(fromId) : null;
  if ((id !== 'new' && !own) || (fromId && !from)) return app.notFound('That stage isn\'t in the list.', '#/stages', 'Stages');
  renderBuilder(app, {
    key: from ? `new/${from.id}` : id, own, from, setup, open: openStage,
    back: own || from ? `#/stage/${(own || from).id}` : '#/stages',
    save: stage => app.store.set('my-stages', own ? mine().map(s => (s.id === stage.id ? stage : s)) : [stage, ...mine()]),
    remove: () => {
      app.store.set('my-stages', mine().filter(s => s.id !== own.id));
      for (const k of ['stage-plans', 'stage-runs', 'stage-pars']) {
        app.store.set(k, Object.fromEntries(Object.entries(object(app.store.get(k, {}))).filter(([at]) => at.split(':')[0] !== own.id)));
      }
    },
  });
}

// ---------- the map ----------
// path: how you moved on a run. chosen: the position being worked on.
function drawMap(svg, stage, { plan = [], chosen = -1, path = null }) {
  const a = stage.area, things = [...stage.targets, ...(stage.noshoots || []), ...(stage.barrels || []).map(([x, z]) => ({ x, z })), ...(stage.walls || []).flatMap(wallEnds)];
  const far = Math.max(a.z1, ...things.map(o => o.z)) + 3, near = Math.min(0, a.z0);
  const wide = Math.max(-a.x0, a.x1, ...things.map(o => Math.abs(o.x) + 1.5)) + 2;
  svg.setAttribute('viewBox', `${-wide} ${-far} ${wide * 2} ${far - near + 3.5}`);
  const at = (x, z) => `${x.toFixed(2)},${(-z).toFixed(2)}`;
  const line = (points, cls) => `<polyline class="${cls}" points="${points.map(p => at(p.x, p.z)).join(' ')}"/>`;
  const me = plan[chosen], sees = me ? visibleFrom(stage, me) : [];
  const owner = id => plan.findIndex(p => p.targets.includes(id));
  svg.innerHTML = `
    <rect class="m-area${stage.boxes?.length ? ' loose' : ''}" x="${a.x0}" y="${-a.z1}" width="${a.x1 - a.x0}" height="${a.z1 - a.z0}"/>
    ${(stage.boxes || []).map(b => `<rect class="m-box" x="${b.x0}" y="${-b.z1}" width="${b.x1 - b.x0}" height="${b.z1 - b.z0}"/>`).join('')}
    ${(stage.walls || []).map(w => {
      // A port shows as a gap in the wall.
      const parts = w.port ? wallBoxes(w).slice(0, 2) : wallBoxes(w);
      return parts.map(b => `<rect class="m-wall" x="${b.x0}" y="${-w.z - 0.3}" width="${b.x1 - b.x0}" height="0.6"${w.turn ? ` transform="rotate(${-w.turn} ${w.x} ${-w.z})"` : ''}/>`).join('');
    }).join('')}
    ${(stage.barrels || []).map(([x, z]) => `<circle class="m-barrel" cx="${x}" cy="${-z}" r="${BARREL_R}"/>`).join('')}
    ${path?.length > 1 ? line(path, 'm-path') : ''}
    ${plan.length ? line([stage.start, ...plan], 'm-plan') : ''}
    ${me ? stage.targets.filter(t => sees.includes(t.id)).map(t => line([me, t], me.targets.includes(t.id) ? 'm-sight on' : 'm-sight')).join('') : ''}
    <rect class="m-start" x="${stage.start.x - 1.2}" y="${-stage.start.z - 0.35}" width="2.4" height="0.7"/>
    <text class="m-label" x="${stage.start.x}" y="${-stage.start.z + 1.9}">START</text>
    ${stage.targets.map(t => {
      const n = owner(t.id);
      return `<g class="m-target${n >= 0 ? ' on' : ''}${roundsFor(t) ? '' : ' idle'}" data-target="${t.id}"><circle cx="${t.x}" cy="${-t.z}" r="1.05"/><text x="${t.x}" y="${-t.z}">${t.id}</text>
        ${t.cover ? `<circle class="m-cover" cx="${t.x + 0.95}" cy="${-t.z - 0.85}" r="0.42"/>` : ''}${t.noshoots ? `<circle class="m-noshoot" cx="${t.x - 0.95}" cy="${-t.z - 0.85}" r="0.42"/>` : ''}</g>`;
    }).join('')}
    ${(stage.noshoots || []).map(n => `<circle class="m-noshoot" cx="${n.x}" cy="${-n.z}" r="0.7"/>`).join('')}
    ${plan.map((p, i) => `<g class="m-pos${i === chosen ? ' on' : ''}" data-pos="${i}"><circle cx="${p.x}" cy="${-p.z}" r="1.15"/><text x="${p.x}" y="${-p.z}">${i + 1}</text></g>`).join('')}`;
}

// ---------- the full-screen stage ----------
async function openStage(stage) {
  if (document.getElementById('stage')) return;
  const cfg = setup(), phone = onPhone();
  const el = document.createElement('div');
  el.id = 'stage';
  el.innerHTML = `
    <canvas></canvas>
    <p class="st-msg" role="status">Loading the stage…</p>
    <div class="st-clock" hidden></div>
    <div class="st-count" aria-hidden="true"></div>
    <video playsinline muted hidden disableremoteplayback x-webkit-airplay="deny"></video>
    <div class="st-bar"></div>
    <div class="st-sheet" hidden></div>
    ${phone ? '<div class="st-turn"><p>Turn your phone sideways.</p><p class="hint">If the picture doesn\'t turn with it, turn off your phone\'s rotation lock.</p><button type="button" class="st-btn" data-act="close">Close</button></div>' : ''}`;
  el.classList.toggle('phone', phone);
  document.body.append(el);
  const q = s => el.querySelector(s);
  const bar = q('.st-bar'), sheet = q('.st-sheet'), clock = q('.st-clock'), video = q('video');
  // An iPhone can do neither of these. The installed app has no browser bars there anyway.
  el.requestFullscreen?.().then(() => (phone ? screen.orientation?.lock?.('landscape') : null)).catch(() => { /* it still works in a window */ });
  history.pushState({ run: true }, '');
  document.body.classList.add('running');
  const wake = app.keepAwake();

  let open = true, mode = 'walk', plan = planFor(stage), chosen = plan.length - 1;
  let scene = null, tracker = null, raf = 0, last = performance.now(), busy = false;
  let run = null, lastRun = null, peek = null, walkEnds = cfg.limit ? performance.now() + WALK_SECONDS * 1000 : 0;
  let feet = { ...stage.start }, moved = { x: 0, z: 0 }, drag = -1;
  let down = 0, tilt = 0;   // looking down: where the view is now, and what R and F added
  let ahead = null, turned = 0; // looking sideways: toward the targets, and what Q and E added
  const keys = new Set();
  let push = { x: 0, z: 0 }, finger = null, touched = performance.now(), woke = false; // dragging a finger to move
  const byHand = phone ? 'Drag a finger to move.' : 'Move with the arrow keys.';
  const say = text => { const m = q('.st-msg'); if (m.textContent !== text) m.textContent = text; };
  const talk = text => (app.talk() ? voice.say(text) : Promise.resolve());
  const abort = new AbortController();
  const on = (target, type, fn) => target.addEventListener(type, fn, { signal: abort.signal });

  function close(fromPop = false) {
    if (!open) return;
    open = false;
    run?.ctrl.abort();
    voice.stop();
    if (tracker) { tracker.closed = true; tracker.stop(); }
    cancelAnimationFrame(raf);
    abort.abort();
    scene?.dispose();
    wake.release();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    el.remove();
    document.body.classList.remove('running');
    if (!fromPop) history.back();
    app.route(false);
  }
  on(window, 'popstate', () => close(true));

  // ----- where you are -----
  // Your start spot is the stage's start. From there the camera and the arrow keys both move you.
  function locate(dt) {
    const x = (keys.has('ArrowRight') || keys.has('d')) - (keys.has('ArrowLeft') || keys.has('a'));
    const z = (keys.has('ArrowUp') || keys.has('w')) - (keys.has('ArrowDown') || keys.has('s'));
    const you = tracker?.ready ? tracker.at : { side: 0, forward: 0 }, by = push;
    push = { x: 0, z: 0 };
    if (peek && (x || z || by.x || by.z || Math.hypot(you.side - peek.side, you.forward - peek.forward) > 0.5)) peek = null;
    if (peek) { feet = peek.at; return; }
    if (sheet.hidden) { moved.x += x * WALK_SPEED * dt + by.x; moved.z += z * WALK_SPEED * dt + by.z; }
    const base = { x: stage.start.x + you.side * cfg.gain, z: stage.start.z + you.forward * cfg.gain };
    feet = keepInside(stage, { x: base.x + moved.x, z: base.z + moved.z });
    // Keys and fingers stop at the edge instead of building up distance past it.
    if (x || z || by.x || by.z) moved = { x: feet.x - base.x, z: feet.z - base.z };
  }
  // The screen's real size, from its diagonal and how much of it the page fills.
  function widthNow() {
    if (phone) {
      const long = Math.max(screen.width, screen.height), short = Math.min(screen.width, screen.height);
      return mirrorWidth(cfg.size, long, short) * Math.min(1, innerWidth / long);
    }
    const full = document.fullscreenElement ? Math.hypot(innerWidth, innerHeight) : Math.max(Math.hypot(screen.width, screen.height), Math.hypot(innerWidth, innerHeight));
    return cfg.size / 12 * innerWidth / full;
  }
  function screenNow() {
    const you = tracker?.ready ? tracker.at : { side: 0, forward: 0 };
    // With the keys, the picture still opens up as you move forward, the way it does on camera.
    const forward = tracker?.ready ? you.forward : (feet.z - stage.start.z) / cfg.gain;
    // The wide view is drawn as if you stood in front of that TV, so moving feels the same too.
    const at = cfg.wide && smallScreen() > 1 ? TV : { width: widthNow(), distance: cfg.distance };
    return { width: at.width, distance: Math.max(1.5, at.distance - forward), side: you.side };
  }

  // How much the wide view widens this screen, or 1 if it doesn't need it.
  const smallScreen = () => wideBy(widthNow(), cfg.distance);

  function frame(t) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.25, (t - last) / 1000); // a slow frame, but not a tab you left
    last = t;
    tracker?.step(dt);
    locate(dt);
    if (run?.start != null) {
      const s = now() - run.start;
      if (s >= 0) { run.path.push({ x: feet.x, z: feet.z, t: s }); clock.textContent = s.toFixed(2); }
    } else if (walkEnds && mode === 'walk') {
      const left = Math.max(0, Math.ceil((walkEnds - t) / 1000));
      clock.hidden = false;
      clock.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
      if (!left) { walkEnds = 0; clock.hidden = true; showSheet(null); say('Walkthrough over. Start your run.'); talk('Time. Walkthrough is over.'); }
    }
    if (mode === 'walk' && tracker?.ready && !busy) {
      if (tracker.lost) say('The camera can\'t see your shoulders and hips.');
      else if (q('.st-msg').textContent.startsWith('The camera can\'t see')) say('');
    }
    // The buttons would cover much of the picture on the TV. Touch the phone to bring them back.
    el.classList.toggle('quiet', phone && mode === 'walk' && !busy && sheet.hidden && t - touched > QUIET_MS && (!tracker?.on || tracker.ready));
    el.classList.toggle('shooting', phone && mode === 'run');
    if (!sheet.hidden) return;
    const size = screenNow();
    tilt = Math.max(-0.4, Math.min(0.6, tilt + (keys.has('f') - keys.has('r')) * LOOK_SPEED * dt));
    const view = reach(size, innerWidth / innerHeight), ease = 1 - Math.exp(-dt * 1000 / LOOK_MS);
    // Toward what you can shoot from here, then as far as you turn yourself, but never far past
    // the last target on that side. Your own turning is smoothed already, so it shows at once.
    const to = heading(stage, feet, view), span = spanOf(feet, stage.targets.filter(o => o.z > feet.z)) ?? { lo: to, hi: to };
    ahead = ahead == null ? to : ahead + Math.max(-1, Math.min(1, (to - ahead) * ease / (TURN_SPEED * dt || 1))) * TURN_SPEED * dt;
    const lo = Math.min(ahead, span.lo) - LOOK_PAST, hi = Math.max(ahead, span.hi) + LOOK_PAST, body = cfg.turn && tracker?.ready ? tracker.turn : 0;
    turned = Math.max(lo - ahead, Math.min(hi - ahead, turned + (keys.has('e') - keys.has('q')) * 2 * LOOK_SPEED * dt));
    const turn = Math.max(lo, Math.min(hi, ahead + body + turned));
    const want = Math.max(-0.15, Math.min(0.8, lookDown(stage, feet, view, turn) + tilt));
    down += (want - down) * ease;
    scene.draw(feet, size, t / 1000, turn, down);
  }

  // ----- buttons along the bottom -----
  function showBar() {
    bar.innerHTML = mode === 'run'
      ? '<button type="button" class="st-btn stop" data-act="stop">Stop</button>'
      : `<button type="button" class="st-btn main" data-act="run">Start run</button>
        <button type="button" class="st-btn" data-act="brief">Brief</button>
        <button type="button" class="st-btn" data-act="plan">Plan</button>
        <button type="button" class="st-btn" data-act="here">Add position here</button>
        <button type="button" class="st-btn" data-act="camera">${tracker?.on ? 'Turn off camera' : 'Turn on camera'}</button>
        <button type="button" class="st-btn" data-act="home">${tracker?.on ? 'Set my start spot' : 'Back to the start'}</button>
        ${stage.walls?.length ? `<button type="button" class="st-btn" data-act="walls">${cfg.mesh ? 'Solid walls' : 'Mesh walls'}</button>` : ''}
        ${smallScreen() > 1.05 ? `<button type="button" class="st-btn" data-act="wide">${cfg.wide ? 'True size' : 'Wide view'}</button>` : ''}
        ${tracker?.log.length ? '<button type="button" class="st-btn" data-act="log">Save tracking log</button>' : ''}
        <button type="button" class="st-btn" data-act="close">Close</button>
        ${cfg.wide && smallScreen() > 1.05 ? `<span class="st-note">Wide view: targets are ${Math.round(100 / smallScreen())}% of true size</span>` : ''}`;
    for (const b of bar.querySelectorAll('button')) b.disabled = busy && b.dataset.act !== 'close';
  }
  function showSheet(html) {
    sheet.hidden = html == null;
    sheet.innerHTML = html ?? '';
    bar.hidden = !sheet.hidden;
    keys.clear();
  }
  const acts = {
    run: () => startRun(),
    stop: () => stopRun(),
    close: () => close(),
    plan: () => showPlan(),
    brief: () => {
      showSheet(`<svg class="stage-map" role="img" aria-label="The stage from above"></svg><div class="st-side"><h2 class="title">${app.esc(stage.title)}</h2>${briefHtml(stage)}
        <div class="st-actions"><button type="button" class="st-btn main" data-act="stage">Back to the stage</button><button type="button" class="st-btn" data-act="plan">Plan</button></div></div>`);
      drawMap(sheet.querySelector('.stage-map'), stage, { plan });
    },
    wide: () => { cfg.wide = !cfg.wide; saveSetup({ wide: cfg.wide }); showBar(); },
    walls: () => { cfg.mesh = !cfg.mesh; saveSetup({ mesh: cfg.mesh }); scene.showWalls(cfg.mesh); showBar(); },
    stage: () => { showSheet(null); scene.showMarks(plan); say(plan.length ? 'Walk your plan, then start your run.' : ''); },
    here: () => {
      addPosition(feet);
      scene.showMarks(plan);
      const p = plan[chosen];
      say(`Position ${plan.length} added${p.targets.length ? `: ${p.targets.join(', ')}` : '. No new targets from here'}.`);
    },
    camera: () => toggleCamera(),
    home: () => goHome(),
    log: () => {
      const url = URL.createObjectURL(new Blob([tracker.logFile({ stage: stage.id, gain: cfg.gain, screen: cfg.size })], { type: 'application/json' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: 'tracking-log.json' });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      say('Saved tracking-log.json to your downloads. It has position numbers only, no video.');
    },
    look: () => {
      peek = { at: { x: plan[chosen].x, z: plan[chosen].z }, ...(tracker?.ready ? tracker.at : { side: 0, forward: 0 }) };
      if (!tracker?.ready) { moved = { x: peek.at.x - stage.start.x, z: peek.at.z - stage.start.z }; peek = null; }
      showSheet(null);
      scene.showMarks(plan);
      say(`The view from position ${chosen + 1}.`);
    },
    remove: () => { plan.splice(chosen, 1); chosen = Math.min(chosen, plan.length - 1); keepPlan(); },
    clear: () => { plan = []; chosen = -1; keepPlan(); },
    clean: () => mark(true),
    unclean: () => mark(false),
  };
  on(el, 'click', e => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled || woke) return;
    b.blur(); // so the space bar starts a run instead of pressing this again
    acts[b.dataset.act]();
  });

  // ----- camera -----
  async function toggleCamera() {
    if (tracker?.on) { tracker.stop(); video.hidden = true; saveCamera({ on: false }); say(`Camera off. ${byHand}`); return showBar(); }
    if (!navigator.mediaDevices?.getUserMedia) return say(`This browser can't use a camera here. ${byHand}`);
    busy = true;
    showBar();
    say('Starting the camera. The first time takes a minute, while body tracking downloads.');
    try {
      const { Tracker } = await import('./track.js');
      if (!open) return;
      tracker ??= new Tracker(video);
      tracker.onEnded = () => { video.hidden = true; say('The camera stopped. Turn it on again.'); showBar(); };
      await tracker.start(phone);
      video.hidden = false;
      saveCamera({ on: true });
      const home = savedHome(tracker.camera, cfg.distance);
      if (home) { tracker.useHome(home, cfg.distance); moved = { x: 0, z: 0 }; }
      say(home ? 'Camera on, with the start spot from last time. If the camera or the spot has moved, press "Set my start spot".' : 'Camera on. Press "Set my start spot", then go stand there.');
    } catch (e) {
      if (!open) return;
      console.warn('Camera:', e);
      say(e.name === 'NotAllowedError' ? `The browser blocked the camera. Allow it in ${phone ? 'your phone\'s settings for this app' : 'the address bar'}, then try again.`
        : e.name === 'NotFoundError' ? `No camera found. ${byHand}`
          : e.name === 'NotReadableError' ? 'Another app is using the camera. Close it, then try again.'
            : 'Body tracking didn\'t load. Check your connection and try again.');
    }
    busy = false;
    showBar();
  }
  const wait = (ms, signal) => new Promise((ok, no) => {
    const stop = () => { clearTimeout(t); no(new DOMException('Stopped', 'AbortError')); };
    const t = setTimeout(() => { signal?.removeEventListener('abort', stop); ok(); }, ms);
    if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop, { once: true });
  });
  async function setSpot(still) {
    const ok = await tracker.setHome(cfg.distance, still);
    if (ok) saveCamera({ camera: tracker.camera, distance: cfg.distance, home: tracker.home });
    return ok;
  }
  async function goHome() {
    peek = null;
    tilt = turned = 0;
    moved = { x: 0, z: 0 };
    if (!tracker?.on) return say('Back at the start.');
    busy = true;
    showBar();
    tracker.forget();
    say(`Stand on your start spot, ${sec(cfg.distance)} feet from the screen, and face it.`);
    for (let i = 8; i && open; i--) { q('.st-count').textContent = i; await wait(1000); }
    if (!open) return;
    q('.st-count').textContent = '';
    const ok = await setSpot();
    if (!open) return;
    busy = false;
    moved = { x: 0, z: 0 };
    say(ok ? 'Start spot set. Now move around the stage.' : 'The camera couldn\'t see your shoulders and hips. Tilt it and try again.');
    talk(ok ? 'Start spot set.' : 'The camera can\'t see you.');
    showBar();
  }

  // ----- plan -----
  function keepPlan() { savePlan(stage, plan); showPlan(); }
  function addPosition(p) {
    const at = keepInside(stage, p), taken = plan.flatMap(x => x.targets);
    plan.push({ ...at, reload: false, targets: visibleFrom(stage, at).filter(id => !taken.includes(id)) });
    chosen = plan.length - 1;
    savePlan(stage, plan);
  }
  function toggleTarget(id) {
    const p = plan[chosen];
    if (!p) return;
    if (p.targets.includes(id)) p.targets = p.targets.filter(x => x !== id);
    else if (visibleFrom(stage, p).includes(id)) {
      for (const o of plan) o.targets = o.targets.filter(x => x !== id);
      p.targets.push(id);
    } else return;
    keepPlan();
  }
  function planSide() {
    const counts = roundCount(stage, plan, cfg.mag), missing = uncovered(stage, plan), reloads = counts.filter(c => c.reload).length;
    const sees = plan[chosen] ? visibleFrom(stage, plan[chosen]) : [];
    return `
      <h2 class="title">Plan ${app.esc(stage.title)}${stage.string ? `, string ${stage.string}` : ''}</h2>
      <p class="hint">${plan.length ? 'Drag a position to move it. Tap its targets in the order you\'ll shoot them.' : 'Click inside the red box to place your first position. Each one picks up the targets you can see from there.'}</p>
      <ol class="st-list">${plan.map((p, i) => `
        <li class="${i === chosen ? 'on' : ''}">
          <button type="button" class="st-pick" data-choose="${i}" aria-pressed="${i === chosen}"><b>Position ${i + 1}</b> ${p.targets.join(', ') || 'no targets'}</button>
          <p class="hint">${plural(counts[i].need, 'round')}${counts[i].reload ? ', <strong class="st-reload">reload on the way in</strong>' : ''}${stage.passes > 1 && counts[i].need ? ', <strong class="st-reload">mandatory reload halfway</strong>' : ''}${counts[i].short ? ', <strong class="st-warn">more than one mag</strong>' : ''}</p>
          ${i === chosen ? `<div class="st-chips">${stage.targets.filter(t => sees.includes(t.id) || p.targets.includes(t.id)).map(t => {
            const n = p.targets.indexOf(t.id);
            return `<button type="button" data-toggle="${t.id}" aria-pressed="${n >= 0}">${t.id}${n >= 0 ? `<sup>${n + 1}</sup>` : ''}</button>`;
          }).join('') || '<span class="hint">You can\'t see any targets from here.</span>'}</div>
          <label class="check"><input type="checkbox" data-reload ${counts[i].reload ? 'checked' : ''} ${counts[i].must ? 'disabled' : ''}> Reload on the way in${counts[i].must ? ' (you\'ll be out)' : ''}</label>` : ''}
        </li>`).join('')}</ol>
      ${plan.length ? `<p>${missing.length ? `<strong class="st-warn">Not covered: ${missing.join(', ')}</strong>` : 'Every target is covered.'}<br>${Math.round(planFeet(stage, plan))} feet of movement, ${plural(reloads, 'reload')}.</p>` : ''}
      <div class="st-actions">
        <button type="button" class="st-btn main" data-act="stage">Back to the stage</button>
        ${plan.length ? `<button type="button" class="st-btn" data-act="look">See it from here</button>
        <button type="button" class="st-btn" data-act="remove">Remove position ${chosen + 1}</button>
        <button type="button" class="st-btn" data-act="clear">Clear plan</button>` : ''}
      </div>`;
  }
  // Rebuilding only the two halves keeps a drag going on the map and your place in the list.
  function showPlan() {
    if (!sheet.querySelector('[data-plan]')) showSheet('<svg class="stage-map" data-plan role="img" aria-label="The stage from above. Click to add a position."></svg><div class="st-side"></div>');
    const side = sheet.querySelector('.st-side'), scroll = side.scrollTop;
    // Move the focus along with the redraw, for anyone using the keyboard.
    const f = document.activeElement, key = ['toggle', 'choose', 'reload'].find(k => f?.dataset && k in f.dataset);
    const again = key && `[data-${key}${f.dataset[key] ? `="${f.dataset[key]}"` : ''}]`;
    drawMap(sheet.querySelector('.stage-map'), stage, { plan, chosen, path: lastRun?.path });
    side.innerHTML = planSide();
    side.scrollTop = scroll;
    if (again) side.querySelector(again)?.focus({ preventScroll: true });
  }
  on(sheet, 'click', e => {
    const pick = e.target.closest('[data-choose]'), chip = e.target.closest('[data-toggle]');
    if (pick) { chosen = Number(pick.dataset.choose); showPlan(); }
    else if (chip) toggleTarget(chip.dataset.toggle);
  });
  on(sheet, 'change', e => {
    if (!('reload' in e.target.dataset)) return;
    plan[chosen].reload = e.target.checked;
    keepPlan();
  });
  const mapPoint = e => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(sheet.querySelector('.stage-map').getScreenCTM().inverse());
    return { x: p.x, z: -p.y };
  };
  on(sheet, 'pointerdown', e => {
    if (!e.target.closest('[data-plan]')) return;
    const pos = e.target.closest('[data-pos]'), target = e.target.closest('[data-target]');
    if (pos) chosen = drag = Number(pos.dataset.pos);
    else if (target) return toggleTarget(target.dataset.target);
    else if (e.target.closest('.m-area')) { addPosition(mapPoint(e)); drag = chosen; }
    else return;
    e.preventDefault();
    showPlan();
  });
  on(window, 'pointermove', e => {
    if (drag < 0) return;
    Object.assign(plan[drag], keepInside(stage, mapPoint(e)));
    showPlan();
  });
  for (const type of ['pointerup', 'pointercancel']) {
    on(window, type, () => {
      if (drag < 0) return;
      // Let go of any target the new spot can't see.
      const p = plan[drag], sees = visibleFrom(stage, p);
      p.targets = p.targets.filter(id => sees.includes(id));
      // With nothing left to shoot there, pick up what no other position has.
      if (!p.targets.length) p.targets = uncovered(stage, plan).filter(id => sees.includes(id));
      drag = -1;
      keepPlan();
    });
  }

  // ----- run -----
  async function startRun() {
    if (run || busy || mode !== 'walk') return;
    const ctrl = new AbortController(), par = parFor(stage);
    const r = run = { ctrl, par, path: [], start: null };
    if (app.talk()) voice.prime(); // inside the tap, before any await
    mode = 'run';
    walkEnds = 0;
    tilt = turned = 0;
    peek = null;
    moved = { x: 0, z: 0 };
    showSheet(null);
    scene.showMarks(cfg.marks ? plan : []);
    clock.hidden = false;
    clock.textContent = '0.00';
    showBar();
    try {
      say('Turning the sound on…');
      await unlock();
      if (tracker?.ready) {
        say('Go to your start spot. The run starts once you\'re there.');
        // Standing still a little way off means the camera or the spot has moved since it was
        // set, so the spot is set again where you stand.
        let from = null, since = now(), there = null;
        const began = now();
        while (there == null || now() - there < 1) {
          await wait(100, ctrl.signal);
          const off = { ...tracker.at }, away = Math.hypot(off.side, off.forward);
          there = !tracker.ready || (!tracker.lost && away <= HOME_FEET) ? there ?? now() : null;
          const still = there == null && !tracker.lost && away < NEAR_HOME && from && Math.hypot(off.side - from.side, off.forward - from.forward) < STILL;
          if (!still) { from = off; since = now(); }
          else if (now() - since > 2.5) { from = null; await setSpot(true); ctrl.signal.throwIfAborted(); }
          if (there == null && now() - began > 15) say('Still looking for you on your start spot. If you\'re on it, press Stop, then "Set my start spot".');
        }
      }
      say(stage.string ? `String ${stage.string}. Are you ready?` : 'Are you ready?');
      await runDrill({
        getPars: () => [par], delay: app.delayRange(), reps: 1, rest: 0, beep: app.beepOpts(), signal: ctrl.signal,
        onPhase: p => {
          if (p.phase === 'ready') say('Standby');
          if (p.phase === 'go') { r.start = p.start; say(''); }
        },
        announce: async () => { await talk('Are you ready? Standby.'); if (!app.talk()) await wait(2000); },
      });
      await wait(Math.max(0, (r.start + par + AFTER_PAR - now()) * 1000), ctrl.signal);
      endRun(true);
    } catch (e) {
      if (!open || run !== r) return;
      if (e.name === 'AbortError' || ctrl.signal.aborted) return;
      ctrl.abort();
      console.warn('Run:', e);
      backToWalk();
      say(e.name === 'AudioUnavailable' ? 'The sound wouldn\'t turn on. Press Start run to try again.' : 'The sound was cut off. Press Start run to try again.');
    }
  }
  function stopRun() {
    if (!run) return;
    run.ctrl.abort();
    voice.stop();
    if (run.start != null && run.path.length > 1 && run.path.at(-1).t > 1) endRun(run.path.at(-1).t >= run.par);
    else { backToWalk(); say('Stopped.'); }
  }
  function backToWalk() {
    run = null;
    mode = 'walk';
    clock.hidden = true;
    scene.showMarks(plan);
    showBar();
  }
  function endRun(finished) {
    lastRun = { path: run.path, par: run.par, finished, times: arrivals(plan, run.path) };
    backToWalk();
    say('');
    showReview();
  }
  function showReview() {
    const r = lastRun, missed = r.times.map((t, i) => (t == null ? i + 1 : 0)).filter(Boolean);
    showSheet('<svg class="stage-map" role="img" aria-label="Your path over your plan, from above"></svg><div class="st-side"></div>');
    drawMap(sheet.querySelector('.stage-map'), stage, { plan, path: r.path });
    sheet.querySelector('.st-side').innerHTML = `
      <h2 class="title">${r.finished ? 'Your run' : 'Stopped before the par'}</h2>
      ${plan.length ? `<p>${missed.length ? `<strong class="st-warn">You left your plan.</strong> You didn't reach position ${missed.join(', ')} in order.` : 'You followed your plan.'}</p>
      <ol class="st-list">${plan.map((p, i) => `<li><b>Position ${i + 1}</b> ${p.targets.join(', ')}<p class="hint">${r.times[i] == null ? 'Not reached' : `Reached at ${r.times[i].toFixed(1)}s${r.times[i] > r.par ? ', after the par' : ''}`}</p></li>`).join('')}</ol>`
      : '<p>You ran it without a plan. Make one and your next run is compared with it.</p>'}
      <p class="st-key"><span class="k-path"></span> How you moved ${plan.length ? '<span class="k-plan"></span> Your plan' : ''}</p>
      ${r.finished ? `<p><strong>Did you beat the ${sec(r.par)}-second par with every shot called good?</strong></p>
      <div class="st-actions"><button type="button" class="st-btn main" data-act="clean">Clean</button><button type="button" class="st-btn" data-act="unclean">Not clean</button></div>`
      : ''}
      <div class="st-actions" data-next>${nextButtons()}</div>`;
  }
  const nextButtons = () => `<button type="button" class="st-btn" data-act="run">Run again</button>
    <button type="button" class="st-btn" data-act="plan">Change the plan</button><button type="button" class="st-btn" data-act="stage">Back to the stage</button>`;
  function mark(clean) {
    saveRun(stage, { at: Date.now(), par: lastRun.par, clean, of: plan.length, reached: lastRun.times.filter(t => t != null).length });
    const box = sheet.querySelector('.st-actions');
    box.previousElementSibling.remove();
    box.outerHTML = `<p role="status"><strong>Saved as ${clean ? 'clean' : 'not clean'}.</strong> ${clean ? 'Drop the par half a second when this gets easy.' : ''}</p>`;
    sheet.querySelector('[data-act="run"]').focus();
  }

  // ----- fingers -----
  on(el, 'pointerdown', e => {
    woke = el.classList.contains('quiet'); // this touch only brings the buttons back
    touched = performance.now();
    el.classList.remove('quiet');
    if (e.pointerType !== 'mouse' && e.target.matches('canvas')) finger = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  on(window, 'pointermove', e => {
    if (finger?.id !== e.pointerId) return;
    touched = performance.now();
    push.x += (e.clientX - finger.x) / innerWidth * DRAG_FEET;
    push.z -= (e.clientY - finger.y) / innerWidth * DRAG_FEET;
    finger = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  for (const type of ['pointerup', 'pointercancel']) on(window, type, e => { if (finger?.id === e.pointerId) finger = null; });

  // ----- keys -----
  const keyName = e => (e.key.length === 1 ? e.key.toLowerCase() : e.key);
  on(window, 'keydown', e => {
    const k = keyName(e), onControl = e.target.closest?.('button, input');
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === 'Escape') { if (run) stopRun(); return; }
    // Page Down is what a slide clicker sends, so one can start and stop a run from across the room.
    if (k === 'PageDown' || (k === ' ' && !onControl)) {
      e.preventDefault();
      if (e.repeat) return;
      if (run) stopRun(); else if (!sheet.querySelector('[data-plan]')) startRun();
    } else if (/^Arrow/.test(k) || 'wasdrfqe'.includes(k)) {
      if (!sheet.hidden) return;
      e.preventDefault();
      keys.add(k);
    }
  });
  on(window, 'keyup', e => keys.delete(keyName(e)));
  on(window, 'blur', () => keys.clear());

  // ----- go -----
  showBar();
  try {
    const { createScene } = await import('./scene.js');
    if (!open) return;
    scene = createScene(q('canvas'));
    scene.load(stage, cfg.mesh);
    scene.showMarks(plan);
  } catch (e) {
    if (!open) return;
    console.warn('Stage:', e);
    close();
    return app.notice('The stage couldn\'t load. Check your connection, or try Chrome or Edge.', { timeout: 9000 });
  }
  say(phone ? 'Drag a finger to look around, or turn on the camera to walk it.' : 'Look around with the arrow keys, or turn on the camera to walk it.');
  touched = performance.now();
  raf = requestAnimationFrame(frame);
  // A start spot only fits the picture it was set in, so a phone has to be sideways first.
  const upright = matchMedia('(orientation: portrait)');
  const again = () => { if ((!phone || !upright.matches) && savedCamera().on && !tracker?.on && !busy) toggleCamera(); };
  if (phone) on(upright, 'change', () => { touched = performance.now(); showBar(); again(); });
  again();
}
