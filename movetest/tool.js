// The local movement test: an open range with live numbers, and a guided test that says why each move
// failed. It runs only from start.ps1 on your own computer, never on the website.
import * as T from '../vendor/three/three.min.js';
import { createScene } from '../js/stages/scene.js';
import { keepInside, reach } from '../js/stages/rules.js';
import { STARTS, START, GAIN, SCREEN } from '../js/stages/room.js';
import { Tracker, GUN_UP, HANDS_MOVED, makeHome } from '../js/stages/track.js';
import { View } from '../js/stages/view.js';
import { voice } from '../js/timer.js';
import * as course from './course.js';

const { PLACE, DEGREE } = course;
const WALK_SPEED = 9;      // stage feet a second with the arrow keys
const ROUNDS = 5;          // times "Try it" repeats a move
const q = s => document.querySelector(s), el = q('#stage'), video = q('video'), bar = q('.st-bar'), sheet = q('.st-sheet'), cue = q('.st-cue'), count = q('.st-count');
const live = Object.fromEntries([...document.querySelectorAll('[data-live]')].map(n => [n.dataset.live, n]));

// ---------- saved on this computer ----------
const load = key => { try { const v = JSON.parse(localStorage[`mt:${key}`]); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
const save = (key, value) => { try { localStorage[`mt:${key}`] = JSON.stringify(value); } catch { /* it still works, without remembering */ } };
let options = { start: START, voice: true, ...load('options') };
if (!STARTS.includes(options.start)) options.start = START;
const setOption = change => { options = { ...options, ...change }; save('options', options); };
// Start spots and tuning belong to a camera and a distance.
const slot = () => `${options.start} ${tracker.camera}`;

let tracker = null, scene = null, view = new View(PLACE), aspect = innerWidth / innerHeight;
let busy = false, testing = null, run = null, found = null, centering = false;
let feet = { ...PLACE.start }, moved = { x: 0, z: 0 }, last = performance.now(), shown = 0;
let looks = [], points = [], newer = false;
const POINTS = [0, 7, 8, 11, 12, 13, 14, 15, 16, 19, 20, 23, 24, 25, 26]; // head, shoulders, elbows, wrists, fingers, hips, knees
const latest = new Map(); // each move's last result
const keys = new Set();
const say = text => { const m = q('.st-msg'); if (m.textContent !== text) m.textContent = text; };
const talk = text => (options.voice ? voice.say(text) : Promise.resolve());
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const seconds = () => performance.now() / 1000;

// ---------- the range ----------
// Lines a real foot apart, out to where you can see the floor, with the feet written on them.
function buildRange() {
  const W = 28, NEAR = -8, FAR = 48, px = 32, c = document.createElement('canvas');
  c.width = W * px; c.height = (FAR - NEAR) * px;
  const g = c.getContext('2d'), x = n => (n + W / 2) * px, y = z => (FAR - z) * px;
  g.font = '800 40px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let n = -3; n <= 3; n++) {
    g.fillStyle = n ? 'rgba(255,255,255,.6)' : '#F0B232';
    g.fillRect(x(n * GAIN) - (n ? 2 : 4), 0, n ? 4 : 8, c.height);
  }
  g.fillStyle = 'rgba(255,255,255,.6)';
  for (let z = NEAR; z <= FAR; z += GAIN) g.fillRect(0, y(z) - 2, c.width, 4);
  for (const z of [14, 22, 34]) {
    for (let n = -3; n <= 3; n++) {
      const text = n ? `${Math.abs(n)} ${n < 0 ? 'L' : 'R'}` : '0';
      g.fillStyle = '#1E1F22'; g.fillRect(x(n * GAIN) - 40, y(z) - 26, 80, 52);
      g.fillStyle = n ? '#fff' : '#F0B232'; g.fillText(text, x(n * GAIN), y(z) + 2);
    }
  }
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 16;
  const floor = new T.Mesh(new T.PlaneGeometry(W, FAR - NEAR), new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0.03, -(FAR + NEAR) / 2);
  scene.scene.add(floor);
  // A number under each target, turned the way it is.
  for (const t of PLACE.targets) {
    const n = document.createElement('canvas'), h = n.getContext('2d');
    n.width = n.height = 128;
    h.fillStyle = '#1E1F22'; h.beginPath(); h.arc(64, 64, 62, 0, 7); h.fill();
    h.fillStyle = '#F0B232'; h.font = '800 78px system-ui'; h.textAlign = 'center'; h.textBaseline = 'middle'; h.fillText(t.id, 64, 70);
    const face = new T.CanvasTexture(n), size = t.id === '6' ? 2.1 : 1.5;
    face.colorSpace = T.SRGBColorSpace;
    const sign = new T.Mesh(new T.PlaneGeometry(size, size), new T.MeshBasicMaterial({ map: face, transparent: true }));
    const turn = (t.turn || 0) * DEGREE; // in front of its stand, clear of the cue at the top
    sign.position.set(t.x + Math.sin(turn) * 0.2, 1.7, -t.z + Math.cos(turn) * 0.2);
    sign.rotation.y = (t.turn || 0) * DEGREE;
    scene.scene.add(sign);
  }
}

// ---------- every picture ----------
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.25, (now - last) / 1000), ready = tracker?.ready;
  last = now;
  aspect = innerWidth / innerHeight;
  tracker?.step(dt);
  const x = keys.has('ArrowRight') - keys.has('ArrowLeft'), z = keys.has('ArrowUp') - keys.has('ArrowDown'), at = ready ? tracker.at : { side: 0, forward: 0 };
  if (!testing) { moved.x += x * WALK_SPEED * dt; moved.z += z * WALK_SPEED * dt; }
  const base = { x: PLACE.start.x + at.side * GAIN, z: PLACE.start.z + at.forward * GAIN };
  feet = keepInside(PLACE, { x: base.x + moved.x, z: base.z + moved.z });
  if (x || z) moved = { x: feet.x - base.x, z: feet.z - base.z };
  if (centering) view.turned *= Math.exp(-dt / 0.15);
  const { size, turn, down } = view.step(dt, feet, { tracker: ready && !centering ? tracker : null, look: keys.has('e') - keys.has('q'), tip: keys.has('f') - keys.has('r'), aspect });
  if (run) run.frames.push({ t: now / 1000, side: at.side, forward: at.forward, turn, rate: ready && !centering ? tracker.turning : 0 });
  if (now - shown > 90) { shown = now; showLive(at, turn); }
  if (sheet.hidden) scene.draw(feet, size, now / 1000, turn, down);
}

