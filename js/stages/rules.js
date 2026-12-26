// The rules of a stage, with no drawing in them: what you can see from where, when you
// must reload, and how a run compares with the plan. tests/stages.test.mjs covers these.
//
// Everything is in feet. x is to the right, y is up, z is downrange. A stage is plain data:
//   id, title, about       about is one line for the list and the top of the stage's page
//   par                    a Grandmaster's time, in seconds
//   brief {start, procedure, notes}  the written stage brief, all text and all optional. The rest
//                          of the brief is worked out from the stage: see brief.js
//   scoring                'Comstock' unless given, or 'Virginia Count'
//   area {x0, x1, z0, z1}  where you may stand      start {x, z}
//   boxes [{id, x0, x1, z0, z1}]  separate shooting boxes inside the area. You may walk anywhere
//                          in the area, but you can only shoot from inside a box. To start outside the
//                          shooting area, make the area bigger and the shooting area a box
//   lean                   feet your eyes may be past a box's lines and still shoot, 0 unless given
//   focus, follow          the view turns toward the point x = follow * your own x, z = focus.
//                          follow is 0 unless given: 0 always looks at the middle, 1 straight ahead
//   walls [{x, z, w, d, h, turn, port}]  port {x, y, w, h} is a hole you shoot through (x, y: its
//                          middle). turn is in degrees, around the wall's own middle: a positive
//                          turn takes its right end downrange. 90 runs straight downrange
//   barrels [[x, z]]
//   passes                 how many times you shoot the targets, with a mandatory reload each time
//                          between, 1 unless given. shots is still the total for all of them
//   targets [{id, type, x, z, y, turn, cover, noshoots, shots, only, side}]
//     type: 'paper', 'swinger' (paper that swings), 'steel' (mini popper) or 'popper' (full size)
//     y: height of a paper target's shoulders, 5 feet unless given
//     turn: degrees the target is turned away from facing straight uprange
//     cover: hard cover, one of COVERS in targets.js
//     noshoots [{x, y, flip}]: no-shoots hung in front, offset in centimeters
//     shots: rounds it needs, 2 for paper and 1 for steel unless given. 0 is a target that
//       stands there but isn't part of this stage
//     only: the id of the one box you may shoot it from
//     side: 'left' or 'right', the only side of the center line you may shoot it from
//   noshoots [{x, z, y, turn}]  no-shoots standing on their own

import { CARD, CM, POPPERS, openPoints, enoughOpen } from './targets.js';

export const EYE = 5.5;
export const WALL_DEPTH = 0.3, WALL_HEIGHT = 7, BARREL_R = 0.95, BARREL_H = 3;
export const SHOULDERS = 5; // feet up, the usual height in USPSA's own stage diagrams
export const AT_POSITION = 2.5; // this close to a planned position counts as being there
export const SWING = { reach: 1.6, seconds: 2.6 };

export const isSteel = t => t.type in POPPERS;
// Feet from the ground to a spot `y` centimeters down a paper target.
export const cardHeight = (t, y) => (t.y ?? SHOULDERS) + (CARD.shoulders - y) * CM;
// The middle of what you shoot at: the lower A-zone, or a popper's circle.
export const targetY = t => (isSteel(t) ? POPPERS[t.type].center / 12 : cardHeight(t, 34));
export const roundsFor = t => t.shots ?? (isSteel(t) ? 1 : 2);
export const stageRounds = stage => stage.targets.reduce((n, t) => n + roundsFor(t), 0);
export const targetById = (stage, id) => stage.targets.find(t => t.id === id);

const box = (x0, x1, y0, y1, z0, z1) => ({ x0, x1, y0, y1, z0, z1 });

// A wall as solid boxes: one, or the four pieces around its port. They're as if the wall
// weren't turned. square() below and the drawing code add the turn.
export function wallBoxes(w) {
  const d = w.d ?? WALL_DEPTH, h = w.h ?? WALL_HEIGHT;
  const x0 = w.x - w.w / 2, x1 = w.x + w.w / 2, z0 = w.z - d / 2, z1 = w.z + d / 2;
  if (!w.port) return [box(x0, x1, 0, h, z0, z1)];
  const p = w.port, px0 = p.x - p.w / 2, px1 = p.x + p.w / 2, py0 = p.y - p.h / 2, py1 = p.y + p.h / 2;
  return [
    box(x0, px0, 0, h, z0, z1), box(px1, x1, 0, h, z0, z1),
    box(px0, px1, 0, py0, z0, z1), box(px0, px1, py1, h, z0, z1),
  ];
}

