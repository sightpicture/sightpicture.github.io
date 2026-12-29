// Follows you with the camera. Nothing is recorded or sent anywhere: each picture is
// looked at on this computer and thrown away.
//
// Distance comes from matching the tracker's 3D guess at your head, shoulders and hips to where
// they are in the picture. The length of your torso alone won't do: raising a gun hides part of
// it, which read as a step of a foot or two.

const DIR = new URL('../../vendor/tracking/', import.meta.url).href;
const VIEW = 68 * Math.PI / 180; // a typical laptop camera's width of view
const LOST_MS = 1200;
const LOG_ROWS = 20000; // about 10 minutes

let detector = null; // kept between stages, since it takes a few seconds to load

async function loadDetector() {
  if (detector) return detector;
  const { PoseLandmarker } = await import(DIR + 'vision_bundle.mjs');
  const files = { wasmLoaderPath: DIR + 'vision_wasm_internal.js', wasmBinaryPath: DIR + 'vision_wasm_internal.wasm' };
  const make = delegate => PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: DIR + 'pose_landmarker_lite.task', delegate }, runningMode: 'VIDEO', numPoses: 1,
  });
  try { detector = await make('GPU'); } catch { detector = await make('CPU'); }
  return detector;
}

// Your shoulders and hips from one picture, or null when they aren't all really in it. The
// tracker guesses at parts past the edge, and those guesses made the view jump.
export function readBody(p, aspect, world) {
  const edge = 0.01;
  if (!p || ![11, 12, 23, 24].every(i => p[i].visibility > 0.6 && p[i].x > edge && p[i].x < 1 - edge && p[i].y > edge && p[i].y < 1 - edge)) return null;
  const mid = (i, j) => ({ x: (p[i].x + p[j].x) / 2 * aspect, y: (p[i].y + p[j].y) / 2 });
  const s = mid(11, 12), h = mid(23, 24), l = Math.hypot(s.x - h.x, s.y - h.y);
  const away = l > 0.03 ? howFar(p, world, aspect) : 0;
  if (!(away > 0)) return null;
  // Your head, when both ears are in the picture. Its middle stays put when you only look around.
  const head = [7, 8].every(i => p[i].visibility > 0.5 && p[i].x > edge && p[i].x < 1 - edge && p[i].y > edge) ? mid(7, 8).x : s.x;
  return { u: s.x - aspect / 2, near: 1 / away, head: head - aspect / 2, hip: h.x - aspect / 2 };
}

// How far away you are, as a multiple of the 3D guess's own size: the spot along the camera's
// line where those points land closest to the ones in the picture (least squares).
const HEAD = [0, 7, 8], TORSO = [11, 12, 23, 24];
export function howFar(p, world, aspect) {
  const focal = aspect / 2 / Math.tan(VIEW / 2), inside = i => p[i].x > 0 && p[i].x < 1 && p[i].y > 0 && p[i].y < 1;
  const points = (HEAD.every(inside) ? [...HEAD, ...TORSO] : TORSO).map(i => ({
    u: (p[i].x - 0.5) * aspect / focal, v: (p[i].y - 0.5) / focal, ...{ x: world[i].x, y: world[i].y, z: world[i].z },
  }));
  // Each point gives across + x = u * (away + z), and the same down with y and v.
  const mean = f => points.reduce((n, q) => n + f(q), 0) / points.length;
  const u = mean(q => q.u), v = mean(q => q.v), a = mean(q => q.u * q.z - q.x), b = mean(q => q.v * q.z - q.y);
  let top = 0, bottom = 0;
  for (const q of points) {
    top -= (q.u - u) * (q.u * q.z - q.x - a) + (q.v - v) * (q.v * q.z - q.y - b);
    bottom += (q.u - u) ** 2 + (q.v - v) ** 2;
  }
  return top / bottom;
}

