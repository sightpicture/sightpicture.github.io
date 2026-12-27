// The Stages tab: the list, each stage's page, and the full-screen stage with its
// walkthrough, plan, run and review. app.js loads this file the first time it's needed
// and passes in `app`: saved data, settings and helpers it shares with the drills.
import { STAGES } from './stages.js';
import { CLASSIFIERS } from './classifiers.js';
import { briefFor } from './brief.js';
import { cleanStages, isMine, refitPlan } from './custom.js';
import { renderBuilder } from './builder.js';
import {
  wallEnds, visibleFrom, keepInside, reach, heading, spanOf, lookDown, uncovered, roundCount, planFeet, cleanPlan, arrivals, stagePar, stageRounds, roundsFor, wallBoxes, BARREL_R,
} from './rules.js';
import { STARTS, START, GAIN, SCREEN, floorText, tooClose, roomMap, dimensions, dimsRoom } from './room.js';
import { Tracker, makeHome, moveHome, HANDS_MOVED } from './track.js';
import * as moveTest from './movetest.js';
import { unlock, runDrill, now, voice } from '../timer.js';

const MAX_RUNS = 50;        // kept for each stage
const AFTER_PAR = 2;        // seconds a run keeps recording past the par
const WALK_SECONDS = 300;
const WALK_SPEED = 9;       // stage feet a second with the arrow keys
const LOOK_MS = 250;        // how quickly the view turns and tilts
const LOOK_SPEED = 0.35;    // radians a second with R and F, and twice that with Q and E
const NEAR_HOME = 2.5;      // real feet from it that mean the camera or the spot has moved a bit
const STILL = 0.25;         // real feet you can sway and still be standing still
const TURN_SPEED = 0.6;      // radians a second, the fastest the view turns by itself
const TURN_FADES = 6;       // stage feet you walk for most of your own turning to fade
const LOOK_PAST = 0.17;     // radians past the last target you can turn
const HOME_FEET = 0.6;      // real feet from your start spot that count as on it

const SETUP = {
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
  const out = { limit: !!saved.limit, marks: saved.marks !== false, mesh: !!saved.mesh, start: STARTS.includes(saved.start) ? saved.start : START };
  for (const [k, f] of Object.entries(SETUP)) out[k] = Number.isFinite(saved[k]) && saved[k] >= f.min && saved[k] <= f.max ? saved[k] : f.start;
  return out;
}
const saveSetup = change => app.store.set('stage-setup', { ...setup(), ...change });
// The camera and your start spot carry over from stage to stage:
// {on, homes: {feet from the screen: {camera, ...home}}}, see homeAt in track.js. Each distance keeps
// its own spot, so you can go back and forth.
const savedCamera = () => object(app.store.get('stage-camera', {}));
const saveCamera = change => app.store.set('stage-camera', { ...savedCamera(), ...change });
function savedHome(camera, start) {
  const { camera: from, low, ...home } = object(object(savedCamera().homes)[start]);
  const good = p => ['u', 'near', 'hands'].every(k => Number.isFinite(p?.[k])) && p.near > 0;
  // Spots saved before they had a gun-up reading (hands) have to be set again.
  return from === camera && good(home) ? { ...home, gun: Number.isFinite(home.gun) ? home.gun : 0, low: good(low) && home.hands > low.hands ? low : null } : null;
}
// What the movement test worked out for you: {feet from the screen: {camera, ...tuning}}, see movetest.js.
function savedTuning(camera, start) {
  const saved = object(object(app.store.get('stage-tuning', {}))[start]);
  return saved.camera === camera ? saved : null;
}
function saveTuning(start, tuning) {
  const all = { ...object(app.store.get('stage-tuning', {})) };
  if (tuning) all[start] = tuning; else delete all[start];
  app.store.set('stage-tuning', all);
}
const saveHome = (camera, start, home) => saveCamera({ homes: { ...object(savedCamera().homes), [start]: { camera, ...home } } });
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

// A phone can show the list and the plan of a stage, but it's too small to shoot at.
const bigEnough = () => Math.min(screen.width, screen.height) >= 600;
const tooSmall = () => (bigEnough() ? '' : `<p class="panel-note">Stages need a bigger screen. Open the app on a laptop, plug it into a TV or monitor, and shoot them there.</p>`);