// ---------- live numbers ----------
const deg = n => `${Math.round(Math.abs(n) / DEGREE)}°`, way = n => (n < 0 ? 'left' : 'right');
const put = (name, html) => { if (live[name].innerHTML !== html) live[name].innerHTML = html; };
function showLive(at, turn) {
  const t = seconds(), recent = looks.filter(o => o.t > t - 1), look = recent.at(-1), ready = tracker?.ready;
  const seen = look?.seen && t - look.t < 0.5, stops = ready ? course.turnsAt(at, options.start, tracker.tuning) : null, gun = seen ? look.gun : null;
  if (!tracker?.on) { put('you', 'Camera off'); put('camera', ''); }
  else if (!ready) put('you', 'Start spot not set');
  else if (!seen) put('you', '<span class="bad">Can\'t see you</span>');
  else put('you', `${Math.abs(at.side).toFixed(1)} ft ${way(at.side)}<br>${Math.abs(at.forward).toFixed(1)} ft ${at.forward < 0 ? 'back' : 'forward'}`);
  if (!ready) put('gun', '');
  else if (!seen) put('gun', '-');
  else if (!look.hands) put('gun', '<span class="bad">Hands not seen</span>');
  else if (gun == null) put('gun', look.up ? '<span class="bad">Can\'t read it</span>' : 'Down');
  else {
    const past = gun > stops.right || gun < stops.left;
    put('gun', `<span class="${past ? 'hot' : ''}">${deg(gun)} ${way(gun)}</span><br>turns past ${deg(gun < 0 ? stops.left : stops.right)}`);
  }
  const rate = ready ? tracker.turning : 0;
  put('view', `${deg(turn)} ${way(turn)}<br>${Math.abs(rate) > 0.02 ? `<span class="hot">turning ${way(rate)} ${deg(rate)}/s</span>` : 'holding'}`);
  if (tracker?.on) put('camera', `${recent.length} a second, ${look ? Math.round(look.took * 1000) : '-'} ms each<br>sees you in ${recent.length ? Math.round(recent.filter(o => o.seen).length / recent.length * 100) : 0}%`);
  // Along the bottom: where your gun points, and in yellow, where the view turns.
  const G = n => Math.max(-41, Math.min(41, n / DEGREE)).toFixed(1), S = stops ? { l: G(stops.left), r: G(stops.right) } : null;
  q('.mv-gun').innerHTML = S ? `<rect class="turns" x="-42" y="-6" width="${42 + +S.l}" height="11"/><rect class="turns" x="${S.r}" y="-6" width="${42 - S.r}" height="11"/><rect class="edge" x="-0.1" y="-6" width="0.2" height="11"/>${gun == null ? '' : `<rect class="needle" x="${G(gun) - 0.4}" y="-6" width="0.8" height="11"/>`}` : '';
  // The floor from above, in real feet. The ring is the camera's latest reading, before smoothing.
  const v = reach({ ...SCREEN, side: at.side }, aspect), px = feet.x / GAIN, pz = -feet.z / GAIN;
  const ray = (a, l) => `${(px + Math.sin(a) * l).toFixed(2)},${(pz - Math.cos(a) * l).toFixed(2)}`;
  q('.mv-floor').innerHTML = `${[-4, -3, -2, -1, 0, 1, 2, 3, 4].map(n => `<path class="grid" d="M${n} -4.1V2.3M-4.4 ${n}H4.4"/>`).join('')}
    <rect class="area" x="${PLACE.area.x0 / GAIN}" y="${-PLACE.area.z1 / GAIN}" width="${(PLACE.area.x1 - PLACE.area.x0) / GAIN}" height="${(PLACE.area.z1 - PLACE.area.z0) / GAIN}"/>
    <path class="aim" d="M-.5 ${-course.TAPE}h1"/><text x="1.1" y="${-course.TAPE + 0.1}">tape</text>
    ${[-3, -2, -1, 1, 2, 3].map(n => `<text x="${n}" y="2.1">${Math.abs(n)} ft</text>`).join('')}
    <polygon class="cone" points="${px},${pz} ${ray(turn - Math.atan(v.left), 9)} ${ray(turn + Math.atan(v.right), 9)}"/>
    ${gun == null ? '' : `<polyline class="aim" points="${px},${pz} ${ray(turn + gun, 1.6)}"/>`}
    ${seen && ready ? `<circle class="cam" cx="${look.side}" cy="${-look.forward}" r=".22"/>` : ''}<circle class="me" cx="${px}" cy="${pz}" r=".13"/>`;
}