// How far your shoulders are turned to your right of facing the camera, in radians. world is
// the tracker's 3D guess at your body: x to the picture's right, z away from the camera.
export const shoulderTurn = world => Math.atan2(world[12].z - world[11].z, world[11].x - world[12].x);
const FACING = 75 * Math.PI / 180; // turned farther than this, you aren't looking at the screen

// Which way your gun points, in radians to your right of straight at the camera's wall, from how far
// your hands are to one side of your shoulders. Shoulders alone read a turn too weakly: a real turn
// to the right read as 8 degrees, less than a lean. Null when your hands can't be seen.
const REACH = 0.52;        // from between your shoulders to your hands with the gun up, in meters
export const GUN_UP = 0.6; // hands this high (see gunUp) are pointing it
export function gunAngle(p, away, aspect) {
  if (Math.min(p[15].visibility, p[16].visibility) < 0.5) return null;
  const focal = aspect / 2 / Math.tan(VIEW / 2), across = (i, j) => ((p[i].x + p[j].x) / 2 - 0.5) * aspect / focal;
  const shoulders = across(11, 12) * away, hands = across(15, 16);
  // Your hands are nearer the camera than your shoulders, by more the straighter you point.
  let angle = 0;
  for (let i = 0; i < 5; i++) angle = Math.asin(Math.max(-0.97, Math.min(0.97, (shoulders - hands * (away - REACH * Math.cos(angle))) / REACH)));
  return angle;
}

// Whether your gun is up: 0 with your hands at your hips, 1 with them near shoulder height.
export function gunUp(p) {
  const y = (i, j) => (p[i].y + p[j].y) / 2, tall = y(23, 24) - y(11, 12);
  if (tall < 0.03 || Math.min(p[15].visibility, p[16].visibility) < 0.3) return null;
  return Math.max(0, Math.min(1, ((y(23, 24) - y(15, 16)) / tall - 0.3) / 0.4));
}

// Your start spot holds two readings of you standing on it: with your gun up, which is how you're
// seen most of the time, and with your hands down (low). Raising a gun changes your shape enough to
// read as a step of half a foot, so you're compared with the reading that matches your hands. gun is
// which way it pointed at the middle of the screen. {u, near, hands, gun, low: {u, near, hands} or null}
export function homeAt(home, hands) {
  const low = home.low;
  if (!low) return home;
  const up = Math.max(0, Math.min(1, (hands - low.hands) / (home.hands - low.hands))), mix = k => low[k] + (home[k] - low[k]) * up;
  return { u: mix('u'), near: mix('near'), ...(Number.isFinite(home.head) && Number.isFinite(low.head) ? { head: mix('head'), hip: mix('hip') } : {}) };
}
// The same start spot after the camera, or the spot, has moved a little: now is you standing on it.
export function moveHome(home, now) {
  const was = homeAt(home, now.hands), near = now.near / was.near, u = now.u - was.u;
  const moved = p => ({ ...p, u: p.u + u, near: p.near * near, ...(Number.isFinite(p.head) ? { head: p.head + u, hip: p.hip + u } : {}) });
  return { ...moved(home), low: home.low && moved(home.low) };
}
// One start spot from the two readings. low is dropped when your hands didn't move between them,
// or when you did.
export function makeHome(low, up) {
  const same = Math.abs(up.near / low.near - 1) < 0.15 && Math.abs(up.u - low.u) < 0.08;
  return { ...up, low: same && up.hands - low.hands > HANDS_MOVED ? low : null };
}
export const HANDS_MOVED = 0.5;

// Where you are, in real feet from your start spot, from two body readings.
// u: how far right of the picture's middle, as a share of its height. near: 1 over how far away.
export function locate(home, now, distance, aspect) {
  const away = distance * home.near / now.near;
  const focal = aspect / 2 / Math.tan(VIEW / 2);
  // The camera faces you, so your right is the picture's left.
  const across = k => -(now[k] * away - home[k] * distance) / focal;
  // What you see past a wall depends on where your head is, and leaning moves it about a third farther
  // than your shoulders. Stepping moves both the same. Spots saved before this have shoulders only.
  if (![home.head, home.hip, now.head, now.hip].every(Number.isFinite)) return { side: across('u'), forward: distance - away, lean: 0 };
  const side = across('head');
  return { side, forward: distance - away, lean: side - across('hip') };
}

