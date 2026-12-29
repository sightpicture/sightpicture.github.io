// The movement test's stage and moves, and the sums that say whether each move worked and why not.
// No drawing in here: tool.js runs it on the screen. tests/movecourse.test.mjs covers it.
import { Steady, Pointing, STANDARD, MARGIN, edges, follow } from '../js/stages/track.js';
import { canSee, spanOf, reach } from '../js/stages/rules.js';
import { GAIN, SCREEN } from '../js/stages/room.js';

export const TAPE = 2; // real feet from your start spot to the tape in front of it
export const DEGREE = Math.PI / 180;

// ---------- the stage ----------
// Numbered targets in an arc, left to right. The ones off the screen's sides have shots: 0, so the
// view never turns to them by itself: only your gun brings them on.
const ARC = 30; // stage feet
const arc = (id, degrees) => ({ id, type: 'paper', shots: 0, x: Math.sin(degrees * DEGREE) * ARC, z: Math.cos(degrees * DEGREE) * ARC, turn: -degrees });
export const PLACE = {
  id: 'movement-test', title: 'Movement test', par: 5,
  area: { x0: -14, x1: 14, z0: -6, z1: 14 }, start: { x: 0, z: 0 }, focus: 30,
  // Lean left and you see past the edge of the right wall, to 8. Lean right and you see 4.
  walls: [{ x: -6, z: 16, w: 5 }, { x: 6, z: 16, w: 5 }],
  targets: [
    arc('1', -72), arc('2', -52), arc('3', -32), { id: '4', type: 'paper', shots: 0, x: -7.6, z: 28 },
    { id: '5', type: 'paper', x: -3, z: 26 }, { id: '6', type: 'paper', x: 0, z: 44 }, { id: '7', type: 'paper', x: 3, z: 26 },
    { id: '8', type: 'paper', shots: 0, x: 7.6, z: 28 }, arc('9', 32), arc('10', 52), arc('11', 72),
  ],
};
const target = id => PLACE.targets.find(t => t.id === id);

