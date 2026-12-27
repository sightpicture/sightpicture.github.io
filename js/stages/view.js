// Which way the view looks as you move and point your gun. The stages (ui.js) and the local
// movement test (movetest/) both use this, so what's tested is what you shoot with.
import { reach, heading, spanOf, lookDown } from './rules.js';
import { SCREEN } from './room.js';

const LOOK_MS = 250;        // how quickly the view turns and tilts
const LOOK_SPEED = 0.35;    // radians a second with R and F, and twice that with Q and E
const TURN_SPEED = 0.6;     // radians a second, the fastest the view turns by itself
const TURN_FADES = 6;       // stage feet you walk for most of your own turning to fade
const LOOK_PAST = 0.17;     // radians past the last target you can turn

export class View {
  constructor(stage) {
    this.stage = stage;
    this.down = 0; this.tilt = 0;         // looking down: where the view is now, and what R and F added
    this.ahead = null; this.turned = 0;   // looking sideways: toward the targets, and what your gun, Q and E added
    this.before = stage.start;            // where you were at the last picture
  }
  straighten() { this.tilt = this.turned = 0; }

  // Once for every picture drawn. feet: where you are on the stage. tracker: the camera, once it
  // knows your start spot, or null. look: 1 to turn right, -1 left. tip: 1 to look down, -1 up.
  // Gives {size, turn, down} for scene.draw.
  step(dt, feet, { tracker = null, look = 0, tip = 0, aspect }) {
    const { stage } = this, size = { ...SCREEN, side: tracker ? tracker.at.side : 0 };
    this.tilt = Math.max(-0.4, Math.min(0.6, this.tilt + tip * LOOK_SPEED * dt));
    const view = reach(size, aspect), ease = 1 - Math.exp(-dt * 1000 / LOOK_MS);
    // It holds until something you can shoot from here is off screen, and then turns just enough,
    // gently. Pointing your gun past the edge of the screen, or Q and E, turns it farther, but never
    // far past the last target on that side.
    const to = heading(stage, feet, view, this.ahead ?? undefined), span = spanOf(feet, stage.targets.filter(o => o.z > feet.z)) ?? { lo: to, hi: to };
    this.ahead = this.ahead == null ? to : this.ahead + Math.max(-TURN_SPEED * dt, Math.min(TURN_SPEED * dt, (to - this.ahead) * ease));
    const lo = Math.min(this.ahead, span.lo) - LOOK_PAST, hi = Math.max(this.ahead, span.hi) + LOOK_PAST;
    // What you turned to is behind you once you walk on, so walking brings the view back.
    if (tracker) this.turned *= Math.exp(-Math.hypot(feet.x - this.before.x, feet.z - this.before.z) / TURN_FADES);
    this.before = feet;
    const by = look * 2 * LOOK_SPEED + (tracker ? tracker.turning : 0);
    this.turned = Math.max(lo - this.ahead, Math.min(hi - this.ahead, this.turned + by * dt));
    const turn = this.ahead + this.turned;
    const want = Math.max(-0.15, Math.min(0.8, lookDown(stage, feet, view, turn) + this.tilt));
    this.down += (want - this.down) * ease;
    return { size, turn, down: this.down };
  }
}