// ---------- the bar and the sheet ----------
const minutes = ids => (Math.round(course.secondsFor(course.movesFor(ids)) / 30) / 2).toString();
function showBar() {
  const on = tracker?.on, b = (act, text, cls = '') => `<button type="button" class="st-btn ${cls}" data-act="${act}">${text}</button>`;
  bar.innerHTML = testing ? b('stop', 'Stop', 'stop')
    : `${on ? b('data', `Data run, ${minutes('data')} min`, 'main') + b('quick', `Quick test, ${minutes('quick')} min`) + b('moves', 'Pick a move') + b('spot', 'Set my start spot') : ''}
      ${b('camera', on ? 'Turn off camera' : 'Turn on camera', on ? '' : 'main')}
      ${on ? b('log', 'Save the last minutes') : ''}${b('folder', 'Open the logs folder')}
      ${b('distance', `Start ${options.start} ft back`)}${b('voice', options.voice ? 'Voice on' : 'Voice off')}
      ${newer ? b('update', 'Get the new version', 'mv-new') : ''}`;
  for (const n of bar.querySelectorAll('button')) n.disabled = busy && n.dataset.act !== 'stop';
}
function showSheet(html) { sheet.hidden = html == null; sheet.innerHTML = html ?? ''; bar.hidden = !sheet.hidden; }
const failed = () => [...latest.values()].filter(r => !r.ok).map(r => r.id);
const mark = r => (r.ok ? '<span class="good">Worked</span>' : r.unclear ? '<span class="unsure">Not counted</span>' : '<span class="bad">Failed</span>');
const tone = r => (r.ok ? 'good' : r.unclear ? 'unsure' : 'bad');
function showMoves(note = '') {
  const again = failed().filter(id => id !== 'still'), change = found ? course.changes(tracker.tuning, found.tuning) : [], base = course.changes(course.cleanTuning(null), tracker.tuning);
  const use = change.length > 0;
  showSheet(`<div class="mt-results"><h2 class="title">${latest.size ? 'How each move went' : 'Pick a move'}</h2>
    <table><thead><tr><th scope="col">Move</th><th scope="col">Result</th><th scope="col">You</th><th scope="col">The view</th><th scope="col"></th></tr></thead><tbody>
    ${course.MOVES.filter(m => !m.more || latest.has(m.id)).map(m => {
      const r = latest.get(m.id);
      return `<tr><th scope="row">${m.name}</th><td>${r ? mark(r) : ''}</td><td>${r ? esc(r.you) : ''}</td><td>${r ? `${esc(r.view)}${r.why.map(w => `<p class="${tone(r)}">${esc(w)}</p>`).join('')}` : ''}</td>
        <td>${m.id === 'still' ? '' : `<button type="button" class="small-btn" data-try="${m.id}">Try it</button>${r && !r.ok ? ` <button type="button" class="small-btn" data-mistake="${m.id}">I did it wrong</button>` : ''}`}</td></tr>`;
    }).join('')}</tbody></table></div>
    <div class="st-side">${note ? `<p>${esc(note)}</p>` : ''}
    ${found?.wrongStep ? `<p class="st-warn">Your step to the tape read as ${found.wrongStep.toFixed(1)} feet instead of ${course.TAPE}. Check that the tape is ${course.TAPE} feet ahead of your start spot and your start spot is ${options.start} feet from the screen.</p>` : ''}
    ${use ? `<h3 class="group-name">What it would change</h3><ul class="prose">${change.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
    <div class="st-actions">
      ${use ? `<button type="button" class="st-btn main" data-act="${again.length ? 'useAgain' : 'use'}">${again.length ? `Use this and retry ${again.length === 1 ? 'that move' : `those ${again.length} moves`}` : 'Use this'}</button>${again.length ? '<button type="button" class="st-btn" data-act="use">Use this</button>' : ''}<button type="button" class="st-btn" data-act="keep">Keep what I had</button>`
      : again.length ? `<button type="button" class="st-btn main" data-act="again">Retry ${again.length === 1 ? 'that move' : `those ${again.length} moves`}</button>` : ''}
      <button type="button" class="st-btn" data-act="quick">Quick test</button><button type="button" class="st-btn" data-act="data">Data run</button><button type="button" class="st-btn" data-act="back">Back to the range</button></div>
    ${latest.size && tracker?.on ? '<label class="mv-felt">What felt wrong?<textarea rows="3" placeholder="Swinging left felt slow"></textarea></label><div class="st-actions"><button type="button" class="st-btn" data-act="felt">Save this with the log</button></div>' : ''}
    <p class="hint">Try it repeats one move up to ${ROUNDS} times and says each result out loud, so you can stay on your spot.</p>
    ${base.length ? `<h3 class="group-name">Changed from the standard</h3><ul class="prose">${base.map(c => `<li>${esc(c)}</li>`).join('')}</ul><div class="st-actions"><button type="button" class="st-btn" data-act="standard">Go back to standard</button></div>` : ''}</div>`);
}
// 'tuned', not 'tuning': what was saved before 2026-12-28 came from cues that ended before you'd aimed.
const setTuning = t => { tracker.tuning = t; save('tuned', { ...load('tuned'), [slot()]: t }); };
const acts = {
  camera: () => toggleCamera(),
  data: () => test('data'),
  quick: () => test('quick'),
  again: () => test(failed()),
  useAgain: () => { setTuning(found.tuning); found = null; test(failed()); },
  use: () => { setTuning(found.tuning); found = null; showMoves('Saved. The range uses it now.'); },
  keep: () => { found = null; showMoves('Nothing changed.'); },
  standard: () => { found = null; setTuning(course.cleanTuning(null)); showMoves('Back to the standard settings.'); },
  moves: () => showMoves(),
  felt: async () => {
    const box = sheet.querySelector('textarea'), text = box.value.trim();
    if (!text) return box.focus();
    try { await post('log/note', JSON.stringify({ at: new Date().toISOString(), about: lastSaved, note: text })); showMoves('Your note is saved with the log.'); } catch { showMoves(`The note didn't save. Tell me in the chat instead: ${text}`); }
  },
  back: () => showSheet(null),
  stop: () => stop('Stopped.'),
  spot: () => setSpot(),
  log: async () => say(await saveLog('range', {})),
  folder: () => post('folder').catch(() => say('The logs folder opens only from the Movement test icon.')),
  distance: () => { setOption({ start: STARTS[(STARTS.indexOf(options.start) + 1) % STARTS.length] }); if (tracker?.on) useSaved(); found = null; latest.clear(); showBar(); say(`Start ${options.start} feet from the screen.${tracker?.on && !tracker.ready ? ' Set your start spot there.' : ''}`); },
  voice: () => { setOption({ voice: !options.voice }); if (!options.voice) voice.stop(); showBar(); },
  update: () => update(),
};
el.addEventListener('click', e => {
  const b = e.target.closest('[data-act], [data-try], [data-mistake]');
  if (!b || b.disabled) return;
  b.blur();
  if (b.dataset.mistake) mistake(b.dataset.mistake); else if (b.dataset.try) test([b.dataset.try], ROUNDS); else acts[b.dataset.act]();
});
addEventListener('keydown', e => {
  if (e.target.matches('textarea')) return;
  if (e.key === 'Escape') { if (testing) stop('Stopped.'); else if (!sheet.hidden) showSheet(null); return; }
  if (!sheet.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'q', 'e', 'r', 'f'].includes(k)) { keys.add(k); e.preventDefault(); }
});
addEventListener('keyup', e => keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key));
addEventListener('blur', () => keys.clear());