// ---------- the moves ----------
// Each one ends back in the middle with your gun up, so any of them can be run alone.
// cues: [id, seconds, what to do]. The seconds are a guide: see finished().
// kind: which check below judges it. ways: which way a step or lean goes. more: only in the data run.
export const STILL = { id: 'still', name: 'Stand still', kind: 'still', cues: [['still', 3, 'Hold still, gun up']] };
const OUT = { right: { side: 1, forward: 0 }, left: { side: -1, forward: 0 }, forward: { side: 0, forward: 1 }, both: { side: 1, forward: 1 } };
const step = (id, name, ways, out, back = 'Back to the middle', seconds = 3) => ({ id, name, kind: 'step', ways, cues: [['out', seconds, out], ['back', seconds, back]] });
const QUICK = [
  STILL,
  step('forward', 'Step forward', OUT.forward, 'Step forward to the tape', 'Step back to your start spot', 4),
  step('right', 'Step right', OUT.right, 'Step right'),
  step('left', 'Step left', OUT.left, 'Step left'),
  step('diagonal', 'Step forward and right', OUT.both, 'Step forward and to the right', 'Back to your start spot', 3.5),
  { id: 'leanRight', name: 'Lean right', kind: 'step', ways: OUT.right, lean: true, shows: '4', cues: [['out', 3.5, 'Lean right until you see target 4'], ['back', 2.5, 'Stand up straight']] },
  { id: 'leanLeft', name: 'Lean left', kind: 'step', ways: OUT.left, lean: true, shows: '8', cues: [['out', 3.5, 'Lean left until you see target 8'], ['back', 2.5, 'Stand up straight']] },
  { id: 'edges', name: 'Aim at the edges', kind: 'edges', cues: [['right', 3.5, 'Aim at the right edge of the screen'], ['left', 3.5, 'Aim at the left edge of the screen'], ['back', 2, 'Aim at the middle']] },
  { id: 'swingRight', name: 'Swing right', kind: 'swing', way: 1, cues: [['out', 3.5, 'Swing your gun right, well past the screen'], ['back', 3.5, 'Aim back at the screen']] },
  { id: 'swingLeft', name: 'Swing left', kind: 'swing', way: -1, cues: [['out', 3.5, 'Swing your gun left, well past the screen'], ['back', 3.5, 'Aim back at the screen']] },
  { id: 'findRight', name: 'Turn to target 10', kind: 'find', shows: '10', way: 1, cues: [['out', 8, 'Turn right to target 10, then aim at it'], ['back', 2.5, 'Aim at the middle']] },
  { id: 'findLeft', name: 'Turn to target 2', kind: 'find', shows: '2', way: -1, cues: [['out', 8, 'Turn left to target 2, then aim at it'], ['back', 2.5, 'Aim at the middle']] },
  { id: 'gun', name: 'Lower and raise your gun', kind: 'gun', cues: [['lower', 3.5, 'Lower your gun'], ['raise', 3.5, 'Raise your gun and aim at the middle']] },
];
const quick = id => QUICK.find(m => m.id === id), again = id => ({ ...quick(id), id: `${id}2`, name: `${quick(id).name}, again`, more: true });
// What the data run adds: how your gun reads across the screen, how small a swing it can tell from
// aiming, the edges seen from other spots, moving while you aim, and how much the same move differs
// from one time to the next.
export const MOVES = [
  ...QUICK,
  ...[
    { id: 'aims', name: 'Aim at 5, 6 and 7', kind: 'aims', cues: [['5', 4, 'Aim at target 5'], ['7', 4, 'Aim at target 7'], ['6', 4, 'Aim at target 6, in the middle']] },
    { id: 'smallRight', name: 'Small swing right', kind: 'swing', way: 1, small: true, cues: [['out', 3.5, 'Slowly point right until the view turns, then hold'], ['back', 3, 'Aim back at the screen']] },
    { id: 'smallLeft', name: 'Small swing left', kind: 'swing', way: -1, small: true, cues: [['out', 3.5, 'Slowly point left until the view turns, then hold'], ['back', 3, 'Aim back at the screen']] },
    step('walkRight', 'Step right while aiming', OUT.right, 'Keep aiming at target 6 and step right', 'Keep aiming at it and return to the middle'),
    step('walkLeft', 'Step left while aiming', OUT.left, 'Keep aiming at target 6 and step left', 'Keep aiming at it and return to the middle'),
    ...[['Up', 'the tape', 'Step forward to the tape'], ['Right', 'the right', 'Step right'], ['Left', 'the left', 'Step left']].map(([id, from, text]) => ({
      id: `edges${id}`, name: `Aim at the edges from ${from}`, kind: 'edges', away: true,
      cues: [['go', 3, text], ['right', 3, 'Aim at the right edge of the screen'], ['left', 3, 'Aim at the left edge of the screen'], ['back', 3.5, 'Back to your start spot, aim at the middle']],
    })),
  ].map(m => ({ ...m, more: true })),
  again('forward'), again('right'), again('left'), again('swingRight'), again('swingLeft'),
];
// ids: these moves, or 'quick' for the short test, or 'data' for every one. Standing still comes first.
// A line under the instruction that says exactly what to do, by kind of move and cue.
const HINTS = {
  still: 'Aim at the middle of the screen and don\'t move',
  'step out': 'One step, then stay there. Keep your gun on the middle of the screen',
  'step back': 'Then stay there, gun on the middle of the screen',
  'lean out': 'Keep both feet where they are, and hold the lean',
  'lean back': 'Then stay still, gun on the middle of the screen',
  'edges go': 'Then stay there',
  'edges right': 'Move only your gun, to the edge and no farther. The view should not turn',
  'edges left': 'Move only your gun, to the edge and no farther. The view should not turn',
  'swing out': 'Keep your feet still, point off the screen and hold it there. The view should turn',
  'small out': 'Keep your feet still. Stop as soon as you see it start to turn',
  'swing back': 'Point at the middle of the screen again and hold. The view should stay where it is',
  'find out': 'Point off that side until you see the number, then point at the target',
  'gun lower': 'Bring it down to your belt and stay where you are', 'gun raise': 'Stay where you are',
};
export const hintFor = (m, cue) => HINTS[m.kind] ?? HINTS[`${m.lean ? 'lean' : m.small && cue === 'out' ? 'small' : m.kind} ${cue}`] ?? '';
export const movesFor = ids => MOVES.filter(m => m === STILL || ids === 'data' || (ids === 'quick' ? !m.more : ids.includes(m.id)));
export const secondsFor = moves => moves.reduce((n, m) => n + m.cues.reduce((k, c) => k + c[1], 0), 0);

const HOLD = 0.9;       // the end of each cue, by when you've moved and are holding there
const ENOUGH = 3;       // readings in that time, or you weren't seen. A slow laptop manages about 5 a second
const MOVED = 0.4;      // real feet. Anything less isn't a step
const LEANED = 0.25;    // or a lean
const UNSETTLED = 0.7;  // real feet you can end up from where you began, and still have come back
const STEP_FIT = [0.7, 1.5]; // outside this the tape or the start spot is wrong, not the camera
const FAR_OFF = 0.12;   // the same step reads about this much differently from one time to the next
const CALM = { side: 0.05, forward: 0.12 }; // feet the view may wander while you stand still
const AIMED = [1.5 * DEGREE, 30 * DEGREE];  // where the edge of a screen can be
const SCREENS = [0.3, 5];   // feet from the middle of a screen to its edge
const SWING_TURNS = 40 * DEGREE; // how fast the view should turn when you swing well past the edge, a second
const RATES = [4, 9];               // never slower than the standard
const PAST = 5 * DEGREE;    // a swing goes at least this far past where you aimed at the edge
// What counts as working.
const WANDER = { side: 0.15, forward: 0.3 }; // feet, standing still
const LATE = 0.4;           // seconds the view may be behind you
const SHORT = 0.3;          // the share of a step the view may miss
const STRAY = 0.6;          // feet a sideways step may also move the view forward, or the other way
const TURNED = 20 * DEGREE; // the least a swing should turn the view
const NUDGED = 5 * DEGREE; // and a small one
const HELD = 6 * DEGREE;    // the most it may turn when it should hold

