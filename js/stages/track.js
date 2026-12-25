// Follows you with the camera. Nothing is recorded or sent anywhere: each picture is
// looked at on this computer and thrown away.
//
// Distance comes from how long your torso looks (shoulders to hips), compared with how long
// it looked on your start spot. Unlike shoulder width, that holds when you turn sideways.

const DIR = new URL('../../vendor/tracking/', import.meta.url).href;
const VIEW = 68 * Math.PI / 180; // a typical laptop camera's width of view
const SMOOTH_MS = 140;
const LOST_MS = 1200;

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

// Where you are, in real feet from your start spot, from two body readings.
// u: how far right of the picture's middle; l: torso length. Both are shares of picture height.
export function locate(home, now, distance, aspect) {
  const away = distance * home.l / now.l;
  const focal = aspect / 2 / Math.tan(VIEW / 2);
  // The camera faces you, so your right is the picture's left.
  return { side: -(now.u * away - home.u * distance) / focal, forward: distance - away };
}

export class Tracker {
  constructor(video) {
    this.video = video;
    this.stream = null;
    this.home = null;
    this.reading = null;
    this.seenAt = 0;
    this.at = { side: 0, forward: 0 };
  }

  get on() { return !!this.stream; }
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
    this.at = { side: 0, forward: 0 };
  }

  look(d, stream) {
    let frame = -1, last = performance.now();
    const next = () => (this.video.requestVideoFrameCallback ? this.video.requestVideoFrameCallback(step) : requestAnimationFrame(step));
    const step = () => {
      if (this.stream !== stream) return;
      const v = this.video;
      if (v.currentTime !== frame && v.videoWidth) {
        frame = v.currentTime;
        const now = performance.now();
        const p = d.detectForVideo(v, now).landmarks[0];
        if (p && [11, 12, 23, 24].every(i => p[i].visibility > 0.5)) {
          const aspect = v.videoWidth / v.videoHeight;
          const mid = (i, j) => ({ x: (p[i].x + p[j].x) / 2 * aspect, y: (p[i].y + p[j].y) / 2 });
          const s = mid(11, 12), h = mid(23, 24);
          this.reading = { u: s.x - aspect / 2, l: Math.hypot(s.x - h.x, s.y - h.y) };
          this.seenAt = now;
          if (this.home) {
            const to = locate(this.home, this.reading, this.distance, aspect);
            const k = 1 - Math.exp(-(now - last) / SMOOTH_MS);
            this.at = { side: this.at.side + (to.side - this.at.side) * k, forward: this.at.forward + (to.forward - this.at.forward) * k };
          }
          last = now;
        }
      }
      next();
    };
    next();
  }

  forget() { this.home = null; this.at = { side: 0, forward: 0 }; }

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
    this.distance = distance;
    this.at = { side: 0, forward: 0 };
    return true;
  }
}
