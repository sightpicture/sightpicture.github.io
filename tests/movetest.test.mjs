// Run with: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { CUES, learnScreen, SECONDS, TAPE, PLACE, measure, tune, changes, rows, cleanTuning } from '../js/stages/movetest.js';
import { STANDARD } from '../js/stages/track.js';
import { visibleFrom } from '../js/stages/rules.js';

const D = Math.PI / 180;
function noise(seed = 7) {
  const next = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  return size => size * Math.sqrt(-2 * Math.log(next())) * Math.cos(2 * Math.PI * next());
}
const WHERE = { up: { forward: TAPE }, right: { side: 2 }, left: { side: -2 }, leanRight: { side: 0.8 }, leanLeft: { side: -0.8 }, aimRight: { aim: 1 }, aimLeft: { aim: -1 }, swingRight: { swing: 1 }, swingLeft: { swing: -1 } };
// Someone following the cues 0.6 seconds after each, seen 25 times a second. reads: how much of a
// step forward the camera sees. skip: cues they miss. hide: cues they're out of the picture for.
// swing: degrees they swing right and left. screen: feet from the middle of theirs to its edge. reach: how much of an angle the camera sees.
function person({ reads = 1, shake = 1, screen = 1, reach = 1, swing = [35, 35], skip = [], hide = [], seed } = {}) {
  const n = noise(seed), readings = [], marks = [];
  let start = 100, was = {};
  for (const c of CUES) {
    const to = skip.includes(c.id) ? was : { ...WHERE[c.id] };
    if (to.swing) to.gun = to.swing * swing[to.swing > 0 ? 0 : 1] * D;
    if (to.aim) to.gun = Math.atan(to.aim * screen / 10);
    marks.push({ id: c.id, start, end: start + c.seconds });
    for (let t = 0; t < c.seconds; t += 0.04) {
      if (hide.includes(c.id)) continue;
      const done = Math.max(0, Math.min(1, (t - 0.6) / 0.6)), at = k => (was[k] ?? 0) + ((to[k] ?? 0) - (was[k] ?? 0)) * done;
      const side = at('side'), forward = at('forward');
      readings.push({ t: start + t, took: 0.03, side: side + n(0.03 * shake), forward: forward * reads + n(0.12 * shake), gun: at('gun') * reach + n(1 * D) });
    }
    was = to;
    start += c.seconds;
  }
  return [readings, marks, 10];
}