const sorted = list => [...list].sort((a, b) => a - b);
const middle = list => sorted(list)[list.length >> 1];
const mean = (...n) => n.reduce((a, b) => a + b, 0) / n.length;
const span = list => (list.length ? Math.max(...list) - Math.min(...list) : 0);
const within = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const ft = n => `${Math.abs(n).toFixed(1)} ft`, deg = n => `${Math.round(Math.abs(n) / DEGREE)}°`;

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

// Where your gun has to point for the view to start turning, in radians: {right, left}, left negative.
export function turnsAt(at, distance, tuning) {
  const e = edges(at, distance, tuning.screen);
  return { right: e.right + MARGIN, left: e.left - MARGIN };
}

// How far off the screen a target is, in radians: 0 when all of it shows, or minus to the left.
export function offScreen(frame, id, aspect) {
  const feet = { x: PLACE.start.x + frame.side * GAIN, z: PLACE.start.z + frame.forward * GAIN }, t = target(id);
  const s = spanOf(feet, [t]), v = reach({ ...SCREEN, side: frame.side }, aspect);
  const right = s.hi - frame.turn - Math.atan(v.right), left = s.lo - frame.turn + Math.atan(v.left);
  return right > 0 ? right : left < 0 ? left : 0;
}

// Whether you've done what a cue asked, so the next can start. People begin 1 to 2 seconds after a
// cue, and a fixed time cut the slow ones off. So it waits until you've moved and then held still, and
// gives up a little after the guide time. now and start are in seconds.
const LEAST = 1.8, LATER = 1.5, LONGEST = 3.5; // seconds: LATER if you never moved, LONGEST if you did or there's somewhere to get to
const AIMING = 3 * DEGREE;  // the least your gun moves to aim somewhere else
// Which way a cue has you point from where you were: 1 for right, -1 for left, 0 for the rest.
const pointsTo = (move, id) => (move.kind === 'edges' ? { right: 1, left: -1 }[id] ?? 0 : move.kind === 'swing' && id === 'out' ? move.way : 0);
// How far your gun moved from where it was at the start of a cue to where it was from `from` to `to`,
// and whether it had stopped by then. null when it wasn't seen enough.
function moveOfGun(run, start, from, to) {
  const read = (a, b, least = 3) => { const l = run.looks.filter(o => o.t >= a && o.t < b && o.seen && Number.isFinite(o.gun)).map(o => o.gun); return l.length >= least ? middle(l) : null; };
  const was = read(start, start + 0.3, 1), mid = (from + to) / 2, one = read(from, mid), two = read(mid, to);
  if (from < start + 0.3 || was == null || one == null || two == null) return null;
  return { by: (one + two) / 2 - was, settled: Math.abs(two - one) < 2.5 * DEGREE };
}
// Where a cue has you stand: {side, forward}, each 1, -1 or 0 for your start spot. null when it's not a step.
const AWAY = { edgesUp: OUT.forward, edgesRight: OUT.right, edgesLeft: OUT.left };
const goesTo = (move, id) => (move.kind !== 'step' && !move.away ? null : id === 'back' ? { side: 0, forward: 0 } : id === 'out' ? move.ways : id === 'go' ? AWAY[move.id] : null);
function arrived(run, looks, to, lean, start, now) {
  const from = now - 1.1, last = looks.filter(o => o.t >= from), view = during(run.frames, { start, end: now }, now - 0.6);
  if (from < start || last.length < ENOUGH) return false;
  const there = { side: lean ? 0.35 : 0.6, forward: 0.6 }; // feet. A real step reads 1 or more
  for (const k of ['side', 'forward']) {
    const at = middle(last.map(o => o[k]));
    // How far you drift the other way is for the results to judge. Only coming back has to be to both.
    if (to[k] ? at * to[k] < there[k] : !to.side && !to.forward && Math.abs(at) > (k === 'side' ? (lean ? 0.3 : 0.5) : 0.8)) return false;
  }
  return span(last.map(o => o.side)) < 0.25 && span(last.map(o => o.forward)) < 0.5 && span(view.map(o => o.side)) < 0.15 && span(view.map(o => o.forward)) < 0.25;
}
const looksNow = (run, now) => run.looks.findLast(o => o.seen && o.t <= now);
export function finished(run, move, [id, seconds, asked], start, now) {
  const gone = now - start;
  if (move.kind === 'still' || move.kind === 'aims') return gone >= seconds;
  if (gone < LEAST) return false;
  // Your gun has to end up where it was asked to, however long you take to start.
  if (move.kind === 'gun' && looksNow(run, now)?.up !== (move.cues[1][2] === asked)) return gone >= seconds + LONGEST;
  const cue = { start, end: now }, looks = during(run.looks, cue).filter(o => o.seen);
  if (move.kind === 'find' && seconds > 5) {
    const last = during(run.frames, cue, now - 1.2);
    return gone >= seconds + LONGEST || last.length > 0 && last.every(f => offScreen(f, move.shows, run.aspect) === 0);
  }
  // Pointing somewhere is done once the gun has got there and stayed. Counting from when it set off
  // ended the cue while it was still on its way, and the reading landed on the next one.
  const way = pointsTo(move, id);
  if (way) {
    const got = moveOfGun(run, start, now - (move.kind === 'swing' ? 2.5 : 1.1), now);
    return got != null && got.by * way > AIMING && got.settled || gone >= seconds + LONGEST;
  }
  // A step is done once you're there, or back on your start spot, and have stopped. Any shift used to
  // count, even still coming back from the move before, and the step landed on the next cue.
  const to = goesTo(move, id);
  if (to) return arrived(run, looks, to, move.lean, start, now) || gone >= seconds + LONGEST;
  const first = looks.filter(o => o.t < start + 0.3), from = k => { const l = first.map(o => o[k]).filter(Number.isFinite); return l.length ? middle(l) : null; };
  const was = { side: from('side'), forward: from('forward'), gun: from('gun') }, off = (k, far) => was[k] != null && looks.filter(o => Number.isFinite(o[k]) && Math.abs(o[k] - was[k]) > far).length >= ENOUGH;
  const moved = off('side', 0.35) || off('forward', 0.6) || off('gun', 4 * DEGREE) || looks.some(o => o.up !== looks[0].up);
  if (!moved) return gone >= seconds + LATER;
  const held = move.kind === 'swing' ? 2 : 1.1, last = looks.filter(o => o.t > now - held), guns = last.map(o => o.gun).filter(Number.isFinite);
  const still = last.length >= ENOUGH && last[0].t < now - held + 0.4 && span(last.map(o => o.side)) < 0.25 && span(last.map(o => o.forward)) < 0.5 && span(guns) < 6 * DEGREE;
  // The view has to have caught up too, unless it's a swing, which keeps it turning.
  const view = during(run.frames, cue, now - 0.6), caught = move.kind === 'swing' || span(view.map(o => o.side)) < 0.15 && span(view.map(o => o.forward)) < 0.25;
  return still && caught || gone >= seconds + LONGEST;
}

