// Draws a stage in 3D. The screen is treated as a window onto the range: its real size and
// your real distance from it set the view, so every target looks as big as it would there.
import * as T from '../../vendor/three/three.min.js';
import { EYE, BELOW_EYES, PAPER, SWING, BARREL_R, BARREL_H, targetY, wallBoxes, facing, WALL_HEIGHT, WALL_DEPTH } from './rules.js';

const NEAR = 0.2;

export function createScene(canvas) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  const camera = new T.PerspectiveCamera();
  let scene = null, stage = null, swingers = [], marks = null;

  function clear() {
    scene?.traverse(o => {
      o.geometry?.dispose();
      if (o.material) { o.material.map?.dispose(); o.material.dispose(); }
    });
  }

  function load(next) {
    clear();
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

    const mat = color => new T.MeshStandardMaterial({ color, roughness: 0.95 });
    const add = (geometry, material, x, y, z, parent = scene) => {
      const o = new T.Mesh(geometry, typeof material === 'string' ? mat(material) : material);
      o.position.set(x, y, -z);
      o.castShadow = o.receiveShadow = true;
      parent.add(o);
      return o;
    };

    // Ground and berms, set back behind the farthest target.
    const back = Math.max(...stage.targets.map(t => t.z)) + 9;
    add(new T.PlaneGeometry(160, 160), '#a89470', 0, 0, 30).rotation.x = -Math.PI / 2;
    add(new T.BoxGeometry(120, 16, 4), '#8b7750', 0, 8, back + 2);
    for (const side of [-1, 1]) add(new T.BoxGeometry(4, 12, back + 14), '#8b7750', side * 26, 6, back / 2 - 5);

    // Fault lines around the shooting area.
    const a = stage.area, midX = (a.x0 + a.x1) / 2, midZ = (a.z0 + a.z1) / 2;
    const line = (x, z, w, d) => add(new T.BoxGeometry(w, 0.08, d), '#c22f2a', x, 0.05, z);
    line(midX, a.z1 + 0.5, a.x1 - a.x0 + 1.15, 0.15);
    for (const x of [a.x0 - 0.5, a.x1 + 0.5]) line(x, midZ + 0.25, 0.15, a.z1 - a.z0 + 0.5);

    for (const w of stage.walls || []) {
      for (const b of wallBoxes(w)) {
        add(new T.BoxGeometry(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0), '#d8d2c2', (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2);
      }
      const h = w.h ?? WALL_HEIGHT, d = (w.d ?? WALL_DEPTH) + 0.1;
      for (const e of [-1, 1]) add(new T.BoxGeometry(0.25, h, d), '#8a5f35', w.x + e * (w.w / 2 - 0.125), h / 2, w.z);
      if (w.port) {
        const p = w.port;
        for (const e of [-1, 1]) {
          add(new T.BoxGeometry(p.w + 0.2, 0.12, d), '#8a5f35', p.x, p.y + e * (p.h / 2 + 0.06), w.z);
          add(new T.BoxGeometry(0.12, p.h, d), '#8a5f35', p.x + e * (p.w / 2 + 0.06), p.y, w.z);
        }
      }
    }
    for (const [x, z] of stage.barrels || []) add(new T.CylinderGeometry(BARREL_R, BARREL_R, BARREL_H, 28), '#2f5f8f', x, BARREL_H / 2, z);

    const sheet = () => new T.PlaneGeometry(PAPER.w, PAPER.h);
    for (const t of stage.targets) {
      const y = targetY(t);
      if (t.type === 'steel') {
        add(new T.BoxGeometry(0.4, y, 0.08), '#f5f5f5', t.x, y / 2, t.z);
        add(new T.CylinderGeometry(0.42, 0.42, 0.08, 28), '#f5f5f5', t.x, y, t.z).rotation.x = Math.PI / 2;
        continue;
      }
      if (t.type === 'swinger') {
        // Swings from a pivot near the ground, like the real thing.
        const g = new T.Group();
        g.position.set(t.x, 0.6, -t.z);
        scene.add(g);
        add(sheet(), paper('#c49a62', t.cover), 0, y - 0.6, 0, g);
        add(new T.BoxGeometry(0.14, y - 0.6, 0.06), '#5b5e63', 0, (y - 0.6) / 2, 0.06, g);
        add(new T.BoxGeometry(1.6, 0.6, 0.6), '#5b5e63', t.x, 0.3, t.z);
        swingers.push({ g, lean: Math.asin(SWING.reach / (y - 0.6)) });
        continue;
      }
      add(sheet(), paper('#c49a62', t.cover), t.x, y, t.z);
      for (const e of [-1, 1]) add(new T.BoxGeometry(0.1, y - 0.6, 0.06), '#d9b98a', t.x + e * 0.5, (y - 0.6) / 2, t.z + 0.06);
      if (t.noshoot) add(sheet(), paper('#f3f2ec'), t.x + t.noshoot.dx, y + t.noshoot.dy, t.z - 0.15);
    }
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
  // down: how far you're looking down, in radians.
  function draw(pos, screen, seconds, down = 0) {
    const w = innerWidth, h = innerHeight, ratio = renderer.getPixelRatio();
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) renderer.setSize(w, h, false);
    const W = screen.width, H = W * h / w, k = NEAR / screen.distance;
    const low = BELOW_EYES * H;
    camera.projectionMatrix.makePerspective((-W / 2 - screen.side) * k, (W / 2 - screen.side) * k, (H / 2 - low) * k, (-H / 2 - low) * k, NEAR, 200);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.position.set(pos.x, EYE, -pos.z);
    camera.rotation.set(-down, -facing(stage, pos), 0, 'YXZ');
    for (const s of swingers) s.g.rotation.z = s.lean * Math.sin(seconds * 2 * Math.PI / SWING.seconds);
    renderer.render(scene, camera);
  }

  return {
    load, showMarks, draw, camera,
    dispose() { clear(); renderer.dispose(); renderer.forceContextLoss(); },
  };
}

// A USPSA-size target: 18 by 30 inches, with a 6 by 11 inch A-zone and a 4 by 2 inch head box.
function paper(color, cover) {
  const c = document.createElement('canvas');
  c.width = 360; c.height = 600;
  const g = c.getContext('2d');
  g.beginPath();
  [[120, 0], [240, 0], [240, 120], [300, 120], [360, 200], [360, 440], [270, 600], [90, 600], [0, 440], [0, 200], [60, 120], [120, 120]]
    .forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fillStyle = color;
  g.fill();
  if (cover) { g.save(); g.clip(); g.fillStyle = '#1d1d1f'; g.fillRect(0, 300, 360, 300); g.restore(); }
  g.strokeStyle = '#00000030';
  g.lineWidth = 2;
  g.strokeRect(120, 140, 120, 220);
  g.strokeRect(140, 40, 80, 40);
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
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
