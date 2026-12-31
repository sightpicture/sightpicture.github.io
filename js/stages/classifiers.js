// USPSA classifiers as stages. The format is described at the top of rules.js.
// Sizes and distances are measured from USPSA's own stage sheets, which each stage links to.
// The words are ours: don't paste in USPSA's text, drawings or logos. The app isn't USPSA's.
//
// On the sheets, gaps run from edge to edge, distances run from the front of the shooting box,
// and "5 feet" means either the shoulders or the top of the head. Here x = 0 is the center line
// and z = 0 is the back of the shooting box, so a 3-foot box adds 3 to every distance.
//
// par is the time that earns USPSA's 2025 recommended Carry Optics high hit factor with 95% of
// the points. After any change, run: node --test

import { CARD, CM } from './targets.js';

const HALF = CARD.width * CM / 2;      // half a cardboard target
const FOOT = 0.25;                     // half a full-size popper, at its base
const TOP = 5 - CARD.shoulders * CM;   // shoulder height when the top of the head is at 5 feet
const right = edge => edge + HALF;     // the middle of a target whose near edge is this far right
const left = edge => -edge - HALF;
const BOX = { id: 'A', x0: -1.5, x1: 1.5, z0: 0, z1: 3 };
const oneBox = { area: { x0: -1.5, x1: 1.5, z0: 0, z1: 3 }, boxes: [BOX], start: { x: 0, z: 1.5 } };
// A wide shooting area. Your feet stay inside it, but your eyes can lean a little past its ends.
const LEAN = 0.7;
const wideBox = (w, d) => ({ area: { x0: -w / 2 - LEAN, x1: w / 2 + LEAN, z0: 0, z1: d }, boxes: [{ id: 'A', x0: -w / 2, x1: w / 2, z0: 0, z1: d }], lean: LEAN });
// No-shoots between two targets, their edges on both lower A-zones, and how far apart that puts them.
const SHARED = { left: [{ x: 30, y: 0 }], right: [{ x: -30, y: 0 }], gap: 60 * CM };


const sheet = number => ({ number, url: `https://storage.uspsa.org/classifiers/${number.slice(0, 2)}/${number}.pdf` });
const classifier = (number, name, stage) => ({ id: `cm-${number}`, title: `${number} ${name}`, source: sheet(number), ...stage });

// A classifier shot in strings, each on its own beep, becomes one stage for each string. They
// share a brief, worked out from `whole`. A string changes whatever it lists; its targets are
// given as {id: shots}, and the rest stand there but aren't part of it.
const strings = (whole, list) => list.map(({ targets, ...change }, i) => ({
  ...whole, ...change, whole, string: i + 1, strings: list.length,
  id: `${whole.id}-${i + 1}`,
  targets: whole.targets.map(t => ({ ...t, shots: targets[t.id] ?? 0 })),
}));