// Where a wall's two ends stand, turned as it is.
export function wallEnds(w) {
  const a = (w.turn || 0) * Math.PI / 180, x = Math.cos(a) * w.w / 2, z = Math.sin(a) * w.w / 2;
  return [{ x: w.x - x, z: w.z - z }, { x: w.x + x, z: w.z + z }];
}

// A spot seen from a wall that's turned: rotated back around the wall's middle, so the wall's
// boxes can be checked as if it stood square to the range.
function square(w, p) {
  if (!w.turn) return p;
  const a = w.turn * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), x = p.x - w.x, z = p.z - w.z;
  return { x: w.x + x * c + z * s, y: p.y, z: w.z - x * s + z * c };
}

const solids = new WeakMap();
function solidBoxes(stage) {
  if (!solids.has(stage)) {
    solids.set(stage, [
      ...(stage.walls || []).flatMap(w => wallBoxes(w).map(b => ({ ...b, wall: w }))),
      ...(stage.barrels || []).map(([x, z]) => box(x - BARREL_R, x + BARREL_R, 0, BARREL_H, z - BARREL_R, z + BARREL_R)),
      ...(stage.noshoots || []).flatMap(n => {
        // Its head and its body, near enough.
        const half = 0.72 * Math.cos((n.turn || 0) * Math.PI / 180);
        return [box(n.x - 0.25, n.x + 0.25, cardHeight(n, 15), cardHeight(n, 0), n.z - 0.05, n.z + 0.05),
          box(n.x - half, n.x + half, cardHeight(n, 72), cardHeight(n, 16), n.z - 0.05, n.z + 0.05)];
      }),
    ]);
  }
  return solids.get(stage);
}

// Does the straight line from a to b pass through box k?
function crosses(a, b, k) {
  let lo = 0, hi = 1;
  for (const [from, to, min, max] of [[a.x, b.x, k.x0, k.x1], [a.y, b.y, k.y0, k.y1], [a.z, b.z, k.z0, k.z1]]) {
    const d = to - from;
    if (Math.abs(d) < 1e-9) {
      if (from < min || from > max) return false;
      continue;
    }
    const p = (min - from) / d, q = (max - from) / d;
    lo = Math.max(lo, Math.min(p, q));
    hi = Math.min(hi, Math.max(p, q));
    if (lo > hi) return false;
  }
  return true;
}

// You can take a paper target when USPSA's minimum is open to you: a quarter of the lower
// A-zone or all of the upper one, after its hard cover, no-shoots and any walls in the way.
// You can take a popper when the full width of its circle is clear.
export function canSee(stage, from, t) {
  const eye = { x: from.x, y: EYE, z: from.z }, solid = solidBoxes(stage);
  const clear = to => !solid.some(k => (k.wall?.turn ? crosses(square(k.wall, eye), square(k.wall, to), k) : crosses(eye, to, k)));
  if (isSteel(t)) return [-0.25, 0, 0.25].every(dx => clear({ x: t.x + dx, y: targetY(t), z: t.z }));
  const turn = (t.turn || 0) * Math.PI / 180;
  const at = ([x, y]) => ({ x: t.x + x * CM * Math.cos(turn), y: cardHeight(t, y), z: t.z + x * CM * Math.sin(turn) });
  const p = openPoints(t);
  const body = p.body.filter(q => clear(at(q))).length;
  return enoughOpen(body, 0, p) || enoughOpen(0, p.head.filter(q => clear(at(q))).length, p);
}

// The shooting box you're standing in, if the stage has boxes.
export function boxAt(stage, p) {
  const m = stage.lean ?? 0;
  return (stage.boxes || []).find(b => p.x >= b.x0 - m && p.x <= b.x1 + m && p.z >= b.z0 - m && p.z <= b.z1 + m);
}
// May you shoot this target from here? It must be downrange of you, so you never turn past the
// 180. You must see it, from inside a box if the stage has any, and from the right one if the
// target names it.
export function canShoot(stage, from, t) {
  if (t.z <= from.z || !roundsFor(t) || (t.side && (t.side === 'left') !== from.x < 0)) return false;
  if (stage.boxes?.length) {
    const b = boxAt(stage, from);
    if (!b || (t.only && t.only !== b.id)) return false;
  }
  return canSee(stage, from, t);
}
export const visibleFrom = (stage, from) => stage.targets.filter(t => canShoot(stage, from, t)).map(t => t.id);