// ---------- one run ----------
// run: {distance, aspect, tuning, marks, looks, frames}, with every time in seconds on one clock.
//   marks {move, cue, start, end, tuning}  tuning is what the view was using then
//   looks {t, took, seen, side, forward, gun, hands}  each camera picture. gun is null when it's
//     down or can't be seen. hands is false when they can't be seen. legs is how surely your knees
//     are seen, 0 to 1. up is whether your gun is up
//   frames {t, side, forward, turn, rate}  each picture drawn. rate is how fast your gun turned the view
const during = (list, m, from = m.start) => list.filter(o => o.t >= from && o.t < m.end);
const holding = (list, m) => during(list, m, m.end - HOLD);
const seenIn = (run, m) => during(run.looks, m).filter(o => o.seen);
function where(run, m) {
  const you = holding(run.looks, m).filter(o => o.seen), view = holding(run.frames, m);
  if (you.length < ENOUGH || !view.length) return null;
  const at = (list, k) => middle(list.map(o => o[k]));
  return { you: { side: at(you, 'side'), forward: at(you, 'forward') }, view: { side: at(view, 'side'), forward: at(view, 'forward') } };
}
// How far your gun turned the view, to the right, over some frames.
function turning(frames) {
  let n = 0;
  for (let i = 1; i < frames.length; i++) n += frames[i].rate * (frames[i].t - frames[i - 1].t);
  return n;
}
// When a movement from one hold to another was half done.
function halfway(list, key, from, to, start, end) {
  const half = (from + to) / 2, way = Math.sign(to - from);
  return list.find(o => o.t >= start && o.t < end && (o[key] - half) * way >= 0)?.t ?? null;
}
// Three readings at a time, the same as the view starts with, so one bad reading isn't taken for a step.
const clear = looks => {
  const seen = looks.filter(o => o.seen);
  return seen.map((o, i) => ({ t: o.t, ...Object.fromEntries(['side', 'forward'].map(k => [k, middle(seen.slice(Math.max(0, i - 1), i + 2).map(r => r[k]))])) }));
};
const guns = (run, m, from) => during(run.looks, m, from).map(o => o.gun).filter(Number.isFinite);
// The farthest your gun pointed to one side, leaving out a stray reading or two.
function farthest(list, way) {
  const l = sorted(list.map(g => g * way));
  return l.length < ENOUGH ? null : l[Math.floor((l.length - 1) * 0.85)];
}
const TOO_FEW = 0.5, SLOW = 5; // share of pictures, and pictures a second
function unseen(run, m) {
  const looks = during(run.looks, m), seen = looks.filter(o => o.seen).length;
  if (!looks.length) return 'The camera sent no pictures.';
  if (seen < looks.length * TOO_FEW) return `The camera found your shoulders and hips in only ${seen} of ${looks.length} pictures.`;
  if (holding(run.looks, m).filter(o => o.seen).length >= ENOUGH) return '';
  const rate = looks.length / (m.end - m.start);
  return rate < SLOW ? `Tracking managed only ${rate.toFixed(1)} pictures a second, too few to judge by. Close other tabs and programs.` : 'The camera lost you at the end of the move.';
}
function handsUnseen(run, m) {
  const seen = seenIn(run, m), hands = seen.filter(o => o.hands).length;
  return seen.length && hands < seen.length * TOO_FEW ? `It saw your hands in only ${hands} of ${seen.length} pictures.` : '';
}

