// Run with: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES } from '../js/stages/stages.js';
import { CLASSIFIERS } from '../js/stages/classifiers.js';
import { canShoot, visibleFrom, keepInside, heading, roundCount, uncovered, roomNeeded, reach, lookDown, targetY, stageRounds, roundsFor, isSteel, EYE } from '../js/stages/rules.js';
import { legal } from '../js/stages/targets.js';
import { briefFor } from '../js/stages/brief.js';

const spots = s => {
  const out = [];
  for (let x = s.area.x0; x <= s.area.x1; x += 0.25) for (let z = s.area.z0; z <= s.area.z1; z += 0.25) out.push({ x, z });
  return out;
};
// 65 inches, starting 10 feet back, and getting closer to it as you move up at 4 stage feet a foot.
const tvFrom = (s, p) => reach({ width: 4.72, distance: 10 - (p.z - s.start.z) / 4, side: (p.x - s.start.x) / 4 }, 16 / 9);
// Is the middle of the target on that TV, side to side and top to bottom?
function onScreen(s, p, t) {
  const view = tvFrom(s, p), side = Math.atan2(t.x - p.x, t.z - p.z) - heading(s, p, view);
  const ahead = Math.hypot(t.x - p.x, t.z - p.z), half = isSteel(t) ? 0.33 : 0.46, tilt = lookDown(s, p, view);
  const slope = y => Math.tan(Math.atan((y - EYE) / ahead) + tilt);
  return Math.tan(side) < view.right && Math.tan(side) > -view.left && slope(targetY(t) + half) <= view.up && slope(targetY(t) - half) >= -view.down;
}
const byNumber = n => CLASSIFIERS.filter(s => s.source.number === n);
const whole = s => s.whole ?? s;

// Rounds, scoring and targets, from the official sheets.
const SHEETS = {
  '99-11': [12, 'Virginia Count', 3, 0], '99-08': [12, 'Virginia Count', 6, 0], '99-62': [6, 'Comstock', 1, 4],
  '18-07': [8, 'Comstock', 3, 2], '24-04': [18, 'Virginia Count', 3, 0], '99-42': [12, 'Comstock', 4, 4],
  '99-10': [12, 'Comstock', 6, 0], '03-09': [16, 'Virginia Count', 4, 0], '03-03': [11, 'Comstock', 4, 3],
  '20-01': [12, 'Comstock', 5, 2], '99-57': [12, 'Comstock', 4, 4],
};
test('every classifier matches the rounds, scoring and targets on its sheet', () => {
  assert.deepEqual(new Set(CLASSIFIERS.map(s => s.source.number)), new Set(Object.keys(SHEETS)));
  for (const [n, [rounds, scoring, paper, steel]] of Object.entries(SHEETS)) {
    const list = byNumber(n), s = whole(list[0]);
    assert.deepEqual([stageRounds(s), s.scoring ?? 'Comstock', s.targets.filter(t => !isSteel(t)).length, s.targets.filter(isSteel).length], [rounds, scoring, paper, steel], n);
    assert.equal(list.reduce((sum, x) => sum + stageRounds(x), 0), rounds, `${n} strings`);
    assert.ok(briefFor(s)[0].text.includes(`${rounds} rounds, ${rounds * 5} points`), n);
  }
});
test('ids are unique across every stage', () => {
  const all = [...STAGES, ...CLASSIFIERS].map(s => s.id);
  assert.equal(new Set(all).size, all.length);
});
for (const s of CLASSIFIERS) {
  const name = s.string ? `${s.title}, string ${s.string}` : s.title, live = s.targets.filter(roundsFor);
  test(`${name}: every target is legal and can be shot, on screen, from somewhere`, () => {
    for (const t of live) {
      assert.ok(legal(t), t.id);
      const can = spots(s).filter(p => canShoot(s, p, t)), n = can.filter(p => onScreen(s, p, t)).length;
      assert.ok(n >= 6, `${t.id}: on screen from ${n} of the ${can.length} spots you can shoot it from`);
    }
  });
  test(`${name}: has a par, a brief that names real targets, a start inside the area, and fits a room`, () => {
    assert.ok(s.par >= 1.5 && s.brief.start && s.brief.procedure);
    for (const id of Object.values(s.brief).join(' ').match(/\b(PP|[TSWP])\d\b/g) || []) assert.ok(s.targets.some(t => t.id === id), id);
    assert.deepEqual(keepInside(s, s.start), s.start);
    const r = roomNeeded(s, 4);
    assert.ok(r.wide <= 6.5 && r.deep <= 5);
  });
}
test('the one-position classifiers show every target from the box, and the others make you move', () => {
  for (const s of CLASSIFIERS) {
    const live = s.targets.filter(roundsFor), n = Math.max(...spots(s).map(p => live.filter(t => canShoot(s, p, t) && onScreen(s, p, t)).length));
    if (['99-11', '99-08', '99-62', '18-07', '24-04'].includes(s.source.number)) assert.equal(n, live.length, s.title);
    // In 99-57 you could shoot everything from either box. It's the brief that makes you move.
    else if (s.source.number !== '99-57') assert.ok(n < live.length, s.title);
  }
});
test('a barricade side and a box both limit what you can shoot', () => {
  const [s] = byNumber('03-03');
  assert.deepEqual(visibleFrom(s, { x: -1.9, z: 2.5 }), ['T1', 'T2']);
  assert.deepEqual(visibleFrom(s, { x: 1.9, z: 2.5 }), ['T3', 'T4']);
  assert.ok(visibleFrom(s, { x: 1.9, z: 12.5 }).every(id => id.startsWith('PP')));
});
test('a target that isn\'t part of a string is never planned', () => {
  const s = byNumber('24-04')[1];
  assert.deepEqual(visibleFrom(s, s.start), ['T2']);
  assert.deepEqual(uncovered(s, []), ['T2']);
});
test('a mandatory reload between passes gives each pass its own mag', () => {
  const [s] = byNumber('99-11'), plan = [{ targets: ['T1', 'T2', 'T3'] }];
  assert.deepEqual(roundCount(s, plan, 10).map(r => [r.need, r.short, r.left]), [[12, false, 4]]);
  assert.equal(roundCount(s, plan, 5)[0].short, true);
});
