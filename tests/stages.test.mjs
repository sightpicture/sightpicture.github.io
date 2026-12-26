// Run with: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES } from '../js/stages/stages.js';
import {
  canSee, canShoot, visibleFrom, keepInside, facing, heading, turnTo, roundCount, uncovered, arrivals, cleanPlan, planFeet, stagePar, stageRounds, reach, lookDown, targetY, EYE, isSteel,
} from '../js/stages/rules.js';
import { SCREEN, GAIN, START_FEET, floorNeeded } from '../js/stages/room.js';
import { CARD, COVERS, inside, legal, openPoints } from '../js/stages/targets.js';
import { briefFor, START } from '../js/stages/brief.js';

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
test('a turned wall blocks along its own line', () => {
  const T1 = { id: 'T1', type: 'paper', x: 0, z: 24 };
  const s = turn => ({ ...range, barrels: [], walls: [{ x: 3, z: 12, w: 8, turn }], targets: [T1] });
  assert.equal(canSee(s(0), at(0, 0), T1), false);
  assert.equal(canSee(s(90), at(0, 0), T1), true); // runs downrange, 3 feet to the right
  assert.equal(canSee(s(90), at(6, 0), T1), false);
  // Its right end goes downrange, so its left end comes toward you.
  const end = { ...range, barrels: [], walls: [{ x: 0, z: 12, w: 8, turn: 45 }], targets: [] };
  const beside = (x, z) => canSee(end, at(x, z - 0.5), { type: 'paper', x, z: z + 0.5 });
  assert.equal(beside(2, 14), false);
  assert.equal(beside(2, 10), true);
});
test('with shooting boxes, you can only shoot from inside one, and from the right one', () => {
  const s = { ...range, walls: [], barrels: [], boxes: [{ id: 'A', x0: -8, x1: -5, z0: 0, z1: 3 }, { id: 'B', x0: 5, x1: 8, z0: 0, z1: 3 }],
    targets: [{ id: 'T1', type: 'paper', x: 0, z: 24 }, { id: 'T2', type: 'paper', x: 2, z: 24, only: 'B' }] };
  assert.deepEqual(visibleFrom(s, at(0, 1)), []);
  assert.deepEqual(visibleFrom(s, at(-6, 1)), ['T1']);
  assert.deepEqual(visibleFrom(s, at(6, 1)), ['T1', 'T2']);
  assert.equal(canShoot(s, at(-6, 1), s.targets[1]), false);
  assert.deepEqual(visibleFrom(s, at(-4.5, 1)), []);
  assert.deepEqual(visibleFrom({ ...s, lean: 0.7 }, at(-4.5, 1)), ['T1']);
});
test('you can\'t shoot a target that is beside or behind you', () => {
  const s = { ...range, walls: [], barrels: [], targets: [{ id: 'T1', type: 'paper', x: 5, z: 4 }] };
  assert.deepEqual([visibleFrom(s, at(0, 0)), visibleFrom(s, at(0, 4)), visibleFrom(s, at(0, 8))], [['T1'], [], []]);
});
test('follow turns the view toward the targets ahead of you', () => {
  assert.ok(facing({ focus: 30 }, at(5, 0)) < 0);
  assert.equal(facing({ focus: 30, follow: 1 }, at(5, 0)), 0);
  assert.ok(facing({ focus: 30, follow: 2 }, at(5, 0)) > 0);
});
test('the view turns no farther than it needs to, and picks a side when it can\'t show both', () => {
  const view = { left: 0.2, right: 0.2 }, half = Math.atan(0.2);
  assert.equal(turnTo({ lo: -0.1, hi: 0.1 }, 0, 0.5, view), 0);
  assert.ok(Math.abs(turnTo({ lo: -0.4, hi: -0.1 }, 0, 0.5, view) - (-0.4 + half)) < 1e-9);
  const wide = { lo: -0.5, hi: 0.5 };
  assert.ok(Math.abs(turnTo(wide, 0, 0, view) - (-0.5 + half)) < 1e-9);
  assert.ok(Math.abs(turnTo(wide, 0, 0.5, view)) < 1e-9);
  assert.ok(Math.abs(turnTo(wide, 0, 1, view) - (0.5 - half)) < 1e-9);
});
test('a target can ask for its own number of rounds', () => {
  assert.equal(stageRounds({ targets: [{ type: 'paper', shots: 6 }, { type: 'paper' }, { type: 'steel' }] }), 9);
});