// Leaning tilts your body, which reads as half a foot farther away and pulled the view back from the
// wall you're leaning around. So while you lean, your distance stays what it was before.
const LEAN = [0.3, 0.6]; // feet your head is to one side of your hips: where this begins, and is complete
export class Upright {
  constructor() { this.reset(); }
  reset() { this.forward = null; this.last = -Infinity; }
  // Gives the forward to use for one reading from locate().
  read({ forward, lean }, time) {
    const much = Math.max(0, Math.min(1, (Math.abs(lean) - LEAN[0]) / (LEAN[1] - LEAN[0])));
    if (this.forward == null || time - this.last > LOST_MS / 1000) this.forward = forward;
    else if (!much) this.forward += (forward - this.forward) * (1 - Math.exp(-Math.min(0.2, time - this.last) / 0.15));
    this.last = time;
    return forward + (this.forward - forward) * much;
  }
}

// ---------- turning shaky readings into steady movement ----------
// All in real feet and seconds.
const GAP = 0.4;          // this long with no reading means you left the picture
const SETTLE = 6;         // readings that must agree before a sudden change is believed
const AGREE = 0.6;        // how close together those must be
const TOO_FAST = 15;      // feet a second: nobody moves like this, so it's a bad reading
const SLACK = { side: 0.05, forward: 0.12 }; // sway smaller than this doesn't move the view
const GLIDE = 0.05;       // evens out the steps between camera pictures
const GLIDE_SPEED = 8;    // the most the view moves in a second, so coming back is never a jump
const AXES = ['side', 'forward'];
// How hard each is smoothed. Side to side is read cleanly, so it can follow you closely.
// Distance is shakier. still: how quickly it follows while you stand (Hz). quick: how much
// faster once you're moving. notice: the speed, in feet a second, that counts as moving.
const FOLLOW = { side: { still: 0.8, quick: 5, notice: 0.35, watch: 4 }, forward: { still: 0.6, quick: 2.6, notice: 0.8, watch: 2.5 } };

// Feet from the middle of a screen to its edge, before the test measures it. TVs aren't ultrawide, so
// a screen that is gets a 34-inch monitor's, unless it's as small as a phone's. Any other gets a
// 65-inch TV's: too narrow, and aiming at the edge of a TV would turn the view.
export const edgeFeet = screen => (screen && screen.width >= 1700 && screen.width / screen.height > 2 ? 1.3 : 2.4);
const EDGE_FEET = edgeFeet(globalThis.screen);

// What the movement test (movetest.js) can change to suit you. forward: how much of each foot of
// distance the camera reads counts. follow: how closely the view follows. slack: how much sway it
// ignores, in feet. screen: how far right and left of the middle your screen ends, in feet, as your
// gun reads it. Until the test measures yours, it's EDGE_FEET. rate: how fast the view turns for
// each radian you point past that, in radians a second.
export const STANDARD = { forward: 1, follow: { side: 1, forward: 1 }, slack: SLACK, screen: { right: EDGE_FEET, left: EDGE_FEET }, rate: { right: 4, left: 4 } };

const share = (hz, dt) => 1 - Math.exp(-2 * Math.PI * hz * dt);
const apart = (a, b) => Math.hypot(a.side - b.side, a.forward - b.forward);

export class Steady {
  constructor() { this.tuning = STANDARD; this.reset(); }

  reset() {
    this.at = { side: 0, forward: 0 };    // what the view uses
    this.goal = { side: 0, forward: 0 };  // where the readings say you are
    this.soft = null;                     // the smoothed readings, before the slack
    this.speed = { side: 0, forward: 0 };
    this.recent = [];
    this.doubt = [];
    this.last = -Infinity;
  }

