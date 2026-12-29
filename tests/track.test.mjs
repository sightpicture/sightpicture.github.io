// Run with: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { Steady, Pointing, Tracker, gunAngle, locate, readBody, gunUp, makeHome, moveHome, homeAt, Upright, edgeFeet, STANDARD } from '../js/stages/track.js';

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

test('the gun counts as up with hands near the shoulders, and not at the hips', () => {
  const body = hands => { const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 })); p[11].y = p[12].y = 0.4; p[23].y = p[24].y = 0.6; p[15].y = p[16].y = hands; return p; };
  assert.equal(gunUp(body(0.62)), 0);
  assert.equal(gunUp(body(0.42)), 1);
  const hidden = body(0.42);
  hidden[15].visibility = 0.1;
  assert.equal(gunUp(hidden), null);
});
test('raising or lowering your gun does not move you', () => {
  // Raising it reads as half a foot back.
  const low = { u: 0.01, near: 0.29, hands: 0 }, up = { u: 0.02, near: 0.29 * 0.95, hands: 1 }, home = makeHome(low, up);
  for (const now of [low, up]) {
    const from = homeAt(home, now.hands), at = locate(from, now, 10, 16 / 9);
    assert.ok(Math.abs(at.forward) < 1e-9 && Math.abs(at.side) < 1e-9);
  }
  // And a step reads the same either way.
  for (const now of [low, up]) assert.ok(Math.abs(locate(homeAt(home, now.hands), { ...now, near: now.near * 1.25 }, 10, 16 / 9).forward - 2) < 1e-9);
});
test('the hands-down reading is dropped if you moved, or your hands didn\'t', () => {
  const low = { u: 0, near: 0.29, hands: 0 };
  assert.equal(makeHome(low, { ...low, near: 0.36, hands: 1 }).low, null);
  assert.equal(makeHome(low, { ...low, hands: 0.2 }).low, null);
  assert.deepEqual(makeHome(low, { ...low, hands: 1 }).low, low);
});
test('setting the spot again with your hands down also moves the gun-up reading', () => {
  const home = makeHome({ u: 0, near: 0.3, hands: 0 }, { u: 0, near: 0.28, hands: 1 });
  const moved = moveHome(home, { u: 0.05, near: 0.33, hands: 0 });
  assert.ok(Math.abs(moved.near - 0.308) < 1e-9 && Math.abs(moved.u - 0.05) < 1e-9);
  assert.ok(Math.abs(moved.low.near - 0.33) < 1e-9);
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

// Plays where a gun points into Pointing, 25 readings a second. at(t) is where you stand.
function point(where, seconds, { at = () => ({ side: 0, forward: 0 }), shake = 0.02, distance = 10 } = {}) {
  const s = new Pointing(), n = noise(3), out = [];
  let turned = 0;
  for (let i = 0; i < seconds * 50; i++) {
    const t = i / 50, gun = where(t);
    if (i % 2 === 0 && gun !== undefined) s.read(gun == null ? null : gun + n(shake), t, at(t), distance);
    turned += s.step(0.02) * 0.02;
    out.push({ t, at: s.at, turned });
  }
  return out;
}
const D = Math.PI / 180;
test('where the gun points comes from the hands, to your right as positive, at any distance', () => {
  const focal = 1 / Math.tan(34 * D), x = (across, away) => 0.5 + across / away * focal / 2; // meters to a place in the picture
  for (const away of [1.8, 3, 4]) for (const side of [0, 0.6]) for (const turn of [-30, -10, 0, 10, 30]) {
    const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 })), hands = side - 0.52 * Math.sin(turn * D);
    p[11].x = p[12].x = x(side, away);
    p[15].x = p[16].x = x(hands, away - 0.52 * Math.cos(turn * D));
    assert.ok(Math.abs(gunAngle(p, away, 16 / 9) / D - turn) < 1.5, `${away} ${side} ${turn}: ${gunAngle(p, away, 16 / 9) / D}`);
  }
});
test('an ultrawide monitor starts with its own edges, and a TV, a phone or an unknown screen with a TV\'s', () => {
  assert.equal(edgeFeet({ width: 3440, height: 1440 }), 1.3);
  assert.equal(edgeFeet({ width: 2293, height: 960 }), 1.3); // the same one at 150%
  for (const s of [{ width: 1920, height: 1080 }, { width: 3840, height: 2160 }, { width: 932, height: 430 }, undefined]) assert.equal(edgeFeet(s), 2.4);
});
test('aiming anywhere on the screen leaves the view alone', () => {
  assert.ok(point(t => 13 * D * Math.sin(t * 2), 20).every(o => o.at === 0));
});
test('pointing past the edge turns the view that way, and aiming back keeps it there', () => {
  for (const way of [1, -1]) {
    const out = point(t => (t > 2 && t < 4 ? 35 * D * way : 0), 8);
    assert.ok(out.find(o => o.turned * way > 5 * D).t < 2.6, 'starts soon');
    assert.ok(out.at(-1).turned * way > 40 * D && out.at(-1).turned * way < 125 * D, `${out.at(-1).turned / D}`);
    assert.ok(Math.abs(out.at(-1).turned - out.find(o => o.t > 4.6).turned) < 1e-6, 'and stays');
  }
});
test('from the side, neither straight ahead nor at the screen turns the view', () => {
  for (const side of [3, -3]) for (const gun of [0, -Math.atan(side / 10)]) assert.ok(point(() => gun, 5, { at: () => ({ side, forward: 0 }) }).every(o => o.at === 0), `${side} ${gun / D}`);
});
test('a step to the side with the gun straight ahead does not turn the view, though it reads a little off', () => {
  // The filmed person read 7 degrees at 2 feet to the side. The screen is a small one.
  const s = new Pointing();
  s.tuning = { ...s.tuning, screen: { right: 1, left: 1 } };
  for (const way of [1, -1]) for (let i = 0; i < 50; i++) { s.read(7 * D * way, i / 25 + (way < 0 ? 10 : 0), { side: 2 * way, forward: 0 }, 10); assert.equal(s.step(0.04), 0); }
});
test('a lowered gun, or leaving the picture, stops the view turning', () => {
  for (const gone of [null, undefined]) {
    const out = point(t => (t < 2 ? 35 * D : gone), 5);
    assert.equal(out.at(-1).at, 0);
    assert.ok(out.at(-1).turned - out.find(o => o.t > 2).turned < 35 * D);
  }
});
// A tracker fed made-up pictures: people is what's in each one, a body or null for nobody.
async function watch(people) {
  let next = null, i = 0;
  const video = { currentTime: 0, videoWidth: 1280, videoHeight: 720, requestVideoFrameCallback: fn => { next = fn; } };
  const t = new Tracker(video), stream = t.stream = {};
  t.look({ detectForVideo: () => { const body = people[i++]; return { landmarks: body ? [body.p] : [], worldLandmarks: body ? [body.world] : [] }; } }, stream);
  for (const _ of people) { video.currentTime++; const fn = next; next = null; fn(); assert.ok(next, 'it stopped watching'); }
  return t;
}
test('it keeps watching after nobody was in the picture', async () => {
  const [p, , world] = seen(3);
  for (const o of p) if (o) o.visibility = 1;
  const you = { p: Array.from({ length: 33 }, (_, i) => p[i] ?? { x: 0.5, y: 0.5, visibility: 1 }), world: Array.from({ length: 33 }, (_, i) => world[i] ?? { x: 0, y: 0, z: 0 }) };
  const t = await watch([null, null, you, null, you]);
  assert.ok(t.reading, 'and sees you when you come in');
  assert.equal(t.log.length, 5);
});