// ---------- the list ----------
// How far back you start. Which stages fit depends on it.
const startSwitch = start => `<div class="strings start-feet" role="group" aria-label="How far from the screen you start">${STARTS.map(n =>
  `<button type="button" data-start="${n}" aria-pressed="${n === start}">Start ${n} ft back</button>`).join('')}</div>`;
// Saves a tapped distance, redraws with it, and keeps the keyboard on the button.
function tapStart(e, redraw) {
  const b = e.target.closest('[data-start]');
  if (!b) return false;
  saveSetup({ start: Number(b.dataset.start) });
  redraw();
  document.querySelector(`[data-start="${b.dataset.start}"]`).focus({ preventScroll: true });
  return true;
}
export function renderStages() {
  const { start } = setup();
  app.view(`
    <h2 class="title">Stages</h2>
    <p class="lede">Walk a stage on your TV or monitor, make a plan, then shoot your plan on the beep.</p>
    ${tooSmall()}
    ${startSwitch(start)}
    ${bigEnough() ? `<p class="move-test"><button type="button" class="small-btn" data-move-test>Movement test</button><span class="hint">Checks how closely the view follows you, and tunes it to you. Put tape on the floor 2 feet in front of your start spot first.</span></p>` : ''}
    ${groups().filter(g => g.stages.length || g.empty).map(g => `<div class="group-head"><h3 class="group-name">${g.title}</h3>${g.action || ''}</div>${g.note ? `<p class="hint">${g.note}</p>` : ''}${g.stages.length ? '' : `<p class="hint empty">${g.empty}</p>`}<ul class="rows">${g.stages.filter(s => !(s.string > 1)).map(s => {
      const best = stringsOf(s).reduce((n, x) => n + bestPar(x), 0), whole = s.whole ?? s;
      return `<li><a class="row" href="#/stage/${s.id}">
        <span class="row-main"><span class="row-title">${app.esc(s.title)}</span><span class="row-sub">${plural(stageRounds(whole), 'round')}, ${plural(s.targets.length, 'target')}${s.strings ? `, ${s.strings} strings` : ''}<br>Floor ${floorText(s)}${tooClose(s, start) ? ', gets close to the screen' : ''}</span></span>
        <span class="row-count">${best < Infinity ? `Best clean par<br><strong>${sec(best)}s</strong>` : 'Not shot clean yet'}</span></a></li>`;
    }).join('')}</ul>`).join('')}`);
  document.getElementById('view').onclick = e => {
    if (!tapStart(e, renderStages) && e.target.closest('[data-move-test]')) openStage(moveTest.PLACE, moveTest);
  };
}

