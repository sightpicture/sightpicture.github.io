// Prints a saved log: node movetest/report.mjs "2026-12-27 08-11-49 data.json"
// Works the results out again from the raw readings, so it shows what the checks say now.
import fs from 'node:fs';
import { DEGREE, changes, results, tune } from './course.js';
const j = JSON.parse(fs.readFileSync(process.argv[2])), rows = j.rows.filter(r => r.length > 2), deg = n => (n == null ? '-' : Math.round(n / DEGREE));
const middle = l => [...l].sort((a, b) => a - b)[l.length >> 1];
console.log(`${j.at} version ${j.tool}, ${j.distance} ft, camera ${j.picture.join('x')} ${j.camera?.frameRate ?? '?'} fps, light ${j.light}, window ${j.window}`);
console.log(`tracking ${middle(rows.map(r => r[1]))} ms a picture, tuning ${JSON.stringify(j.tuning)}`);
if (!j.marks?.length) process.exit();
const knees = [25, 26].map(i => j.pointIds?.indexOf(i)), legs = new Map((j.points ?? []).filter(p => p.length > 1 && knees[0] >= 0).map(p => [p[0], Math.min(...knees.map(k => p[4 + 7 * k])) / 1000]));
const run = {
  distance: j.distance, aspect: j.aspect, tuning: j.marks[0].tuning, marks: j.marks,
  looks: rows.map(r => ({ t: r[0] / 1000, took: r[1] / 1000, seen: !!r[3], side: r[3]?.[0] ?? 0, forward: r[3]?.[1] ?? 0, gun: r[3] && r[8] > 0.6 && r[9] != null ? r[9] - j.home.gun : null, hands: !!r[2] && Math.min(r[2][14], r[2][17]) >= 0.5, up: r[8] > 0.6, legs: legs.get(r[0]) ?? null })),
  frames: j.view.map(([t, side, forward, turn, rate]) => ({ t, side, forward, turn, rate })),
};
for (const r of results(run)) console.log(`${r.ok ? 'ok  ' : r.unclear ? 'n/a ' : 'FAIL'} ${r.name}: ${r.you} | ${r.view}${r.why.map(w => `\n       ${w}`).join('')}`);
console.log('\nmove cue: gun low/middle/high, side, forward, pictures a second');
for (const m of j.marks) {
  const l = run.looks.filter(o => o.t >= m.start && o.t < m.end), g = l.map(o => o.gun).filter(n => n != null), end = l.filter(o => o.seen && o.t > m.end - 0.9);
  console.log(`  ${m.move} ${m.cue}: ${g.length ? [Math.min(...g), middle(g), Math.max(...g)].map(deg).join('/') : '-'}, ${end.length ? `${middle(end.map(o => o.side)).toFixed(1)}, ${middle(end.map(o => o.forward)).toFixed(1)}` : '-'}, ${(l.length / (m.end - m.start)).toFixed(0)}`);
}
const t = tune(run);
console.log('\nsuggests', changes(run.tuning, t.tuning), JSON.stringify(t.tuning));