// You did something other than what the move asked, so its result says nothing about the tracking.
function mistake(id) {
  const { why } = latest.get(id);
  latest.delete(id);
  post('log/note', JSON.stringify({ at: new Date().toISOString(), about: lastSaved, move: id, note: 'I did this one wrong', why })).catch(() => {});
  showMoves(`Left out "${course.MOVES.find(m => m.id === id).name}". Press Try it to do it again.`);
}

// ---------- camera and start spot ----------
function useSaved() {
  tracker.tuning = course.cleanTuning(load('tuned')[slot()]);
  const home = load('homes')[slot()];
  if (home?.near > 0 && Number.isFinite(home.head)) tracker.useHome(home, options.start); else tracker.forget();
}
async function toggleCamera() {
  if (tracker?.on) { tracker.stop(); video.hidden = true; setOption({ camera: false }); say('Camera off. The arrow keys, Q and E still move you.'); return showBar(); }
  busy = true;
  showBar();
  say('Starting the camera and body tracking…');
  try {
    if (!tracker) {
      tracker = new Tracker(video);
      // Every camera picture, with or without you in it, for the live numbers and the test.
      const record = tracker.record;
      tracker.record = function (now, took, p, raw, body) {
        record.call(this, now, took, p, raw, body);
        const o = { t: now / 1000, took: took / 1000, seen: !!raw, side: raw?.side ?? 0, forward: raw?.forward ?? 0, gun: raw?.gun ?? null, up: (body?.hands ?? 0) > GUN_UP, hands: !!p && Math.min(p[15].visibility, p[16].visibility) >= 0.5, legs: p ? Math.min(p[25].visibility, p[26].visibility) : null };
        looks.push(o);
        if (looks.length > 100) looks.shift();
        run?.looks.push(o);
      };
      // Where each part of you is, on the picture and in the tracker's 3D guess, so a change to the
      // tracking can be tried on this run without you doing it again.
      const looking = tracker.look, th = n => Math.round(n * 1000);
      tracker.look = function (d, stream) {
        return looking.call(this, { detectForVideo: (v, now) => {
          const r = d.detectForVideo(v, now), p = r.landmarks[0], w = r.worldLandmarks[0];
          points.push([Math.round(now), ...(p ? POINTS.flatMap(i => [p[i].x, p[i].y, p[i].z, p[i].visibility, w[i].x, w[i].y, w[i].z].map(th)) : [])]);
          if (points.length > 10000) points.shift();
          return r;
        } }, stream);
      };
      tracker.onEnded = () => { video.hidden = true; if (testing) stop(''); say('The camera stopped. Turn it on again.'); showBar(); };
    }
    await tracker.start();
    video.hidden = false;
    setOption({ camera: true });
    moved = { x: 0, z: 0 };
    useSaved();
    say(tracker.ready ? 'Move around and watch the numbers, or start a data run.' : `Press "Set my start spot", then stand ${options.start} feet from the screen.`);
  } catch (e) {
    console.warn('Camera:', e);
    say(e.name === 'NotAllowedError' ? 'The browser blocked the camera. Allow it in the address bar, then try again.'
      : e.name === 'NotFoundError' ? 'No camera found.' : e.name === 'NotReadableError' ? 'Another app or tab is using the camera. Close it, then try again.' : `Body tracking didn't load: ${e.message}`);
  }
  busy = false;
  showBar();
}
const wait = (ms, signal) => new Promise((ok, no) => {
  const quit = () => { clearTimeout(t); no(new DOMException('Stopped', 'AbortError')); };
  const t = setTimeout(() => { signal?.removeEventListener('abort', quit); ok(); }, ms);
  if (signal?.aborted) quit(); else signal?.addEventListener('abort', quit, { once: true });
});
// Waits until you hold still, but not forever. good: what else has to be true of you.
async function stillPose(limit, signal, good = () => true) {
  for (const until = seconds() + limit; seconds() < until;) {
    const p = await tracker.pose(true);
    signal.throwIfAborted();
    if (p && good(p)) return p;
  }
  return tracker.pose();
}
// The same as on a stage: once with your hands down and once with your gun up.
async function findSpot(signal) {
  tracker.forget();
  say(`Stand on your start spot, ${options.start} feet from the screen, with your hands at your sides.`);
  for (let i = 8; i; i--) { count.textContent = i; await wait(1000, signal); }
  count.textContent = '';
  say('');
  cue.textContent = 'Hold still';
  talk('Hold still.');
  const low = await stillPose(8, signal);
  if (!low) return false;
  cue.textContent = 'Aim at the middle of the screen';
  talk('Aim at the middle of the screen and hold still.');
  await wait(1200, signal);
  const up = await stillPose(7, signal, p => p.hands - low.hands > HANDS_MOVED || low.hands > 0.7);
  signal.throwIfAborted();
  if (!up) return false;
  const home = makeHome(low, up);
  tracker.useHome(home, options.start);
  tracker.note('start spot set');
  save('homes', { ...load('homes'), [slot()]: home });
  moved = { x: 0, z: 0 };
  view.straighten();
  return true;
}
const NOT_SEEN = 'The camera couldn\'t see your shoulders and hips. Tilt it and try again.';
async function setSpot() {
  begin();
  const { signal } = testing;
  try {
    const ok = await findSpot(signal);
    stop(ok ? 'Start spot set. Move around and watch the numbers.' : NOT_SEEN);
    talk(ok ? 'Start spot set.' : 'The camera can\'t see you.');
  } catch (e) { if (!signal.aborted) { console.warn(e); stop('That stopped working. Try again.'); } }
}

