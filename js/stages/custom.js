// Stages you build yourself: reading them back safely, checking a layout, and the parts the
// builder works out for you. There's no drawing or page code here; builder.js has that.
// tests/custom.test.mjs covers these.
//
// A built stage is the same plain data as the ones in stages.js (see the top of rules.js),
// with an id that starts with "mine-". `focus` and `par` are worked out, not typed.
import {
  canShoot, visibleFrom, keepInside, facing, turnTo, spanOf, across, roomNeeded, isSteel, stageRounds, roundsFor, cleanPlan, BARREL_R, SHOULDERS, WALL_HEIGHT,
} from './rules.js';
import { COVERS, legal } from './targets.js';

export const TYPES = { paper: 'Paper', swinger: 'Swinger', steel: 'Mini popper', popper: 'Full-size popper' };
const PREFIX = { paper: 'T', swinger: 'W', steel: 'S', popper: 'S' };

// The limits on everything you can type or drag, in feet unless it says otherwise.
export const LIMITS = {
  x: [-22, 22], z: [1, 75],
  wide: [3, 40], deep: [3, 40],
  wall: [1, 40], wallHeight: [2, 10], wallTurn: [-180, 180],
  box: [2, 40], lean: [0, 3],
  portWidth: [0.5, 8], portHeight: [0.5, 5], portMiddle: [1, 8],
  shoulders: [2, 7], swingerShoulders: [4, 7],
  turn: [-75, 75], // degrees
  shots: [1, 12],
  noshootX: [-40, 40], noshootY: [-60, 60], // centimeters
};
export const MAX_ITEMS = 40;    // of each kind
export const MAX_NOSHOOTS = 3;  // in front of one target
export const MAX_BOXES = 6;
export const SCORING = ['Comstock', 'Virginia Count'];
export const SIDE = 12;         // degrees off center that still fit on a 65-inch TV from 10 feet
const TV = { left: Math.tan(SIDE * Math.PI / 180), right: Math.tan(SIDE * Math.PI / 180) };

export const clamp = (v, [lo, hi]) => Math.max(lo, Math.min(hi, v));
const num = (v, limits, d) => (Number.isFinite(v) ? clamp(v, limits) : d);
const text = (v, max, d = '') => (typeof v === 'string' ? v.slice(0, max) : d);
const list = v => (Array.isArray(v) ? v.filter(o => o && typeof o === 'object').slice(0, MAX_ITEMS) : []);

