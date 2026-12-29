// The local movement test's checks. Run with: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { PLACE, MOVES, STILL, TAPE, DEGREE as D, movesFor, secondsFor, cleanTuning, results, tune, changes, learnScreen, turnsAt, finished } from '../movetest/course.js';
import { STANDARD, Steady, Pointing, follow } from '../js/stages/track.js';
import { View } from '../js/stages/view.js';
import { canSee, keepInside, visibleFrom } from '../js/stages/rules.js';
import { GAIN } from '../js/stages/room.js';

function noise(seed = 7) {
  const next = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  return size => size * Math.sqrt(-2 * Math.log(next())) * Math.cos(2 * Math.PI * next());
}
const EDGE = 1, STEP = { Up: { forward: TAPE }, Right: { side: 2 }, Left: { side: -2 } };
// Where someone is, and where they point, during a cue. screen: feet from the middle of theirs to its edge.
function pose(m, cue, o) {
  const at = cue === 'out' || m.kind === 'edges' && cue !== 'back' && m.away ? m.kind === 'step' ? { side: m.ways.side * (m.lean ? 0.8 : 2), forward: m.ways.forward * TAPE } : m.away ? STEP[m.id.slice(5)] : {} : {};
  const p = { side: 0, forward: 0, ...at, gun: 0, up: true };
  if (m.kind === 'edges' && (cue === 'right' || cue === 'left')) p.gun = Math.atan(((cue === 'right' ? 1 : -1) * o.screen - p.side) / (10 - p.forward));
  if (m.kind === 'swing' && cue === 'out') p.gun = m.way * (m.small ? Math.atan(o.screen / 10) + 8 * D : o.swing[m.way > 0 ? 0 : 1] * D);
  if (m.kind === 'aims') p.gun = { 5: -2, 6: 0, 7: 2 }[cue] * D;
  if (cue === 'lower') p.up = false;
  return p;
}
// Someone doing the test in front of the real tracking and view code, with a picture drawn 60 times a
// second and the camera looking 25 times. skip: moves they don't do. hide: moves they're out of sight for.
// hands: whether their hands can be seen. reads: how much of a step forward the camera sees.
function perform({ ids = 'data', tuning = STANDARD, skip = [], hide = [], hands = true, reads = 1, shake = 1, screen = EDGE, swing = [25, 25], learn = true, seed } = {}) {
  const n = noise(seed), steady = new Steady(), pointing = new Pointing(), view = new View(PLACE), was = tuning, run = { distance: 10, aspect: 16 / 9, tuning, marks: [], looks: [], frames: [] };
  let now = tuning, t = 100, from = { side: 0, forward: 0, gun: 0, up: true }, next = 0, pending = null;
  const set = v => { now = steady.tuning = pointing.tuning = v; };
  set(tuning);
  for (const m of movesFor(ids)) {
    if (m.id === 'swingRight' && learn) { const e = learnScreen(run); set({ ...was, screen: { right: e.right ?? was.screen.right, left: e.left ?? was.screen.left } }); }
    for (const [cue, seconds] of m.cues) {
      const mark = { move: m.id, cue, start: t, end: t + seconds, tuning: now }, to = skip.includes(m.id) ? from : pose(m, cue, { screen, swing });
      for (; t < mark.end; t += 1 / 60) {
        const e = t - mark.start, k = Math.max(0, Math.min(1, (e - 0.6) / 0.5)), at = key => from[key] + (to[key] - from[key]) * k;
        // Turning to a target: point until it's well on the screen, then aim at the screen again.
        let gun = at('gun');
        if (m.kind === 'find' && cue === 'out' && !skip.includes(m.id)) gun = e > 0.8 && m.way * view.turned < 45 * D ? m.way * 22 * D : 0;
        if (t >= next) {
          next = t + 0.04;
          const seen = !hide.includes(m.id), up = to.up || k < 0.5, o = { t, took: 0.03, seen, side: 0, forward: 0, gun: null, hands: seen && hands };
          if (seen) Object.assign(o, { side: at('side') + n(0.03 * shake), forward: at('forward') * reads + n(0.12 * shake), gun: up && hands ? gun + n(D) : null });
          run.looks.push(o);
          pending = o;
        }
        if (pending && t >= pending.t + pending.took) { if (pending.seen) follow(steady, pointing, pending, pending.t, 10); pending = null; }
        const s = steady.step(1 / 60), rate = pointing.step(1 / 60), tracker = { at: s, turning: rate };
        const { turn } = view.step(1 / 60, keepInside(PLACE, { x: s.side * GAIN, z: s.forward * GAIN }), { tracker, aspect: run.aspect });
        run.frames.push({ t, side: s.side, forward: s.forward, turn, rate });
      }
      mark.end = t;
      run.marks.push(mark);
      from = to;
    }
    view.straighten();
  }
  return run;
}
const by = (run, id) => results(run).find(r => r.id === id), fails = run => results(run).filter(r => !r.ok).map(r => `${r.id}: ${r.why.join(' ')}`);

