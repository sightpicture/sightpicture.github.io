// The rules of a stage, with no drawing in them: what you can see from where, when you
// must reload, and how a run compares with the plan. tests/stages.test.mjs covers these.
//
// Everything is in feet. x is to the right, y is up, z is downrange. A stage is plain data:
//   area {x0, x1, z0, z1}  where you may stand      start {x, z}
//   focus                  the view turns toward the point x = 0, z = focus
//   walls [{x, z, w, d, h, port}]  port {x, y, w, h} is a hole you shoot through (x, y: its middle)
//   barrels [[x, z]]
//   targets [{id, type, x, z, y, turn, cover, noshoots}]
//     type: 'paper', 'swinger' (paper that swings), 'steel' (mini popper) or 'popper' (full size)
//     y: height of a paper target's shoulders, 5 feet unless given
//     turn: degrees the target is turned away from facing straight uprange
//     cover: hard cover, one of COVERS in targets.js
//     noshoots [{x, y, flip}]: no-shoots hung in front, offset in centimeters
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
export const roundsFor = t => (isSteel(t) ? 1 : 2);
export const stageRounds = stage => stage.targets.reduce((n, t) => n + roundsFor(t), 0);
export const targetById = (stage, id) => stage.targets.find(t => t.id === id);

const box = (x0, x1, y0, y1, z0, z1) => ({ x0, x1, y0, y1, z0, z1 });

// A wall as solid boxes: one, or the four pieces around its port.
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

const solids = new WeakMap();
function solidBoxes(stage) {
  if (!solids.has(stage)) {
    solids.set(stage, [
      ...(stage.walls || []).flatMap(wallBoxes),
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
  const clear = to => !solid.some(k => crosses(eye, to, k));
  if (isSteel(t)) return [-0.25, 0, 0.25].every(dx => clear({ x: t.x + dx, y: targetY(t), z: t.z }));
  const turn = (t.turn || 0) * Math.PI / 180;
  const at = ([x, y]) => ({ x: t.x + x * CM * Math.cos(turn), y: cardHeight(t, y), z: t.z + x * CM * Math.sin(turn) });
  const p = openPoints(t);
  const body = p.body.filter(q => clear(at(q))).length;
  return enoughOpen(body, 0, p) || enoughOpen(0, p.head.filter(q => clear(at(q))).length, p);
}
export const visibleFrom = (stage, from) => stage.targets.filter(t => canSee(stage, from, t)).map(t => t.id);

export function keepInside(stage, p) {
  const a = stage.area;
  return { x: Math.max(a.x0, Math.min(a.x1, p.x)), z: Math.max(a.z0, Math.min(a.z1, p.z)) };
}

// Which way you face, in radians: toward the middle of the stage's targets.
export const facing = (stage, p) => Math.atan2(-p.x, stage.focus - p.z);

// The screen as angles, for someone `screen.distance` feet back from the middle of it: how far
// it reaches up, down and to each side, as tangents. Screens hang lower than your eyes, so it
// shows more ground than sky.
export const BELOW_EYES = 0.25; // of the screen's height
export function reach(screen, aspect) {
  const h = screen.width / aspect;
  return { up: (0.5 - BELOW_EYES) * h / screen.distance, down: (0.5 + BELOW_EYES) * h / screen.distance, side: screen.width / 2 / screen.distance };
}

// How far to look down, in radians, so the lowest target you can shoot from here is on screen.
// It's 0 until something is too low to fit, like steel close behind a barrel.
const LOW_ROOM = 0.6; // feet to show below the middle of a target
export function lookDown(stage, p, view) {
  let most = 0;
  for (const t of stage.targets) {
    const ahead = Math.hypot(t.x - p.x, t.z - p.z);
    const side = Math.atan2(t.x - p.x, t.z - p.z) - facing(stage, p);
    if (Math.abs(side) > Math.atan(view.side) || !canSee(stage, p, t)) continue;
    most = Math.max(most, Math.atan((EYE - targetY(t) + LOW_ROOM) / (ahead * Math.cos(side))) - Math.atan(view.down));
  }
  return most;
}

// ---------- plans: [{x, z, targets: [id], reload}] ----------

export const uncovered = (stage, plan) => stage.targets.map(t => t.id).filter(id => !plan.some(p => p.targets.includes(id)));

// For each position: rounds needed, whether you reload on the way in (because you chose to,
// or because what's left won't cover it), and whether one mag can't cover it at all.
export function roundCount(stage, plan, mag) {
  let left = mag;
  return plan.map(p => {
    const need = p.targets.reduce((n, id) => n + roundsFor(targetById(stage, id)), 0);
    const must = need > left;
    const reload = must || !!p.reload;
    if (reload) left = mag;
    const short = need > left;
    left = Math.max(0, left - need);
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

// When you got to each position, in plan order. path is [{x, z, t}] with t in seconds.
// null means you never got there after the position before it.
export function arrivals(plan, path) {
  let from = 0;
  return plan.map(p => {
    for (let i = from; i < path.length; i++) {
      if (Math.hypot(path[i].x - p.x, path[i].z - p.z) <= AT_POSITION) { from = i; return path[i].t; }
    }
    return null;
  });
}

// ---------- pars ----------

// The share of Grandmaster speed for each class, the same as the drills use.
const SHARE = { GM: 1, M: 0.95, A: 0.85, B: 0.75, C: 0.6, D: 0.4 };
export const stagePar = (stage, cls) => Math.round(stage.par / SHARE[cls] * 2) / 2;

// The clear floor you need, in real feet, when each foot you move covers `gain` stage feet.
export function roomNeeded(stage, gain) {
  const a = stage.area;
  return { wide: (a.x1 - a.x0) / gain, deep: (a.z1 - a.z0) / gain };
}
