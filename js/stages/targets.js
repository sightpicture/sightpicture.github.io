// The targets' real shapes, in centimeters, as USPSA's rulebook draws them (Appendix B).
// x runs from the target's center line, y down from its top edge. Nothing here draws
// anything: scene.js paints these shapes, and rules.js uses them to work out what's open.

export const CM = 1 / 30.48; // feet in a centimeter

const mirror = half => [...half, ...half.map(([x, y]) => [-x, y]).reverse()];
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

export const CARD = {
  width: 45, height: 75, border: 0.5,
  shoulders: 15, // how far down the head meets the body: targets are hung by this line
  edge: mirror([[7.5, 0], [7.5, 15], [17.5, 15], [22.5, 20], [22.5, 60], [15, 75]]),
  headA: rect(-5, 2.5, 5, 7.5),
  bodyA: rect(-7.5, 20, 7.5, 48),
  // The C-zone runs in from the neck. Everything outside it, below the shoulders, is D.
  bodyC: mirror([[7.5, 15], [15, 20], [15, 48], [10, 60]]),
};

// Poppers, in inches from the ground: the calibration circle, the neck above it, the leg below.
// steel is the mini popper, popper is the full-size one.
export const POPPERS = {
  steel: { circle: 4, center: 18.25, neck: 2, top: 7.75, foot: 2, hip: 2.69 },
  popper: { circle: 6, center: 27.38, neck: 3, top: 11.63, foot: 3, hip: 4 },
};

// Hard cover: the black part of a target, which counts as a wall. Each kind is painted along
// the target's own lines, the way clubs do it.
export const COVERS = {
  low: { name: 'Bottom half', shapes: [rect(-23, 34, 23, 76)] },
  left: { name: 'Left side', shapes: [rect(-23, -1, 0, 76)] },
  right: { name: 'Right side', shapes: [rect(0, -1, 23, 76)] },
  slashLeft: { name: 'Slash, lower left', shapes: [[[-23, 20], [-7.5, 20], [7.5, 48], [23, 76], [-23, 76]]] },
  slashRight: { name: 'Slash, lower right', shapes: [[[23, 20], [7.5, 20], [-7.5, 48], [-23, 76], [23, 76]]] },
  bottom: { name: 'Below the A-zone', shapes: [rect(-23, 48, 23, 76)] },
  slopeLeft: { name: 'Shallow slash, lower left', shapes: [[[-23, 20], [-22.5, 20], [15, 75], [15, 76], [-23, 76]]] },
  slopeRight: { name: 'Shallow slash, lower right', shapes: [[[23, 20], [22.5, 20], [-15, 75], [-15, 76], [23, 76]]] },
  steepLeft: { name: 'Steep slash, lower left', shapes: [[[-23, 15], [-17.5, 15], [22.5, 60], [23, 76], [-23, 76]]] },
  steepRight: { name: 'Steep slash, lower right', shapes: [[[23, 15], [17.5, 15], [-22.5, 60], [-23, 76], [23, 76]]] },
  sides: { name: 'Both sides', shapes: [rect(-23, -1, -7.5, 76), rect(7.5, -1, 23, 76)] },
  headOnly: { name: 'Head only', shapes: [rect(-23, 15, 23, 76)] },
};

export function inside(shape, x, y) {
  let hit = false;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    const [xi, yi] = shape[i], [xj, yj] = shape[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

// Evenly spread points inside a zone, for judging how much of it is open.
function grid(zone, across, down) {
  const xs = zone.map(p => p[0]), ys = zone.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const out = [];
  for (let i = 0; i < across; i++) for (let k = 0; k < down; k++) out.push([x0 + (i + 0.5) * (x1 - x0) / across, y0 + (k + 0.5) * (y1 - y0) / down]);
  return out;
}
const BODY_POINTS = grid(CARD.bodyA, 6, 8), HEAD_POINTS = grid(CARD.headA, 4, 2);

// Is this spot on the card clear of the target's own hard cover and no-shoots?
// A no-shoot is another whole target in front: {x, y} is how far its center line and top edge
// sit from this one's, in centimeters, and flip hangs it upside down.
function open(t, [x, y]) {
  if (t.cover && COVERS[t.cover].shapes.some(s => inside(s, x, y))) return false;
  return !(t.noshoots || []).some(n => {
    const nx = x - n.x, ny = y - n.y;
    return inside(CARD.edge, nx, n.flip ? CARD.height - ny : ny);
  });
}

const known = new WeakMap();
// The open points of each A-zone, and how many there would be on a bare target.
export function openPoints(t) {
  if (!known.has(t)) {
    known.set(t, {
      body: BODY_POINTS.filter(p => open(t, p)), head: HEAD_POINTS.filter(p => open(t, p)),
      bodyAll: BODY_POINTS.length, headAll: HEAD_POINTS.length,
    });
  }
  return known.get(t);
}

// USPSA's minimum: a quarter of the lower A-zone, or all of the upper one.
export const MIN_BODY = 0.25;
export const enoughOpen = (body, head, p) => body >= p.bodyAll * MIN_BODY || head === p.headAll;
export const legal = t => { const p = openPoints(t); return enoughOpen(p.body.length, p.head.length, p); };
