// Run with: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES } from '../js/stages/stages.js';
import {
  canSee, visibleFrom, keepInside, facing, roundCount, uncovered, arrivals, cleanPlan, planFeet, stagePar, stageRounds, roomNeeded, reach, lookDown, targetY, EYE, isSteel,
} from '../js/stages/rules.js';
import { CARD, COVERS, inside, legal, openPoints } from '../js/stages/targets.js';

const range = {
  area: { x0: -8, x1: 8, z0: 0, z1: 10 }, start: { x: 0, z: 0 }, focus: 30,
  walls: [{ x: 0, z: 12, w: 4 }], barrels: [[6, 12]],
  targets: [
    { id: 'A', type: 'paper', x: 0, z: 24 }, { id: 'B', type: 'paper', x: 6, z: 24 },
    { id: 'S', type: 'steel', x: 6, z: 18 }, { id: 'C', type: 'paper', x: -6, z: 24 },
  ],
};
const at = (x, z) => ({ x, z });
const T = id => range.targets.find(t => t.id === id);

test('a wall hides what is behind it until you step around it', () => {
  assert.equal(canSee(range, at(0, 0), T('A')), false);
  assert.equal(canSee(range, at(7, 8), T('A')), true);
});
test('a barrel hides low steel from the back but not a paper target above it', () => {
  assert.equal(canSee(range, at(6, 0), T('S')), false);
  assert.equal(canSee(range, at(6, 0), T('B')), true);
  assert.equal(canSee(range, at(6, 10), T('S')), true);
});
test('a port shows a target only when you line up with it', () => {
  const s = { ...range, barrels: [], walls: [{ x: 0, z: 12, w: 30, port: { x: 0, y: 5, w: 2, h: 2 } }] };
  assert.equal(canSee(s, at(0, 5), T('A')), true);
  assert.equal(canSee(s, at(6, 5), T('A')), false);
});
test('a no-shoot over the A-zone blocks the shot', () => {
  const t = { id: 'N', type: 'paper', x: 0, z: 24, noshoots: [{ x: 0, y: 0 }] };
  assert.equal(canSee({ ...range, walls: [], targets: [t] }, at(0, 0), t), false);
});
test('you cannot leave the shooting area', () => {
  assert.deepEqual(keepInside(range, at(20, -3)), at(8, 0));
});

test('reloads come where the mag runs dry, or where you choose', () => {
  const plan = [{ targets: ['A', 'B'] }, { targets: ['C'] }, { targets: ['S'] }];
  assert.deepEqual(roundCount(range, plan, 5).map(r => r.reload), [false, true, false]);
  assert.deepEqual(roundCount(range, plan, 10).map(r => r.reload), [false, false, false]);
  plan[2].reload = true;
  const r = roundCount(range, plan, 10)[2];
  assert.deepEqual([r.reload, r.must, r.left], [true, false, 9]);
});
test('a position that needs more than one mag is flagged', () => {
  assert.equal(roundCount(range, [{ targets: ['A', 'B', 'C'] }], 5)[0].short, true);
  assert.equal(roundCount(range, [{ targets: ['A', 'B', 'C'] }], 6)[0].short, false);
});
test('uncovered targets are listed', () => {
  assert.deepEqual(uncovered(range, [{ targets: ['A'] }, { targets: ['S'] }]), ['B', 'C']);
});
test('distance is measured from the start through every position', () => {
  assert.equal(planFeet(range, [at(3, 4), at(3, 10)]), 11);
});

test('arrivals follow the plan order', () => {
  const plan = [at(0, 0), at(8, 0), at(0, 0)];
  const path = [0, 2, 4, 6, 8, 6, 4, 2, 0].map((x, i) => ({ x, z: 0, t: i }));
  assert.deepEqual(arrivals(plan, path), [0, 3, 7]);
});
test('a position you skipped is null and later ones still count', () => {
  const path = [{ x: 0, z: 0, t: 0 }, { x: 8, z: 0, t: 2 }];
  assert.deepEqual(arrivals([at(0, 0), at(0, 10), at(8, 0)], path), [0, null, 2]);
});

test('a damaged saved plan is patched up', () => {
  assert.deepEqual(cleanPlan(range, 'junk'), []);
  assert.deepEqual(cleanPlan(range, [null, { x: 99, z: 1, targets: ['A', 'gone', 'A'] }, { x: 1, z: 1, targets: ['A'] }]),
    [{ x: 8, z: 1, reload: false, targets: ['A'] }, { x: 1, z: 1, reload: false, targets: [] }]);
});
test('slower classes get longer pars', () => {
  assert.deepEqual(['GM', 'B', 'D'].map(c => stagePar({ par: 6 }, c)), [6, 8, 15]);
});

