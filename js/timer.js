// Par timer. Every beep is scheduled on the audio clock, so the gap between
// the start beep and the par beep is exact even if the screen stutters.
// Beeps match the Discord bot: 0.2 s start beep, quick double beep at each par.

let ctx = null;

function audio() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
  return ctx;
}

export const now = () => audio().currentTime;

// Browsers only allow sound after a tap, so call this from the Start button.
export async function unlock() {
  const c = audio();
  if (c.state !== 'running') await c.resume();
  const b = c.createBuffer(1, 1, 22050);
  const s = c.createBufferSource();
  s.buffer = b;
  s.connect(c.destination);
  s.start(0);
}

function tone(at, dur, { freq, vol }) {
  const c = audio();
  const o = c.createOscillator();
  const g = c.createGain();
  const fade = 0.012;
  o.type = 'sine';
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(vol, at + fade);
  g.gain.setValueAtTime(vol, at + dur - fade);
  g.gain.linearRampToValueAtTime(0, at + dur);
  o.connect(g).connect(c.destination);
  o.start(at);
  o.stop(at + dur + 0.02);
  return o;
}

const START_LEN = 0.2, CHIRP = 0.08, GAP = 0.06;
const PAR_LEN = CHIRP * 2 + GAP;

const startBeep = (at, b) => [tone(at, START_LEN, b)];
const parBeep = (at, b) => [tone(at, CHIRP, b), tone(at + CHIRP + GAP, CHIRP, b)];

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
 */
export async function runDrill({ getPars, delay, reps, rest, beep, onPhase, signal, announce }) {
  const c = audio();
  const nodes = [];
  const stopAll = () => nodes.forEach(n => { try { n.stop(); } catch { /* already stopped */ } });
  signal.addEventListener('abort', stopAll, { once: true });

  const waitUntil = t => new Promise((resolve, reject) => {
    const tick = () => {
      if (signal.aborted) return reject(abortError());
      const left = t - c.currentTime;
      if (left <= 0) return resolve();
      setTimeout(tick, Math.max(4, Math.min(50, left * 1000 - 8)));
    };
    tick();
  });

  const abortable = p => Promise.race([p, new Promise((_, reject) => {
    if (signal.aborted) reject(abortError());
    signal.addEventListener('abort', () => reject(abortError()), { once: true });
  })]);

  const [lo, hi] = delay;
  let t = c.currentTime + (announce ? 0.2 : 1.0); // a moment to get set after pressing Start
  for (let rep = 1; rep <= reps; rep++) {
    if (announce) {
      await waitUntil(t);
      onPhase({ phase: 'announce', rep, reps });
      await abortable(announce(rep, reps));
      t = c.currentTime + 0.3;
    }
    const pars = getPars();
    const start = t + lo + Math.random() * (hi - lo);
    nodes.push(...startBeep(start, beep));
    for (const p of pars) nodes.push(...parBeep(start + p, beep));
    onPhase({ phase: 'ready', rep, reps, pars, start });
    await waitUntil(start);
    onPhase({ phase: 'go', rep, reps, pars, start });
    const end = start + pars[pars.length - 1] + PAR_LEN;
    await waitUntil(end + 0.4);
    if (rep < reps) {
      t = end + rest;
      onPhase({ phase: 'rest', rep, reps, until: t });
      await waitUntil(t);
    }
  }
  signal.removeEventListener('abort', stopAll);
}
