// The movement test: a short set of cues you follow, then how closely the view followed you, and
// tuning to match. This file is the cues and the sums. ui.js runs it on the screen.
//
// Every reading taken during the test is played back through the same code that moves the view,
// so "now" and "with the changes" are worked out from the same movement.
import { Steady, Pointing, STANDARD, MARGIN, follow } from './track.js';

export const TAPE = 2; // real feet from your start spot to the tape in front of it
const DEGREE = Math.PI / 180;

// A stage with room to move and something to look at on every side.
export const PLACE = {
  id: 'movement-test', title: 'Movement test', par: 5,
  area: { x0: -14, x1: 14, z0: -6, z1: 14 }, start: { x: 0, z: 0 }, focus: 30,
  targets: [
    { id: 'T1', type: 'paper', x: -14, z: 34 }, { id: 'T2', type: 'paper', x: -6, z: 30 }, { id: 'S1', type: 'steel', x: 0, z: 28 },
    { id: 'T3', type: 'paper', x: 6, z: 30 }, { id: 'T4', type: 'paper', x: 14, z: 34 },
  ],
};

// People start moving a second or two after a cue, once they've heard it out. Swinging the gun takes longest.
// Your gun is up from the start, as it is on a stage, until the last one.
export const CUES = [
  { id: 'still', seconds: 3, text: 'Hold still, gun up' },
  { id: 'up', seconds: 4, text: 'Step up to the front tape' },
  { id: 'back', seconds: 4, text: 'Step back to your start spot' },
  { id: 'right', seconds: 3, text: 'Step right' },
  { id: 'middle1', seconds: 3, text: 'Back to the middle' },
  { id: 'left', seconds: 3, text: 'Step left' },
  { id: 'middle2', seconds: 3, text: 'Back to the middle' },
  { id: 'leanRight', seconds: 3, text: 'Lean right' },
  { id: 'leanLeft', seconds: 3, text: 'Lean left' },
  { id: 'middle3', seconds: 2.5, text: 'Stand up straight' },
  { id: 'aimRight', seconds: 3.5, text: 'Aim at the right edge of the screen' },
  { id: 'aimLeft', seconds: 3.5, text: 'Aim at the left edge of the screen' },
  { id: 'swingRight', seconds: 4.5, text: 'Swing your gun right, well past the screen' },
  { id: 'swingLeft', seconds: 4.5, text: 'Swing your gun left, well past the screen' },
  { id: 'lower', seconds: 4, text: 'Aim at the screen, then lower your gun' },
];
export const SECONDS = CUES.reduce((n, c) => n + c.seconds, 0);

const HOLD = 0.9;       // the end of each cue, by when you've moved and are holding there
const ENOUGH = 3;       // readings in that time, or you weren't seen. A slow laptop manages about 5 a second
const MOVED = 0.4;      // real feet. Anything less isn't a step or a lean
const UNSETTLED = 0.7;  // real feet you can end up from where you began, and still have come back
const STEP_FIT = [0.7, 1.5]; // outside this the tape or the start spot is wrong, not the camera
const FAR_OFF = 0.12;   // the same step reads about this much differently from one time to the next
const CALM = { side: 0.05, forward: 0.12 }; // feet the view may wander while you stand still
const AIMED = [1.5 * DEGREE, 30 * DEGREE]; // where the edge of a screen can be
const SCREENS = [0.3, 5];   // feet from the middle of a screen to its edge
const SWING_TURNS = 40 * DEGREE; // how fast the view should turn when you swing well past the edge, a second
const RATES = [4, 9];               // never slower than the standard
const TURNED = 5 * DEGREE;  // turning the view less than this doesn't count as turning it

const middle = list => [...list].sort((a, b) => a - b)[list.length >> 1];
const mean = (...n) => n.reduce((a, b) => a + b, 0) / n.length;
const span = list => (list.length ? Math.max(...list) - Math.min(...list) : 0);
const within = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