export function keepInside(stage, p) {
  const a = stage.area;
  return { x: Math.max(a.x0, Math.min(a.x1, p.x)), z: Math.max(a.z0, Math.min(a.z1, p.z)) };
}

// Which way you face, in radians: toward the middle of the targets, or of the ones ahead of
// you on a stage with a follow.
export const facing = (stage, p) => Math.atan2(((stage.follow ?? 0) - 1) * p.x, stage.focus - p.z);

// The screen as angles, for someone `screen.distance` feet back from it and `screen.side` feet
// right of its middle: how far it reaches each way, as tangents. Stand to the left and you see
// less to your left, the way you would through a window. Screens hang lower than your eyes, so
// it shows more ground than sky.
export const BELOW_EYES = 0.25; // of the screen's height
export function reach(screen, aspect) {
  const h = screen.width / aspect, d = screen.distance, side = screen.side ?? 0;
  return { up: (0.5 - BELOW_EYES) * h / d, down: (0.5 + BELOW_EYES) * h / d, left: (screen.width / 2 + side) / d, right: (screen.width / 2 - side) / d };
}

// Which way the view turns, in radians, so what you can shoot from here is on screen. It stays
// as near as it can to `facing`. When the targets are spread wider than the screen, the left of
// the shooting area shows the ones on the left, and the right the ones on the right.
// span {lo, hi} is the targets' outer edges, and across is how far along the area you are, 0 to 1.
export function turnTo(span, facing, across, view) {
  const first = span.lo + Math.atan(view.left), last = span.hi - Math.atan(view.right);
  if (last <= first) return Math.max(last, Math.min(first, facing));
  return first + (last - first) * Math.max(0, Math.min(1, (across - 0.2) / 0.6));
}
// The outer edges of some targets, as angles from p, with a little room around them.
export function spanOf(p, targets) {
  const out = { lo: Infinity, hi: -Infinity };
  for (const t of targets) {
    const at = Math.atan2(t.x - p.x, t.z - p.z), room = Math.atan((isSteel(t) ? 0.5 : 0.75) / Math.hypot(t.x - p.x, t.z - p.z)) + 0.02;
    out.lo = Math.min(out.lo, at - room);
    out.hi = Math.max(out.hi, at + room);
  }
  return targets.length ? out : null;
}
export function across(stage, p) {
  const b = boxAt(stage, p), m = b ? stage.lean ?? 0 : 0, a = b || stage.area;
  return (p.x - a.x0 + m) / (a.x1 - a.x0 + 2 * m);
}

// Targets come and go as you move, so a span is blended from the spots around you. That way the
// view turns smoothly and holds still when you do. Each spot is worked out once.
const STEP = 0.5, BLEND = 1.5; // feet
const spans = new WeakMap();
export function heading(stage, p, view) {
  if (!spans.has(stage)) spans.set(stage, new Map());
  const known = spans.get(stage), base = facing(stage, p);
  let lo = 0, hi = 0, seen = 0, all = 0;
  for (let i = Math.ceil((p.x - BLEND) / STEP); i * STEP < p.x + BLEND; i++) {
    for (let k = Math.ceil((p.z - BLEND) / STEP); k * STEP < p.z + BLEND; k++) {
      const spot = keepInside(stage, { x: i * STEP, z: k * STEP }), key = `${spot.x},${spot.z}`;
      if (!known.has(key)) known.set(key, spanOf(spot, stage.targets.filter(t => canShoot(stage, spot, t))));
      const s = known.get(key), w = (1 - Math.abs(i * STEP - p.x) / BLEND) * (1 - Math.abs(k * STEP - p.z) / BLEND);
      all += w;
      if (s) { lo += s.lo * w; hi += s.hi * w; seen += w; }
    }
  }
  if (!seen) return base;
  const want = turnTo({ lo: lo / seen, hi: hi / seen }, base, across(stage, p), view);
  return base + (want - base) * Math.min(1, seen / all * 2.5);
}