// Each check gives {you, view, why}: what you did, what the view did, and a list of what went
// wrong, which is empty when it worked. seen is false when there was too little to judge by.
const side = n => (n < 0 ? 'left' : 'right');
const missing = why => ({ seen: false, unclear: true, you: 'Not seen', view: '', why: [why] });

function checkStill(run, [m]) {
  const no = unseen(run, m);
  if (no) return missing(no);
  const f = during(run.frames, m, m.start + 1), side = span(f.map(o => o.side)), forward = span(f.map(o => o.forward)), turn = turning(f), why = [];
  if (side > WANDER.side) why.push(`The view wandered ${ft(side)} side to side while you stood still.`);
  if (forward > WANDER.forward) why.push(`The view wandered ${ft(forward)} forward and back while you stood still.`);
  if (Math.abs(turn) > HELD) why.push(`The view turned ${deg(turn)} while you aimed at the middle.`);
  return { you: 'Still', view: `Drifts ${ft(Math.hypot(side, forward))}`, why, drift: { side, forward } };
}

// A step or a lean. ways: which way it goes, {side, forward} as -1, 0 or 1.
function checkStep(run, [out, back], ways, { least = MOVED, shows = null, before } = {}) {
  const no = unseen(run, out) || unseen(run, back);
  if (no) return missing(no);
  const b = where(run, out), after = where(run, back), was = before && where(run, before);
  if (!b || !after) return missing('The camera lost you.');
  // From the middle of where you began and where you ended up.
  const from = (k, who) => (was ? mean(was[who][k], after[who][k]) : after[who][k]);
  const why = [], you = [], view = [], result = {};
  let unclear = false; // what you did wasn't the move it asked for
  const names = { side: ways.side > 0 ? 'right' : 'left', forward: 'forward' };
  for (const k of ['side', 'forward']) {
    const way = ways[k] || 1, yours = (b.you[k] - from(k, 'you')) * way, its = (b.view[k] - from(k, 'view')) * way;
    if (!ways[k]) {
      if (Math.abs(its) > STRAY) why.push(`It also moved the view ${ft(its)} ${k === 'side' ? side(its) : its > 0 ? 'forward' : 'back'}.`);
      continue;
    }
    result[k] = { you: yours, view: its, behind: null };
    you.push(`${ft(Math.max(0, yours))} ${names[k]}`);
    view.push(`${ft(Math.max(0, its))} ${names[k]}`);
    if (yours < least) { unclear = true; why.push(yours < -least ? `You read as going ${ft(yours)} the other way.` : `You read as only ${ft(Math.max(0, yours))} ${names[k]}.`); continue; }
    const expect = yours * (k === 'forward' ? out.tuning.forward : 1);
    if (Math.abs(its - expect) > Math.max(0.3, expect * SHORT)) why.push(`You moved ${ft(expect)} ${names[k]}, but the view moved ${ft(its)}.`);
    const reads = clear(run.looks), y = halfway(reads, k, from(k, 'you'), b.you[k], out.start, out.end), v = halfway(run.frames, k, from(k, 'view'), b.view[k], out.start, out.end + 1);
    if (y != null && v != null) {
      result[k].behind = Math.max(0, v - y);
      if (result[k].behind > LATE) why.push(`The view was ${result[k].behind.toFixed(1)} seconds behind you.`);
    }
  }
  if (ways.forward && !ways.side && result.forward.you >= least) {
    const read = result.forward.you * out.tuning.forward;
    if (Math.abs(read / TAPE - 1) > 0.25) why.push(`Your ${TAPE} ft step read as ${ft(read)}.`);
  }
  if (was) {
    const off = Math.hypot(after.you.side - was.you.side, after.you.forward - was.you.forward);
    if (off > UNSETTLED) { unclear = true; why.push(`You ended ${ft(off)} from where you began.`); }
  }
  const turned = turning(during(run.frames, out));
  if (Math.abs(turned) > HELD) {
    const read = farthest(guns(run, out), Math.sign(turned));
    why.push(`The view turned ${deg(turned)} ${side(turned)} by itself${read == null ? '' : `, because your gun read ${deg(read)} ${side(turned)}`}.`);
  }
  const legsIn = m => sorted(seenIn(run, m).map(o => o.legs).filter(Number.isFinite)), legs = legsIn(out), usual = middle(legsIn(back));
  if (why.length && legs.length && legs[Math.floor(legs.length * 0.2)] < Math.min(0.85, usual - 0.1)) why.push('Something hid your legs there, which throws off how far away you read. Check for furniture between you and the camera.');
  if (shows) {
    const at = f => ({ x: PLACE.start.x + f.side * GAIN, z: PLACE.start.z + f.forward * GAIN }), t = target(shows);
    const f = during(run.frames, out), saw = f.some(o => canSee(PLACE, at(o), t));
    view.push(saw ? `target ${shows} showed` : `target ${shows} stayed hidden`);
    if (!saw) {
      let need = 0;
      while (need < 3 && !canSee(PLACE, at({ side: need * ways.side, forward: b.view.forward }), t)) need += 0.05;
      why.push(`Target ${shows} shows when the view is ${ft(need)} ${names.side}.`);
    }
  }
  return { you: you.join(', '), view: view.join(', '), why, unclear, steps: result };
}