test('the card is the rulebook size, with every zone inside the next one out', () => {
  const size = shape => [0, 1].map(k => Math.max(...shape.map(p => p[k])) - Math.min(...shape.map(p => p[k])));
  assert.deepEqual([size(CARD.edge), size(CARD.bodyC), size(CARD.bodyA), size(CARD.headA)], [[45, 75], [30, 45], [15, 28], [10, 5]]);
  const shrink = shape => shape.map(([x, y]) => [x * 0.98, y]);
  for (const [x, y] of shrink(CARD.bodyA)) assert.ok(inside(CARD.bodyC, x * 0.99, y + (y < 34 ? 0.1 : -0.1)));
});
test('every kind of hard cover leaves the legal minimum open, and hides something', () => {
  for (const cover of Object.keys(COVERS)) {
    const p = openPoints({ cover });
    assert.ok(legal({ cover }), cover);
    assert.ok(p.body.length < p.bodyAll, cover);
  }
});
test('a no-shoot that covers too much is not legal', () => {
  assert.equal(legal({ noshoots: [{ x: 0, y: 0 }] }), false);
  assert.equal(legal({ noshoots: [{ x: 20, y: 10 }] }), true);
});

// ---------- the stages themselves ----------
const spots = s => {
  const out = [];
  for (let x = s.area.x0; x <= s.area.x1; x += 0.5) for (let z = s.area.z0; z <= s.area.z1; z += 0.5) out.push(at(x, z));
  return out;
};
// How far off center a target sits on screen, in degrees. A 65-inch TV from 10 feet shows 13 each way.
const offCenter = (s, p, t) => {
  const a = Math.atan2(t.x - p.x, t.z - p.z) - facing(s, p);
  return Math.abs(a * 180 / Math.PI);
};
// Is the whole A-zone on screen, top to bottom, once the view has tilted?
const fits = (s, p, t, view) => {
  const ahead = Math.hypot(t.x - p.x, t.z - p.z), tilt = lookDown(s, p, view);
  const half = isSteel(t) ? 0.33 : 0.46;
  const slope = y => Math.tan(Math.atan((y - EYE) / ahead) + tilt);
  return slope(targetY(t) + half) <= view.up && slope(targetY(t) - half) >= -view.down;
};
// 65 inches, starting 10 feet back, and getting closer to it as you move up at 4 stage feet a foot.
const tvFrom = (s, p) => reach({ width: 4.72, distance: 10 - (p.z - s.start.z) / 4 }, 16 / 9);

test('the view tilts down for low steel up close and stays level otherwise', () => {
  const s = STAGES.find(x => x.id === 'barrel-row');
  assert.equal(lookDown(s, s.start, tvFrom(s, s.start)), 0);
  assert.ok(lookDown(s, at(0, 14), tvFrom(s, s.start)) > 0.05);
});
for (const s of STAGES) {
  test(`${s.title}: every target fits on screen top to bottom`, () => {
    for (const t of s.targets) {
      const good = spots(s).filter(p => canSee(s, p, t) && offCenter(s, p, t) < 12);
      const n = good.filter(p => fits(s, p, t, tvFrom(s, p))).length;
      assert.ok(n >= 12 && n >= good.length * 0.75, `${t.id} fits from ${n} of ${good.length} spots`);
      // Low steel is why the view tilts, so it must fit from everywhere you can shoot it.
      if (isSteel(t)) assert.equal(n, good.length, `${t.id} fits from ${n} of ${good.length} spots`);
    }
  });
  test(`${s.title}: every target can be shot, on screen, from a comfortable spot`, () => {
    for (const t of s.targets) {
      const n = spots(s).filter(p => canSee(s, p, t) && offCenter(s, p, t) < 12).length;
      assert.ok(n >= 12, `${t.id} can be shot from only ${n} spots`);
    }
  });
  test(`${s.title}: hard cover and no-shoots are used, and every target is legal`, () => {
    for (const t of s.targets) assert.ok(legal(t), t.id);
    assert.ok(s.targets.some(t => t.cover) && s.targets.some(t => t.noshoots));
  });
  test(`${s.title}: you have to move`, () => {
    assert.ok(visibleFrom(s, s.start).length < s.targets.length);
    const most = Math.max(...spots(s).map(p => s.targets.filter(t => canSee(s, p, t) && offCenter(s, p, t) < 12).length));
    assert.ok(most < s.targets.length, 'one spot shows everything');
  });
  test(`${s.title}: ids are unique, the start is inside the area, and it fits a room`, () => {
    assert.equal(new Set(s.targets.map(t => t.id)).size, s.targets.length);
    assert.deepEqual(keepInside(s, s.start), s.start);
    const r = roomNeeded(s, 4);
    assert.ok(r.wide <= 6.5 && r.deep <= 5);
    assert.ok(stageRounds(s) >= 7);
  });
}
test('stage ids are unique', () => assert.equal(new Set(STAGES.map(s => s.id)).size, STAGES.length));