// ---------- the guided test ----------
function begin() {
  testing = new AbortController();
  if (options.voice) voice.prime(); // inside the tap, before any await
  keys.clear();
  moved = { x: 0, z: 0 };
  found = null;
  showSheet(null);
  showBar();
}
function stop(text) {
  testing?.abort();
  testing = run = null;
  centering = false;
  voice.stop();
  cue.textContent = count.textContent = q('.mv-tally').textContent = '';
  showBar();
  say(text);
}
// ids: a list of moves, or 'quick' or 'data', which set your start spot first. See movesFor.
async function test(ids, rounds = 1) {
  if (testing || busy) return;
  if (!tracker?.on) { showSheet(null); return say('Turn on the camera first.'); }
  begin();
  const { signal } = testing, was = tracker.tuning, moves = course.movesFor(ids);
  try {
    clearLog();
    if (typeof ids === 'string' || !tracker.ready) {
      if (!await findSpot(signal)) { signal.throwIfAborted(); stop(NOT_SEEN); talk('The camera can\'t see you.'); return; }
    } else {
      say('Stand on your start spot with your gun up.');
      for (let i = 6; i; i--) { count.textContent = i; await wait(1000, signal); }
      count.textContent = '';
    }
    say('');
    let results, saved;
    for (let round = 1; round <= rounds; round++) {
      if (round > 1) { clearLog(); await wait(1500, signal); }
      ({ results, saved } = await once(moves, was, signal, rounds > 1 ? `${round} of ${rounds}` : ''));
      if (rounds > 1) {
        const r = results.at(-1);
        q('.mv-tally').innerHTML = tally(results);
        cue.innerHTML = r.ok ? mark(r) : `${mark(r)}<small>${esc(r.why[0])}</small>`;
        await talk(r.ok ? 'That worked.' : r.why[0]);
        await wait(options.voice ? 500 : 3000, signal);
      }
    }
    const bad = results.filter(r => !r.ok && !r.unclear).length, unclear = results.filter(r => r.unclear).length;
    const sum = `${results.length - bad - unclear} worked, ${bad} failed${unclear ? `, ${unclear} not counted because ${unclear === 1 ? 'it' : 'they'} didn't look like the move asked for` : ''}.`;
    stop('');
    found = lastFound;
    showMoves(`${bad + unclear ? sum : 'Every move worked.'} ${saved}`);
    talk(bad + unclear ? `Done. ${sum}` : 'Done. Every move worked.');
  } catch (e) {
    tracker.tuning = was;
    if (signal.aborted) { if (latest.size && tracker.on) showMoves('Stopped. These are the results so far.'); return; }
    console.warn('Movement test:', e);
    stop('The test stopped working. Start it again.');
  }
}
const clearLog = () => { tracker.log = []; points = []; };
let lastFound = null;
const tally = list => list.map(r => `<p class="${tone(r)}">${r.ok ? '✓' : r.unclear ? '?' : '✗'} ${r.name}</p>`).slice(-4).join('');
async function once(moves, was, signal, label) {
  const mine = run = { distance: options.start, aspect, tuning: was, marks: [], looks: [], frames: [] };
  const total = moves.reduce((n, m) => n + m.cues.length, 0);
  let n = 0;
  for (const m of moves) {
    // You've just shown it where your screen ends, so the swings that follow turn the view.
    if (m.id === 'swingRight') {
      const { right, left } = course.learnScreen(mine);
      if (right != null || left != null) tracker.tuning = { ...was, screen: { right: right ?? was.screen.right, left: left ?? was.screen.left } };
    }
    for (const c of m.cues) {
      const [id, , text] = c;
      cue.innerHTML = `${text}<small>${course.hintFor(m, id)}</small><small class="mv-count">${label || `${++n} of ${total}`}</small>`;
      talk(text);
      tracker.note(`${m.id} ${id}`);
      const start = seconds();
      do await wait(100, signal); while (!course.finished(mine, m, c, start, seconds()));
      mine.marks.push({ move: m.id, cue: id, start, end: seconds(), tuning: tracker.tuning });
    }
    const done = course.results(mine);
    latest.set(m.id, done.find(r => r.id === m.id));
    q('.mv-tally').innerHTML = tally(done);
    // The next move starts with the view straight ahead again.
    if (Math.abs(view.turned) > 0.02) { cue.textContent = ''; centering = true; await wait(700, signal); centering = false; }
  }
  run = null;
  cue.textContent = '';
  const results = course.results(mine);
  lastFound = course.tune(mine);
  tracker.tuning = was;
  const r = x => Math.round(x * 1000) / 1000;
  const saved = await saveLog(moves.length === course.MOVES.length ? 'data' : moves.length > 2 ? 'test' : moves.at(-1).id, {
    results, suggested: lastFound, marks: mine.marks, aspect: r(mine.aspect),
    viewColumns: ['seconds', 'side', 'forward', 'view points, radians', 'gun turning it, radians a second'],
    view: mine.frames.map(f => [f.t, f.side, f.forward, f.turn, f.rate].map(r)),
  });
  signal.throwIfAborted();
  return { results, saved };
}