// away: you aren't on your start spot, so an edge of a small screen can be on your other side.
function checkEdges(run, marks, away) {
  const why = [], you = [], view = [];
  for (const [m, way] of [[marks.find(o => o.cue === 'right'), 1], [marks.find(o => o.cue === 'left'), -1]]) {
    const name = way > 0 ? 'right' : 'left', no = unseen(run, m) || handsUnseen(run, m), g = holding(run.looks, m).map(o => o.gun).filter(Number.isFinite);
    const turned = turning(during(run.frames, m)) * way;
    if (no || g.length < ENOUGH) { why.push(no || `It couldn't read your gun at the ${name} edge.`); you.push(`${name} not seen`); continue; }
    const read = middle(g) * way;
    you.push(away ? `${name} edge ${deg(read)} ${side(read * way)}` : `${deg(Math.max(0, read))} ${name}`);
    if (away) { /* only the view is judged */ }
    else if (read < AIMED[0]) why.push(`Aiming at the ${name} edge read as ${read < 0 ? `${deg(read)} the other way` : 'straight ahead'}.`);
    else if (read > AIMED[1]) why.push(`Aiming at the ${name} edge read as ${deg(read)}, which is too far to be a screen.`);
    if (Math.abs(turned) > HELD) { view.push(`turned ${deg(turned)}`); why.push(`The view turned ${deg(turned)} while you aimed at the ${name} edge.`); }
  }
  return { seen: !you.every(y => y.endsWith('not seen')), you: you.join(', '), view: view.join(', ') || 'Held', why };
}

// Why the view didn't turn enough when you pointed past the edge.
function whyNoTurn(run, m, way) {
  const no = unseen(run, m) || handsUnseen(run, m), read = farthest(guns(run, m), way);
  if (no) return no;
  if (read == null) return 'It couldn\'t tell where your gun pointed.';
  const seen = holding(run.looks, m).filter(o => o.seen), at = seen.length ? { side: middle(seen.map(o => o.side)), forward: middle(seen.map(o => o.forward)) * m.tuning.forward } : { side: 0, forward: 0 };
  const e = turnsAt(at, run.distance, m.tuning), start = way > 0 ? e.right : -e.left;
  return read < start ? `Your gun read ${deg(Math.max(0, read))} ${side(way)}. The view starts turning at ${deg(start)}.`
    : `Your gun read ${deg(read)} ${side(way)}, past the ${deg(start)} where the view starts turning, but it didn't stay there long enough.`;
}

function checkSwing(run, [out, back], way, small) {
  const no = unseen(run, out);
  if (no) return missing(no);
  const read = farthest(guns(run, out), way), turned = turning(during(run.frames, out)) * way, why = [];
  if (turned < (small ? NUDGED : TURNED)) why.push(turned < -HELD ? `The view turned ${deg(turned)} the wrong way.` : whyNoTurn(run, out, way));
  // It should hold once you've had time to come back.
  const after = turning(during(run.frames, back, back.end - 1.7));
  if (Math.abs(after) > HELD) {
    const g = guns(run, back, back.end - 1.7);
    why.push(`After you aimed back at the screen, the view kept turning ${side(after)}, by ${deg(after)}${g.length < ENOUGH ? '' : `. Your gun read ${deg(middle(g))} ${side(middle(g))}`}.`);
  }
  return { you: read == null ? 'Gun not seen' : `${deg(Math.max(0, read))} ${side(way)}`, view: `Turned ${deg(Math.max(0, turned))}, ${Math.abs(after) > HELD ? 'then drifted' : 'then held'}`, why, turned, read };
}

