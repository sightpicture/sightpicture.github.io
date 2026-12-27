// The movement test: a short set of cues you follow, then how closely the view followed you, and
// tuning to match. This file is the cues and the sums. ui.js runs it on the screen.
//
// Every reading taken during the test is played back through the same code that moves the view,
// so "now" and "with the changes" are worked out from the same movement.
import { Steady, Turning, STANDARD, follow } from './track.js';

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

// People start moving a second or two after a cue, once they've heard it out. Turning takes longest.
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
  { id: 'turnRight', seconds: 4.5, text: 'Turn your shoulders right' },
  { id: 'turnLeft', seconds: 4.5, text: 'Turn your shoulders left' },
  { id: 'lower', seconds: 4, text: 'Face the screen and lower your gun' },
];
export const SECONDS = CUES.reduce((n, c) => n + c.seconds, 0);

const HOLD = 0.9;       // the end of each cue, by when you've moved and are holding there
const ENOUGH = 3;       // readings in that time, or you weren't seen. A slow laptop manages about 5 a second
const MOVED = 0.4;      // real feet. Anything less isn't a step or a lean
const UNSETTLED = 0.7;  // real feet you can end up from where you began, and still have come back
const STEP_FIT = [0.7, 1.5]; // outside this the tape or the start spot is wrong, not the camera
const FAR_OFF = 0.12;   // the same step reads about this much differently from one time to the next
const CALM = { side: 0.05, forward: 0.12 }; // feet the view may wander while you stand still
const GAINS = [0.75, 2.5];
const TURN_TO = 25 * DEGREE; // where a comfortable turn should bring the view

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
    dead: is(saved?.dead, 5 * DEGREE, 20 * DEGREE, t.dead), gain: { right: is(saved?.gain?.right, ...GAINS, t.gain.right), left: is(saved?.gain?.left, ...GAINS, t.gain.left) },
  };
}

// What the view would have done with this tuning, 60 times a second.
// readings: {t, took, side, forward, turn}, with times in seconds and took the time to find you.
export function replay(readings, tuning, distance, end) {
  const steady = new Steady(), turning = new Turning(), out = [];
  steady.tuning = turning.tuning = tuning;
  let i = 0;
  for (let t = readings[0]?.t ?? end; t < end; t += 1 / 60) {
    for (; i < readings.length && readings[i].t + readings[i].took <= t; i++) follow(steady, turning, readings[i], readings[i].t, distance);
    out.push({ t, ...steady.step(1 / 60), turn: turning.step(1 / 60), soft: turning.soft });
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
    body[m.id] = seen.length < ENOUGH ? null : { side: middle(seen.map(o => o.side)), forward: middle(seen.map(o => o.forward)) };
    shown[m.id] = !drawn.length ? null : { side: middle(drawn.map(o => o.side)), forward: middle(drawn.map(o => o.forward)), turn: middle(drawn.map(o => o.turn)), soft: middle(drawn.map(o => o.soft ?? 0)) };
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
  const turned = (id, way) => (body[id] && shown[id].soft * way > 5 * DEGREE ? { you: shown[id].soft * way, view: shown[id].turn * way } : null);
  const calm = inside(view, at.still, at.still.start + 1); // how far the view wanders while you stand still
  const steps = view.filter(o => o.t < at.turnRight.start && o.soft != null).map(o => Math.abs(o.soft)).sort((a, b) => a - b);
  return {
    still: body.still ? Object.fromEntries(['side', 'forward'].map(k => [k, span(calm.map(o => o[k]))])) : null,
    lower: body.still && body.lower ? { view: Math.hypot(shown.lower.side - shown.still.side, shown.lower.forward - shown.still.forward) } : null,
    forward: move('forward', 'still', 'up', 'back', 1),
    right: move('side', 'back', 'right', 'middle1', 1), left: move('side', 'middle1', 'left', 'middle2', -1),
    leanRight: move('side', 'middle2', 'leanRight', 'middle3', 1), leanLeft: move('side', 'middle2', 'leanLeft', 'middle3', -1),
    turnRight: turned('turnRight', 1), turnLeft: turned('turnLeft', -1),
    unturned: steps[Math.floor(steps.length * 0.98)] ?? null, // the most your shoulders read as turned while you only stepped and leaned
  };
}

// The tuning that suits this movement. Anything not seen clearly keeps its standard setting, and so
// does anything already close enough.
export function tune(readings, marks, distance) {
  const read = t => measure(readings, marks, distance, t), standard = read(STANDARD);
  const tuning = { ...STANDARD, follow: { ...STANDARD.follow }, slack: { ...STANDARD.slack }, gain: { ...STANDARD.gain } };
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

  // Turning has to start past what stepping and leaning read as, and a comfortable turn should
  // bring the view a good way round, to either side.
  const turns = [['right', standard.turnRight], ['left', standard.turnLeft]];
  if (turns.every(([, t]) => t)) {
    const most = Math.min(14 * DEGREE, ...turns.map(([, t]) => t.you - 8 * DEGREE)); // leaves room for a small turn to count
    const dead = Math.max(STANDARD.dead, Math.min(most, standard.unturned + 2 * DEGREE));
    if (Math.abs(dead - STANDARD.dead) > 1.5 * DEGREE) tuning.dead = dead;
    for (const [way, { you }] of turns) {
      const gain = within(TURN_TO / Math.max(you - tuning.dead, 0.01), ...GAINS);
      if (Math.abs(gain / STANDARD.gain[way] - 1) > 0.15) tuning.gain[way] = gain;
    }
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
  if (differ(from.dead, to.dead)) out.push(`Turning your shoulders starts to turn the view at ${Math.round(to.dead / DEGREE)}° instead of ${Math.round(from.dead / DEGREE)}°.`);
  for (const way of ['right', 'left']) {
    if (differ(from.gain[way], to.gain[way])) out.push(`The view turns ${to.gain[way] > from.gain[way] ? 'farther' : 'less'} when you turn ${way}.`);
  }
  return out;
}

// The results as rows: {name, you, now, after}. after is the same move with the new tuning.
const FEET = [['forward', 'Step forward'], ['right', 'Step right'], ['left', 'Step left'], ['leanRight', 'Lean right'], ['leanLeft', 'Lean left']];
export function rows(now, after) {
  const feet = n => `${Math.max(0, n).toFixed(1)} ft`, degrees = n => `${Math.max(0, Math.round(n / DEGREE))}°`;
  const late = n => (n == null ? '' : `, ${n.toFixed(1)} s behind`), missed = { you: 'Not seen clearly', now: '', after: '' };
  const still = m => `Drifts ${feet(Math.hypot(m.side, m.forward))}`;
  return [
    { name: 'Stand still', ...(now.still && after.still ? { you: 'Still', now: still(now.still), after: still(after.still) } : missed) },
    ...FEET.map(([id, name]) => ({ name, ...(now[id] && after[id] ? { you: feet(id === 'forward' ? TAPE : now[id].you), now: feet(now[id].view) + late(now[id].behind), after: feet(after[id].view) + late(after[id].behind) } : missed) })),
    ...[['turnRight', 'Turn right'], ['turnLeft', 'Turn left']].map(([id, name]) => ({ name, ...(now[id] && after[id] ? { you: degrees(now[id].you), now: degrees(now[id].view), after: degrees(after[id].view) } : missed) })),
    { name: 'Lower your gun', ...(now.lower && after.lower ? { you: 'Still', now: `Moves ${feet(now.lower.view)}`, after: `Moves ${feet(after.lower.view)}` } : missed) },
  ];
}
