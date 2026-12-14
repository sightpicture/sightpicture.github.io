// Par timer. Every beep is scheduled on the audio clock, so the gap between
// the start beep and the par beep is exact even if the screen stutters.
// Beeps match the Discord bot: 0.2 s start beep, quick double beep at each par.

let ctx = null;

function audio() {
  if (!ctx || ctx.state === 'closed') ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
  return ctx;
}

export const now = () => audio().currentTime;

// The sound was cut off mid-run (a call, Siri, the screen locking, switching apps).
export class AudioInterrupted extends Error {
  constructor() { super('The sound was cut off.'); this.name = 'AudioInterrupted'; }
}
// The browser wouldn't turn the sound on.
export class AudioUnavailable extends Error {
  constructor() { super('The sound won\'t turn on.'); this.name = 'AudioUnavailable'; }
}

// iPhone (Safari 16.4+): play through the ring switch, like a music app does.
function playbackSession() {
  try {
    const s = navigator.audioSession;
    if (s && s.type !== 'playback') s.type = 'playback';
  } catch { /* not supported here */ }
}

const within = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms))]);

// Browsers only allow sound after a tap, so call this from the Start button.
// Gives up after a few seconds instead of hanging, and throws AudioUnavailable.
export async function unlock() {
  playbackSession();
  let c = audio();
  if (c.state !== 'running') await within(c.resume().catch(() => {}), 2500);
  if (c.state !== 'running') {
    // A context stuck after an interruption sometimes never comes back: start a fresh one.
    Promise.resolve().then(() => c.close()).catch(() => { /* already closed */ });
    ctx = null;
    c = audio();
    if (c.state !== 'running') await within(c.resume().catch(() => {}), 2500);
  }
  if (c.state !== 'running') throw new AudioUnavailable();
  const b = c.createBuffer(1, 1, 22050);
  const s = c.createBufferSource();
  s.buffer = b;
  s.connect(c.destination);
  s.start(0);
}

// Beep sounds, picked in Settings. attack is the fade-in; decay sounds fade out like a
// struck bell instead of holding; harm adds a quiet octave above for warmth; len is the
// start beep's length (the par double beep keeps its own short length).
export const SOUNDS = {
  classic: { label: 'Classic, 1000 Hz, same as the bot', freq: 1000, attack: 0.012 },
  mellow: { label: 'Low and mellow, 520 Hz', freq: 520, attack: 0.035, harm: 0.15 },
  chime: { label: 'Chime, 880 Hz, fades out', freq: 880, attack: 0.008, decay: true, harm: 0.25, len: 0.35 },
  wood: { label: 'Wood block, short tap', freq: 600, attack: 0.004, decay: true, type: 'triangle', len: 0.15 },
  sharp: { label: 'Sharp, 3000 Hz, like a shot timer', freq: 3000, attack: 0.012 },
};
export const DEFAULT_SOUND = 'classic';

// b is { sound, vol }. Returns the oscillators, so they can be stopped.
function tone(at, dur, { sound, vol }) {
  const s = SOUNDS[sound] || SOUNDS[DEFAULT_SOUND];
  const c = audio();
  const out = c.createGain();
  out.connect(c.destination);
  const g = out.gain;
  const attack = Math.min(s.attack, dur / 3);
  g.setValueAtTime(0, at);
  g.linearRampToValueAtTime(vol, at + attack);
  if (s.decay) {
    g.exponentialRampToValueAtTime(0.001, at + dur);
    g.linearRampToValueAtTime(0, at + dur + 0.01);
  } else {
    g.setValueAtTime(vol, at + dur - attack);
    g.linearRampToValueAtTime(0, at + dur);
  }
  const osc = (freq, level) => {
    const o = c.createOscillator();
    o.type = s.type || 'sine';
    o.frequency.value = freq;
    const og = c.createGain();
    og.gain.value = level;
    o.connect(og).connect(out);
    o.start(at);
    o.stop(at + dur + 0.03);
    return o;
  };
  const nodes = [osc(s.freq, 1)];
  if (s.harm) nodes.push(osc(s.freq * 2, s.harm));
  return nodes;
}