// Saved tuning, checked: anything missing or out of range is the standard setting.
export function cleanTuning(saved) {
  const is = (v, lo, hi, standard) => (Number.isFinite(v) && v >= lo && v <= hi ? v : standard), t = STANDARD;
  return {
    forward: is(saved?.forward, ...STEP_FIT, t.forward),
    follow: { side: is(saved?.follow?.side, 0.5, 2, 1), forward: is(saved?.follow?.forward, 0.5, 2, 1) },
    slack: { side: is(saved?.slack?.side, 0.02, 0.3, t.slack.side), forward: is(saved?.slack?.forward, 0.05, 0.5, t.slack.forward) },
    screen: { right: is(saved?.screen?.right, ...SCREENS, t.screen.right), left: is(saved?.screen?.left, ...SCREENS, t.screen.left) },
    rate: { right: is(saved?.rate?.right, ...RATES, t.rate.right), left: is(saved?.rate?.left, ...RATES, t.rate.left) },
  };
}

// What the view would have done with this tuning, 60 times a second.
// readings: {t, took, side, forward, gun}, with times in seconds and took the time to find you.
export function replay(readings, tuning, distance, end) {
  const steady = new Steady(), pointing = new Pointing(), out = [];
  steady.tuning = pointing.tuning = tuning;
  let i = 0, turned = 0; // radians the view has been turned by then
  for (let t = readings[0]?.t ?? end; t < end; t += 1 / 60) {
    for (; i < readings.length && readings[i].t + readings[i].took <= t; i++) follow(steady, pointing, readings[i], readings[i].t, distance);
    turned += pointing.step(1 / 60) / 60;
    out.push({ t, ...steady.step(1 / 60), turned });
  }
  return out;
}

// When a movement from one hold to another was half done.
function halfway(track, key, from, to, start, end) {
  const half = (from + to) / 2, way = Math.sign(to - from);
  return track.find(o => o.t >= start && o.t < end && (o[key] - half) * way >= 0)?.t ?? null;
}

// marks: {id, start, end} for each cue, in the readings' own time.
export function measure(readings, marks, distance, tuning) {
  const at = Object.fromEntries(marks.map(m => [m.id, m])), end = marks.at(-1).end;
  const view = replay(readings, tuning, distance, end);
  const inside = (list, m, from = m.end - HOLD) => list.filter(o => o.t >= from && o.t < m.end);
  const body = {}, shown = {};
  for (const m of marks) {
    const seen = inside(readings, m), drawn = inside(view, m);
    const guns = seen.map(o => o.gun).filter(Number.isFinite);
    body[m.id] = seen.length < ENOUGH ? null : { gun: guns.length < ENOUGH ? null : middle(guns), side: middle(seen.map(o => o.side)), forward: middle(seen.map(o => o.forward)) };
    shown[m.id] = !drawn.length ? null : { side: middle(drawn.map(o => o.side)), forward: middle(drawn.map(o => o.forward)) };
  }
  // The same smoothing the view starts with, so one bad reading isn't taken for a step.
  const clear = readings.map((o, i) => ({ t: o.t, ...Object.fromEntries(['side', 'forward'].map(k => [k, middle(readings.slice(Math.max(0, i - 1), i + 2).map(r => r[k]))])) }));
  const behind = (key, from, to) => {
    const m = at[to];
    const you = halfway(clear, key, body[from][key], body[to][key], m.start, m.end), it = halfway(view, key, shown[from][key], shown[to][key], m.start, m.end + 1);
    return you == null || it == null ? null : Math.max(0, it - you);
  };
  // One move out and back, or null if it wasn't seen clearly.
  function move(key, before, out, after, way) {
    if (![before, out, after].every(id => body[id])) return null;
    const by = b => (b[out][key] - mean(b[before][key], b[after][key])) * way;
    if (by(body) < MOVED || Math.abs(body[before][key] - body[after][key]) > UNSETTLED) return null;
    return { you: by(body), view: by(shown), behind: behind(key, before, out) };
  }
  // Where your gun pointed, and how far the view turned meanwhile. Null if it pointed the wrong way.
  function pointed(id, way) {
    const drawn = inside(view, at[id], at[id].start), gun = body[id]?.gun;
    if (gun == null || gun * way < AIMED[0]) return null;
    return { you: gun * way, view: (drawn.at(-1).turned - drawn[0].turned) * way };
  }
  const calm = inside(view, at.still, at.still.start + 1); // how far the view wanders while you stand still
  return {
    still: body.still ? Object.fromEntries(['side', 'forward'].map(k => [k, span(calm.map(o => o[k]))])) : null,
    lower: body.still && body.lower ? { view: Math.hypot(shown.lower.side - shown.still.side, shown.lower.forward - shown.still.forward) } : null,
    forward: move('forward', 'still', 'up', 'back', 1),
    right: move('side', 'back', 'right', 'middle1', 1), left: move('side', 'middle1', 'left', 'middle2', -1),
    leanRight: move('side', 'middle2', 'leanRight', 'middle3', 1), leanLeft: move('side', 'middle2', 'leanLeft', 'middle3', -1),
    aimRight: pointed('aimRight', 1), aimLeft: pointed('aimLeft', -1), swingRight: pointed('swingRight', 1), swingLeft: pointed('swingLeft', -1),
  };
}