export const newStageId = () => `mine-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const isMine = id => /^mine-[a-z0-9]+$/.test(id);

export function nextId(stage, type) {
  for (let n = 1; ; n++) if (!stage.targets.some(t => t.id === PREFIX[type] + n)) return PREFIX[type] + n;
}

export const blankStage = () => ({
  id: newStageId(), title: '', about: '',
  area: { x0: -7, x1: 7, z0: 0, z1: 10 }, start: { x: 0, z: 0 }, focus: 30, par: 1,
  walls: [], barrels: [], targets: [], noshoots: [], boxes: [],
});

export function nextBox(stage) {
  return [...'ABCDEFGHIJ'].find(id => !stage.boxes.some(b => b.id === id));
}

// ---------- reading a saved stage ----------
function cleanWall(w) {
  const out = { x: num(w.x, LIMITS.x, 0), z: num(w.z, LIMITS.z, 12), w: num(w.w, LIMITS.wall, 6) };
  const h = num(w.h, LIMITS.wallHeight, WALL_HEIGHT), turn = num(w.turn, LIMITS.wallTurn, 0);
  if (h !== WALL_HEIGHT) out.h = h;
  if (turn) out.turn = turn;
  if (w.port && typeof w.port === 'object') fitPort(out, w.port);
  return out;
}
// Put a port in a wall, trimmed so it stays inside it. Like the wall's length, its place is
// measured as if the wall weren't turned.
export function fitPort(wall, port) {
  const h = wall.h ?? WALL_HEIGHT, edge = 0.25;
  const pw = Math.min(num(port.w, LIMITS.portWidth, 2.4), wall.w - 2 * edge);
  const ph = Math.min(num(port.h, LIMITS.portHeight, 2.2), h - 2 * edge);
  const side = (wall.w - pw) / 2 - edge;
  wall.port = {
    x: clamp(num(port.x, [-60, 60], wall.x), [wall.x - side, wall.x + side]),
    y: clamp(num(port.y, LIMITS.portMiddle, 5), [ph / 2 + edge, h - ph / 2 - edge]),
    w: pw, h: ph,
  };
}
function place(o) {
  return { x: num(o.x, LIMITS.x, 0), z: num(o.z, LIMITS.z, 24) };
}
function cleanCard(o, limits = LIMITS.shoulders) {
  const out = {}, y = num(o.y, limits, SHOULDERS), turn = num(o.turn, LIMITS.turn, 0);
  if (y !== SHOULDERS) out.y = y;
  if (turn) out.turn = turn;
  return out;
}
function cleanTarget(t) {
  const type = Object.hasOwn(TYPES, t.type) ? t.type : 'paper', out = { id: t.id, type, ...place(t) };
  // 0 is a target that isn't part of this string of a classifier.
  if (Number.isFinite(t.shots)) out.shots = t.shots === 0 ? 0 : Math.round(clamp(t.shots, LIMITS.shots));
  if (t.side === 'left' || t.side === 'right') out.side = t.side;
  if (typeof t.only === 'string') out.only = t.only;
  if (isSteel(out)) return out;
  Object.assign(out, cleanCard(t, type === 'swinger' ? LIMITS.swingerShoulders : LIMITS.shoulders));
  if (type === 'swinger') delete out.turn; // it always swings side to side, facing you
  if (Object.hasOwn(COVERS, t.cover ?? '')) out.cover = t.cover;
  const front = list(t.noshoots).slice(0, MAX_NOSHOOTS).map(n => ({
    x: num(n.x, LIMITS.noshootX, 20), y: num(n.y, LIMITS.noshootY, 10), ...(n.flip ? { flip: true } : {}),
  }));
  if (front.length) out.noshoots = front;
  return out;
}

// Whatever was saved, as a stage the rest of the app can trust. null if it isn't one.
export function cleanStage(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !isMine(raw.id)) return null;
  const a = raw.area || {}, ends = (lo, hi, limits, d0, d1) => {
    const ok = Number.isFinite(a[lo]) && Number.isFinite(a[hi]) && a[hi] > a[lo];
    if (!ok) return [d0, d1];
    return [a[lo], a[lo] + clamp(a[hi] - a[lo], limits)];
  };
  const [x0, x1] = ends('x0', 'x1', LIMITS.wide, -7, 7), [z0, z1] = ends('z0', 'z1', LIMITS.deep, 0, 10);
  const stage = {
    id: raw.id, title: text(raw.title, 60), about: text(raw.about, 200),
    area: { x0, x1, z0, z1 }, start: { x: 0, z: 0 },
    walls: list(raw.walls).map(cleanWall),
    barrels: (Array.isArray(raw.barrels) ? raw.barrels : []).filter(b => Array.isArray(b) && b.length === 2 && b.every(Number.isFinite))
      .slice(0, MAX_ITEMS).map(([x, z]) => [clamp(x, LIMITS.x), clamp(z, LIMITS.z)]),
    targets: [],
    noshoots: list(raw.noshoots).map(n => ({ ...place(n), ...cleanCard(n) })),
  };
  if (raw.scoring === 'Virginia Count') stage.scoring = raw.scoring;
  const said = Object.fromEntries(['start', 'procedure', 'notes'].map(k => [k, text(raw.brief?.[k], 1000)]).filter(([, v]) => v.trim()));
  if (Object.keys(said).length) stage.brief = said;
  stage.boxes = [];
  for (const b of list(raw.boxes).slice(0, MAX_BOXES)) {
    const id = typeof b.id === 'string' && /^[A-Za-z0-9]{1,4}$/.test(b.id) && !stage.boxes.some(o => o.id === b.id) ? b.id : nextBox(stage);
    stage.boxes.push({ id, ...fitBox(stage.area, b) });
  }
  if (raw.passes > 1) stage.passes = Math.round(num(raw.passes, [1, 6], 1));
  if (raw.lean) stage.lean = num(raw.lean, LIMITS.lean, 0);
  const s = raw.start || {};
  stage.start = keepInside(stage, { x: num(s.x, [x0, x1], (x0 + x1) / 2), z: num(s.z, [z0, z1], z0) });
  for (const t of list(raw.targets).map(cleanTarget)) {
    const fine = typeof t.id === 'string' && /^[A-Z]{1,3}\d{1,2}$/.test(t.id) && !stage.targets.some(o => o.id === t.id);
    if (!fine) t.id = nextId(stage, t.type);
    if (!stage.boxes.some(b => b.id === t.only)) delete t.only;
    stage.targets.push(t);
  }
  stage.focus = num(raw.focus, [5, 200], 30);
  if (raw.follow) stage.follow = num(raw.follow, [0, 3], 0);
  stage.par = num(raw.par, [1, 120], estimatePar(stage));
  return stage;
}
// A shooting box, kept at least 2 feet each way and inside the area.
export function fitBox(area, b) {
  const side = (lo, hi, a0, a1) => {
    const from = num(lo, [-60, 60], a0), size = Math.min(clamp(num(hi, [-60, 60], a1) - from, LIMITS.box), a1 - a0);
    const start = clamp(from, [a0, a1 - size]);
    return [start, start + size];
  };
  const [x0, x1] = side(b.x0, b.x1, area.x0, area.x1), [z0, z1] = side(b.z0, b.z1, area.z0, area.z1);
  return { x0, x1, z0, z1 };
}
export const cleanStages = saved => (Array.isArray(saved) ? saved.map(cleanStage).filter(s => s && s.targets.length) : []);

// A copy of any stage, yours to change.
export const copyStage = from => cleanStage({ ...structuredClone(from), id: newStageId(), title: `${from.title} (mine)`.slice(0, 60) });

// ---------- worked out from the layout ----------
// A Grandmaster's time, in line with the estimates for the built-in stages.
export function estimatePar(stage) {
  const swingers = stage.targets.filter(t => t.type === 'swinger').length;
  return Math.max(1.5, Math.round((stageRounds(stage) * 0.75 + swingers) * 2) / 2);
}

// Places to shoot from, evenly spread over the shooting area or its boxes: about 200 of them
// however big it is.
export function spots(stage) {
  if (!stage.boxes?.length) return over(stage.area, 200);
  // As far past a box's lines as you may lean, but never outside the area.
  const m = stage.lean ?? 0, a = stage.area;
  return stage.boxes.flatMap(b => over({
    x0: Math.max(a.x0, b.x0 - m), x1: Math.min(a.x1, b.x1 + m), z0: Math.max(a.z0, b.z0 - m), z1: Math.min(a.z1, b.z1 + m),
  }, 200 / stage.boxes.length));
}
function over(a, count) {
  const wide = a.x1 - a.x0, deep = a.z1 - a.z0;
  const step = Math.max(0.5, Math.sqrt(wide * deep / count));
  const nx = Math.ceil(wide / step), nz = Math.ceil(deep / step), out = [];
  for (let i = 0; i <= nx; i++) for (let k = 0; k <= nz; k++) out.push({ x: a.x0 + wide * i / nx, z: a.z0 + deep * k / nz });
  return out;
}
const offCenter = (stage, p, t) => Math.abs(Math.atan2(t.x - p.x, t.z - p.z) - facing(stage, p)) * 180 / Math.PI;

// For each target, the spots you could shoot it from.
const shootFrom = stage => {
  const all = spots(stage);
  return stage.targets.filter(roundsFor).map(t => ({ t, from: all.filter(p => canShoot(stage, p, t)) }));
};
const onScreen = (stage, { t, from }) => from.filter(p => offCenter(stage, p, t) < SIDE).length;

// The same, once the view has turned toward what you can shoot from each spot.
function shownTurned(stage, seen) {
  const at = new Map();
  for (const { t, from } of seen) for (const p of from) at.set(p, [...(at.get(p) || []), t]);
  const turn = new Map([...at].map(([p, targets]) => [p, turnTo(spanOf(p, targets), facing(stage, p), across(stage, p), TV)]));
  return ({ t, from }) => from.some(p => Math.abs(Math.atan2(t.x - p.x, t.z - p.z) - turn.get(p)) * 180 / Math.PI < SIDE);
}

// Which way the view turns as you move (focus and follow, see rules.js). Pick the pair that
// keeps the hardest target on screen from the most places.
function bestView(stage, seen) {
  const near = Math.max(stage.area.z1 + 6, 12), shown = seen.filter(v => v.from.length);
  if (!shown.length) return { focus: near + 12, follow: 0 };
  // The view it has now goes first, so a copied stage keeps its own unless another is better.
  const views = [{ focus: stage.focus, follow: stage.follow ?? 0 }];
  for (const follow of [0, 0.5, 1]) for (const add of [0, 4, 8, 12, 16, 20, 26, 34, 44, 60, 90]) views.push({ focus: near + add, follow });
  let best = null;
  for (const view of views) {
    const s = { ...stage, ...view }, share = shown.map(v => onScreen(s, v) / v.from.length);
    // Looking at the middle is what the other stages do, so it wins unless following is clearly better.
    const score = Math.min(...share) + 0.2 * share.reduce((a, b) => a + b, 0) / share.length - 0.05 * view.follow;
    if (!best || score > best.score + 1e-9) best = { view, score };
  }
  return best.view;
}

// The stage with its view and par worked out, and anything worth telling its builder.
// setup is the screen and room: {gain, distance}.
export function finish(stage, setup) {
  const seen = shootFrom(stage), done = { ...stage, ...bestView(stage, seen), par: estimatePar(stage) };
  return { stage: done, warnings: check(done, seen, setup) };
}

const names = ids => (ids.length < 2 ? ids.join('') : `${ids.slice(0, -1).join(', ')} and ${ids.at(-1)}`);
function check(stage, seen, setup) {
  const out = [], a = stage.area;
  const say = (ids, one, many) => { if (ids.length) out.push(`${names(ids)} ${ids.length > 1 ? many : one}`); };
  const illegal = stage.targets.filter(t => !isSteel(t) && !legal(t)).map(t => t.id);
  say(illegal, 'has too little A-zone showing. USPSA wants a quarter of the lower A-zone or all of the upper one.',
    'have too little A-zone showing. USPSA wants a quarter of the lower A-zone or all of the upper one.');
  const rest = seen.filter(v => !illegal.includes(v.t.id));
  const hidden = rest.filter(v => !v.from.length).map(v => v.t.id);
  say(hidden, 'can\'t be shot from anywhere in the shooting area.', 'can\'t be shot from anywhere in the shooting area.');
  const shown = shownTurned(stage, seen), wide = rest.filter(v => v.from.length && !shown(v)).map(v => v.t.id);
  say(wide, 'is too far to the side to fit on most screens.', 'are too far to the side to fit on most screens.');

  const inArea = (x, z, room = 0) => x > a.x0 - room && x < a.x1 + room && z > a.z0 - room && z < a.z1 + room;
  const crossesArea = w => {
    const turn = (w.turn || 0) * Math.PI / 180, n = Math.ceil(w.w * 2);
    return Array.from({ length: n + 1 }, (_, i) => (i / n - 0.5) * w.w).some(d => inArea(w.x + d * Math.cos(turn), w.z + d * Math.sin(turn)));
  };
  if (stage.walls.some(crossesArea) || stage.barrels.some(([x, z]) => inArea(x, z, BARREL_R - 0.2))) out.push('A wall or barrel is inside the shooting area. Nothing stops you from walking through it.');
  if (setup) {
    const r = roomNeeded(stage, setup.gain);
    if (setup.distance - r.deep < 2) out.push('The shooting area is too deep for your room, so you\'d end up at the screen. Make it shallower, start farther back or raise the stage feet.');
  }
  return out;
}

// A saved plan after its stage changed: each position keeps only what it can still see.
export const refitPlan = (stage, plan) => cleanPlan(stage, plan).map(p => {
  const sees = visibleFrom(stage, p);
  return { ...p, targets: p.targets.filter(id => sees.includes(id)) };
});