const START_LEN = 0.2, CHIRP = 0.08, GAP = 0.06;
const PAR_LEN = CHIRP * 2 + GAP;

const startLen = b => (SOUNDS[b.sound] || SOUNDS[DEFAULT_SOUND]).len || START_LEN;
const startBeep = (at, b) => tone(at, startLen(b), b);
const parBeep = (at, b) => [...tone(at, CHIRP, b), ...tone(at + CHIRP + GAP, CHIRP, b)];

export async function testBeep(beep) {
  await unlock();
  const t = now() + 0.05;
  startBeep(t, beep);
  parBeep(t + 0.8, beep);
}

const abortError = () => new DOMException('Stopped', 'AbortError');

// Spoken callouts, using the phone's built-in voice.
function pickVoice() {
  const voices = speechSynthesis.getVoices();
  return voices.find(v => /^en[-_]US/i.test(v.lang) && v.localService)
    || voices.find(v => /^en/i.test(v.lang) && v.localService)
    || voices.find(v => /^en/i.test(v.lang)) || null;
}

export const voice = {
  supported: typeof window !== 'undefined' && 'speechSynthesis' in window,
  // Phones only allow speech after a tap: call this straight from the tap.
  prime() {
    if (!this.supported) return;
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    speechSynthesis.speak(u);
  },
  // Resolves when the phrase ends, or after a time limit if the browser never says so.
  say(text) {
    if (!this.supported) return Promise.resolve();
    return new Promise(resolve => {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US';
      u.rate = 1.05;
      const v = pickVoice();
      if (v) u.voice = v;
      let timer = 0;
      const done = () => { clearTimeout(timer); resolve(); };
      timer = setTimeout(done, 1500 + text.split(/\s+/).length * 450);
      u.onend = done;
      u.onerror = done;
      speechSynthesis.speak(u);
    });
  },
  stop() { if (this.supported) speechSynthesis.cancel(); },
};

/**
 * Run reps of: random delay, start beep, a double beep at each par, rest.
 * getPars() is read at the start of each rep, so a par change applies to the next rep.
 * onPhase gets {phase: 'announce'|'ready'|'go'|'rest', rep, reps, start?, until?, pars?}.
 * announce(rep, reps), if given, is awaited before each rep's random delay starts,
 * so a spoken callout never overlaps the start beep.
 * fromRep starts partway through, to pick up a rep that was cut off.
 * beeps {count, gap: [lo, hi]} makes each rep a beep string instead: count single beeps
 * at random gaps, no par (getPars is not used). onPhase then gets phase 'beeps' with beepTimes.
 * Rejects with AbortError when signal aborts, AudioInterrupted when the sound
 * is cut off, and BadPars when getPars() gives something that can't be timed.
 */