function checkFind(run, [out], id, way) {
  const no = unseen(run, out);
  if (no) return missing(no);
  const f = during(run.frames, out).map(o => ({ t: o.t, off: offScreen(o, id, run.aspect) })), last = f.filter(o => o.t >= out.end - 1);
  const first = f.find(o => o.off === 0), read = farthest(guns(run, out), way), ends = last.length ? last.at(-1).off : 0, why = [];
  if (last.filter(o => o.off === 0).length < last.length * 0.7) {
    if (!first) {
      why.push(`Target ${id} stopped ${deg(ends)} short of the screen.`);
      if (turning(during(run.frames, out)) * way < TURNED) why.push(whyNoTurn(run, out, way));
    } else why.push(ends * way < 0 ? `The view went ${deg(ends)} past target ${id}.` : `Target ${id} came on screen, then left it again.`);
  }
  // How many times it came on: more than once means it was hard to stop on.
  const times = f.filter((o, i) => o.off === 0 && (i === 0 || f[i - 1].off !== 0)).length;
  if (!why.length && times > 2) why.push(`Target ${id} came on and off the screen ${times} times before it stayed.`);
  return { you: read == null ? 'Gun not seen' : `Up to ${deg(Math.max(0, read))} ${side(way)}`, view: first ? `On screen after ${(first.t - out.start).toFixed(1)} s` : 'Never on screen', why, took: first ? first.t - out.start : null };
}

function checkGun(run, [lower, raise], before) {
  const why = [], view = [], was = before && where(run, before);
  for (const [m, name] of [[lower, 'Lowering'], [raise, 'Raising']]) {
    const no = unseen(run, m), at = where(run, m);
    if (no || !at) { why.push(no || 'The camera lost you.'); continue; }
    if (was) {
      const s = at.view.side - was.view.side, f = at.view.forward - was.view.forward, far = Math.hypot(s, f);
      view.push(ft(far));
      if (far > 0.4) why.push(`${name} your gun moved the view ${Math.abs(f) > Math.abs(s) ? `${ft(f)} ${f > 0 ? 'forward' : 'back'}` : `${ft(s)} ${side(s)}`}.`);
    }
    const turned = turning(during(run.frames, m));
    if (Math.abs(turned) > HELD) why.push(`${name} your gun turned the view ${deg(turned)} ${side(turned)}.`);
  }
  return { seen: view.length > 0, you: 'Still', view: view.length ? `Moved ${view.join(', then ')}` : '', why };
}

// Where your gun reads as you aim at things you can see. The angles themselves go in the log.
function checkAims(run, marks) {
  const reads = {}, you = [], why = [];
  for (const m of marks) {
    const no = unseen(run, m) || handsUnseen(run, m), g = holding(run.looks, m).map(o => o.gun).filter(Number.isFinite), turned = turning(during(run.frames, m));
    if (no || g.length < ENOUGH) { why.push(`Target ${m.cue}: ${no || 'it couldn\'t read your gun.'}`); continue; }
    reads[m.cue] = middle(g);
    you.push(`${m.cue}: ${deg(reads[m.cue])} ${side(reads[m.cue])}`);
    if (Math.abs(turned) > HELD) why.push(`The view turned ${deg(turned)} while you aimed at target ${m.cue}.`);
  }
  const unclear = why.length > 0 && you.length < marks.length;
  if (reads['5'] >= reads['7']) why.push('Target 5 read as farther right than target 7.');
  return { seen: you.length > 0, you: you.join(', '), view: 'Held', why, unclear };
}

// How each move went: [{id, name, ok, unclear, seen, you, view, why}], in the order they were done. unclear
// is a move that wasn't done as asked, or wasn't seen, so it says nothing about how the view follows you.
export function results(run) {
  const by = new Map();
  for (const m of run.marks) by.set(m.move, [...(by.get(m.move) ?? []), m]);
  return MOVES.filter(m => by.get(m.id)?.length === m.cues.length).map(m => {
    const marks = by.get(m.id), before = run.marks[run.marks.indexOf(marks[0]) - 1];
    const r = {
      still: () => checkStill(run, marks), aims: () => checkAims(run, marks), edges: () => checkEdges(run, marks, m.away), gun: () => checkGun(run, marks, before),
      step: () => checkStep(run, marks, m.ways, { before, shows: m.shows, least: m.lean ? LEANED : MOVED }),
      swing: () => checkSwing(run, marks, m.way, m.small), find: () => checkFind(run, marks, m.shows, m.way),
    }[m.kind]();
    return { id: m.id, name: m.name, seen: true, ...r, ok: r.why.length === 0, unclear: !!r.unclear && r.why.length > 0 };
  });
}