test('the range: side targets never turn the view, and 4 and 8 show only when you lean', () => {
  assert.ok(secondsFor(movesFor('quick')) <= 100 && secondsFor(movesFor('data')) <= 210, `${secondsFor(movesFor('quick'))} ${secondsFor(movesFor('data'))}`);
  assert.equal(new Set(MOVES.map(m => m.id)).size, MOVES.length);
  assert.deepEqual(visibleFrom(PLACE, PLACE.start), ['5', '6', '7']);
  const t = id => PLACE.targets.find(o => o.id === id), sees = (x, id) => canSee(PLACE, { x, z: 0 }, t(id));
  for (const id of ['1', '2', '3', '9', '10', '11']) assert.ok(sees(0, id), id);
  assert.ok(!sees(0, '4') && !sees(0, '8') && sees(3, '4') && sees(-3, '8') && !sees(-3, '4') && !sees(3, '8'));
});
test('someone who does it all passes every move, on a small screen and a TV', () => {
  for (const seed of [3, 7, 11]) for (const screen of [1, 2.4]) assert.deepEqual(fails(perform({ seed, screen, swing: [30, 30] })), [], `${seed} ${screen}`);
});
test('moves they skip fail, and say what was read', () => {
  const run = perform({ skip: MOVES.filter(m => !['still', 'edges', 'aims', 'gun'].includes(m.id)).map(m => m.id) }), failed = results(run).filter(r => !r.ok).map(r => r.id);
  for (const m of MOVES) if (!['still', 'edges', 'aims', 'gun'].includes(m.id) && !m.away) assert.ok(failed.includes(m.id), m.id);
  assert.match(by(run, 'right').why[0], /read as only 0\.\d ft right/);
  assert.match(by(run, 'leanLeft').why.at(-1), /Target 8 shows when the view is 0\.\d ft left/);
  assert.match(by(run, 'findRight').why[0], /Target 10 stopped \d+° short/);
});
test('a swing too small for the edge says both angles', () => {
  // Jordan's right swing on a screen the test hadn't measured.
  const run = perform({ swing: [15, 25], learn: false }), r = by(run, 'swingRight');
  assert.match(r.why[0], /Your gun read 1[3-7]° right\. The view starts turning at 1[56]°/);
  assert.ok(by(run, 'swingLeft').ok);
  const e = turnsAt({ side: 0, forward: 0 }, 10, STANDARD);
  assert.ok(Math.abs(e.right + e.left) < 1e-9);
});
test('hands or a body it can\'t see are named as the reason', () => {
  assert.match(by(perform({ hands: false }), 'swingRight').why[0], /saw your hands in only 0 of/);
  const r = by(perform({ hide: ['right'] }), 'right');
  assert.equal(r.seen, false);
  assert.match(r.why[0], /shoulders and hips in only 0 of/);
});
test('a step that reads short is named, then tuned away', () => {
  const run = perform({ reads: 0.72 }), { tuning, wrongStep } = tune(run);
  assert.match(by(run, 'forward').why.join(' '), /Your 2 ft step read as 1\.\d ft/);
  assert.equal(wrongStep, null);
  assert.ok(Math.abs(tuning.forward * 0.72 - 1) < 0.1, `${tuning.forward}`);
  assert.ok(by(perform({ reads: 0.72, tuning }), 'forward').ok);
});
test('the wrong tape distance is questioned, not tuned to', () => {
  const { tuning, wrongStep } = tune(perform({ reads: 0.4 }));
  assert.equal(tuning.forward, 1);
  assert.ok(Math.abs(wrongStep - 0.8) < 0.2);
});
test('repeating one move keeps the tuning worked out for the rest', () => {
  const tuning = cleanTuning({ forward: 1.3, follow: { side: 1.2, forward: 0.8 }, slack: { side: 0.1, forward: 0.2 }, screen: { right: 1, left: 1.1 }, rate: { right: 7, left: 5 } });
  assert.deepEqual(tune(perform({ ids: ['leanLeft'], tuning })).tuning, tuning);
  const { tuning: after } = tune(perform({ ids: ['swingLeft'], tuning, swing: [14, 14] }));
  assert.ok(after.rate.left > 6);
  assert.deepEqual({ ...after, rate: { ...after.rate, left: 5 } }, tuning);
});
test('edges it learned turn a 15 degree swing', () => {
  const { tuning } = tune(perform({ swing: [15, 19] }));
  assert.ok(Math.abs(tuning.screen.right - 1) < 0.4 && Math.abs(tuning.screen.left - 1) < 0.4);
  assert.ok(by(perform({ swing: [15, 19], tuning }), 'swingRight').ok);
  assert.ok(changes(STANDARD, tuning).length > 0);
});
test('a cue waits for someone slow, then moves on once they hold still', () => {
  const swing = MOVES.find(m => m.id === 'swingLeft'), step = MOVES.find(m => m.id === 'left'), run = { looks: [], frames: [], aspect: 16 / 9 };
  // Someone who starts `late` seconds after the cue and takes half a second.
  const done = (m, late, to) => {
    const n = noise(5), looks = [];
    for (let t = 0; t < 12; t += 1 / 30) {
      const k = Math.max(0, Math.min(1, (t - late) / 0.5));
      looks.push({ t, seen: true, side: (to.side ?? 0) * k + n(0.02), forward: n(0.06), gun: (to.gun ?? 0) * k + n(D / 2), up: true });
      if (finished({ ...run, looks }, m, m.cues[0], 0, t)) return t;
    }
    return Infinity;
  };
  for (const late of [0.7, 1.4, 2.2]) {
    const s = done(step, late, { side: -2 }), g = done(swing, late, { gun: -20 * D });
    assert.ok(s > late + 1.3 && s < late + 2.3, `step ${late}: ${s}`);
    assert.ok(g > late + 1.9 && g < late + 3.2, `swing ${late}: ${g}`);
  }
  const never = done(step, 99, {});
  assert.ok(never > 6.4 && never < 6.6, `${never}`);
  // Starting a step 4.5 s after a long instruction still counts for that cue, not the next one.
  const walk = done(step, 4.5, { side: -2 });
  assert.ok(walk > 5.5 && walk < 6.6, `${walk}`);
  assert.ok(Math.abs(done(STILL, 99, {}) - 3) < 0.1);
});
test('aiming at an edge or a small swing is waited for, and read where the gun ends up', () => {
  // Jordan's: nothing for over a second, then a slow swing of 8 degrees. It used to end on the way there.
  for (const [id, cue, way] of [['edges', 'right', 1], ['edges', 'left', -1], ['smallRight', 'out', 1], ['smallLeft', 'out', -1]]) for (const late of [0.8, 1.6, 3]) for (const rate of [30, 8]) {
    const m = MOVES.find(o => o.id === id), c = m.cues.find(o => o[0] === cue), n = noise(9), looks = [], from = cue === 'left' ? 8 : 0;
    let t = 0, done = false;
    for (; t < 12 && !done; t += 1 / rate) { // 8 is a slow laptop
      const k = Math.max(0, Math.min(1, (t - late) / 0.9));
      looks.push({ t, seen: true, side: 0, forward: 0, gun: (from + ((cue === 'left' ? -6 : 8 * way) - from) * k) * D + n(D / 2), up: true });
      done = finished({ looks, frames: [], aspect: 16 / 9 }, m, c, 0, t);
    }
    assert.ok(t > late + 1.3 && t < late + 3.2, `${id} ${cue} ${late} ${rate}: ${t}`);
  }
});
test('a step is waited for, however you shift about before it, and so is coming back', () => {
  const run = (id, cue, where) => {
    const m = MOVES.find(o => o.id === id), c = m.cues.find(o => o[0] === cue), n = noise(4), looks = [];
    for (let t = 0; t < 12; t += 1 / 30) {
      looks.push({ t, seen: true, side: n(0.03), forward: n(0.08), gun: n(D), up: true, ...where(t) });
      if (finished({ looks, frames: [], aspect: 16 / 9 }, m, c, 0, t)) return t;
    }
    return Infinity;
  };
  const ramp = (t, from, to, at) => from + (to - from) * Math.max(0, Math.min(1, (t - at) / 0.6));
  // Jordan's: still coming back from the last one, a pause, then the step.
  let t = run('walkLeft', 'out', t => ({ side: t < 2.5 ? ramp(t, 1, 0, 0) : ramp(t, 0, -1.4, 2.5) }));
  assert.ok(t > 3.9 && t < 4.6, `${t}`);
  // Reading a little back as you step aside doesn't hold it up.
  t = run('walkLeft', 'out', t => ({ side: ramp(t, 0, -1.1, 1.5), forward: ramp(t, -0.4, -0.95, 1.5) }));
  assert.ok(t > 2.8 && t < 3.8, `${t}`);
  // And only part of the way back, then the rest.
  t = run('walkLeft', 'back', t => ({ side: t < 3 ? ramp(t, -1.6, -1.1, 0.3) : ramp(t, -1.1, 0, 3) }));
  assert.ok(t > 4.1 && t < 5.1, `${t}`);
  t = run('forward', 'out', t => ({ forward: ramp(t, -0.4, 1.4, 2) }));
  assert.ok(t > 3.2 && t < 4.3, `${t}`);
  t = run('leanLeft', 'out', t => ({ side: ramp(t, 0.2, -0.7, 1.5) }));
  assert.ok(t > 2.8 && t < 3.8, `${t}`);
  t = run('edgesRight', 'back', t => ({ side: ramp(t, 1.3, 0, 2) }));
  assert.ok(t > 3.1 && t < 4, `${t}`);
});
test('an edge you never aimed at teaches it nothing', () => {
  const run = perform({ ids: ['edges'] }), m = run.marks.find(o => o.cue === 'right');
  for (const o of run.looks) if (o.t >= m.start && o.t < m.end) o.gun = 2 * D;
  assert.equal(learnScreen(run).right, null);
});
test('a move not done as asked is unclear, a view that didn\'t follow is a failure', () => {
  const skipped = by(perform({ ids: ['right'], skip: ['right'] }), 'right'), run = perform({ ids: ['right'] });
  assert.ok(!skipped.ok && skipped.unclear);
  for (const f of run.frames) f.side *= 0.4;
  const slow = by(run, 'right');
  assert.ok(!slow.ok && !slow.unclear);
});
test('raising the gun is waited for', () => {
  const gun = MOVES.find(m => m.id === 'gun'), looks = [], up = t => t > 4;
  let t = 0;
  for (; t < 12; t += 1 / 30) { looks.push({ t, seen: true, side: 0, forward: up(t) ? 0 : -0.8, gun: up(t) ? 0 : null, up: up(t) }); if (finished({ looks, frames: [] }, gun, gun.cues[1], 0, t)) break; }
  assert.ok(t > 5 && t < 6, `${t}`);
});
test('legs hidden by furniture are named when a step goes wrong', () => {
  const run = perform({ ids: ['left'], reads: 1 }), out = run.marks.find(m => m.cue === 'out');
  assert.ok(by(run, 'left').ok);
  for (const f of run.frames) if (f.t >= out.start + 1 && f.t < out.end + 1) f.forward -= 0.8;
  for (const o of run.looks) o.legs = o.t >= out.start + 1 && o.t < out.end ? 0.6 : 0.99;
  assert.match(by(run, 'left').why.join(' '), /back\. .*hid your legs/);
});
test('saved tuning that makes no sense falls back to standard', () => {
  for (const junk of [null, 7, [], { forward: 50, follow: 3, screen: { right: 'a', left: -1 } }]) assert.deepEqual(cleanTuning(junk), STANDARD);
});
