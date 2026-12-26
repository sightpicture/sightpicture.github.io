// Run with: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { Steady, Turning, shoulderTurn, locate, readBody } from '../js/stages/track.js';

// The same "random" numbers every time, spread like camera noise.
function noise(seed = 7) {
  const next = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  return size => size * Math.sqrt(-2 * Math.log(next())) * Math.cos(2 * Math.PI * next());
}
// Plays a movement into Steady: 25 camera readings and 50 screen updates a second.
// where(t) gives the true spot, or null when you're out of the picture.
function play(where, seconds, shake = { side: 0.03, forward: 0.15 }) {
  const s = new Steady(), n = noise(), out = [];
  for (let i = 0; i < seconds * 50; i++) {
    const t = i / 50, w = where(t);
    if (i % 2 === 0 && w) s.read({ side: w.side + n(shake.side), forward: w.forward + n(shake.forward) }, t);
    s.step(0.02);
    out.push({ t, ...s.at });
  }
  return out;
}
const span = (list, k) => Math.max(...list.map(o => o[k])) - Math.min(...list.map(o => o[k]));

test('standing still, the view holds nearly still', () => {
  const out = play(() => ({ side: 0, forward: 0 }), 20).filter(o => o.t > 1);
  assert.ok(span(out, 'forward') < 0.12, `drifted ${span(out, 'forward')} ft`);
  assert.ok(span(out, 'side') < 0.03, `drifted ${span(out, 'side')} ft`);
});
test('a step is followed quickly and lands in the right place', () => {
  // Two feet forward in 0.7 seconds, starting at 2.
  const out = play(t => ({ side: 0, forward: Math.min(2, Math.max(0, (t - 2) * 2.9)) }), 6);
  const half = out.find(o => o.forward > 1).t - 2.345;
  assert.ok(half < 0.35, `ran ${half}s behind`);
  assert.ok(Math.abs(out.at(-1).forward - 2) < 0.25);
});
test('one wild reading is ignored', () => {
  const s = new Steady();
  for (let i = 0; i < 40; i++) { s.read(i === 20 ? { side: 5, forward: -4 } : { side: 0, forward: 0 }, i / 25); s.step(0.04); }
  assert.deepEqual(s.at, { side: 0, forward: 0 });
});
test('leaving the picture holds the view, and coming back glides instead of jumping', () => {
  const out = play(t => (t < 3 ? { side: 0, forward: 0 } : t < 6 ? null : { side: 2, forward: 1 }), 12);
  const away = out.filter(o => o.t > 3.2 && o.t < 6);
  assert.ok(span(away, 'side') < 0.02);
  const jump = Math.max(...out.slice(1).map((o, i) => Math.hypot(o.side - out[i].side, o.forward - out[i].forward)));
  assert.ok(jump <= 0.17, `jumped ${jump} ft in one frame`);
  assert.ok(Math.abs(out.find(o => o.t > 7.5).side - 2) < 0.15);
  // And just as steady afterward as before.
  assert.ok(span(out.filter(o => o.t > 8), 'forward') < 0.12);
});
test('coming and going at the edge of the picture never sticks', () => {
  const out = play(t => (t % 1 < 0.5 && t < 6 ? null : { side: 1, forward: 0 }), 9);
  assert.ok(Math.abs(out.at(-1).side - 1) < 0.1);
});