// ---------- tuning ----------
// Where your screen ends, from where you aimed at its edges: {right, left} in feet from its middle,
// or null for an edge that wasn't seen clearly. Works as soon as those cues are done.
export function learnScreen(run) {
  return Object.fromEntries([['right', 1], ['left', -1]].map(([way, sign]) => {
    const m = run.marks.find(o => o.move === 'edges' && o.cue === way), seen = m ? holding(run.looks, m).filter(o => Number.isFinite(o.gun)) : [];
    if (seen.length < ENOUGH) return [way, null];
    // Only if you moved your gun toward it. Otherwise it's where you were aiming before.
    const moved = moveOfGun(run, m.start, m.end - HOLD, m.end);
    if (moved && moved.by * sign < AIMING) return [way, null];
    const at = k => middle(seen.map(o => o[k])), gun = at('gun') * sign;
    if (gun < AIMED[0] || gun > AIMED[1]) return [way, null];
    const edge = Math.tan(gun) * (run.distance - at('forward') * run.tuning.forward) + at('side') * sign;
    return [way, Math.round(within(edge, ...SCREENS) * 10) / 10];
  }));
}

// What the view would have done with this tuning, 60 times a second.
export function replay(run, tuning, end) {
  const steady = new Steady(), pointing = new Pointing(), out = [], looks = run.looks.filter(o => o.seen);
  steady.tuning = pointing.tuning = tuning;
  let i = 0;
  for (let t = looks[0]?.t ?? end; t < end; t += 1 / 60) {
    for (; i < looks.length && looks[i].t + looks[i].took <= t; i++) follow(steady, pointing, looks[i], looks[i].t, run.distance);
    out.push({ t, rate: pointing.step(1 / 60), ...steady.step(1 / 60), turn: 0 });
  }
  return out;
}

// The tuning that suits this run. It starts from what you have, and only changes what these moves
// show, so repeating one or two keeps the rest. What's close enough goes back to the standard.
export function tune(run) {
  const tuning = structuredClone(run.tuning), marks = Object.groupBy(run.marks, m => m.move), end = run.marks.at(-1).end;
  const steps = ['forward', 'right', 'left'].filter(id => marks[id]?.length === 2).map(id => [id, quick(id).ways]);
  const tried = t => {
    const again = { ...run, frames: replay(run, t, end), marks: run.marks.map(m => ({ ...m, tuning: t })) };
    const of = Object.fromEntries(steps.map(([id, ways]) => {
      const m = again.marks.filter(o => o.move === id);
      return [id, checkStep(again, m, ways, { before: again.marks[again.marks.indexOf(m[0]) - 1] }).steps];
    }));
    return { of, drift: marks.still ? checkStill(again, again.marks.filter(o => o.move === 'still')).drift : null };
  };
  const base = { ...tuning, forward: 1, follow: { ...STANDARD.follow }, slack: { ...STANDARD.slack } }, standard = steps.length ? tried(base) : null;

  // Distance is checked against the tape. Side to side has nothing to check it against.
  const read = standard?.of.forward?.forward.you, fit = read >= MOVED ? TAPE / read : null, trusted = fit >= STEP_FIT[0] && fit <= STEP_FIT[1];
  if (trusted) base.forward = tuning.forward = Math.abs(fit - 1) > FAR_OFF ? Math.round(fit * 100) / 100 : 1;
  else base.forward = tuning.forward;

  // Follow as closely as it can without the view wandering while you stand still.
  if (standard?.drift) {
    const tries = [];
    for (const speed of [0.6, 0.8, 1, 1.2, 1.4]) for (const slack of [1, 1.5, 2]) {
      const t = { ...base, follow: { side: speed, forward: speed }, slack: { side: STANDARD.slack.side * slack, forward: STANDARD.slack.forward * slack } };
      tries.push({ t, ...tried(t) });
    }
    for (const [k, ids] of [['side', ['right', 'left']], ['forward', ['forward']]]) {
      const late = o => ids.map(id => o.of[id]?.[k].behind).filter(Number.isFinite);
      if (!late(standard).length) continue;
      const cost = o => { const l = late(o); return (l.length ? mean(...l) : 9) + o.t.slack[k] + 20 * Math.max(0, (o.drift?.[k] ?? 9) - CALM[k]); };
      const usual = tries.find(o => o.t.follow[k] === 1 && o.t.slack[k] === STANDARD.slack[k]);
      const best = tries.reduce((a, b) => (cost(b) < cost(a) ? b : a), usual), pick = cost(usual) - cost(best) > 0.04 ? best : usual;
      tuning.follow[k] = pick.t.follow[k];
      tuning.slack[k] = pick.t.slack[k];
    }
  }

  // The view starts turning just past where you aimed at the edge, and how far past it you swing
  // sets the speed, since some people swing farther than others, and farther to one side.
  const screen = learnScreen(run);
  for (const [way, id, sign] of [['right', 'swingRight', 1], ['left', 'swingLeft', -1]]) {
    if (screen[way] != null) tuning.screen[way] = screen[way];
    const swing = marks[id]?.[0], read = swing && farthest(guns(run, swing), sign), edge = Math.atan(tuning.screen[way] / run.distance);
    if (read == null || read < edge + PAST) continue;
    tuning.rate[way] = Math.round(within(SWING_TURNS / Math.max(0.01, read - edge - MARGIN), ...RATES) * 10) / 10;
  }
  return { tuning, wrongStep: fit != null && !trusted ? read : null };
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
