// Draws a stage in 3D. The screen is treated as a window onto the range: its real size and
// your real distance from it set the view, so every target looks as big as it would there.
import * as T from '../../vendor/three/three.min.js';
import { EYE, BELOW_EYES, SWING, BARREL_R, BARREL_H, isSteel, cardHeight, wallBoxes, wallEnds, WALL_HEIGHT, WALL_DEPTH } from './rules.js';
import { CARD, CM, COVERS, POPPERS } from './targets.js';

const NEAR = 0.2;

export function createScene(canvas) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  const camera = new T.PerspectiveCamera();
  let scene = null, stage = null, swingers = [], marks = null, walls = null;

  const free = from => from?.traverse(o => {
    o.geometry?.dispose();
    if (o.material) { o.material.map?.dispose(); o.material.dispose(); }
  });
  const mat = color => new T.MeshStandardMaterial({ color, roughness: 0.95 });
  const add = (geometry, material, x, y, z, parent = scene) => {
    const o = new T.Mesh(geometry, typeof material === 'string' ? mat(material) : material);
    o.position.set(x, y, -z);
    o.castShadow = o.receiveShadow = true;
    parent.add(o);
    return o;
  };

  // Walls are solid panels or orange snow fence, in the same wooden frames. Only the look
  // changes: you can't shoot through either one.
  function showWalls(mesh) {
    if (walls) { free(walls); scene.remove(walls); }
    walls = new T.Group();
    scene.add(walls);
    const fence = mesh && stage.walls?.length ? snowFence() : null;
    for (const w of stage.walls || []) {
      const g = new T.Group();
      g.position.set(w.x, 0, -w.z);
      g.rotation.y = (w.turn || 0) * Math.PI / 180;
      walls.add(g);
      for (const b of panels(w)) {
        const wide = b.x1 - b.x0, high = b.y1 - b.y0, x = (b.x0 + b.x1) / 2 - w.x, y = (b.y0 + b.y1) / 2;
        if (!fence) { add(new T.BoxGeometry(wide, high, b.z1 - b.z0), '#d8d2c2', x, y, 0, g); continue; }
        const sheet = new T.PlaneGeometry(wide, high), uv = sheet.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, (b.x0 + uv.getX(i) * wide) / FENCE, (b.y0 + uv.getY(i) * high) / FENCE);
        add(sheet, fence, x, y, 0, g).castShadow = false;
      }
      const h = w.h ?? WALL_HEIGHT, d = (w.d ?? WALL_DEPTH) + 0.1, wood = '#8a5f35';
      for (const e of [-1, 1]) add(new T.BoxGeometry(POST, h, d), wood, e * (w.w / 2 - POST / 2), h / 2, 0, g);
      if (fence) for (const y of [POST / 2, h - POST / 2]) add(new T.BoxGeometry(w.w - 2 * POST, POST, d), wood, 0, y, 0, g);
      if (w.port) {
        const p = w.port, x = p.x - w.x;
        for (const e of [-1, 1]) {
          add(new T.BoxGeometry(p.w + 2 * TRIM, TRIM, d), wood, x, p.y + e * (p.h + TRIM) / 2, 0, g);
          add(new T.BoxGeometry(TRIM, p.h, d), wood, x + e * (p.w + TRIM) / 2, p.y, 0, g);
        }
      }
    }
  }

  function load(next, mesh = false) {
    free(scene);
    walls = null;
    stage = next;
    swingers = [];
    scene = new T.Scene();
    scene.background = new T.Color('#b9cddb');
    scene.add(new T.HemisphereLight('#ffffff', '#8a7a5c', 2));
    const sun = new T.DirectionalLight('#fff3dc', 2.2);
    sun.position.set(-20, 40, 10);
    sun.target.position.set(0, 0, -25);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.normalBias = 0.08;
    sun.shadow.bias = -0.002;
    Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, far: 130 });
    scene.add(sun, sun.target);

    // Ground and berms, set back behind everything on the stage.
    const things = [...stage.targets, ...(stage.noshoots || []), ...(stage.barrels || []).map(([x, z]) => ({ x, z })), ...(stage.walls || []).flatMap(wallEnds)];
    const back = Math.max(stage.area.z1, ...things.map(o => o.z)) + 9, side = Math.max(24, stage.area.x1, -stage.area.x0, ...things.map(o => Math.abs(o.x))) + 2;
    add(new T.PlaneGeometry(160, 160), '#a89470', 0, 0, 30).rotation.x = -Math.PI / 2;
    add(new T.BoxGeometry(120, 16, 4), '#8b7750', 0, 8, back + 2);
    for (const e of [-1, 1]) add(new T.BoxGeometry(4, 12, back + 14), '#8b7750', e * side, 6, back / 2 - 5);

    // Fault lines. The area is where your eyes can go, so its lines sit half a foot outside it.
    // Boxes have a line all the way around and are drawn at their own size.
    const line = (x, z, w, d) => add(new T.BoxGeometry(w, 0.08, d), '#c22f2a', x, 0.05, z);
    const around = (a, back) => {
      const midX = (a.x0 + a.x1) / 2, midZ = (a.z0 + a.z1) / 2;
      line(midX, a.z1, a.x1 - a.x0 + 0.15, 0.15);
      if (back) line(midX, a.z0, a.x1 - a.x0 + 0.15, 0.15);
      for (const x of [a.x0, a.x1]) line(x, midZ, 0.15, a.z1 - a.z0);
    };
    const a = stage.area;
    if (stage.boxes?.length) for (const b of stage.boxes) around(b, true);
    else around({ x0: a.x0 - 0.5, x1: a.x1 + 0.5, z0: a.z0, z1: a.z1 + 0.5 }, false);
    showWalls(mesh);

    for (const [x, z] of stage.barrels || []) add(new T.CylinderGeometry(BARREL_R, BARREL_R, BARREL_H, 28), '#2f5f8f', x, BARREL_H / 2, z);

    // Paper targets of the same kind share one picture.
    const faces = new Map();
    const face = (kind, cover = '') => {
      if (!faces.has(kind + cover)) faces.set(kind + cover, cardFace(kind, cover));
      return faces.get(kind + cover);
    };
    const sheet = () => new T.PlaneGeometry((CARD.width + 2 * CARD.border) * CM, (CARD.height + 2 * CARD.border) * CM);
    const middle = CARD.height / 2;
    // A paper target with its no-shoots, hung in g so that y is measured from the ground.
    const hang = (g, t, kind) => {
      add(sheet(), face(kind, t.cover), 0, cardHeight(t, middle), 0, g);
      (t.noshoots || []).forEach((n, i) => {
        const o = add(sheet(), face('noshoot'), n.x * CM, cardHeight(t, middle + n.y), -0.06 - i * 0.03, g);
        if (n.flip) o.rotation.z = Math.PI;
      });
    };
    const stand = (t, kind) => {
      const g = new T.Group();
      g.position.set(t.x, 0, -t.z);
      g.rotation.y = (t.turn || 0) * Math.PI / 180;
      scene.add(g);
      hang(g, t, kind);
      // Two wooden sticks in a base, up to where the card is stapled.
      const top = cardHeight(t, 45);
      for (const e of [-1, 1]) add(new T.BoxGeometry(0.12, top, 0.06), '#d9b98a', e * 0.55, top / 2, 0.06, g);
      add(new T.BoxGeometry(1.5, 0.12, 0.12), '#c7a878', 0, 0.06, 0.06, g);
    };
    for (const t of stage.targets) {
      if (isSteel(t)) popper(add, t);
      else if (t.type === 'swinger') {
        // Swings from a pivot near the ground, like the real thing.
        const pivot = 0.6, g = new T.Group(), arm = cardHeight(t, middle) - pivot;
        g.position.set(t.x, pivot, -t.z);
        scene.add(g);
        const card = new T.Group();
        card.position.y = -pivot;
        g.add(card);
        hang(card, t, 'card');
        add(new T.BoxGeometry(0.14, arm, 0.06), '#5b5e63', 0, arm / 2, 0.06, g);
        add(new T.BoxGeometry(1.6, 0.6, 0.6), '#5b5e63', t.x, 0.3, t.z);
        swingers.push({ g, lean: Math.asin(SWING.reach / arm) });
      } else stand(t, 'card');
    }
    for (const n of stage.noshoots || []) stand(n, 'noshoot');
    marks = new T.Group();
    scene.add(marks);
  }

  // Numbered discs on the ground where you planned to shoot from.
  function showMarks(plan) {
    for (const o of [...marks.children]) { o.geometry.dispose(); o.material.map.dispose(); o.material.dispose(); }
    marks.clear();
    plan.forEach((p, i) => {
      const o = new T.Mesh(new T.CircleGeometry(0.8, 32), new T.MeshBasicMaterial({ map: disc(i + 1) }));
      o.rotation.x = -Math.PI / 2;
      o.position.set(p.x, 0.07, -p.z);
      marks.add(o);
    });
  }

  // pos: where you are on the stage. screen: {width (feet), distance (feet), side (feet right of center)}.
  // turn and down: which way you're looking, in radians.
  function draw(pos, screen, seconds, turn, down = 0) {
    const w = innerWidth, h = innerHeight, ratio = renderer.getPixelRatio();
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) renderer.setSize(w, h, false);
    const W = screen.width, H = W * h / w, k = NEAR / screen.distance;
    const low = BELOW_EYES * H;
    camera.projectionMatrix.makePerspective((-W / 2 - screen.side) * k, (W / 2 - screen.side) * k, (H / 2 - low) * k, (-H / 2 - low) * k, NEAR, 200);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.position.set(pos.x, EYE, -pos.z);
    camera.rotation.set(-down, -turn, 0, 'YXZ');
    for (const s of swingers) s.g.rotation.z = s.lean * Math.sin(seconds * 2 * Math.PI / SWING.seconds);
    renderer.render(scene, camera);
  }

  return {
    load, showMarks, showWalls, draw, camera,
    get scene() { return scene; }, // what load() built, for adding to
    dispose() { free(scene); renderer.dispose(); renderer.forceContextLoss(); },
  };
}