// ---------- one stage's page ----------
const briefHtml = stage => `<dl class="brief">${briefFor(stage.whole ?? stage).map(p => `<div><dt>${p.name}</dt><dd>${app.esc(p.text)}</dd></div>`).join('')}</dl>`;
function roomHtml(stage) {
  const { start } = setup(), close = tooClose(stage, start);
  return `${startSwitch(start)}${roomMap(stage, start)}
    <p class="hint">Start ${start} feet from the screen, with ${floorText(stage)} of clear floor. ${GAIN} feet of the stage is 1 foot of your floor.</p>
    ${close ? `<p class="panel-note">${close}</p>` : ''}`;
}
export function renderStage(id) {
  const stage = stageById(id);
  if (!stage) return app.notFound('That stage isn\'t in the list.', '#/stages', 'Stages');
  const s = setup(), runs = runsFor(stage), plan = planFor(stage);
  app.view(`
    <a class="back" href="#/stages">‹ Stages</a>
    <h2 class="title">${app.esc(stage.title)}</h2>
    <p class="lede">${app.esc((stage.whole ?? stage).about)}</p>
    ${tooSmall()}
    ${stage.strings ? `<nav class="strings" aria-label="Strings">${stringsOf(stage).map(s => `<a href="#/stage/${s.id}"${s === stage ? ' aria-current="page"' : ''}>String ${s.string}</a>`).join('')}</nav>
    <p class="hint">${app.esc(stage.about)} Each string has its own plan, par and runs.</p>` : ''}
    <svg class="stage-map small" role="img" aria-label="The stage from above"></svg>
    <p class="hint">The blue sizes are real feet on your floor.</p>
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
    <h3 class="group-name">Your room</h3>
    <div data-room>${roomHtml(stage)}</div>
    <h3 class="group-name">Options</h3>
    <div class="form stage-setup">
      ${Object.entries(SETUP).map(([k, f]) => `<label>${f.label}<input type="number" inputmode="decimal" data-setup="${k}" min="${f.min}" max="${f.max}" step="${f.step}" value="${s[k]}"><small>${f.note}</small></label>`).join('')}
      <label class="check"><input type="checkbox" data-flag="limit" ${s.limit ? 'checked' : ''}> Limit the walkthrough to 5 minutes</label>
      <label class="check"><input type="checkbox" data-flag="marks" ${s.marks ? 'checked' : ''}> Show position numbers on the ground during a run</label>
    </div>
    <p class="safety"><strong>Dry fire only.</strong> Unloaded gun, checked twice. No live ammo in the room. Clear the floor where you'll be moving.</p>
    ${runs.length ? `<h3 class="group-name">Your runs</h3><ul class="rows">${runs.slice(0, 10).map(r => `<li class="row"><span class="row-main"><span class="row-title">${r.clean ? 'Clean' : 'Not clean'}</span><span class="row-sub">${new Date(r.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}${r.of ? `, reached ${r.reached} of ${plural(r.of, 'position')}` : ''}</span></span><span class="row-count">Par ${sec(r.par)}s</span></li>`).join('')}</ul>` : ''}
    <div class="cta"><button type="button" class="go" data-open ${bigEnough() ? '' : 'disabled'}>Open the stage</button></div>`);

  const box = document.getElementById('view');
  drawMap(box.querySelector('.stage-map'), stage, { plan });
  box.querySelector('.stage-setup').onchange = e => {
    const f = e.target;
    if (f.dataset.flag) { saveSetup({ [f.dataset.flag]: f.checked }); return; }
    const rule = SETUP[f.dataset.setup], v = Number(f.value);
    if (f.value !== '' && v >= rule.min && v <= rule.max) saveSetup({ [f.dataset.setup]: v });
    else { f.value = setup()[f.dataset.setup]; app.notice(`Use a number from ${rule.min} to ${rule.max}.`, { timeout: 4000 }); }
  };
  box.onclick = e => {
    if (tapStart(e, () => { box.querySelector('[data-room]').innerHTML = roomHtml(stage); })) return;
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
    key: from ? `new/${from.id}` : id, own, from, start: () => setup().start, open: openStage,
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
  const wide = Math.max(-a.x0 + 5, a.x1, ...things.map(o => Math.abs(o.x) + 1.5)) + 2;
  svg.setAttribute('viewBox', `${-wide} ${-far} ${wide * 2} ${far - near + dimsRoom(far - near)}`);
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
    ${dimensions(stage, far - near)}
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
// test: movetest.js, when this is the movement test instead of a stage to shoot.
async function openStage(stage, test = null) {
  if (document.getElementById('stage')) return;
  const cfg = setup();
  const el = document.createElement('div');
  el.id = 'stage';
  el.innerHTML = `
    <canvas></canvas>
    <p class="st-msg" role="status">Loading the stage…</p>
    <div class="st-clock" hidden></div>
    <div class="st-count" aria-hidden="true"></div>
    <div class="st-cue" role="status"></div>
    <video playsinline muted hidden></video>
    <div class="st-bar"></div>
    <div class="st-sheet" hidden></div>`;
  document.body.append(el);
  const q = s => el.querySelector(s);
  const bar = q('.st-bar'), sheet = q('.st-sheet'), clock = q('.st-clock'), video = q('video');
  el.requestFullscreen?.().catch(() => { /* it still works in a window */ });
  history.pushState({ run: true }, '');
  document.body.classList.add('running');
  const wake = app.keepAwake();

  let open = true, mode = 'walk', plan = planFor(stage), chosen = plan.length - 1;
  let scene = null, tracker = null, raf = 0, last = performance.now(), busy = false;
  let testing = null, found = null; // the movement test: under way, and what it worked out
  let run = null, lastRun = null, peek = null, walkEnds = cfg.limit && !test ? performance.now() + WALK_SECONDS * 1000 : 0;
  let feet = { ...stage.start }, moved = { x: 0, z: 0 }, drag = -1;
  let down = 0, tilt = 0;   // looking down: where the view is now, and what R and F added
  let ahead = null, turned = 0; // looking sideways: toward the targets, and what your gun, Q and E added
  let before = stage.start; // where you were at the last picture
  const keys = new Set();
  const say = text => { const m = q('.st-msg'); if (m.textContent !== text) m.textContent = text; };
  const talk = text => (app.talk() ? voice.say(text) : Promise.resolve());
  const abort = new AbortController();
  const on = (target, type, fn) => target.addEventListener(type, fn, { signal: abort.signal });

  function close(fromPop = false) {
    if (!open) return;
    open = false;
    run?.ctrl.abort();
    testing?.abort();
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
    const you = tracker?.ready ? tracker.at : { side: 0, forward: 0 };
    if (peek && (x || z || Math.hypot(you.side - peek.side, you.forward - peek.forward) > 0.5)) peek = null;
    if (peek) { feet = peek.at; return; }
    if (sheet.hidden) { moved.x += x * WALK_SPEED * dt; moved.z += z * WALK_SPEED * dt; }
    const base = { x: stage.start.x + you.side * GAIN, z: stage.start.z + you.forward * GAIN };
    feet = keepInside(stage, { x: base.x + moved.x, z: base.z + moved.z });
    // Keys stop at the edge instead of building up distance past it.
    if (x || z) moved = { x: feet.x - base.x, z: feet.z - base.z };
  }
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
    if ((mode === 'walk' || testing) && tracker?.ready && !busy) {
      if (tracker.lost) say('The camera can\'t see your shoulders and hips.');
      else if (q('.st-msg').textContent.startsWith('The camera can\'t see')) say('');
    }
    if (!sheet.hidden) return;
    const size = { ...SCREEN, side: tracker?.ready ? tracker.at.side : 0 };
    tilt = Math.max(-0.4, Math.min(0.6, tilt + (keys.has('f') - keys.has('r')) * LOOK_SPEED * dt));
    const view = reach(size, innerWidth / innerHeight), ease = 1 - Math.exp(-dt * 1000 / LOOK_MS);
    // It holds until something you can shoot from here is off screen, and then turns just enough,
    // gently. Pointing your gun past the edge of the screen, or Q and E, turns it farther, but never
    // far past the last target on that side.
    const to = heading(stage, feet, view, ahead ?? undefined), span = spanOf(feet, stage.targets.filter(o => o.z > feet.z)) ?? { lo: to, hi: to };
    ahead = ahead == null ? to : ahead + Math.max(-TURN_SPEED * dt, Math.min(TURN_SPEED * dt, (to - ahead) * ease));
    const lo = Math.min(ahead, span.lo) - LOOK_PAST, hi = Math.max(ahead, span.hi) + LOOK_PAST;
    // What you turned to is behind you once you walk on, so walking brings the view back.
    if (tracker?.ready) turned *= Math.exp(-Math.hypot(feet.x - before.x, feet.z - before.z) / TURN_FADES);
    before = feet;
    const by = (keys.has('e') - keys.has('q')) * 2 * LOOK_SPEED + (tracker?.ready ? tracker.turning : 0);
    turned = Math.max(lo - ahead, Math.min(hi - ahead, turned + by * dt));
    const turn = ahead + turned;
    const want = Math.max(-0.15, Math.min(0.8, lookDown(stage, feet, view, turn) + tilt));
    down += (want - down) * ease;
    scene.draw(feet, size, t / 1000, turn, down);
  }

  // ----- buttons along the bottom -----
  function showBar() {
    const camera = `<button type="button" class="st-btn" data-act="camera">${tracker?.on ? 'Turn off camera' : 'Turn on camera'}</button>`;
    bar.innerHTML = mode === 'run'
      ? '<button type="button" class="st-btn stop" data-act="stop">Stop</button>'
      : test ? `<button type="button" class="st-btn main" data-act="run">Start the test</button>
        ${camera}
        ${tracker?.on && savedTuning(tracker.camera, cfg.start) ? '<button type="button" class="st-btn" data-act="standard">Go back to standard settings</button>' : ''}
        ${tracker?.log.length ? '<button type="button" class="st-btn" data-act="log">Save tracking log</button>' : ''}
        <button type="button" class="st-btn" data-act="close">Close</button>`
      : `<button type="button" class="st-btn main" data-act="run">Start run</button>
        <button type="button" class="st-btn" data-act="brief">Brief</button>
        <button type="button" class="st-btn" data-act="plan">Plan</button>
        <button type="button" class="st-btn" data-act="here">Add position here</button>
        ${camera}
        <button type="button" class="st-btn" data-act="home">${tracker?.on ? 'Set my start spot' : 'Back to the start'}</button>
        ${stage.walls?.length ? `<button type="button" class="st-btn" data-act="walls">${cfg.mesh ? 'Solid walls' : 'Mesh walls'}</button>` : ''}
        ${tracker?.log.length ? '<button type="button" class="st-btn" data-act="log">Save tracking log</button>' : ''}
        <button type="button" class="st-btn" data-act="close">Close</button>`;
    for (const b of bar.querySelectorAll('button')) b.disabled = busy && b.dataset.act !== 'close';
  }
  function showSheet(html) {
    sheet.hidden = html == null;
    sheet.innerHTML = html ?? '';
    bar.hidden = !sheet.hidden;
    keys.clear();
  }
  const acts = {
    run: () => (test ? runTest() : startRun()),
    stop: () => stopRun(),
    close: () => close(),
    plan: () => showPlan(),
    brief: () => {
      showSheet(`<svg class="stage-map" role="img" aria-label="The stage from above"></svg><div class="st-side"><h2 class="title">${app.esc(stage.title)}</h2>${briefHtml(stage)}
        <div class="st-actions"><button type="button" class="st-btn main" data-act="stage">Back to the stage</button><button type="button" class="st-btn" data-act="plan">Plan</button></div></div>`);
      drawMap(sheet.querySelector('.stage-map'), stage, { plan });
    },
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
      const url = URL.createObjectURL(new Blob([tracker.logFile({ stage: stage.id, gain: GAIN })], { type: 'application/json' }));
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
    use: () => {
      tracker.tuning = found;
      saveTuning(cfg.start, { camera: tracker.camera, ...found });
      endTest(`Saved for ${cfg.start} feet. Every stage uses it. Move around to try it.`);
    },
    keep: () => endTest('Nothing changed.'),
    standard: () => {
      saveTuning(cfg.start, null);
      tracker.tuning = test.cleanTuning(null);
      endTest('Back to the standard settings.');
    },
    clean: () => mark(true),
    unclean: () => mark(false),
  };
  on(el, 'click', e => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    b.blur(); // so the space bar starts a run instead of pressing this again
    acts[b.dataset.act]();
  });

  // ----- camera -----
  async function toggleCamera() {
    if (tracker?.on) { tracker.stop(); video.hidden = true; saveCamera({ on: false }); say('Camera off. Move with the arrow keys.'); return showBar(); }
    if (!navigator.mediaDevices?.getUserMedia) return say('This browser can\'t use a camera here. Move with the arrow keys.');
    busy = true;
    showBar();
    say('Starting the camera. The first time takes a minute, while body tracking downloads.');
    try {
      tracker ??= new Tracker(video);
      tracker.onEnded = () => { video.hidden = true; say('The camera stopped. Turn it on again, or use the arrow keys.'); showBar(); };
      await tracker.start();
      video.hidden = false;
      saveCamera({ on: true });
      tracker.tuning = moveTest.cleanTuning(savedTuning(tracker.camera, cfg.start));
      const home = savedHome(tracker.camera, cfg.start);
      if (home) { tracker.useHome(home, cfg.start); moved = { x: 0, z: 0 }; }
      say(test ? TEST_READY : home ? 'Camera on, with the start spot from last time. If the camera or the spot has moved, press "Set my start spot".' : 'Camera on. Press "Set my start spot", then go stand there.');
    } catch (e) {
      if (!open) return;
      console.warn('Camera:', e);
      say(e.name === 'NotAllowedError' ? 'The browser blocked the camera. Allow it in the address bar, then try again.'
        : e.name === 'NotFoundError' ? 'No camera found. Move with the arrow keys.'
          : e.name === 'NotReadableError' ? 'Another app is using the camera. Close it, then try again.'
            : 'Body tracking didn\'t load. Check your connection and try again, or use the arrow keys.');
    }
    busy = false;
    showBar();
  }
  const wait = (ms, signal) => new Promise((ok, no) => {
    const stop = () => { clearTimeout(t); no(new DOMException('Stopped', 'AbortError')); };
    const t = setTimeout(() => { signal?.removeEventListener('abort', stop); ok(); }, ms);
    if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop, { once: true });
  });
  const setSpot = home => { tracker.useHome(home, cfg.start); tracker.note('start spot set'); saveHome(tracker.camera, cfg.start, home); };
  // Sets the spot again where you stand, once you're standing still there.
  async function moveSpot() {
    const now = await tracker.pose(true);
    if (now && tracker.home) setSpot(moveHome(tracker.home, now));
  }
  // Shuffling into place just as it's read would leave the spot and your shoulders off, so this waits
  // until you hold still, but not forever. good: what else has to be true of you.
  async function stillPose(seconds, signal, good = () => true) {
    for (const until = now() + seconds; now() < until;) {
      const p = await tracker.pose(true);
      signal?.throwIfAborted();
      if (!open || !tracker.on) return null;
      if (p && good(p)) return p;
    }
    return tracker.pose();
  }
  // Counts down while you walk to your start spot, then reads you with your hands down and with your
  // gun up. Your gun is up for most of a stage, so that's the one that counts. Resolves to whether it
  // could see you.
  async function findSpot(signal) {
    const count = q('.st-count'), cue = q('.st-cue');
    tracker.forget();
    say(`Stand on your start spot, ${cfg.start} feet from the screen, and face it with your hands at your sides.`);
    for (let i = 8; i && open; i--) { count.textContent = i; await wait(1000, signal); }
    if (!open) return false;
    count.textContent = '';
    say('');
    cue.textContent = 'Hold still';
    talk('Hold still.');
    const low = await stillPose(8, signal);
    if (!open || !low) return false;
    cue.textContent = 'Aim at the middle of the screen';
    talk('Aim at the middle of the screen and hold still.');
    await wait(1200, signal);
    // Someone whose gun was up already has nothing to raise.
    const up = open && await stillPose(7, signal, p => p.hands - low.hands > HANDS_MOVED || low.hands > 0.7);
    if (!open || !up) return false;
    cue.textContent = '';
    setSpot(makeHome(low, up));
    return true;
  }
  async function goHome() {
    peek = null;
    tilt = turned = 0;
    moved = { x: 0, z: 0 };
    if (!tracker?.on) return say('Back at the start.');
    busy = true;
    showBar();
    const ok = await findSpot();
    if (!open) return;
    q('.st-cue').textContent = '';
    busy = false;
    moved = { x: 0, z: 0 };
    say(ok ? 'Start spot set. Now move around the stage.' : 'The camera couldn\'t see your shoulders and hips. Tilt it and try again.');
    talk(ok ? 'Start spot set.' : 'The camera can\'t see you.');
    showBar();
  }

  // ----- movement test -----
  const TEST_READY = `Put tape on the floor ${test?.TAPE} feet in front of your start spot, toward the screen. Press Start the test, then go stand on your start spot.`;
  async function runTest() {
    if (testing || busy || !sheet.hidden && !found) return;
    if (!tracker?.on) return say('Turn on the camera first.');
    if (app.talk()) voice.prime(); // inside the tap, before any await
    const { signal } = testing = new AbortController(), cue = q('.st-cue');
    const readings = [], marks = [], was = tracker.tuning;
    found = null;
    mode = 'run';
    tilt = turned = 0;
    moved = { x: 0, z: 0 };
    showSheet(null);
    showBar();
    try {
      if (!await findSpot(signal)) {
        signal.throwIfAborted();
        talk('The camera can\'t see you.');
        return endTest('The camera couldn\'t see your shoulders and hips. Tilt it and try again.');
      }
      signal.throwIfAborted();
      say('');
      tracker.onReading = r => readings.push(r);
      for (const [i, c] of test.CUES.entries()) {
        // You've just shown it where your screen ends, so the swings that follow turn the view.
        if (c.id === 'swingRight') {
          const { right, left } = test.learnScreen(readings, marks, cfg.start, was);
          tracker.tuning = { ...was, screen: { right: right ?? was.screen.right, left: left ?? was.screen.left } };
        }
        cue.innerHTML = `${c.text}<small>${i + 1} of ${test.CUES.length}</small>`;
        talk(c.text);
        tracker.note(c.id);
        const start = performance.now() / 1000;
        await wait(c.seconds * 1000, signal);
        marks.push({ id: c.id, start, end: performance.now() / 1000 });
      }
      talk('Done.');
      tracker.tuning = was;
      showResults(readings, marks);
    } catch (e) {
      if (!open || signal.aborted) return;
      console.warn('Movement test:', e);
      endTest('The test stopped working. Press Start the test to try again.');
    } finally {
      tracker.onReading = null;
      if (signal.aborted) tracker.tuning = was;
    }
  }
  function endTest(text) {
    testing?.abort();
    testing = found = null;
    mode = 'walk';
    q('.st-cue').textContent = q('.st-count').textContent = '';
    showSheet(null);
    showBar();
    say(text);
  }
  function showResults(readings, marks) {
    const was = tracker.tuning, now = test.measure(readings, marks, cfg.start, was);
    const { tuning, after, wrongStep } = test.tune(readings, marks, cfg.start), changes = test.changes(was, tuning), rows = test.rows(now, after);
    const some = changes.length > 0, unseen = rows.some(r => !r.now);
    endTest('');
    found = tuning;
    showSheet(`<div class="mt-results"><h2 class="title">How closely the view followed you</h2>
      <table><thead><tr><th scope="col">Move</th><th scope="col">You</th><th scope="col">The view${some ? ' now' : ''}</th>${some ? '<th scope="col">With the changes</th>' : ''}</tr></thead>
      <tbody>${rows.map(r => `<tr><th scope="row">${r.name}</th><td>${r.you}</td><td>${r.now}</td>${some ? `<td>${r.after}</td>` : ''}</tr>`).join('')}</tbody></table>
      <p class="hint">Your step forward is checked against the tape. The other moves are what the camera read. During your swings the view used the screen edges the test had just learned. Press Use this to keep them. Feet are real feet on your floor.</p></div>
      <div class="st-side">${wrongStep ? `<p class="st-warn">Your step forward read as ${wrongStep.toFixed(1)} feet instead of ${test.TAPE}. Check that the tape is ${test.TAPE} feet ahead of your start spot, that your start spot is ${cfg.start} feet from the screen, and that you step all the way to the tape. Then run the test again.</p>` : ''}
      ${unseen ? '<p class="st-warn">Some moves weren\'t seen clearly, so nothing was changed for those. You may have been out of the picture or late to a cue.</p>' : ''}
      ${some ? `<h3 class="group-name">What it would change</h3><ul class="prose">${changes.map(c => `<li>${c}</li>`).join('')}</ul>
      <div class="st-actions"><button type="button" class="st-btn main" data-act="use">Use this</button><button type="button" class="st-btn" data-act="keep">Keep what I had</button></div>`
      : `<p><strong>${unseen || wrongStep ? 'Nothing to change from what it could see.' : 'Your settings already fit you. Nothing to change.'}</strong></p>
      <div class="st-actions"><button type="button" class="st-btn main" data-act="keep">Done</button></div>`}
      <div class="st-actions"><button type="button" class="st-btn" data-act="run">Run the test again</button><button type="button" class="st-btn" data-act="log">Save tracking log</button></div></div>`);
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
          else if (now() - since > 2.5) { from = null; await moveSpot(); ctrl.signal.throwIfAborted(); }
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
    if (testing) { voice.stop(); endTest('Stopped.'); return; }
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

  // ----- keys -----
  const keyName = e => (e.key.length === 1 ? e.key.toLowerCase() : e.key);
  on(window, 'keydown', e => {
    const k = keyName(e), onControl = e.target.closest?.('button, input');
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === 'Escape') { if (run || testing) stopRun(); return; }
    // Page Down is what a slide clicker sends, so one can start and stop a run from across the room.
    if (k === 'PageDown' || (k === ' ' && !onControl)) {
      e.preventDefault();
      if (e.repeat) return;
      if (run || testing) stopRun(); else if (!sheet.querySelector('[data-plan]')) acts.run();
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
  say(test ? 'Turn on the camera, and point it so it sees your shoulders and hips.' : 'Look around with the arrow keys, or turn on the camera to walk it.');
  raf = requestAnimationFrame(frame);
  if (savedCamera().on) toggleCamera();
}