const read = s => Object.fromEntries(briefFor(s).map(p => [p.name, p.text]));
test('a brief counts what it can and fills in what a stage leaves out', () => {
  const b = read(range);
  assert.equal(b.Scoring, 'Comstock, 7 rounds, 35 points.');
  assert.equal(b.Targets, '3 cardboard targets and 1 mini popper.');
  assert.equal(b['Scored hits'], 'Best 2 on each cardboard target. Steel must fall to score.');
  assert.equal(b['Start position'], START);
  assert.equal(b.Notes, undefined);
  assert.equal(read({ ...range, brief: { start: 'Seated.', procedure: ' ' } })['Start position'], 'Seated.');
  assert.ok(briefFor({ ...range, brief: 'junk' }).every(p => p.text));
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

test('positions close together each have to be reached', () => {
  const plan = [at(-1.9, 1), at(1.9, 1)], path = [0, 0.2, 0, -0.2].map((x, t) => ({ x, z: 1, t }));
  assert.deepEqual(arrivals(plan, path), [null, null]);
  assert.deepEqual(arrivals(plan, [{ x: 0, z: 1, t: 0 }, { x: -1, z: 1, t: 1 }, { x: 1, z: 1, t: 2 }]), [1, 2]);
});
test('a position you pass between two slow frames still counts', () => {
  assert.deepEqual(arrivals([at(0, 0), at(10, 0)], [{ x: 0, z: 0, t: 0 }, { x: 5, z: 0, t: 1 }, { x: 15, z: 0, t: 2 }]), [0, 2]);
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
    // These two stop at the A-zone's own lines, so they hide only C and D.
    if (cover === 'sides' || cover === 'bottom') assert.ok(COVERS[cover].shapes.some(c => inside(c, 11, 52)));
    else assert.ok(p.body.length < p.bodyAll, cover);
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
// Is the middle of a target on screen, side to side, once the view has turned?
const across = (s, p, t) => {
  const view = tvFrom(s, p), a = Math.tan(Math.atan2(t.x - p.x, t.z - p.z) - heading(s, p, view));
  return a > -view.left && a < view.right;
};
// Is the whole A-zone on screen, top to bottom, once the view has tilted?
const fits = (s, p, t, view) => {
  const ahead = Math.hypot(t.x - p.x, t.z - p.z), tilt = lookDown(s, p, view);
  const half = isSteel(t) ? 0.33 : 0.46;
  const slope = y => Math.tan(Math.atan((y - EYE) / ahead) + tilt);
  return slope(targetY(t) + half) <= view.up && slope(targetY(t) - half) >= -view.down;
};
// The picture every screen shows, see room.js.
const tvFrom = (s, p) => reach({ ...SCREEN, side: (p.x - s.start.x) / GAIN }, 16 / 9);

test('the view tilts down for low steel up close and stays level otherwise', () => {
  const s = STAGES.find(x => x.id === 'barrel-row');
  assert.equal(lookDown(s, s.start, tvFrom(s, s.start)), 0);
  assert.ok(lookDown(s, at(0, 14), tvFrom(s, s.start)) > 0.05);
});
for (const s of STAGES) {
  test(`${s.title}: every target fits on screen top to bottom`, () => {
    for (const t of s.targets) {
      const good = spots(s).filter(p => canSee(s, p, t) && across(s, p, t));
      const n = good.filter(p => fits(s, p, t, tvFrom(s, p))).length;
      assert.ok(n >= 12 && n >= good.length * 0.75, `${t.id} fits from ${n} of ${good.length} spots`);
      // Low steel is why the view tilts, so it must fit from everywhere you can shoot it.
      if (isSteel(t)) assert.equal(n, good.length, `${t.id} fits from ${n} of ${good.length} spots`);
    }
  });
  test(`${s.title}: every target can be shot, on screen, from a comfortable spot`, () => {
    for (const t of s.targets) {
      const n = spots(s).filter(p => canSee(s, p, t) && across(s, p, t)).length;
      assert.ok(n >= 12, `${t.id} can be shot from only ${n} spots`);
    }
  });
  test(`${s.title}: hard cover and no-shoots are used, and every target is legal`, () => {
    for (const t of s.targets) assert.ok(legal(t), t.id);
    assert.ok(s.targets.some(t => t.cover) && s.targets.some(t => t.noshoots));
  });
  test(`${s.title}: you have to move`, () => {
    assert.ok(visibleFrom(s, s.start).length < s.targets.length);
    // Right up at the screen you see a lot of the stage, so a few spots may show everything.
    const all = spots(s), easy = all.filter(p => s.targets.every(t => canSee(s, p, t) && across(s, p, t)));
    assert.ok(easy.length < all.length * 0.1, `${easy.length} of ${all.length} spots show everything`);
  });
  test(`${s.title}: ids are unique, the start is inside the area, and it fits a room`, () => {
    assert.equal(new Set(s.targets.map(t => t.id)).size, s.targets.length);
    assert.deepEqual(keepInside(s, s.start), s.start);
    const r = floorNeeded(s);
    assert.ok(r.wide <= 6.5 && r.deep <= 5 && r.nearest >= 5);
    assert.ok(stageRounds(s) >= 7);
  });
}
for (const s of STAGES) {
  test(`${s.title}: has its own brief, and every target it names is there`, () => {
    assert.ok(s.brief.start && s.brief.procedure);
    const ids = Object.values(s.brief).join(' ').match(/\b[TSW]\d\b/g) || [];
    for (const id of ids) assert.ok(s.targets.some(t => t.id === id), id);
  });
}
for (const s of STAGES) {
  test(`${s.title}: the view turns smoothly as you move`, () => {
    // On screen it also has a top speed, TURN_SPEED in ui.js.
    for (let z = s.area.z0; z <= s.area.z1; z += 1.5) {
      let was = null;
      for (let x = s.area.x0; x <= s.area.x1; x += 0.1) {
        const h = heading(s, at(x, z), tvFrom(s, at(x, z)));
        if (was != null) assert.ok(Math.abs(h - was) < 0.12, `turned ${h - was} at ${x.toFixed(1)}, ${z}`);
        was = h;
      }
    }
  });
}
test('every step forward makes targets bigger, however far off they are', () => {
  for (const away of [15, 25, 40]) {
    const size = z => 1.5 / (away - z) / (SCREEN.width / SCREEN.distance);
    assert.ok(size(GAIN) > size(0) * 1.1, `${away} ft`);
  }
});
for (const s of STAGES) {
  test(`${s.title}: swaying where you stand doesn't swing the view`, () => {
    let total = 0, n = 0;
    for (const from of [-0.3, 0, 0.3]) for (const p of spots(s)) {
      const view = tvFrom(s, p);
      let turn = from;
      for (let i = 0; i < 60; i++) turn = heading(s, p, view, turn);
      // Swaying an inch and coming back once it has settled leaves it about where it was.
      const near = keepInside(s, { x: p.x + 0.33, z: p.z }), sway = heading(s, near, tvFrom(s, near), turn), back = heading(s, p, view, sway);
      total += Math.abs(back - turn);
      n++;
    }
    assert.ok(total / n < 0.02, `${total / n}`);
  });
}
test('stage ids are unique', () => assert.equal(new Set(STAGES.map(s => s.id)).size, STAGES.length));