test('distance and side come from how near you are and where you look', () => {
  const home = { u: 0, near: 0.2 };
  assert.deepEqual(locate(home, { u: 0, near: 0.25 }, 10, 16 / 9).forward, 2);
  assert.ok(locate(home, { u: -0.1, near: 0.2 }, 10, 16 / 9).side > 0);
});
// Head, shoulders and hips, in meters: x to the picture's right, y down, z away from the camera.
const BODY = { 0: [0, -0.65, -0.15], 7: [0.07, -0.67, -0.02], 8: [-0.07, -0.67, -0.02], 11: [0.17, -0.45, 0], 12: [-0.17, -0.45, 0], 23: [0.1, 0, 0], 24: [-0.1, 0, 0] };
// The picture a camera takes of it from `away` meters, leaning in and turned by some radians.
function seen(away, { lean = 0, turn = 0, side = 0 } = {}) {
  const world = [], p = [], focal = 16 / 9 / 2 / Math.tan(34 * Math.PI / 180);
  for (const [i, [x0, y0, z0]] of Object.entries(BODY)) {
    const y = y0 * Math.cos(lean), z1 = z0 + y0 * Math.sin(lean), x = x0 * Math.cos(turn) + z1 * Math.sin(turn), z = z1 * Math.cos(turn) - x0 * Math.sin(turn);
    world[i] = { x, y, z };
    p[i] = { x: 0.5 + (x + side) / (away + z) * focal / (16 / 9), y: 0.5 + (y + 0.3) / (away + z) * focal, visibility: 0.99 };
  }
  return [p, 16 / 9, world];
}
test('leaning in, turning or standing to the side does not read as a step', () => {
  for (const how of [{}, { lean: 0.4 }, { turn: 0.6 }, { side: 0.6 }, { lean: 0.3, turn: -0.5, side: -0.5 }]) {
    for (const away of [3, 2]) assert.ok(Math.abs(1 / readBody(...seen(away, how)).near - away) < 0.001, JSON.stringify(how));
  }
});
test('a body partly out of the picture is not used, but a head out of it is fine', () => {
  const [p, aspect, world] = seen(3);
  assert.ok(readBody(p, aspect, world));
  assert.ok(Math.abs(1 / readBody(p.map((q, i) => (i < 9 ? { ...q, y: -0.05 } : q)), aspect, world).near - 3) < 0.001);
  p[23] = { ...p[23], y: 1.04 };
  assert.equal(readBody(p, aspect, world), null);
});

// Plays shoulder readings into Turning, 25 a second.
function turnBy(where, seconds, shake = 0.05) {
  const s = new Turning(), n = noise(3), out = [];
  for (let i = 0; i < seconds * 50; i++) {
    const t = i / 50;
    if (i % 2 === 0) s.read(where(t) + n(shake), t);
    out.push({ t, at: s.step(0.02) });
  }
  return out;
}
test('turning to your right reads as positive', () => {
  const world = [];
  world[11] = { x: 0.17, z: -0.1 }; // the left shoulder swings toward the camera
  world[12] = { x: -0.17, z: 0.1 };
  assert.ok(Math.abs(shoulderTurn(world) - 0.53) < 0.01);
});
test('standing square, the view does not turn at all', () => {
  assert.ok(turnBy(() => 0, 20).every(o => o.at === 0));
});
test('turning your shoulders turns the view quickly, and back again', () => {
  const out = turnBy(t => (t > 2 && t < 5 ? 0.5 : 0), 8);
  assert.ok(out.find(o => o.at > 0.3).t < 2.4);
  assert.ok(Math.max(...out.map(o => o.at)) < 0.8);
  assert.ok(Math.abs(out.at(-1).at) < 0.02);
});
test('a step to the side is not a turn, whether you face straight ahead or the screen', () => {
  const s = new Turning(), n = noise(3), out = [];
  // Two feet right at 10 feet: the camera sees you from 11 degrees, and reads up to 18.
  for (let i = 0; i < 150; i++) { s.read((i < 75 ? 0.31 : 0) + n(0.04), i / 25, 0.197); out.push(s.step(0.04)); }
  assert.ok(Math.max(...out.map(Math.abs)) < 0.06);
  for (let i = 150; i < 200; i++) { s.read(0.31 + 0.5 + n(0.04), i / 25, 0.197); s.step(0.04); }
  assert.ok(s.at > 0.4, 'turning there still works');
});
test('starting with your back to the screen leaves the view alone', () => {
  const out = turnBy(t => (t < 3 ? 3.0 : Math.max(0, 3 - (t - 3) * 6)), 6);
  assert.ok(Math.max(...out.map(o => Math.abs(o.at))) < 0.1);
});