export async function runDrill({ getPars, delay, reps, rest, beep, onPhase, signal, announce, fromRep = 1, beeps = null }) {
  const c = audio();
  const nodes = [];
  const stopAll = () => nodes.forEach(n => { try { n.stop(); } catch { /* already stopped */ } });

  // Everything below waits on `failed`, which rejects on Stop or when the sound is cut off.
  let failure = null, failNow;
  const failed = new Promise((_, reject) => {
    failNow = e => { if (failure) return; failure = e; stopAll(); reject(e); };
  });
  failed.catch(() => {});
  const onAbort = () => failNow(abortError());
  if (signal.aborted) onAbort();
  signal.addEventListener('abort', onAbort, { once: true });

  // The audio clock stops while the sound is cut off, so a drill would wait forever.
  // A short blip (the voice starting, a notification) is fine: every beep is on the
  // same clock, so the gap from start beep to par beep stays exact.
  // While the voice speaks, a phone may pause web audio on its own; that's checked once
  // the callout ends instead, since nothing is scheduled to play during it.
  let grace = 0, speaking = false;
  const onState = () => {
    clearTimeout(grace);
    if (speaking) return;
    if (c.state !== 'running') grace = setTimeout(() => { if (c.state !== 'running') failNow(new AudioInterrupted()); }, 500);
  };
  c.addEventListener('statechange', onState);

  // Some phones freeze the clock but still say 'running'. Catch that too.
  let lastClock = c.currentTime, lastWall = performance.now();
  const stalled = () => {
    const wall = performance.now();
    if (c.currentTime !== lastClock) { lastClock = c.currentTime; lastWall = wall; return false; }
    return wall - lastWall > 1500;
  };

  const waitUntil = t => new Promise((resolve, reject) => {
    const tick = () => {
      if (failure) return reject(failure);
      if (stalled()) { failNow(new AudioInterrupted()); return reject(failure); }
      const left = t - c.currentTime;
      if (left <= 0) return resolve();
      setTimeout(tick, Math.max(4, Math.min(50, left * 1000 - 8)));
    };
    tick();
  });

  const checkPars = pars => {
    if (!Array.isArray(pars) || !pars.length || !pars.every((p, i) => Number.isFinite(p) && p > 0 && (!i || p > pars[i - 1]))) {
      const e = new Error('This drill has no par time the timer can use.');
      e.name = 'BadPars';
      throw e;
    }
    return pars;
  };

  const [lo, hi] = delay;
  if (!(Number.isFinite(lo) && Number.isFinite(hi) && lo >= 0 && hi >= lo)) throw new RangeError('Bad start delay');
  try {
    if (c.state !== 'running') throw new AudioInterrupted();
    let t = c.currentTime + (announce ? 0.2 : 1.0); // a moment to get set after pressing Start
    for (let rep = Math.max(1, fromRep); rep <= reps; rep++) {
      if (announce) {
        await waitUntil(t);
        onPhase({ phase: 'announce', rep, reps });
        speaking = true;
        try { await Promise.race([announce(rep, reps), failed]); } finally { speaking = false; }
        if (failure) throw failure;
        // The clock may have paused while the voice spoke: start the stall check afresh,
        // and give a paused clock the same grace as any other blip.
        lastClock = c.currentTime; lastWall = performance.now();
        if (c.state !== 'running') {
          c.resume().catch(() => {});
          onState();
        }
        t = c.currentTime + 0.3;
      }
      let end;
      nodes.length = 0; // last rep's beeps have all played
      if (beeps) {
        // A beep string: single beeps at random gaps, no par. The first comes after the
        // usual start delay, so there's time to settle on the target.
        const times = [];
        let bt = t + lo + Math.random() * (hi - lo);
        for (let i = 0; i < beeps.count; i++) {
          if (i) bt += beeps.gap[0] + Math.random() * (beeps.gap[1] - beeps.gap[0]);
          times.push(bt);
          nodes.push(...startBeep(bt, beep));
        }
        onPhase({ phase: 'ready', rep, reps, start: times[0], beepTimes: times });
        await waitUntil(times[0]);
        onPhase({ phase: 'beeps', rep, reps, beepTimes: times });
        end = times[times.length - 1] + startLen(beep);
      } else {
        const pars = checkPars(getPars());
        const start = t + lo + Math.random() * (hi - lo);
        nodes.push(...startBeep(start, beep));
        for (const p of pars) nodes.push(...parBeep(start + p, beep));
        onPhase({ phase: 'ready', rep, reps, pars, start });
        await waitUntil(start);
        onPhase({ phase: 'go', rep, reps, pars, start });
        end = start + pars[pars.length - 1] + PAR_LEN;
      }
      await waitUntil(end + 0.4);
      if (rep < reps) {
        t = end + rest;
        onPhase({ phase: 'rest', rep, reps, until: t });
        await waitUntil(t);
      }
    }
  } finally {
    clearTimeout(grace);
    signal.removeEventListener('abort', onAbort);
    c.removeEventListener('statechange', onState);
    if (failure) stopAll();
  }
}
