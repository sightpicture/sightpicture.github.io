// Offline support, updated as a whole set so the app never mixes old and new files.
//
// Install downloads every file in FILES into a cache named VERSION. The app is then
// served from that cache only. A new version installs alongside the old one and waits;
// the page shows "Update available" and swaps to it when tapped.
//
// Bump VERSION whenever you change sw.js or any file in FILES, except DRILLS.md.
// Without a bump, phones keep the version they have.
// DRILLS.md is the exception: it's fetched fresh each time the app opens (the saved
// copy is used offline), so drill edits show up without a version bump.
//
// This worker sits at the site root, but it only handles this app's own files.
// Anything else on sightpicture.github.io goes straight to the network.
const VERSION = 'dryfire-v32';
const PREFIX = 'dryfire-';
const FILES = [
  './',
  'index.html',
  'style.css',
  'stages.css',
  'js/app.js',
  'js/drills.js',
  'js/timer.js',
  'js/stages/ui.js',
  'js/stages/rules.js',
  'js/stages/room.js',
  'js/stages/stages.js',
  'js/stages/classifiers.js',
  'js/stages/targets.js',
  'js/stages/brief.js',
  'js/stages/custom.js',
  'js/stages/builder.js',
  'js/stages/scene.js',
  'js/stages/track.js',
  'js/stages/view.js',
  'js/stages/movetest.js',
  'DRILLS.md',
  'assets/wall.png',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
];
const DATA = 'DRILLS.md';

// Big libraries for the Stages tab. Each is saved the first time it's used, not at install,
// so phones that only run drills never download them. Bump VENDOR when one changes.
const VENDOR = 'stages-vendor-3';
const VENDOR_PREFIX = 'stages-vendor-';
const VENDOR_FILES = [
  'vendor/three/three.min.js',
  'vendor/tracking/vision_bundle.mjs',
  'vendor/tracking/vision_wasm_internal.js',
  'vendor/tracking/vision_wasm_internal.wasm',
  'vendor/tracking/pose_landmarker_lite.task',
];

const ROOT = new URL('./', self.location);
const keyFor = f => new URL(f, ROOT).href;
// Path on the site -> cache key, for this app's files only.
const OWN = new Map(FILES.map(f => [new URL(f, ROOT).pathname, keyFor(f)]));
const BIG = new Map(VENDOR_FILES.map(f => [new URL(f, ROOT).pathname, keyFor(f)]));

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    // sw.js changed but VERSION didn't: keep the set that's already saved and in use.
    // Downloading into it would mix versions, which is what this worker is here to stop.
    if (await caches.has(VERSION)) return;
    const cache = await caches.open(VERSION);
    try {
      await Promise.all(FILES.map(async f => {
        // ?v= gets past GitHub's CDN cache, cache: 'reload' past the browser's.
        const res = await fetch(new Request(`${f}?v=${VERSION}`, { cache: 'reload' }));
        if (!res.ok) throw new Error(`${f}: ${res.status}`);
        await cache.put(keyFor(f), res);
      }));
    } catch (err) {
      await caches.delete(VERSION); // a half set is never used
      throw err;
    }
    // Normally no skipWaiting: the old version keeps running until the page asks.
    // Versions 1 and 2 can't ask (their page has no update button), so take over
    // from them now. Their page already has all its files loaded, so nothing mixes.
    const old = await caches.keys();
    if (old.some(k => /^dryfire-v[12]$/.test(k))) await self.skipWaiting();
  })());
});

self.addEventListener('message', e => {
  if (e.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    // Only this app's old caches. Other tools on the site keep theirs.
    await Promise.all(keys.filter(k => (k.startsWith(PREFIX) && k !== VERSION) || (k.startsWith(VENDOR_PREFIX) && k !== VENDOR)).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const big = BIG.get(url.pathname);
  if (big) return e.respondWith(savedOnUse(e, big));
  const key = OWN.get(url.pathname);
  if (!key) return; // not one of ours: the browser fetches it as usual
  e.respondWith(key === keyFor(DATA) ? freshData(e, req, key) : saved(req, key));
});

// App files: always this version's copy, so they all match.
async function saved(req, key) {
  const hit = await caches.match(key, { cacheName: VERSION });
  if (hit) return hit;
  return fetch(req); // cache was cleared by the browser: fall back to the network
}

// Stage libraries: the saved copy, or download it now and save it for next time.
async function savedOnUse(e, key) {
  const hit = await caches.match(key, { cacheName: VENDOR });
  if (hit) return hit;
  const res = await fetch(`${key}?v=${VENDOR}`);
  if (res.ok) {
    const copy = res.clone();
    e.waitUntil(caches.open(VENDOR).then(c => c.put(key, copy)).catch(() => { /* no room: download again next time */ }));
  }
  return res;
}

// DRILLS.md: the network copy when it comes quickly, else the saved one.
// A network copy that arrives late is still saved for next time.
function freshData(e, req, key) {
  const net = fetch(req);
  e.waitUntil(net.then(async res => {
    if (!res.ok) return;
    const copy = res.clone(); // before the page starts reading the body
    await (await caches.open(VERSION)).put(key, copy);
  }).catch(() => {}));
  return (async () => {
    const timeout = new Promise(r => setTimeout(r, 2000, null)); // weak signal: don't keep them waiting
    const res = await Promise.race([net, timeout]).catch(() => null);
    if (res && res.ok) return res;
    return (await caches.match(key, { cacheName: VERSION })) || res || Response.error();
  })();
}
