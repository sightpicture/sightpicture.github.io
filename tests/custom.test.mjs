// Run with: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES } from '../js/stages/stages.js';
import { blankStage, cleanStage, cleanStages, copyStage, estimatePar, finish, fitPort, nextId, refitPlan, spots, isMine, LIMITS } from '../js/stages/custom.js';
import { canShoot, visibleFrom, keepInside } from '../js/stages/rules.js';
import { tooClose } from '../js/stages/room.js';
import { briefFor } from '../js/stages/brief.js';

const paper = (id, x, z, more) => ({ id, type: 'paper', x, z, ...more });
const built = more => cleanStage({ ...blankStage(), title: 'Test', ...more });

test('a copy of every built-in stage keeps its layout and has no new warnings', () => {
  for (const s of STAGES) {
    const c = copyStage(s);
    assert.ok(isMine(c.id) && c.id !== s.id);
    assert.equal(c.title, `${s.title} (mine)`);
    for (const k of ['area', 'start', 'targets', 'brief']) assert.deepEqual(c[k], s[k], `${s.id} ${k}`);
    assert.deepEqual([c.walls, c.barrels, c.boxes, c.noshoots], [s.walls || [], s.barrels || [], s.boxes || [], s.noshoots || []]);
    assert.deepEqual(finish(c).warnings, tooClose(s) ? [`The shooting area is deep. ${tooClose(s)}`] : [], s.id);
  }
});
test('reading a saved stage twice changes nothing', () => {
  for (const s of STAGES) { const c = copyStage(s); assert.deepEqual(cleanStage(JSON.parse(JSON.stringify(c))), c); }
});
test('the par estimate is close to the built-in ones', () => {
  for (const s of STAGES) assert.ok(Math.abs(estimatePar(s) - s.par) <= 2, `${s.id}: ${estimatePar(s)} for ${s.par}`);
});

test('damaged stages are dropped or patched up', () => {
  assert.deepEqual(cleanStages('junk'), []);
  assert.deepEqual(cleanStages([null, 3, { id: '../x' }, { id: 'mine-a' }]), [], 'no id or no targets');
  const s = cleanStage({
    id: 'mine-a', title: 7, area: { x0: 5, x1: -5 }, start: { x: 999 }, walls: [{ w: 'wide', port: { w: 50, x: 90 } }, null], barrels: [[1], [2, 900], 'x'],
    boxes: [{ id: '<b>', x0: -90, x1: 90 }], brief: 'hello', scoring: 'x', focus: NaN, par: -4,
    targets: [{ id: '<img>', type: 'toString', x: 1e9, z: 20, cover: 'constructor', only: 'Z' }, paper('T1', 0, 20), { id: 'S1', type: 'steel', cover: 'low', x: 0, z: 9 }],
  });
  assert.equal(s.title, '');
  assert.deepEqual(s.barrels, [[2, LIMITS.z[1]]]);
  assert.deepEqual(s.targets.map(t => t.id), ['T1', 'T2', 'S1']);
  assert.deepEqual(s.targets[0], paper('T1', LIMITS.x[1], 20));
  assert.equal(s.targets[2].cover, undefined);
  assert.deepEqual(keepInside(s, s.start), s.start);
  assert.equal(s.boxes[0].id, 'A');
  assert.ok(s.boxes[0].x0 >= s.area.x0 && s.boxes[0].x1 <= s.area.x1);
  assert.equal(s.brief, undefined);
  const w = s.walls[0], p = w.port;
  assert.ok(p.x - p.w / 2 >= w.x - w.w / 2 && p.x + p.w / 2 <= w.x + w.w / 2);
});
test('a port stays inside its wall when the wall gets shorter', () => {
  const w = { x: 4, z: 12, w: 3 };
  fitPort(w, { x: 20, y: 9, w: 6, h: 2 });
  assert.deepEqual(w.port, { x: 4, y: 5.75, w: 2.5, h: 2 });
});
test('new ids fill the first gap', () => {
  const s = built({ targets: [paper('T1', 0, 20), paper('T3', 3, 20)] });
  assert.equal(nextId(s, 'paper'), 'T2');
  assert.equal(nextId(s, 'popper'), 'S1');
});