// The panels of a wall as they're drawn: cut to fit between the posts and around the port's
// frame. If the panels ran on into the wood, both would show at once and flicker as you move.
const POST = 0.25, TRIM = 0.12;
function panels(w) {
  const cut = { ...w, w: w.w - 2 * POST };
  if (w.port) cut.port = { ...w.port, w: w.port.w + 2 * TRIM, h: w.port.h + 2 * TRIM };
  return wallBoxes(cut).filter(b => b.x1 - b.x0 > 0.01 && b.y1 - b.y0 > 0.01);
}

// Orange plastic snow fence, the kind most clubs staple to their wall frames. One tile of it
// covers FENCE feet.
const FENCE = 0.5;
function snowFence() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#f26a1b';
  g.fillRect(0, 0, 128, 128);
  // Two rows of rounded openings, each row shifted half a step.
  g.globalCompositeOperation = 'destination-out';
  for (const [row, shift] of [[0, 0], [1, 32]]) {
    for (let x = -64 + shift; x < 160; x += 64) {
      g.beginPath();
      g.roundRect(x + 4, row * 64 + 5, 56, 54, 16);
      g.fill();
    }
  }
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.anisotropy = 16;
  return new T.MeshStandardMaterial({ map, transparent: true, depthWrite: false, side: T.DoubleSide, roughness: 1 });
}

