// The stages. The format is described at the top of rules.js. par is a Grandmaster's
// estimate in seconds; the other classes are worked out from it.
// After any change, run: node --test

const row = (z, ...xs) => xs.map(x => [x, z]);

export const STAGES = [
  {
    id: 'step-out', title: 'Step Out', par: 5,
    about: 'One wall, two sides. A short stage to get used to moving.',
    brief: {
      start: 'Standing on the start mark at the back of the shooting area, facing downrange, wrists below belt. Handgun holstered.',
      procedure: 'On the start signal, engage T1, T2, T3 and S1 as they become visible from either side of the wall, in any order.',
    },
    area: { x0: -7, x1: 7, z0: 0, z1: 8 }, start: { x: 0, z: 0 }, focus: 28,
    walls: [{ x: 0, z: 10, w: 3.6 }],
    targets: [
      { id: 'T1', type: 'paper', x: -6.5, z: 24, cover: 'slashLeft' },
      { id: 'T2', type: 'paper', x: 6.5, z: 24 },
      { id: 'T3', type: 'paper', x: 0, z: 27, noshoots: [{ x: 20, y: 10 }] },
      { id: 'S1', type: 'steel', x: 2.6, z: 28 },
    ],
  },
  {
    id: 'barrel-row', title: 'Barrel Row', par: 7,
    about: 'Paper from the back, but the steel hides behind the barrels until you move up.',
    brief: {
      start: 'Standing on the start mark at the back of the shooting area, facing downrange, wrists below belt. Handgun holstered.',
      procedure: 'On the start signal, engage all targets from within the shooting area, in any order. S1, S2 and S3 come into view over the barrels as you move up.',
    },
    area: { x0: -8, x1: 8, z0: 0, z1: 14 }, start: { x: 0, z: 0 }, focus: 32,
    barrels: row(18.5, -6, -4, -2, 0, 2, 4, 6),
    targets: [
      { id: 'T1', type: 'paper', x: -5.3, z: 27, noshoots: [{ x: -20, y: 10 }] },
      { id: 'T2', type: 'paper', x: 5.3, z: 27, noshoots: [{ x: 20, y: 10 }] },
      { id: 'S1', type: 'steel', x: -3, z: 26 },
      { id: 'S2', type: 'steel', x: 0, z: 26 },
      { id: 'S3', type: 'steel', x: 3, z: 26 },
      { id: 'T3', type: 'paper', x: 0, z: 36, cover: 'low' },
    ],
  },
  {
    id: 'split-decision', title: 'Split Decision', par: 9,
    about: 'Every far target can be seen from only one side. Choose which side goes first.',
    brief: {
      start: 'Standing on the start mark at the back of the shooting area, facing downrange, wrists above shoulders. Handgun holstered.',
      procedure: 'On the start signal, engage all targets as they become visible from within the shooting area. You may take either side first.',
    },
    area: { x0: -9, x1: 9, z0: 0, z1: 15 }, start: { x: 0, z: 0 }, focus: 34,
    walls: [{ x: 0, z: 16.3, w: 4 }, { x: -8.5, z: 28, w: 11 }, { x: 8.5, z: 28, w: 11 }],
    barrels: row(18.5, -7, -5, -3, 3, 5, 7),
    targets: [
      { id: 'T1', type: 'paper', x: -4.6, z: 24 },
      { id: 'T2', type: 'paper', x: 4.6, z: 24, cover: 'right' },
      { id: 'T3', type: 'paper', x: -6, z: 36, noshoots: [{ x: -20, y: 10 }] },
      { id: 'T4', type: 'paper', x: 6, z: 36, cover: 'low' },
      { id: 'T5', type: 'paper', x: 0, z: 40, noshoots: [{ x: -26, y: 6 }, { x: 26, y: 6 }] },
      { id: 'S1', type: 'steel', x: -2.6, z: 26 },
      { id: 'S2', type: 'steel', x: 2.6, z: 26 },
    ],
  },
  {
    id: 'three-windows', title: 'Three Windows', par: 10,
    about: 'A long wall with three ports. Each one shows you different targets.',
    brief: {
      start: 'Standing on the start mark at the back of the shooting area, facing downrange, wrists below belt. Handgun holstered.',
      procedure: 'On the start signal, engage all targets through the three ports from within the shooting area, in any order.',
    },
    area: { x0: -10, x1: 10, z0: 0, z1: 9 }, start: { x: 0, z: 0 }, focus: 60,
    walls: [
      { x: -8, z: 11, w: 8, port: { x: -8, y: 5, w: 2.4, h: 2.2 } },
      { x: 0, z: 11, w: 8, port: { x: 0, y: 5, w: 2.4, h: 2.2 } },
      { x: 8, z: 11, w: 8, port: { x: 8, y: 5, w: 2.4, h: 2.2 } },
    ],
    targets: [
      { id: 'T1', type: 'paper', x: -9, z: 26 },
      { id: 'T2', type: 'paper', x: -6, z: 30, noshoots: [{ x: 20, y: 10 }] },
      { id: 'T3', type: 'paper', x: -1.6, z: 24, noshoots: [{ x: -20, y: 10 }] },
      { id: 'T4', type: 'paper', x: 1.6, z: 32, cover: 'low' },
      { id: 'T5', type: 'paper', x: 6, z: 28 },
      { id: 'T6', type: 'paper', x: 9, z: 24, cover: 'slashRight' },
    ],
  },
  {
    id: 'swing-shift', title: 'Swing Shift', par: 10,
    about: 'A swinger moves in and out from behind a wall. Find the spot that gives you the longest look.',
    brief: {
      start: 'Standing on the start mark at the back of the shooting area, facing downrange, wrists below belt. Handgun holstered.',
      procedure: 'On the start signal, engage all targets as they become visible from within the shooting area.',
      notes: 'W1 swings the whole time.',
    },
    area: { x0: -9, x1: 9, z0: 0, z1: 14 }, start: { x: 0, z: 0 }, focus: 34,
    walls: [{ x: -3.5, z: 16, w: 5 }, { x: 4.2, z: 26, w: 4 }],
    barrels: row(18, 2, 4, 6),
    targets: [
      { id: 'T1', type: 'paper', x: 1, z: 22 },
      { id: 'W1', type: 'swinger', x: 0.4, z: 30 },
      { id: 'T2', type: 'paper', x: -6, z: 28, cover: 'slashRight' },
      { id: 'T3', type: 'paper', x: 4.5, z: 34, cover: 'left' },
      { id: 'T4', type: 'paper', x: -2.5, z: 33, noshoots: [{ x: -20, y: 10 }] },
      { id: 'S1', type: 'steel', x: 4, z: 23 },
    ],
  },
  {
    id: 'long-haul', title: 'Long Haul', par: 16,
    about: 'The long one: about 20 rounds, several positions and at least one reload for most guns.',
    brief: {
      start: 'Standing on the start mark at the back left of the shooting area, facing downrange, wrists below belt. Handgun holstered.',
      procedure: 'On the start signal, engage all targets as they become visible from within the shooting area. T3, T4, T5, T8 and W1 are past the walls or through the port.',
      notes: 'W1 swings the whole time.',
    },
    area: { x0: -12, x1: 12, z0: 0, z1: 18 }, start: { x: -9, z: 0 }, focus: 70,
    walls: [
      { x: -7, z: 20, w: 5 }, { x: 0, z: 20, w: 9, port: { x: 0, y: 5, w: 2.4, h: 2.2 } }, { x: 7, z: 20, w: 5 },
      { x: -6.5, z: 33, w: 7 }, { x: 6.5, z: 33, w: 7 },
    ],
    barrels: row(22.5, -12, -10, 10, 12),
    targets: [
      { id: 'T1', type: 'paper', x: -10.4, z: 28 },
      { id: 'T2', type: 'paper', x: -8, z: 30, noshoots: [{ x: 20, y: 10 }] },
      { id: 'S1', type: 'popper', x: -9.4, z: 27 },
      { id: 'T3', type: 'paper', x: -1.4, z: 34 },
      { id: 'W1', type: 'swinger', x: 1.2, z: 38 },
      { id: 'T4', type: 'paper', x: 4, z: 42, cover: 'headOnly' },
      { id: 'T5', type: 'paper', x: -4, z: 42, cover: 'low' },
      { id: 'T6', type: 'paper', x: 8, z: 30, noshoots: [{ x: -20, y: 10 }] },
      { id: 'T7', type: 'paper', x: 10.4, z: 28, cover: 'slashRight' },
      { id: 'S2', type: 'popper', x: 9.4, z: 27 },
      { id: 'T8', type: 'paper', x: 0, z: 48, noshoots: [{ x: -26, y: 6 }, { x: 26, y: 6 }] },
    ],
  },
];
