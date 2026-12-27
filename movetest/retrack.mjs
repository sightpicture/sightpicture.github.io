// Runs a saved log's body points through the tracking code as it is now, and compares what it reads
// with what it read then: node movetest/retrack.mjs log.json [move ...]
import fs from 'node:fs';
import { readBody, homeAt, locate, makeHome, gunUp, Upright } from '../js/stages/track.js';
const j = JSON.parse(fs.readFileSync(process.argv[2])), only = process.argv.slice(3), aspect = j.picture[0] / j.picture[1];
const middle = l => { const s = l.filter(Number.isFinite).sort((a, b) => a - b); return s[s.length >> 1]; };
const pictures = j.points.filter(p => p.length > 1).map(p => {
  const at = Array(33).fill(null).map(() => ({ x: 0, y: 0, visibility: 0 })), world = Array(33).fill(null).map(() => ({ x: 0, y: 0, z: 0 }));
  j.pointIds.forEach((id, k) => {
    const [x, y, z, visibility, wx, wy, wz] = p.slice(1 + 7 * k, 8 + 7 * k).map(n => n / 1000);
    at[id] = { x, y, z, visibility }; world[id] = { x: wx, y: wy, z: wz };
  });
  const body = readBody(at, aspect, world);
  return body && { t: p[0] / 1000, ...body, hands: gunUp(at) ?? 1 };
}).filter(Boolean);
// The start spot again: hands down and gun up, from the seconds before the first move.
const still = pictures.filter(p => p.t >= j.marks[0].start && p.t < j.marks[0].end), pose = l => Object.fromEntries(['u', 'near', 'head', 'hip', 'hands'].map(k => [k, middle(l.map(p => p[k]))]));
const set = j.rows.find(r => r[1] === 'start spot set')?.[0] / 1000, low = pictures.filter(p => p.t > set - 8 && p.t < set && p.hands < 0.2);
const up = pose(still), home = low.length > 10 ? makeHome(pose(low), up) : { ...up, low: null }, upright = new Upright();
const now = pictures.map(p => { const o = locate(homeAt(home, p.hands), p, j.distance, aspect); return { t: p.t, side: o.side, lean: o.lean, forward: upright.read(o, p.t) }; });
const then = j.rows.filter(r => r.length > 2 && r[3]).map(r => ({ t: r[0] / 1000, side: r[3][0], forward: r[3][1] }));
console.log('at the end of each cue, feet: side then > now, forward then > now');
for (const m of j.marks) {
  if (only.length && !only.includes(m.move)) continue;
  const at = l => { const e = l.filter(o => o.t > m.end - 0.9 && o.t < m.end); return k => middle(e.map(o => o[k]))?.toFixed(2) ?? '-'; }, a = at(then), b = at(now);
  console.log(`${m.move} ${m.cue}`.padEnd(18), a('side').padStart(6), '>', b('side').padStart(6), ' | ', a('forward').padStart(6), '>', b('forward').padStart(6), ' | lean', b('lean'));
}