export const CLASSIFIERS = [
  // ---------- one position ----------
  classifier('99-11', 'El Presidente', {
    par: 5.5, scoring: 'Virginia Count', passes: 2,
    about: 'Turn, draw, two on each, reload, two on each again.',
    brief: {
      start: 'Standing in the box with your back to the targets, toes against the back line, wrists above your shoulders. Handgun holstered.',
      procedure: 'On the start signal, turn, then draw. Put two rounds only on each of T1, T2 and T3, make a mandatory reload, then put two more only on each.',
      notes: 'Finish the turn before you draw. Skipping the reload costs a penalty for every shot after it.',
    },
    ...oneBox, focus: 33,
    targets: [
      { id: 'T1', type: 'paper', x: -(3 + 2 * HALF), z: 33, shots: 4 },
      { id: 'T2', type: 'paper', x: 0, z: 33, shots: 4 },
      { id: 'T3', type: 'paper', x: 3 + 2 * HALF, z: 33, shots: 4 },
    ],
  }),
  classifier('99-08', 'Melody Line', {
    par: 6, scoring: 'Virginia Count', passes: 2,
    about: 'Six targets, one shot each, reload, and one each again.',
    brief: {
      start: 'Standing in the box with your back to the targets, toes against the back line, wrists above your shoulders. Handgun holstered.',
      procedure: 'On the start signal, turn, then draw. Put one round only on each of T1 to T6, make a mandatory reload, then put one more only on each.',
      notes: 'Finish the turn before you draw. Skipping the reload costs a penalty for every shot after it.',
    },
    ...oneBox, focus: 33,
    targets: [
      { id: 'T1', type: 'paper', x: left(3 + 4 * HALF), z: 33 },
      { id: 'T2', type: 'paper', x: left(3 + 2 * HALF), z: 33, y: 5 - 12.5 * CM, cover: 'slopeRight' },
      { id: 'T3', type: 'paper', x: left(1), z: 33, cover: 'bottom' },
      { id: 'T4', type: 'paper', x: right(1), z: 33, cover: 'bottom' },
      { id: 'T5', type: 'paper', x: right(3 + 2 * HALF), z: 33, y: 5 - 12.5 * CM, cover: 'slopeLeft' },
      { id: 'T6', type: 'paper', x: right(3 + 4 * HALF), z: 33 },
    ],
  }),
  classifier('99-62', 'Bang and Clang', {
    par: 2.5,
    about: 'One close target and four poppers behind it. Six rounds, very fast.',
    brief: {
      start: 'Standing in the box, facing the targets, wrists above your shoulders. Handgun holstered.',
      procedure: 'On the start signal, engage T1 and PP1 to PP4 from within the box, in any order.',
    },
    ...oneBox, focus: 33,
    targets: [
      { id: 'T1', type: 'paper', x: 0, z: 24 },
      { id: 'PP1', type: 'popper', x: -(5 + 5 / 12 + FOOT), z: 36 },
      { id: 'PP2', type: 'popper', x: -(6 + 10 / 12 + FOOT), z: 39 },
      { id: 'PP3', type: 'popper', x: 5 + 5 / 12 + FOOT, z: 36 },
      { id: 'PP4', type: 'popper', x: 6 + 10 / 12 + FOOT, z: 39 },
    ],
  }),
  classifier('18-07', 'Someone Is Always Willing To Pay', {
    par: 4.5,
    about: 'Paper or steel first, then a reload, then the other.',
    brief: {
      start: 'Standing in the box, facing downrange, wrists below belt. Handgun holstered.',
      procedure: 'On the start signal, engage either T1, T2 and T3, or P1 and P2. Make a mandatory reload, then engage the rest. Stay in the box throughout.',
    },
    ...oneBox, focus: 33,
    targets: [
      { id: 'T1', type: 'paper', x: left(5 + 2 * HALF), z: 39, y: TOP, noshoots: [{ x: 0, y: 35 }] },
      { id: 'T2', type: 'paper', x: left(3), z: 39, y: TOP },
      { id: 'T3', type: 'paper', x: right(3), z: 24, y: TOP },
      { id: 'P1', type: 'steel', x: -1, z: 33 },
      { id: 'P2', type: 'steel', x: 1, z: 33 },
    ],
  }),
  ...strings(classifier('24-04', 'The Thrill of the Bill Drill', {
    scoring: 'Virginia Count',
    about: 'Three strings of six rounds: straight through, with a reload, then finishing strong hand only.',
    brief: {
      start: 'Standing in the box, facing downrange, wrists above your shoulders. Handgun holstered.',
      procedure: 'Each string has its own start signal. String 1: six rounds only on T1. String 2: three rounds only on T2, a mandatory reload, then three more only on T2. String 3: three rounds only on T3, a mandatory reload, then three more only on T3 with your strong hand only.',
    },
    ...oneBox, focus: 24,
    targets: [
      { id: 'T1', type: 'paper', x: -(2 + 2 * HALF), z: 24, y: TOP, shots: 6 },
      { id: 'T2', type: 'paper', x: 0, z: 24, y: TOP, shots: 6 },
      { id: 'T3', type: 'paper', x: 2 + 2 * HALF, z: 24, y: TOP, shots: 6 },
    ],
  }), [
    { par: 2, targets: { T1: 6 }, about: 'Six rounds on T1.' },
    { par: 3.5, targets: { T2: 6 }, passes: 2, about: 'Three rounds on T2, reload, three more.' },
    { par: 3.5, targets: { T3: 6 }, passes: 2, about: 'Three rounds on T3, reload, three more strong hand only.' },
  ]),
  classifier('99-42', 'Fast\'n Furious', {
    par: 6,
    about: 'Lean out of both sides of a barricade, with a reload in between.',
    brief: {
      start: 'Standing in the box, facing the barricade, arms relaxed at your sides. Handgun holstered.',
      procedure: 'On the start signal, engage PP1, PP2, T1 and T2 only from the left side of the barricade, and PP3, PP4, T3 and T4 only from the right side. Start on either side. Make a mandatory reload when you change sides.',
      notes: 'Keep your feet in the box and lean out to see. Skipping the reload costs a penalty for every shot after it.',
    },
    area: { x0: -2, x1: 2, z0: 0, z1: 2.5 }, boxes: [{ id: 'A', x0: -1, x1: 1, z0: 0, z1: 3 }], lean: 1,
    start: { x: 0, z: 1.5 }, focus: 38, follow: 1,
    walls: [{ x: 0, z: 3.15, w: 2, h: 6 }],
    targets: [
      { id: 'T1', type: 'paper', x: left(6), z: 43, side: 'left' },
      { id: 'T2', type: 'paper', x: left(2), z: 43, side: 'left' },
      { id: 'T3', type: 'paper', x: right(2), z: 43, side: 'right' },
      { id: 'T4', type: 'paper', x: right(6), z: 43, side: 'right' },
      { id: 'PP1', type: 'popper', x: -8 - FOOT, z: 38, side: 'left' },
      { id: 'PP2', type: 'popper', x: -4 - FOOT, z: 38, side: 'left' },
      { id: 'PP3', type: 'popper', x: 4 + FOOT, z: 38, side: 'right' },
      { id: 'PP4', type: 'popper', x: 8 + FOOT, z: 38, side: 'right' },
    ],
  }),

  // ---------- with movement ----------
  classifier('99-10', 'Times Two', {
    par: 6,
    about: 'Two boxes 16 feet apart, three targets from each.',
    brief: {
      start: 'Standing in box A on the left, facing downrange, arms relaxed at your sides. Handgun holstered.',
      procedure: 'On the start signal, engage T1, T2 and T3 only from box A. Move to box B and engage T4, T5 and T6 only from there.',
      notes: 'At a match you may start in either box. Here you start in box A.',
    },
    area: { x0: -11, x1: 11, z0: 0, z1: 3 },
    boxes: [{ id: 'A', x0: -11, x1: -8, z0: 0, z1: 3 }, { id: 'B', x0: 8, x1: 11, z0: 0, z1: 3 }],
    start: { x: -9.5, z: 1.5 }, focus: 36, follow: 0.7,
    targets: [
      { id: 'T1', type: 'paper', x: left(11), z: 33, only: 'A' },
      { id: 'T2', type: 'paper', x: left(7), z: 36, only: 'A' },
      { id: 'T3', type: 'paper', x: left(3), z: 39, only: 'A' },
      { id: 'T4', type: 'paper', x: right(3), z: 39, only: 'B' },
      { id: 'T5', type: 'paper', x: right(7), z: 36, only: 'B' },
      { id: 'T6', type: 'paper', x: right(11), z: 33, only: 'B' },
    ],
  }),
  ...strings(classifier('03-09', 'On the Move', {
    scoring: 'Virginia Count',
    about: 'Two walls hide a target on each side. Shoot it once from each end.',
    brief: {
      start: 'String 1: standing at one end of the shooting area, heels at the back, facing downrange, hands relaxed at your sides. String 2: the same, from the other end. Handgun holstered.',
      procedure: 'Each string has its own start signal. On each one, engage T1 to T4 with two rounds only each as they become visible from within the shooting area.',
      notes: 'At a match you choose which end goes first. Here string 1 starts on the left.',
    },
    ...wideBox(8, 4), focus: 30, follow: 0.5,
    walls: [{ x: -3.75, z: 20, w: 8, h: 8, turn: 90 }, { x: 3.75, z: 20, w: 8, h: 8, turn: 90 }],
    targets: [
      { id: 'T1', type: 'paper', x: left(4.75), z: 24, shots: 4 },
      { id: 'T2', type: 'paper', x: -SHARED.gap / 2, z: 34, shots: 4, noshoots: SHARED.left },
      { id: 'T3', type: 'paper', x: SHARED.gap / 2, z: 34, shots: 4, noshoots: SHARED.right },
      { id: 'T4', type: 'paper', x: right(4.75), z: 24, shots: 4 },
    ],
  }), [
    { par: 3.5, start: { x: -3, z: 0.5 }, targets: { T1: 2, T2: 2, T3: 2, T4: 2 }, about: 'Start on the left and move right.' },
    { par: 3.5, start: { x: 3, z: 0.5 }, targets: { T1: 2, T2: 2, T3: 2, T4: 2 }, about: 'Start on the right and move left.' },
  ]),
  classifier('03-03', 'Take \'em Down', {
    par: 6.5,
    about: 'Both sides of one barricade, then run up to the next for three poppers.',
    brief: {
      start: 'Standing in box A, the back one, facing the barricade, hands at your sides. Handgun holstered.',
      procedure: 'On the start signal, from box A, engage T1 and T2 only from the left side of the barricade, and T3 and T4 only from the right side. Move up to box B and engage PP1, PP2 and PP3 only from there, from either side of its barricade.',
      notes: 'Keep your feet in the box and lean out to see.',
    },
    area: { x0: -3, x1: 3, z0: 0, z1: 12.5 }, lean: 1,
    boxes: [{ id: 'A', x0: -1, x1: 1, z0: 0, z1: 3 }, { id: 'B', x0: -1, x1: 1, z0: 10, z1: 13 }],
    start: { x: 0, z: 1.5 }, focus: 30, follow: 1.3,
    walls: [{ x: 0, z: 3.15, w: 2, h: 6 }, { x: 0, z: 13.15, w: 2, h: 6 }],
    targets: [
      { id: 'T1', type: 'paper', x: left(5) - SHARED.gap, z: 28, only: 'A', side: 'left', noshoots: SHARED.left },
      { id: 'T2', type: 'paper', x: left(5), z: 28, only: 'A', side: 'left', noshoots: SHARED.right },
      { id: 'T3', type: 'paper', x: right(5), z: 28, only: 'A', side: 'right', noshoots: SHARED.left },
      { id: 'T4', type: 'paper', x: right(5) + SHARED.gap, z: 28, only: 'A', side: 'right', noshoots: SHARED.right },
      { id: 'PP1', type: 'popper', x: -1.5 - FOOT, z: 48, only: 'B' },
      { id: 'PP2', type: 'popper', x: 0, z: 48, only: 'B' },
      { id: 'PP3', type: 'popper', x: 1.5 + FOOT, z: 48, only: 'B' },
    ],
  }),
  classifier('20-01', 'Wish You Were Here', {
    par: 7,
    about: 'Three targets through the gap in the middle, and a target and a popper around each end.',
    brief: {
      start: 'Standing on the marks at the middle of the back line, facing downrange, wrists below belt. Handgun holstered.',
      procedure: 'On the start signal, engage the targets as they become visible from within the shooting area.',
    },
    ...wideBox(20, 4), start: { x: 0, z: 0.5 }, focus: 26, follow: 1,
    walls: [
      { x: -6, z: 8, w: 8 }, { x: 6, z: 8, w: 8 },
      { x: -2, z: 12, w: 8, turn: 90 }, { x: 2, z: 12, w: 8, turn: 90 },
    ],
    targets: [
      { id: 'T1', type: 'paper', x: left(11 + 3 * HALF), z: 24, y: TOP },
      { id: 'T2', type: 'paper', x: left(1 + HALF), z: 24, y: TOP },
      { id: 'T3', type: 'paper', x: 0, z: 24, y: TOP, noshoots: [{ x: 0, y: 32.7, flip: true }] },
      { id: 'T4', type: 'paper', x: right(1 + HALF), z: 24, y: TOP },
      { id: 'T5', type: 'paper', x: right(11 + 3 * HALF), z: 24, y: TOP },
      { id: 'PP1', type: 'popper', x: -11 - FOOT, z: 34 },
      { id: 'PP2', type: 'popper', x: 11 + FOOT, z: 34 },
    ],
  }),
  classifier('99-57', 'Bookout\'s Boogie', {
    par: 7.5,
    about: 'Paper or steel from the back box, then run forward 12 feet for the rest.',
    brief: {
      start: 'Standing in box A, the back one, facing the targets, hands relaxed at your sides. Handgun holstered.',
      procedure: 'On the start signal, from box A, engage only the cardboard, T1 to T4, or only the poppers, PP1 to PP4. Move up to box B and engage the rest only from there.',
      notes: 'Choose before the beep: long shots at the cardboard or at the steel. You can\'t go back to a target you engaged from the other box.',
    },
    area: { x0: -1.5, x1: 1.5, z0: 0, z1: 15 },
    boxes: [{ id: 'A', x0: -1.5, x1: 1.5, z0: 0, z1: 3 }, { id: 'B', x0: -1.5, x1: 1.5, z0: 12, z1: 15 }],
    start: { x: 0, z: 1.5 }, focus: 51, follow: 1,
    targets: [
      { id: 'T1', type: 'paper', x: left(10), z: 51, cover: 'steepLeft' },
      { id: 'T2', type: 'paper', x: -8 + HALF, z: 51, cover: 'sides' },
      { id: 'T3', type: 'paper', x: 8 - HALF, z: 51, cover: 'low' },
      { id: 'T4', type: 'paper', x: right(10), z: 51, cover: 'steepRight' },
      { id: 'PP1', type: 'popper', x: 0, z: 51 },
      { id: 'PP2', type: 'popper', x: -4, z: 60 },
      { id: 'PP3', type: 'popper', x: 0, z: 60 },
      { id: 'PP4', type: 'popper', x: 4, z: 60 },
    ],
  }),
];