  // A reading from the camera at `time`.
  read(raw, time) {
    const back = this.recent[this.recent.length - 1];
    const gone = back && time - this.last > GAP;
    const wild = back && apart(raw, back) / Math.max(time - this.last, 0.02) > TOO_FAST;
    if (gone || wild || this.doubt.length) {
      // One odd reading settling straight back is ignored.
      if (!gone && !wild && !this.returning) this.doubt = [];
      else {
        this.returning ||= gone;
        if (this.doubt.some(d => apart(d, raw) > AGREE)) this.doubt = [];
        this.doubt.push(raw);
        if (this.doubt.length < SETTLE) { if (this.returning) this.last = time; return; }
        this.recent = this.doubt.slice(-3);
        this.soft = null;
        this.doubt = [];
        this.returning = false;
      }
    }
    const dt = Math.min(0.2, Math.max(0.005, time - this.last));
    this.last = time;
    this.recent = [...this.recent, raw].slice(-3);
    const middle = k => this.recent.map(r => r[k]).sort((a, b) => a - b)[this.recent.length >> 1];
    if (!this.soft) {
      this.soft = { side: middle('side'), forward: middle('forward') };
      this.speed = { side: 0, forward: 0 };
    }
    for (const k of AXES) {
      // Heavy smoothing while you stand still, light once you're really moving.
      const v = middle(k), was = this.soft[k], f = FOLLOW[k];
      this.speed[k] += ((v - was) * 5 - this.speed[k]) * share(f.watch, dt);
      this.soft[k] += (v - was) * share(this.tuning.follow[k] * (f.still + f.quick * Math.max(0, Math.abs(this.speed[k]) - f.notice)), dt);
      const off = this.soft[k] - this.goal[k], slack = this.tuning.slack[k];
      if (Math.abs(off) > slack) this.goal[k] = this.soft[k] - Math.sign(off) * slack;
    }
  }

  // Once for every picture drawn on screen.
  step(dt) {
    const far = apart(this.goal, this.at);
    if (far > 1e-6) {
      const move = Math.min(far * (1 - Math.exp(-dt / GLIDE)), GLIDE_SPEED * dt) / far;
      for (const k of AXES) this.at[k] += (this.goal[k] - this.at[k]) * move;
    }
    return this.at;
  }
}

// Pointing your gun past the edge of the screen turns the view that way, faster the farther past
// it you point. Aim back at the screen and the view stays where it is, so you can shoot what you
// turned to. Pointing straight ahead when you're off to one side never counts. All in radians.
export const MARGIN = 2.5 * Math.PI / 180; // past the edge before it counts, so aiming at the edge doesn't. On a monitor
                                          // the edges are close, and 4 was most of a small swing
const EDGE = 30 * Math.PI / 180;   // up close the edges are far apart. Past this it counts anyway
const ASKEW = 0.45;                // seen from off to one side, pointing reads up to this share of the angle too far
const FASTEST = 60 * Math.PI / 180;

// Where the edges of the screen are from where you stand: {right, left}, with left negative.
export function edges(at, distance, screen) {
  const away = Math.max(1, distance - at.forward), angle = feet => Math.max(0, Math.min(EDGE, Math.atan(feet / away)));
  const askew = ASKEW * Math.atan(Math.abs(at.side) / away);
  return { right: angle(screen.right - at.side) + askew, left: -angle(screen.left + at.side) - askew };
}