// A popper cut from steel plate, to the rulebook's sizes.
function popper(add, t) {
  const p = POPPERS[t.type], IN = 1 / 12, white = '#f1f1ee';
  const s = new T.Shape();
  s.moveTo(-p.foot, 0);
  s.lineTo(p.foot, 0);
  s.lineTo(p.hip, p.center - Math.sqrt(p.circle ** 2 - p.hip ** 2));
  s.absarc(0, p.center, p.circle, -Math.acos(p.hip / p.circle), Math.acos(p.neck / p.circle), false);
  s.lineTo(p.neck, p.center + p.top);
  s.absarc(0, p.center + p.top, p.neck, 0, Math.PI, false);
  s.lineTo(-p.neck, p.center + Math.sqrt(p.circle ** 2 - p.neck ** 2));
  s.absarc(0, p.center, p.circle, Math.PI - Math.acos(p.neck / p.circle), Math.PI + Math.acos(p.hip / p.circle), false);
  s.closePath();
  const g = new T.ExtrudeGeometry(s, { depth: 0.5, bevelEnabled: false, curveSegments: 20 });
  g.scale(IN, IN, IN);
  add(g, white, t.x, 0, t.z);
  add(new T.BoxGeometry(p.foot * 4 * IN, 0.08, 0.9), '#6a6d72', t.x, 0.04, t.z);
}