// How far to look down, in radians, so the lowest target you can shoot from here is on screen.
// It's 0 until something is too low to fit, like steel close behind a barrel.
// turn is which way the view is turned.
const LOW_ROOM = 0.6; // feet to show below the middle of a target
export function lookDown(stage, p, view, turn = heading(stage, p, view)) {
  let most = 0;
  for (const t of stage.targets) {
    const ahead = Math.hypot(t.x - p.x, t.z - p.z), side = Math.atan2(t.x - p.x, t.z - p.z) - turn;
    if (side < -Math.atan(view.left) || side > Math.atan(view.right) || !canSee(stage, p, t)) continue;
    most = Math.max(most, Math.atan((EYE - targetY(t) + LOW_ROOM) / (ahead * Math.cos(side))) - Math.atan(view.down));
  }
  return most;
}

// ---------- plans: [{x, z, targets: [id], reload}] ----------

export const uncovered = (stage, plan) => stage.targets.filter(roundsFor).map(t => t.id).filter(id => !plan.some(p => p.targets.includes(id)));

// For each position: rounds needed, whether you reload on the way in (because you chose to,
// or because what's left won't cover it), and whether one mag can't cover it at all.
// With passes, each one gets its own mag.
export function roundCount(stage, plan, mag) {
  let left = mag;
  return plan.map(p => {
    const need = p.targets.reduce((n, id) => n + roundsFor(targetById(stage, id)), 0);
    const pass = need / (stage.passes ?? 1), must = pass > left;
    const reload = must || !!p.reload;
    if (reload) left = mag;
    const short = pass > left;
    left = Math.max(0, (pass < need ? mag : left) - pass);
    return { need, must, reload, short, left };
  });
}

export function planFeet(stage, plan) {
  let at = stage.start, feet = 0;
  for (const p of plan) { feet += Math.hypot(p.x - at.x, p.z - at.z); at = p; }
  return feet;
}

// Turn a saved plan back into a usable one: drops anything the stage doesn't have.
export function cleanPlan(stage, saved) {
  if (!Array.isArray(saved)) return [];
  const used = new Set();
  return saved.filter(p => p && Number.isFinite(p.x) && Number.isFinite(p.z)).map(p => ({
    ...keepInside(stage, p),
    reload: !!p.reload,
    targets: (Array.isArray(p.targets) ? p.targets : []).filter(id => {
      const t = targetById(stage, id);
      if (!t || used.has(id)) return false;
      used.add(id);
      return true;
    }),
  }));
}

// How far p is from the straight line between a and b.
function offLine(p, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, long = dx * dx + dz * dz;
  const k = long ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / long)) : 0;
  return Math.hypot(a.x + dx * k - p.x, a.z + dz * k - p.z);
}

// When you got to each position, in plan order. path is [{x, z, t}] with t in seconds.
// null means you never got there after the position before it. Positions close together, like
// the two sides of a barricade, have to be reached more closely.
export function arrivals(plan, path) {
  let from = 0;
  return plan.map((p, n) => {
    const gaps = [plan[n - 1], plan[n + 1]].filter(Boolean).map(o => Math.hypot(o.x - p.x, o.z - p.z) * 0.4);
    const near = Math.max(0.75, Math.min(AT_POSITION, ...gaps));
    for (let i = from; i < path.length; i++) {
      // On a slow computer you can pass right through a position between two frames.
      if (offLine(p, path[i > from ? i - 1 : i], path[i]) <= near) { from = i; return path[i].t; }
    }
    return null;
  });
}

// ---------- pars ----------

// The share of Grandmaster speed for each class, the same as the drills use.
const SHARE = { GM: 1, M: 0.95, A: 0.85, B: 0.75, C: 0.6, D: 0.4 };
export const stagePar = (stage, cls) => Math.round(stage.par / SHARE[cls] * 2) / 2;

// How wide the picture is, in feet, when a phone's whole screen is shown on a TV. size is the TV's
// diagonal in inches. The phone's shape rarely matches the TV's, so black bars fill the rest.
export function mirrorWidth(size, long, short) {
  const width = size / 12 * 16 / Math.hypot(16, 9);
  return Math.min(width, width * 9 / 16 * long / short);
}

// The clear floor you need, in real feet, when each foot you move covers `gain` stage feet.
export function roomNeeded(stage, gain) {
  const a = stage.area;
  return { wide: (a.x1 - a.x0) / gain, deep: (a.z1 - a.z0) / gain };
}