// Where your screen ends, from where you aimed at its edges: {right, left} in feet from its middle,
// or null for an edge that wasn't seen clearly. Works as soon as those cues are done.
const WAYS = [['right', 'Right', 1], ['left', 'Left', -1]];
export function learnScreen(readings, marks, distance, tuning) {
  return Object.fromEntries(WAYS.map(([way, name, sign]) => {
    const m = marks.find(o => o.id === `aim${name}`), seen = m ? readings.filter(o => o.t >= m.end - HOLD && o.t < m.end && Number.isFinite(o.gun)) : [];
    if (seen.length < ENOUGH) return [way, null];
    const at = k => middle(seen.map(o => o[k])), gun = at('gun') * sign;
    if (gun < AIMED[0] || gun > AIMED[1]) return [way, null];
    const edge = Math.tan(gun) * (distance - at('forward') * tuning.forward) + at('side') * sign;
    return [way, Math.round(within(edge, ...SCREENS) * 10) / 10];
  }));
}

// The tuning that suits this movement. Anything not seen clearly keeps its standard setting, and so
// does anything already close enough.
export function tune(readings, marks, distance) {
  const read = t => measure(readings, marks, distance, t), standard = read(STANDARD);
  const tuning = { ...STANDARD, follow: { ...STANDARD.follow }, slack: { ...STANDARD.slack }, screen: { ...STANDARD.screen }, rate: { ...STANDARD.rate } };
  // Distance is checked against the tape. Side to side has nothing to check it against.
  const fit = standard.forward ? TAPE / standard.forward.you : null, trusted = fit >= STEP_FIT[0] && fit <= STEP_FIT[1];
  if (trusted && Math.abs(fit - 1) > FAR_OFF) tuning.forward = Math.round(fit * 100) / 100;

  // Follow as closely as it can without the view wandering while you stand still.
  const tries = [];
  for (const speed of [0.6, 0.8, 1, 1.2, 1.4]) for (const slack of [1, 1.5, 2]) {
    const t = { ...tuning, follow: { side: speed, forward: speed }, slack: { side: STANDARD.slack.side * slack, forward: STANDARD.slack.forward * slack } };
    tries.push({ t, result: read(t) });
  }
  for (const [k, moves] of [['side', ['right', 'left']], ['forward', ['forward']]]) {
    const late = o => moves.map(m => o.result[m]?.behind).filter(Number.isFinite);
    if (!standard.still || !late({ result: standard }).length) continue;
    const cost = o => { const l = late(o); return (l.length ? mean(...l) : 9) + o.t.slack[k] + 20 * Math.max(0, o.result.still[k] - CALM[k]); };
    const usual = tries.find(o => o.t.follow[k] === 1 && o.t.slack[k] === STANDARD.slack[k]);
    const best = tries.reduce((a, b) => (cost(b) < cost(a) ? b : a), usual);
    if (cost(usual) - cost(best) > 0.04) { tuning.follow[k] = best.t.follow[k]; tuning.slack[k] = best.t.slack[k]; }
  }

  // A swing has to go well past where you aimed at the edge, or one of them was wrong. How far past
  // sets the speed, since some people swing farther than others, and farther to one side.
  const screen = learnScreen(readings, marks, distance, tuning);
  for (const [way, name] of WAYS) {
    const aim = standard[`aim${name}`], swing = standard[`swing${name}`];
    if (!aim || !swing || screen[way] == null || swing.you < aim.you + TURNED) continue;
    tuning.screen[way] = screen[way];
    tuning.rate[way] = Math.round(within(SWING_TURNS / Math.max(0.01, swing.you - aim.you - MARGIN), ...RATES) * 10) / 10;
  }
  return { tuning, after: read(tuning), wrongStep: fit != null && !trusted ? standard.forward.you : null };
}