test('leaning moves the view with your head, stepping the same as before, and old start spots still work', () => {
  const at = (head, shoulders, hip, near = 0.3) => ({ u: shoulders, near, head, hip, hands: 1 }), home = at(0, 0, 0);
  const step = locate(home, at(-0.2, -0.2, -0.2), 10, 16 / 9), lean = locate(home, at(-0.2, -0.15, -0.04), 10, 16 / 9);
  assert.ok(Math.abs(step.side - lean.side) < 1e-9 && Math.abs(step.lean) < 1e-9 && lean.lean > 1);
  const old = locate({ u: 0, near: 0.3, hands: 1 }, at(-0.2, -0.15, -0.04), 10, 16 / 9);
  assert.ok(Math.abs(old.side - lean.side * 0.75) < 1e-9 && old.lean === 0);
});
test('leaning keeps your distance, and standing up or stepping brings it back', () => {
  const u = new Upright();
  let t = 0;
  const go = (o, seconds) => { let f; for (const end = t + seconds; t < end; t += 1 / 30) f = u.read(o, t); return f; };
  assert.ok(Math.abs(go({ forward: 1, lean: 0 }, 1) - 1) < 0.01);
  assert.ok(Math.abs(go({ forward: 0.4, lean: 1 }, 2) - 1) < 0.01);
  assert.equal(go({ forward: 0.4, lean: 0.1 }, 0.1), 0.4);
  assert.equal(go({ forward: 2, lean: 0 }, 1), 2);
});

test('a faster turn starts at the same point and never beats the top speed', () => {
  const D = Math.PI / 180, speed = (gun, boost) => {
    const s = new Pointing();
    s.tuning = { ...STANDARD, screen: { right: 1.3, left: 1.3 } };
    s.boost = boost;
    for (let i = 0; i < 100; i++) { s.read(gun * D, i / 25, { side: 0, forward: 0 }, 10); s.step(1 / 25); }
    return s.at / D;
  };
  for (const way of [1, -1]) {
    for (const boost of [1, 1.4]) assert.equal(speed(9 * way, boost), 0);
    assert.ok(Math.abs(speed(15 * way, 1.4) / speed(15 * way, 1) - 1.4) < 0.01);
    assert.ok(Math.abs(speed(40 * way, 1.4)) < 60.1);
  }
});