// The face of a paper target, drawn from the rulebook's measurements. kind is 'card' for a
// scoring target or 'noshoot' for a white one.
function cardFace(kind, cover) {
  const px = 16, b = CARD.border, c = document.createElement('canvas');
  c.width = (CARD.width + 2 * b) * px;
  c.height = (CARD.height + 2 * b) * px;
  const g = c.getContext('2d');
  g.scale(px, px);
  g.translate(CARD.width / 2 + b, b);
  const trace = shape => { g.beginPath(); shape.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
  const white = kind === 'noshoot';

  // The sheet, with the narrow border outside the scoring edge that doesn't count.
  trace(CARD.edge);
  g.fillStyle = g.strokeStyle = white ? '#f4f3ee' : '#bd9058';
  g.lineWidth = 2 * b;
  g.lineJoin = 'miter';
  g.fill();
  g.stroke();
  // Paper grain and the faint ribs of corrugated cardboard.
  g.save();
  g.globalCompositeOperation = 'source-atop';
  let seed = 11;
  const next = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let x = -23; x < 23; x += 0.7) { g.fillStyle = `rgba(90, 55, 20, ${white ? 0.012 : 0.05})`; g.fillRect(x, -1, 0.3, 77); }
  for (let i = 0; i < 900; i++) {
    g.fillStyle = next() < 0.5 ? `rgba(70, 40, 15, ${white ? 0.03 : 0.1})` : 'rgba(255, 240, 210, 0.1)';
    g.fillRect(next() * 46 - 23, next() * 76 - 0.5, 0.3 + next() * 1.6, 0.12);
  }
  if (cover) for (const shape of COVERS[cover].shapes) { trace(shape); g.fillStyle = '#17181a'; g.fill(); }
  g.restore();

  // Perforated scoring lines.
  g.strokeStyle = white ? 'rgba(60, 60, 60, 0.3)' : 'rgba(62, 34, 10, 0.7)';
  g.lineWidth = 0.28;
  g.setLineDash([0.9, 0.35]);
  for (const zone of [CARD.edge, CARD.bodyC, CARD.bodyA, CARD.headA]) { trace(zone); g.stroke(); }
  g.setLineDash([]);
  g.fillStyle = 'rgba(62, 34, 10, 0.6)';
  g.font = '600 2.2px system-ui';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (!white) for (const [letter, x, y] of [['A', 0, 5], ['A', 0, 34], ['C', 11.2, 34], ['C', -11.2, 34], ['D', 18.7, 34], ['D', -18.7, 34]]) g.fillText(letter, x, y);

  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 16;
  return new T.MeshStandardMaterial({ map, alphaTest: 0.5, side: T.DoubleSide, roughness: 1 });
}

function disc(n) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#F0B232';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#1E1F22';
  g.font = '800 84px system-ui';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(n, 64, 70);
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}