// The differences between two tunings, in words.
export function changes(from, to) {
  const out = [], percent = (a, b) => Math.round((b / a - 1) * 100), differ = (a, b) => Math.abs(b / a - 1) > 0.02;
  if (differ(from.forward, to.forward)) out.push(`Each step forward or back moves you ${Math.abs(percent(from.forward, to.forward))}% ${to.forward > from.forward ? 'farther' : 'less'}.`);
  for (const [k, name] of [['side', 'side to side'], ['forward', 'forward and back']]) {
    if (differ(from.follow[k], to.follow[k])) out.push(`The view follows you ${to.follow[k] > from.follow[k] ? 'faster' : 'more gently'} ${name}.`);
    if (differ(from.slack[k], to.slack[k])) out.push(`It ignores ${to.slack[k] > from.slack[k] ? 'more' : 'less'} sway ${name}.`);
  }
  for (const way of ['right', 'left']) {
    const by = to.screen[way] - from.screen[way];
    if (Math.abs(by) > 0.25) out.push(`The view starts turning ${way} ${by < 0 ? 'sooner' : 'later'}, just past where you aimed at the ${way} edge.`);
    if (Math.abs(to.rate[way] / from.rate[way] - 1) > 0.15) out.push(`It turns ${way} ${to.rate[way] > from.rate[way] ? 'faster' : 'more slowly'}, to match how far you swing.`);
  }
  return out;
}

// The results as rows: {name, you, now, after}. after is the same move with the new tuning.
const FEET = [['forward', 'Step forward'], ['right', 'Step right'], ['left', 'Step left'], ['leanRight', 'Lean right'], ['leanLeft', 'Lean left']];
export function rows(now, after) {
  const feet = n => `${Math.max(0, n).toFixed(1)} ft`, degrees = n => `${Math.max(0, Math.round(n / DEGREE))}°`;
  const late = n => (n == null ? '' : `, ${n.toFixed(1)} s behind`), missed = { you: 'Not seen clearly', now: '', after: '' };
  const turns = n => (n < TURNED / 5 ? 'Stays' : `Turns ${degrees(n)}`);
  const still = m => `Drifts ${feet(Math.hypot(m.side, m.forward))}`;
  return [
    { name: 'Stand still', ...(now.still && after.still ? { you: 'Still', now: still(now.still), after: still(after.still) } : missed) },
    ...FEET.map(([id, name]) => ({ name, ...(now[id] && after[id] ? { you: feet(id === 'forward' ? TAPE : now[id].you), now: feet(now[id].view) + late(now[id].behind), after: feet(after[id].view) + late(after[id].behind) } : missed) })),
    ...[['aimRight', 'Aim at right edge'], ['aimLeft', 'Aim at left edge'], ['swingRight', 'Swing gun right'], ['swingLeft', 'Swing gun left']].map(([id, name]) => ({ name, ...(now[id] && after[id] ? { you: degrees(now[id].you), now: turns(now[id].view), after: turns(after[id].view) } : missed) })),
    { name: 'Lower your gun', ...(now.lower && after.lower ? { you: 'Still', now: `Moves ${feet(now.lower.view)}`, after: `Moves ${feet(after.lower.view)}` } : missed) },
  ];
}
