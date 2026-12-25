// Follows you with the camera. Nothing is recorded or sent anywhere: each picture is
// looked at on this computer and thrown away.
//
// Distance comes from how long your torso looks (shoulders to hips), compared with how long
// it looked on your start spot. Unlike shoulder width, that holds when you turn sideways.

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
export function readBody(p, aspect) {
  const edge = 0.01;
  if (!p || ![11, 12, 23, 24].every(i => p[i].visibility > 0.6 && p[i].x > edge && p[i].x < 1 - edge && p[i].y > edge && p[i].y < 1 - edge)) return null;
  const mid = (i, j) => ({ x: (p[i].x + p[j].x) / 2 * aspect, y: (p[i].y + p[j].y) / 2 });
  const s = mid(11, 12), h = mid(23, 24), l = Math.hypot(s.x - h.x, s.y - h.y);
  return l > 0.03 ? { u: s.x - aspect / 2, l } : null;
}

// Where you are, in real feet from your start spot, from two body readings.
// u: how far right of the picture's middle; l: torso length. Both are shares of picture height.
export function locate(home, now, distance, aspect) {
  const away = distance * home.l / now.l;
  const focal = aspect / 2 / Math.tan(VIEW / 2);
  // The camera faces you, so your right is the picture's left.
  return { side: -(now.u * away - home.u * distance) / focal, forward: distance - away };
}

// ---------- turning shaky readings into steady movement ----------
// All in real feet and seconds.
const GAP = 0.4;          // this long with no reading means you left the picture
const SETTLE = 6;         // readings that must agree before a sudden change is believed
const AGREE = 0.6;        // how close together those must be
const TOO_FAST = 15;      // feet a second: nobody moves like this, so it's a bad reading
const SLACK = { side: 0.05, forward: 0.12 }; // sway smaller than this doesn't move the view
const GLIDE = 0.07;       // evens out the steps between camera pictures
const GLIDE_SPEED = 8;    // the most the view moves in a second, so coming back is never a jump
const AXES = ['side', 'forward'];

const share = (hz, dt) => 1 - Math.exp(-2 * Math.PI * hz * dt);
const apart = (a, b) => Math.hypot(a.side - b.side, a.forward - b.forward);

export class Steady {
  constructor() { this.reset(); }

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
      const v = middle(k), was = this.soft[k];
      this.speed[k] += ((v - was) * 3 - this.speed[k]) * share(1.5, dt);
      this.soft[k] += (v - was) * share(0.6 + 1.6 * Math.max(0, Math.abs(this.speed[k]) - 0.35), dt);
      const off = this.soft[k] - this.goal[k];
      if (Math.abs(off) > SLACK[k]) this.goal[k] = this.soft[k] - Math.sign(off) * SLACK[k];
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

export class Tracker {
  constructor(video) {
    this.video = video;
    this.stream = null;
    this.home = null;
    this.reading = null;
    this.seenAt = 0;
    this.steady = new Steady();
    this.log = [];
  }

  get on() { return !!this.stream; }
  get at() { return this.steady.at; }
  step(dt) { if (this.home) this.steady.step(dt); }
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
        const points = d.detectForVideo(v, now).landmarks[0];
        const body = readBody(points, aspect);
        const took = performance.now() - now;
        let raw = null;
        if (body) {
          this.reading = body;
          this.seenAt = now;
          raw = this.home ? locate(this.home, body, this.distance, aspect) : null;
          if (raw) this.steady.read(raw, now / 1000);
        }
        this.record(now, took, points, raw);
      }
      next();
    };
    next();
  }

  // Numbers for working out tracking problems: never a picture. Kept only until you close
  // the stage, unless you save it.
  record(now, took, p, raw) {
    const r = n => Math.round(n * 1000) / 1000;
    const { at, goal } = this.steady;
    this.log.push([Math.round(now), Math.round(took), p ? [11, 12, 23, 24].flatMap(i => [r(p[i].x), r(p[i].y), r(p[i].visibility)]) : 0,
      raw ? [r(raw.side), r(raw.forward)] : 0, [r(goal.side), r(goal.forward)], [r(at.side), r(at.forward)]]);
    if (this.log.length > LOG_ROWS) this.log.shift();
  }
  note(what) { this.log.push([Math.round(performance.now()), what]); }
  logFile(extra) {
    const v = this.video;
    return JSON.stringify({
      about: 'Dry Fire tracking log. Body point positions only, no pictures.',
      columns: ['ms', 'ms to find you', 'shoulders and hips: x, y, sureness', 'raw feet: side, forward', 'steadied', 'shown'],
      ...extra, distance: this.distance, home: this.home, picture: [v.videoWidth, v.videoHeight], browser: navigator.userAgent, rows: this.log,
    });
  }

  forget() { this.home = null; this.steady.reset(); }

  // Call while standing still on the start spot, `distance` feet from the screen.
  // Resolves to whether it could see you.
  async setHome(distance) {
    const got = [];
    for (let i = 0; i < 15; i++) {
      await new Promise(r => setTimeout(r, 70));
      if (this.reading && performance.now() - this.seenAt < 300) got.push(this.reading);
    }
    if (!this.on || got.length < 5) return false;
    const middle = key => got.map(g => g[key]).sort((a, b) => a - b)[got.length >> 1];
    this.home = { u: middle('u'), l: middle('l') };
    this.note('start spot set');
    this.distance = distance;
    this.steady.reset();
    return true;
  }
}