test('it runs about a minute on a stage that works', () => {
  assert.ok(SECONDS <= 58, `${SECONDS}`);
  assert.deepEqual([...visibleFrom(PLACE, PLACE.start)].sort(), PLACE.targets.map(t => t.id).sort());
});
test('it measures each move and how far behind the view was', () => {
  const m = measure(...person(), STANDARD);
  assert.ok(Math.abs(m.forward.you - 2) < 0.15 && Math.abs(m.forward.view - 1.9) < 0.25, JSON.stringify(m.forward));
  assert.ok(Math.abs(m.right.you - 2) < 0.1 && Math.abs(m.left.you - 2) < 0.1);
  assert.ok(Math.abs(m.leanRight.you - 0.8) < 0.1 && Math.abs(m.leanLeft.you - 0.8) < 0.1);
  for (const k of ['forward', 'right', 'left']) assert.ok(m[k].behind > 0.02 && m[k].behind < 0.6, `${k} ${m[k].behind}`);
  assert.ok(Math.abs(m.aimRight.you / D - 5.7) < 2 && Math.abs(m.aimLeft.you / D - 5.7) < 2 && m.aimRight.view === 0 && m.aimLeft.view === 0);
  assert.ok(Math.abs(m.swingRight.you / D - 35) < 2 && m.swingRight.view > 40 * D && m.swingLeft.view > 40 * D, JSON.stringify(m.swingRight));
});
test('someone the standard settings fit gets no changes', () => {
  for (const seed of [3, 7, 11, 19]) {
    const { tuning, wrongStep } = tune(...person({ seed, screen: 2.4 }));
    assert.equal(wrongStep, null);
    assert.deepEqual(changes(STANDARD, tuning), []);
  }
});
test('a step the camera reads short or long is corrected to the tape', () => {
  for (const reads of [0.75, 0.85, 1.25]) {
    const p = person({ reads }), { tuning, after } = tune(...p), before = measure(...p, STANDARD);
    assert.ok(Math.abs(tuning.forward * reads - 1) < 0.08, `${reads}: ${tuning.forward}`);
    assert.ok(Math.abs(after.forward.view - 2) < Math.abs(before.forward.view - 2) + 0.05, `${reads}: ${before.forward.view} then ${after.forward.view}`);
  }
});
test('a step far from 2 feet is questioned, not corrected', () => {
  const { tuning, wrongStep } = tune(...person({ reads: 0.4 }));
  assert.equal(tuning.forward, 1);
  assert.ok(Math.abs(wrongStep - 0.8) < 0.15);
});
test('a shaky picture gets a steadier view, without losing much of a step', () => {
  let before = 0, after = 0;
  for (const seed of [3, 7, 11, 19]) {
    const p = person({ shake: 3, seed }), t = tune(...p);
    before += measure(...p, STANDARD).still.forward;
    after += t.after.still.forward;
    assert.ok(t.after.forward.view > 1.5, `${seed}: ${t.after.forward.view}`);
  }
  assert.ok(after < before * 0.75, `${before / 4} then ${after / 4}`);
});
test('lowering the gun is reported by how far it moves the view', () => {
  const [readings, marks, distance] = person(), from = marks.at(-1).start + 1;
  const m = measure(readings.map(r => (r.t > from ? { ...r, forward: r.forward + 0.5 } : r)), marks, distance, STANDARD);
  assert.ok(Math.abs(m.lower.view - 0.4) < 0.15, `${m.lower.view}`);
  assert.ok(measure(readings, marks, distance, STANDARD).lower.view < 0.15);
});
test('it learns where your screen ends, so a small one needs a smaller swing', () => {
  for (const screen of [1, 2, 3.2]) for (const reach of [1, 0.7]) {
    const p = person({ screen, reach }), { tuning, after } = tune(...p), before = measure(...p, STANDARD);
    for (const way of ['right', 'left']) assert.ok(Math.abs(tuning.screen[way] - screen * reach) < 0.4, `${screen} ${reach}: ${tuning.screen[way]}`);
    assert.ok(after.aimRight.view < 3 * D && after.aimLeft.view < 3 * D);
    assert.ok(after.swingRight.view > 30 * D && after.swingLeft.view > 30 * D);
    if (screen === 1) assert.ok(after.swingRight.view > before.swingRight.view);
  }
});
test('a swing of 15 degrees past a 27-inch screen turns the view, and evenly to both sides', () => {
  // How far a real person swung: 15 degrees right and 19 left.
  const p = person({ screen: 1, swing: [15, 19] }), { after } = tune(...p);
  assert.ok(measure(...p, STANDARD).swingRight.view < 5 * D, 'it takes the test to learn the screen');
  for (const way of ['swingRight', 'swingLeft']) assert.ok(after[way].view > 60 * D && after[way].view < 160 * D, `${way} ${after[way].view / D}`);
  assert.ok(after.aimRight.view < 3 * D && after.aimLeft.view < 3 * D);
});
test('the screen is known before the swings, from the aiming alone', () => {
  const [readings, marks, distance] = person({ screen: 1 }), done = marks.findIndex(m => m.id === 'swingRight');
  const { right, left } = learnScreen(readings.filter(r => r.t < marks[done].start), marks.slice(0, done), distance, STANDARD);
  assert.ok(Math.abs(right - 1) < 0.4 && Math.abs(left - 1) < 0.4);
});
test('a swing that goes no farther than the edge teaches it nothing', () => {
  assert.deepEqual(tune(...person({ skip: ['swingRight', 'swingLeft'] })).tuning.screen, STANDARD.screen);
});
test('a slow laptop that sees you 5 times a second still gets every move', () => {
  const [readings, ...rest] = person(), m = measure(readings.filter((r, i) => i % 5 === 0), ...rest, STANDARD);
  assert.ok(rows(m, m).every(r => r.you !== 'Not seen clearly'), JSON.stringify(rows(m, m)));
});
test('a missed or unseen cue is reported and changes nothing it covers', () => {
  for (const p of [person({ skip: ['up'] }), person({ hide: ['up'] }), person({ skip: ['back'] })]) {
    const { tuning, after } = tune(...p), now = measure(...p, STANDARD);
    assert.equal(now.forward, null);
    assert.equal(tuning.forward, 1);
    assert.equal(rows(now, after).find(r => r.name === 'Step forward').you, 'Not seen clearly');
  }
  const none = person({ hide: CUES.map(c => c.id) }), { tuning, after } = tune(...none);
  assert.deepEqual(changes(STANDARD, tuning), []);
  assert.ok(rows(after, after).every(r => r.you === 'Not seen clearly'));
});
test('changes are put in words, and none when nothing changed', () => {
  assert.deepEqual(changes(STANDARD, STANDARD), []);
  assert.deepEqual(changes(STANDARD, { ...STANDARD, forward: 1.2 }), ['Each step forward or back moves you 20% farther.']);
});
test('saved tuning that makes no sense falls back to standard', () => {
  for (const junk of [null, 7, 'x', [], { forward: 50, follow: 3, slack: null, screen: { right: 'a', left: -1 } }]) assert.deepEqual(cleanTuning(junk), STANDARD);
  const t = tune(...person({ reads: 0.8, shake: 3, screen: 1 })).tuning;
  assert.deepEqual(cleanTuning(JSON.parse(JSON.stringify(t))), t);
});