export class Pointing {
  constructor() { this.tuning = STANDARD; this.boost = 1; this.reset(); } // boost: how many times faster to turn
  reset() {
    this.at = this.goal = 0; // how fast the view turns, positive to the right
    this.recent = [];
    this.soft = null;        // where your gun points
    this.last = -Infinity;
    this.age = 0;            // seconds since the last reading
  }
  // gun: where it points, from how it pointed on your start spot, or null when it isn't up.
  // at: where you are, {side, forward}.
  read(gun, time, at, distance) {
    this.age = 0;
    const dt = Math.min(0.2, Math.max(0.005, time - this.last));
    if (gun == null || time - this.last > GAP) { this.recent = []; this.soft = null; this.goal = 0; }
    this.last = time;
    if (gun == null) return;
    this.recent = [...this.recent, gun].slice(-3);
    if (this.recent.length < 3) return;
    const middle = [...this.recent].sort((a, b) => a - b)[1];
    this.soft = this.soft == null ? middle : this.soft + (middle - this.soft) * share(2.5, dt);
    const { right, left } = edges(at, distance, this.tuning.screen);
    const past = Math.max(0, this.soft - right - MARGIN) + Math.min(0, this.soft - left + MARGIN);
    this.goal = Math.max(-FASTEST, Math.min(FASTEST, past * this.boost * this.tuning.rate[past > 0 ? 'right' : 'left']));
  }
  step(dt) {
    this.age += dt;
    if (this.age > GAP) this.goal = 0; // you've left the picture
    this.at += (this.goal - this.at) * (1 - Math.exp(-dt / 0.07));
    if (Math.abs(this.at) < 0.001) this.at = 0;
    return this.at;
  }
}

// One reading, {side, forward, gun} as the camera gives it, into both.
export function follow(steady, pointing, raw, time, distance) {
  const forward = raw.forward * steady.tuning.forward;
  steady.read({ side: raw.side, forward }, time);
  pointing.read(raw.gun, time, { side: raw.side, forward }, distance);
}

export class Tracker {
  constructor(video) {
    this.video = video;
    this.stream = null;
    this.home = null;
    this.reading = null;
    this.seenAt = 0;
    this.steady = new Steady();
    this.pointing = new Pointing();
    this.upright = new Upright();
    this.log = [];
  }

  get tuning() { return this.steady.tuning; }
  set tuning(t) { this.steady.tuning = this.pointing.tuning = t; }
  get on() { return !!this.stream; }
  get at() { return this.steady.at; }
  get turning() { return this.pointing.at; } // radians a second
  step(dt) { if (this.home) { this.steady.step(dt); this.pointing.step(dt); } }
  get ready() { return !!this.home; }
  get lost() { return this.on && performance.now() - this.seenAt > LOST_MS; }