// ---------- the program on this computer (start.ps1) ----------
let about = {}, lastSaved = '';
async function post(path, body = '') {
  const r = await fetch(`/api/${path}`, { method: 'POST', body, headers: { 'X-Movement-Test': '1' } });
  if (!r.ok) throw new Error(await r.text() || r.statusText);
  return r.json();
}
// How bright the camera's picture is, 0 to 255: dark rooms make tracking worse. Only the number is kept.
function brightness() {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = 32; c.height = 18;
  try { g.drawImage(video, 0, 0, 32, 18); return Math.round(g.getImageData(0, 0, 32, 18).data.reduce((n, v, i) => n + (i % 4 < 3 ? v : 0), 0) / (32 * 18 * 3)); } catch { return null; }
}
async function saveLog(name, extra) {
  const track = tracker.stream?.getVideoTracks()[0];
  const text = tracker.logFile({
    stage: PLACE.id, tool: about.version ?? '', at: new Date().toISOString(), gain: GAIN, window: [innerWidth, innerHeight, devicePixelRatio], screen: [screen.width, screen.height],
    camera: { name: track?.label, ...track?.getSettings(), deviceId: undefined, groupId: undefined }, light: brightness(),
    pointIds: POINTS, pointColumns: 'ms, then for each point: x, y, z, sureness on the picture, and x, y, z in meters. All times 1000', points, ...extra,
  });
  try {
    lastSaved = (await post(`log/${name}`, text)).file;
    return `Saved ${lastSaved} in ${about.logs}.`;
  } catch (e) {
    console.warn('Log:', e);
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: `movement-${name}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return 'Saved the log to your downloads.';
  }
}
async function update() {
  busy = true;
  showBar();
  say('Getting the new version…');
  try {
    const { restart } = await post('update');
    if (!restart) return location.reload();
    say('Got it. Close this tab and the black window, then double-click the Movement test icon again.');
  } catch (e) { say(`Couldn't get it: ${e.message}`); }
  busy = false;
  showBar();
}
async function look() {
  try { ({ newer } = await post('check')); if (newer && !testing) showBar(); } catch { /* offline */ }
}

try {
  scene = createScene(q('canvas'));
  scene.load(PLACE);
  buildRange();
  requestAnimationFrame(frame);
  showBar();
  say('Turn on the camera to begin.');
  about = await post('about').catch(() => ({}));
  if (about.version) document.title = `Movement test ${about.version}`;
  if (options.camera) await toggleCamera();
  look();
  addEventListener('focus', look);
} catch (e) {
  console.error(e);
  say(`The range didn't load: ${e.message}`);
}