test('each problem in a layout gets its own warning', () => {
  const warn = more => finish(built(more)).warnings.join('\n');
  assert.equal(warn({ targets: [paper('T1', 0, 24)] }), '');
  assert.match(warn({ targets: [paper('T1', 0, 24, { noshoots: [{ x: 0, y: 0 }] })] }), /^T1 has too little A-zone/);
  assert.match(warn({ targets: [paper('T1', 0, 24), paper('T2', 3, 24)], walls: [{ x: 0, z: 20, w: 40 }] }), /^T1 and T2 can't be shot from anywhere/);
  assert.equal(warn({ targets: [paper('T1', 0, 24), paper('T2', 22, 5)] }), '', 'the view turns to it');
  // Only visible from the right of the area, where the view turns to the target on the right.
  assert.match(warn({ targets: [paper('T1', 14, 18), paper('T2', -14, 18)], walls: [{ x: -8, z: 10, w: 8 }] }), /^T2 is too far to the side/);
  assert.match(warn({ targets: [paper('T1', 0, 24)], barrels: [[0, 5]] }), /inside the shooting area/);
  assert.match(warn({ targets: [paper('T1', 0, 24)], walls: [{ x: 9, z: 5, w: 6 }] }), /inside the shooting area/);
  assert.equal(warn({ targets: [paper('T1', 0, 24)], walls: [{ x: 9, z: 5, w: 6, turn: 90 }] }), '');
  assert.match(warn({ targets: [paper('T1', 0, 50)], area: { x0: -5, x1: 5, z0: 0, z1: 38 } }), /area is deep/);
});
test('with boxes, you can only shoot from inside them', () => {
  const s = built({ boxes: [{ id: 'A', x0: -6, x1: -3, z0: 0, z1: 3 }, { id: 'B', x0: 3, x1: 6, z0: 0, z1: 3 }], targets: [paper('T1', 0, 24, { only: 'B' })] });
  assert.ok(spots(s).every(p => p.x <= -3 || p.x >= 3));
  assert.equal(canShoot(s, { x: -4, z: 1 }, s.targets[0]), false);
  assert.deepEqual(finish(s).warnings, []);
});
test('a big stage is checked quickly', () => {
  const targets = Array.from({ length: 30 }, (_, i) => paper(`T${i + 1}`, i % 10 * 4 - 18, 24 + i));
  const walls = Array.from({ length: 12 }, (_, i) => ({ x: i * 3 - 16, z: 20, w: 2, port: { x: i * 3 - 16, y: 5, w: 1, h: 1 } }));
  const t = performance.now();
  finish(built({ targets, walls, area: { x0: -20, x1: 20, z0: 0, z1: 18 } }));
  assert.ok(performance.now() - t < 2000, `${performance.now() - t} ms`);
});
test('a saved plan lets go of targets the new layout hides', () => {
  const s = built({ targets: [paper('T1', 0, 24), paper('T2', 6, 24)] }), plan = [{ x: 0, z: 0, targets: ['T1', 'T2'] }];
  assert.deepEqual(refitPlan(s, plan)[0].targets, ['T1', 'T2']);
  const next = { ...s, walls: [{ x: 0, z: 12, w: 3 }] };
  assert.deepEqual(visibleFrom(next, plan[0]), ['T2']);
  assert.deepEqual(refitPlan(next, plan)[0].targets, ['T2']);
});
test('a typed brief shows up, and an empty one falls back to the usual words', () => {
  const s = built({ targets: [paper('T1', 0, 24)], scoring: 'Virginia Count', brief: { start: 'Seated.', procedure: '  ' } });
  const said = Object.fromEntries(briefFor(s).map(p => [p.name, p.text]));
  assert.equal(said['Start position'], 'Seated.');
  assert.match(said.Procedure, /^On the start signal/);
  assert.match(said.Scoring, /^Virginia Count, 2 rounds/);
});
test('stages that bring you too close to the screen say so', () => {
  const area = z1 => built({ targets: [paper('T1', 0, 40)], area: { x0: -5, x1: 5, z0: 0, z1 } });
  assert.equal(tooClose(area(24)), '');
  assert.match(tooClose(area(32)), /2 ft from the screen/);
  // The same stage can fit from 10 feet and not from 6.
  assert.equal(tooClose(area(16), 10), '');
  assert.match(tooClose(area(16), 6), /2 ft from the screen/);
  assert.match(finish(area(16), 6).warnings.join(), /area is deep/);
});