  // Throws if the camera or the tracking files can't be used.
  async start() {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } } });
    try {
      this.video.srcObject = stream;
      await this.video.play();
      const d = await loadDetector();
      if (this.closed) throw new DOMException('Closed', 'AbortError');
      this.stream = stream;
      this.seenAt = performance.now(); // a moment to find you before saying it can't
      stream.getVideoTracks()[0].addEventListener('ended', () => { if (this.stream === stream) { this.stop(); this.onEnded?.(); } });
      this.look(d, stream);
    } catch (e) {
      stream.getTracks().forEach(t => t.stop());
      this.video.srcObject = null;
      throw e;
    }
  }

  stop() {
    this.stream?.getTracks().forEach(t => t.stop());
    this.stream = null;
    this.video.srcObject = null;
    this.home = this.reading = null;
    this.steady.reset();
    this.pointing.reset();
    this.upright.reset();
  }

  look(d, stream) {
    let frame = -1;
    const next = () => (this.video.requestVideoFrameCallback ? this.video.requestVideoFrameCallback(step) : requestAnimationFrame(step));
    const step = () => {
      if (this.stream !== stream) return;
      const v = this.video;
      if (v.currentTime !== frame && v.videoWidth) {
        frame = v.currentTime;
        const now = performance.now(), aspect = v.videoWidth / v.videoHeight;
        const found = d.detectForVideo(v, now), points = found.landmarks[0];
        const body = readBody(points, aspect, found.worldLandmarks[0]);
        const took = performance.now() - now;
        let raw = null;
        if (body) {
          body.turn = shoulderTurn(found.worldLandmarks[0]);
          body.gun = Math.abs(body.turn) < FACING ? gunAngle(points, 1 / body.near, aspect) : null;
          body.hands = gunUp(points) ?? this.reading?.hands ?? 1; // hands out of sight: as they were
          this.reading = body;
          this.seenAt = now;
          const home = this.home && homeAt(this.home, body.hands);
          raw = home ? locate(home, body, this.distance, aspect) : null;
          if (raw) {
            raw.forward = this.upright.read(raw, now / 1000);
            raw.gun = body.hands > GUN_UP && body.gun != null ? body.gun - this.home.gun : null;
            follow(this.steady, this.pointing, raw, now / 1000, this.distance);
            this.onReading?.({ t: now / 1000, took: took / 1000, ...raw });
          }
        }
        this.record(now, took, points, raw, body ?? undefined);
      }
      next();
    };
    next();
  }

  // Numbers for working out tracking problems: never a picture. Kept only until you close
  // the stage, unless you save it.
  record(now, took, p, raw, { turn = 0, hands = 0, gun = null } = {}) {
    const r = n => Math.round(n * 1000) / 1000;
    const { at, goal } = this.steady;
    this.log.push([Math.round(now), Math.round(took), p ? [11, 12, 23, 24, 15, 16].flatMap(i => [r(p[i].x), r(p[i].y), r(p[i].visibility)]) : 0,
      raw ? [r(raw.side), r(raw.forward)] : 0, [r(goal.side), r(goal.forward)], [r(at.side), r(at.forward)], r(turn), r(this.pointing.at), r(hands), gun == null ? null : r(gun)]);
    if (this.log.length > LOG_ROWS) this.log.shift();
  }
  note(what) { this.log.push([Math.round(performance.now()), what]); }
  logFile(extra) {
    const v = this.video;
    return JSON.stringify({
      about: 'Dry Fire tracking log. Body point positions only, no pictures.',
      columns: ['ms', 'ms to find you', 'shoulders, hips and hands: x, y, sureness', 'raw feet: side, forward', 'steadied', 'shown', 'shoulders turned', 'view turning', 'gun up', 'gun points'],
      ...extra, distance: this.distance, home: this.home, tuning: this.tuning, picture: [v.videoWidth, v.videoHeight], browser: navigator.userAgent, rows: this.log,
    });
  }

  // Which camera this is and the shape of its picture. A start spot is only good for the same one.
  get camera() {
    const v = this.video;
    return `${this.stream?.getVideoTracks()[0]?.label ?? ''} ${v.videoWidth}x${v.videoHeight}`;
  }
  // Go back to a start spot set earlier: see homeAt.
  useHome(home, distance) {
    this.home = home;
    this.distance = distance;
    this.steady.reset();
    this.pointing.reset(); this.upright.reset();
  }

  forget() { this.home = null; this.steady.reset(); this.pointing.reset(); this.upright.reset(); }

  // How you look standing on your start spot: {u, near, hands, gun}, or null if it couldn't see you.
  // With `still`, also null unless you stood still.
  async pose(still = false) {
    const got = [];
    for (let i = 0; i < 15; i++) {
      await new Promise(r => setTimeout(r, 70));
      if (this.reading && performance.now() - this.seenAt < 300) got.push(this.reading);
    }
    if (!this.on || got.length < 5) return null;
    const middle = key => got.map(g => g[key]).sort((a, b) => a - b)[got.length >> 1];
    const spread = key => Math.max(...got.map(g => g[key])) - Math.min(...got.map(g => g[key]));
    if (still && (spread('u') > 0.03 || spread('near') > 0.08 * middle('near') || spread('turn') > 0.12 || spread('hands') > 0.3)) return null;
    // Some people hold their gun a little to one side. More than that is a bad reading.
    const guns = got.map(g => g.gun).filter(Number.isFinite).sort((a, b) => a - b), gun = guns[guns.length >> 1] ?? 0;
    return { u: middle('u'), near: middle('near'), head: middle('head'), hip: middle('hip'), hands: middle('hands'), gun: Math.abs(gun) < 0.35 ? gun : 0 };
  }
}
