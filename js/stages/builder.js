// The stage builder: a map you lay a stage out on, and a panel for whatever is selected.
// What a stage may contain and the checks on it are in custom.js.
//
// Every change makes a new copy of the stage (see change()), because rules.js remembers what
// it worked out for each stage and target it was given.
import { wallBoxes, visibleFrom, isSteel, keepInside, roundsFor, stageRounds, BARREL_R, SHOULDERS, WALL_HEIGHT } from './rules.js';
import { CARD, COVERS, openPoints, legal } from './targets.js';
import { START, PROCEDURE } from './brief.js';
import { floorText, dimensions, dimsRoom } from './room.js';
import {
  TYPES, LIMITS, MAX_ITEMS, MAX_NOSHOOTS, MAX_BOXES, SCORING, clamp, blankStage, cleanStage, copyStage, finish, fitBox, fitPort, nextId, nextBox,
} from './custom.js';

const UNDO = 100;
const CHECK_MS = 200;    // after the last change
const TOOLS = [
  ['paper', 'Paper'], ['swinger', 'Swinger'], ['steel', 'Mini popper'], ['popper', 'Popper'], ['noshoot', 'No-shoot'],
  ['wall', 'Wall'], ['port', 'Wall with port'], ['barrel', 'Barrel'], ['box', 'Shooting box'],
];
const LISTS = { target: 'targets', noshoot: 'noshoots', wall: 'walls', barrel: 'barrels', box: 'boxes' };
const FRONT = [{ x: 20, y: 10 }, { x: -20, y: 10 }, { x: 0, y: 40 }]; // where new no-shoots go
const half = v => Math.round(v * 2) / 2;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const object = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

// What's being built now. It stays while you walk the stage or look at another tab.
let now = null;

// Unfinished work is saved on this device as you go, under the address it was opened from.
const drafts = app => object(app.store.get('stage-drafts', {}));
function keepDraft(app, key, stage) {
  const { [key]: old, ...rest } = drafts(app);
  if (stage) app.store.set('stage-drafts', { ...rest, [key]: stage });
  else if (old) app.store.set('stage-drafts', rest);
}

// Put new contents in a box. If only words and values differ, the elements that are there are
// kept, so a button you're halfway through pressing still works. Returns whether they were.
function refill(box, html) {
  const next = document.createElement('div');
  next.innerHTML = html;
  const all = el => { const w = document.createTreeWalker(el), out = []; while (w.nextNode()) out.push(w.currentNode); return out; };
  const a = all(box), b = all(next);
  if (a.length !== b.length || a.some((n, i) => n.nodeName !== b[i].nodeName)) { box.innerHTML = html; return false; }
  a.forEach((n, i) => {
    const m = b[i];
    if (n.nodeType !== 1) { if (n.data !== m.data) n.data = m.data; return; }
    for (const { name } of [...n.attributes]) if (!m.hasAttribute(name)) n.removeAttribute(name);
    for (const { name, value } of m.attributes) if (n.getAttribute(name) !== value) n.setAttribute(name, value);
    if (n.matches('input, select, textarea')) { if (n.value !== m.value) n.value = m.value; n.checked = m.checked; }
  });
  return true;
}

// own: your saved stage, when changing one. from: the stage to copy, when starting from one.
// start() is how far from the screen you stand, open(stage) walks it, save(stage) and remove() change your list.
export function renderBuilder(app, { key, own, from, back, start, open, save, remove }) {
  if (now?.key !== key) {
    const saved = cleanStage(drafts(app)[key]);
    now = {
      key, stage: saved || (own ? structuredClone(own) : from ? copyStage(from) : blankStage()),
      dirty: !!saved, undo: [], tag: '', sel: null, you: null, warnings: [],
    };
  }
  const s = now;
  s.you ??= { ...s.stage.start };

  app.view(`
    <a class="back" href="${back}">‹ Back</a>
    <h2 class="title">${own ? 'Edit stage' : from ? 'Copy stage' : 'New stage'}</h2>
    <div class="builder">
      <div class="b-left">
        <div class="b-tools" role="group" aria-label="Add to the stage">${TOOLS.map(([k, name]) => `<button type="button" class="small-btn" data-add="${k}">${name}</button>`).join('')}</div>
        <svg class="stage-map b-map" tabindex="0" role="application" aria-label="The stage from above. Drag things to move them, or use the arrow keys on what's selected."></svg>
        <p class="map-key b-key"><span class="k-you"></span> <b>Drag the blue dot to see what you can shoot from a spot.</b></p>
        <div class="b-checks" role="status"></div>
      </div>
      <div class="b-right">
        <div class="b-panel form"></div>
        <p class="error" role="alert" hidden></p>
        <div class="form-actions b-actions">
          <button type="button" class="ghost" data-do="undo">Undo</button>
          <button type="button" class="ghost" data-do="walk">Walk it</button>
          <button type="button" class="go" data-do="save">Save stage</button>
        </div>
        <p class="hint" data-dirty></p>
        <div class="b-more">
          <button type="button" class="link" data-do="discard">Discard changes</button>
          ${own ? '<button type="button" class="link b-delete" data-do="delete">Delete stage</button>' : ''}
        </div>
      </div>
    </div>`);
  const root = document.querySelector('.builder'), q = x => root.querySelector(x);
  const map = q('.b-map'), panel = q('.b-panel');

  // ---------- changing the stage ----------
  // tag: changes in a row with the same tag undo together, like the letters of a name.
  function change(edit, tag = '') {
    const next = structuredClone(s.stage);
    edit(next);
    remember(tag);
    s.stage = next;
    s.dirty = true;
    changed();
  }
  function remember(tag) {
    if (!tag || tag !== s.tag) s.undo = [...s.undo.slice(1 - UNDO), s.stage];
    s.tag = tag;
  }
  let timer = 0;
  function changed() {
    s.you = keepInside(s.stage, s.you);
    if (s.sel && s.sel.kind !== 'start' && !item(s.stage)) s.sel = null;
    keepDraft(app, key, s.dirty ? s.stage : null);
    q('.error').hidden = true;
    clearTimeout(timer);
    timer = setTimeout(() => root.isConnected && check(), CHECK_MS);
    draw();
  }
  function check() {
    clearTimeout(timer);
    const done = finish(s.stage, start());
    s.warnings = done.warnings;
    const n = s.stage.targets.length;
    q('.b-checks').innerHTML = `<p>${n ? `${plural(stageRounds(s.stage), 'round')}, ${plural(n, 'target')}. Par for a Grandmaster is about ${done.stage.par} seconds. It needs ${floorText(s.stage)} of floor.` : 'Add a target to get started.'}</p>
      ${s.warnings.length ? `<ul>${s.warnings.map(w => `<li>${w}</li>`).join('')}</ul>` : n ? '<p>Every target can be shot and fits on screen.</p>' : ''}`;
    q('.b-checks').classList.toggle('bad', s.warnings.length > 0);
    return done.stage;
  }
  const item = (stage, sel = s.sel) => (sel?.kind === 'start' ? stage.start : sel ? stage[LISTS[sel.kind]][sel.i] : null);
  const select = (kind, i = 0) => { s.sel = kind ? { kind, i } : null; s.tag = ''; draw(); };

  function moveTo(stage, sel, x, z) {
    const o = item(stage, sel);
    if (sel.kind === 'start') { stage.start = keepInside(stage, { x, z }); return; }
    if (sel.kind === 'box') {
      const w = o.x1 - o.x0, d = o.z1 - o.z0;
      Object.assign(o, fitBox(stage.area, { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 }));
      return;
    }
    x = clamp(x, LIMITS.x);
    z = clamp(z, LIMITS.z);
    if (sel.kind === 'barrel') { stage.barrels[sel.i] = [x, z]; return; }
    if (o.port) o.port.x += x - o.x;
    Object.assign(o, { x, z });
  }
  function spotOf(stage, sel) {
    const o = item(stage, sel);
    if (sel.kind === 'barrel') return { x: o[0], z: o[1] };
    if (sel.kind === 'box') return { x: (o.x0 + o.x1) / 2, z: (o.z0 + o.z1) / 2 };
    return { x: o.x, z: o.z };
  }
  // Pull one end of a wall. The other end stays put.
  function pullWall(w, end, p) {
    const a = (w.turn || 0) * Math.PI / 180, c = Math.cos(a) * w.w / 2, d = Math.sin(a) * w.w / 2;
    const fixed = { x: w.x - end * c, z: w.z - end * d };
    const turn = Math.round(Math.atan2((p.z - fixed.z) * end, (p.x - fixed.x) * end) * 36 / Math.PI) * 5;
    const long = clamp(half(Math.hypot(p.x - fixed.x, p.z - fixed.z)), LIMITS.wall), t = turn * Math.PI / 180;
    const x = clamp(fixed.x + end * Math.cos(t) * long / 2, LIMITS.x), z = clamp(fixed.z + end * Math.sin(t) * long / 2, LIMITS.z);
    const shift = w.port ? w.port.x - w.x : 0;
    Object.assign(w, { x, z, w: long });
    if (turn) w.turn = turn; else delete w.turn;
    if (w.port) fitPort(w, { ...w.port, x: x + shift });
  }
  function resizeArea(stage, wide, deep) {
    const a = stage.area, mid = (a.x0 + a.x1) / 2;
    wide = clamp(wide, LIMITS.wide);
    a.x0 = mid - wide / 2;
    a.x1 = mid + wide / 2;
    a.z1 = a.z0 + clamp(deep, LIMITS.deep);
    stage.start = keepInside(stage, stage.start);
    for (const b of stage.boxes) Object.assign(b, fitBox(a, b));
  }

  // ---------- adding ----------
  function add(tool) {
    const kind = Object.hasOwn(TYPES, tool) ? 'target' : tool === 'port' ? 'wall' : tool;
    const have = s.stage[LISTS[kind]], most = kind === 'box' ? MAX_BOXES : MAX_ITEMS;
    if (have.length >= most) return fail(`That's the most you can add: ${most}.`);
    change(stage => {
      const a = stage.area, mid = (a.x0 + a.x1) / 2;
      const taken = Object.keys(LISTS).filter(k => k !== 'box').flatMap(k => stage[LISTS[k]].map((_, i) => spotOf(stage, { kind: k, i })));
      // The first free place, working out from the middle.
      const free = (z, gap, list = taken) => {
        for (let r = 0; ; r++) {
          for (const side of [0, 1, -1, 2, -2, 3, -3]) {
            const p = { x: clamp(mid + side * gap, LIMITS.x), z: clamp(z + r * 2, LIMITS.z) };
            if (r > 40 || !list.some(o => Math.hypot(o.x - p.x, o.z - p.z) < gap * 0.8)) return p;
          }
        }
      };
      if (kind === 'target') stage.targets.push({ id: nextId(stage, tool), type: tool, ...free(Math.max(24, a.z1 + 10), 3) });
      else if (kind === 'noshoot') stage.noshoots.push(free(Math.max(22, a.z1 + 8), 3));
      else if (kind === 'barrel') stage.barrels.push(Object.values(free(a.z1 + 4, 2)));
      else if (kind === 'wall') {
        const w = { ...free(a.z1 + 2, 7), w: tool === 'port' ? 8 : 5 };
        if (tool === 'port') fitPort(w, {});
        stage.walls.push(w);
      } else {
        const n = stage.boxes.length, x = a.x0 + (n * 4) % Math.max(3, a.x1 - a.x0 - 3);
        stage.boxes.push({ id: nextBox(stage), ...fitBox(a, { x0: x, x1: x + 3, z0: a.z0, z1: a.z0 + 3 }) });
      }
    });
    select(kind, s.stage[LISTS[kind]].length - 1);
    map.scrollIntoView({ block: 'nearest' });
  }
  function duplicate() {
    const { kind } = s.sel;
    if (s.stage[LISTS[kind]].length >= (kind === 'box' ? MAX_BOXES : MAX_ITEMS)) return fail('There\'s no room for another one.');
    const sel = { kind, i: s.stage[LISTS[kind]].length };
    change(stage => {
      const copy = structuredClone(item(stage)), at = spotOf(stage, s.sel);
      if (kind === 'target') copy.id = nextId(stage, copy.type);
      if (kind === 'box') copy.id = nextBox(stage);
      stage[LISTS[kind]].push(copy);
      const by = kind === 'wall' ? Math.max(3, copy.w) : kind === 'barrel' ? 2 : 3;
      moveTo(stage, sel, at.x + (at.x + by > LIMITS.x[1] ? -by : by), at.z);
    });
    select(kind, sel.i);
  }
  function removeItem() {
    if (!s.sel || s.sel.kind === 'start') return;
    const { kind, i } = s.sel;
    s.sel = null;
    change(stage => {
      const [gone] = stage[LISTS[kind]].splice(i, 1);
      if (kind === 'box') for (const t of stage.targets) if (t.only === gone.id) delete t.only;
    });
  }
  function undo() {
    if (!s.undo.length) return;
    s.stage = s.undo.pop();
    s.tag = '';
    s.dirty = s.undo.length > 0 || s.dirty;
    changed();
  }

  // ---------- the map ----------
  function draw() { drawBuilderMap(); drawPanel(); drawActions(); }
  function drawActions() {
    q('[data-do="undo"]').disabled = !s.undo.length;
    q('[data-do="walk"]').disabled = !s.stage.targets.length;
    q('[data-do="discard"]').hidden = !s.dirty;
    q('[data-dirty]').textContent = s.dirty ? 'Not saved yet. Your changes stay here until you save or discard them.' : '';
  }
  function fitMap() {
    const t = s.stage, xs = [t.area.x0, t.area.x1, ...['targets', 'noshoots'].flatMap(k => t[k].map(o => o.x)), ...t.barrels.map(b => b[0]),
      ...t.walls.flatMap(w => { const r = Math.abs(Math.cos((w.turn || 0) * Math.PI / 180)) * w.w / 2; return [w.x - r, w.x + r]; })];
    const far = Math.max(32, t.area.z1, ...['targets', 'noshoots', 'walls'].flatMap(k => t[k].map(o => o.z)), ...t.barrels.map(b => b[1])) + 5;
    const deep = far - Math.min(0, t.area.z0), high = deep + dimsRoom(deep), size = map.getBoundingClientRect();
    // At least wide enough to fill the box it's in.
    const wide = Math.max(14, ...xs.map(x => Math.abs(x) + 4), high * size.width / size.height / 2 || 0);
    map.setAttribute('viewBox', `${-wide} ${-far} ${wide * 2} ${high}`);
  }
  function drawBuilderMap() {
    if (!drag) fitMap();
    const t = s.stage, a = t.area, box = map.viewBox.baseVal, right = box.x + box.width;
    const on = (kind, i) => (s.sel?.kind === kind && s.sel.i === i ? ' on' : '');
    const tag = (kind, i) => `data-kind="${kind}" data-i="${i}"`;
    const handle = (x, z, name) => `<rect class="b-handle" data-handle="${name}" x="${x - 0.55}" y="${-z - 0.55}" width="1.1" height="1.1"/>`;
    const sees = visibleFrom(t, s.you);
    const lines = [];
    for (let z = 15; z < -box.y; z += 15) lines.push(`<line class="b-grid" x1="${box.x}" x2="${right}" y1="${-z}" y2="${-z}"/><text class="b-yards" x="${right - 1.6}" y="${-z - 0.8}">${z / 3} yd</text>`);
    let handles = s.sel ? '' : handle(a.x1, a.z1, 'area');
    const picked = item(t);
    if (s.sel?.kind === 'box') handles = handle(picked.x1, picked.z1, 'box');
    if (s.sel?.kind === 'wall') {
      const r = (picked.turn || 0) * Math.PI / 180, x = Math.cos(r) * picked.w / 2, z = Math.sin(r) * picked.w / 2;
      handles = handle(picked.x - x, picked.z - z, 'left') + handle(picked.x + x, picked.z + z, 'right');
    }
    map.innerHTML = `${lines.join('')}
      <rect class="m-area${t.boxes.length ? ' loose' : ''}" x="${a.x0}" y="${-a.z1}" width="${a.x1 - a.x0}" height="${a.z1 - a.z0}"/>
      ${dimensions(t, box.height)}
      ${t.boxes.map((b, i) => `<g class="b-box${on('box', i)}" ${tag('box', i)}><rect class="m-box" x="${b.x0}" y="${-b.z1}" width="${b.x1 - b.x0}" height="${b.z1 - b.z0}"/><text x="${(b.x0 + b.x1) / 2}" y="${-b.z1 + 0.9}">${b.id}</text></g>`).join('')}
      ${t.walls.map((w, i) => `<g class="b-wall${on('wall', i)}" ${tag('wall', i)}${w.turn ? ` transform="rotate(${-w.turn} ${w.x} ${-w.z})"` : ''}>
        <rect class="b-hit" x="${w.x - w.w / 2}" y="${-w.z - 1}" width="${w.w}" height="2"/>
        ${(w.port ? wallBoxes(w).slice(0, 2) : wallBoxes(w)).map(b => `<rect class="m-wall" x="${b.x0}" y="${-w.z - 0.3}" width="${b.x1 - b.x0}" height="0.6"/>`).join('')}</g>`).join('')}
      ${t.barrels.map(([x, z], i) => `<g class="b-barrel${on('barrel', i)}" ${tag('barrel', i)}><circle class="m-barrel" cx="${x}" cy="${-z}" r="${BARREL_R}"/></g>`).join('')}
      ${t.targets.filter(o => sees.includes(o.id)).map(o => `<line class="b-sight" x1="${s.you.x}" y1="${-s.you.z}" x2="${o.x}" y2="${-o.z}"/>`).join('')}
      <g class="b-start${on('start', 0)}" ${tag('start', 0)}><rect class="b-hit" x="${t.start.x - 1.4}" y="${-t.start.z - 1}" width="2.8" height="3.4"/><rect class="m-start" x="${t.start.x - 1.2}" y="${-t.start.z - 0.35}" width="2.4" height="0.7"/>
        <text class="m-label" x="${t.start.x}" y="${-t.start.z + 1.9}">START</text></g>
      ${t.noshoots.map((n, i) => `<g class="b-white${on('noshoot', i)}" ${tag('noshoot', i)}><circle class="b-hit" cx="${n.x}" cy="${-n.z}" r="1.5"/><circle class="m-noshoot" cx="${n.x}" cy="${-n.z}" r="0.8"/></g>`).join('')}
      ${t.targets.map((o, i) => `<g class="m-target${sees.includes(o.id) ? ' seen' : ''}${on('target', i)}" ${tag('target', i)}><circle cx="${o.x}" cy="${-o.z}" r="1.05"/><text x="${o.x}" y="${-o.z}">${o.id}</text>
        ${o.cover ? `<circle class="m-cover" cx="${o.x + 0.95}" cy="${-o.z - 0.85}" r="0.42"/>` : ''}${o.noshoots ? `<circle class="m-noshoot" cx="${o.x - 0.95}" cy="${-o.z - 0.85}" r="0.42"/>` : ''}</g>`).join('')}
      <g class="b-you" data-you><circle class="b-hit" cx="${s.you.x}" cy="${-s.you.z}" r="1.5"/><circle class="b-dot" cx="${s.you.x}" cy="${-s.you.z}" r="0.7"/></g>
      ${handles}`;
  }

  // Dragging. It moves by how far the pointer went, so things don't jump to the pointer.
  let drag = null;
  const pointIn = (svg, e) => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
  map.onpointerdown = e => {
    if (e.button || drag) return;
    e.preventDefault();
    map.focus({ preventScroll: true });
    const p = pointIn(map, e), handleEl = e.target.closest('[data-handle]'), el = e.target.closest('[data-kind]');
    const begin = d => { drag = { ...d, x: p.x, z: -p.y, before: s.stage, moved: false }; map.setPointerCapture(e.pointerId); };
    if (handleEl) begin({ handle: handleEl.dataset.handle });
    else if (e.target.closest('[data-you]')) begin({ you: { ...s.you } });
    else if (el) {
      const sel = { kind: el.dataset.kind, i: Number(el.dataset.i) };
      begin({ sel, at: spotOf(s.stage, sel) });
      select(sel.kind, sel.i);
    } else select(null);
  };
  map.onpointermove = e => {
    if (!drag) return;
    const p = pointIn(map, e), dx = p.x - drag.x, dz = -p.y - drag.z;
    if (!drag.moved && Math.hypot(dx, dz) < 0.25) return; // a tap that wobbled
    drag.moved = true;
    if (drag.you) { s.you = keepInside(s.stage, { x: drag.you.x + dx, z: drag.you.z + dz }); return drawBuilderMap(); }
    const next = structuredClone(drag.before), at = { x: half(p.x), z: half(-p.y) }, a = next.area;
    if (drag.sel) moveTo(next, drag.sel, half(drag.at.x + dx), half(drag.at.z + dz));
    else if (drag.handle === 'area') resizeArea(next, Math.round((p.x - (a.x0 + a.x1) / 2) * 2), half(-p.y - a.z0));
    else if (drag.handle === 'box') { const b = item(next); Object.assign(b, fitBox(a, { ...b, x1: Math.min(at.x, a.x1), z1: Math.min(at.z, a.z1) })); }
    else pullWall(item(next), drag.handle === 'right' ? 1 : -1, { x: p.x, z: -p.y });
    s.stage = next;
    s.you = keepInside(next, s.you);
    drawBuilderMap();
    drawPanel();
  };
  map.onpointerup = map.onpointercancel = () => {
    if (!drag) return;
    const { before, you, moved } = drag;
    drag = null;
    if (!moved || you) return drawBuilderMap();
    const after = s.stage;
    s.stage = before;
    s.tag = '';
    change(stage => { Object.assign(stage, after); });
  };
  map.onkeydown = e => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (e.ctrlKey || e.metaKey || e.altKey || !s.sel) return;
    if (step) {
      e.preventDefault();
      const by = e.shiftKey ? 3 : 0.5, at = spotOf(s.stage, s.sel);
      change(stage => moveTo(stage, s.sel, at.x + step[0] * by, at.z + step[1] * by), `nudge-${s.sel.kind}-${s.sel.i}`);
    } else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeItem(); }
    else if (e.key === 'Escape') select(null);
  };

  // ---------- the panel ----------
  const number = (name, label, value, [min, max], step = 0.5) => `<label>${label}<input type="number" inputmode="decimal" data-num="${name}" min="${min}" max="${max}" step="${step}" value="${Math.round(value * 100) / 100}"></label>`;
  const choice = (name, label, value, options) => `<label>${label}<select data-pick="${name}">${options.map(([v, text]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${text}</option>`).join('')}</select></label>`;
  const place = (o, zLimits = LIMITS.z) => `<div class="two">${number('x', 'Feet right of center', o.x, LIMITS.x)}${number('z', 'Feet downrange', o.z, zLimits)}</div>`;
  const NAMES = { noshoot: 'No-shoot', wall: 'Wall', barrel: 'Barrel', start: 'Start mark' };

  function drawPanel() {
    // Keep your place when the panel is redrawn around you.
    const f = document.activeElement, was = panel.contains(f) && Object.entries(f.dataset)[0];
    if (was && f.matches('[data-text]') && s.tag === `text-${f.dataset.text}`) return;
    if (!refill(panel, s.sel ? itemPanel() : stagePanel()) && was) panel.querySelector(`[data-${was[0]}="${CSS.escape(was[1])}"]`)?.focus({ preventScroll: true });
  }
  function stagePanel() {
    const t = s.stage, a = t.area, b = t.brief || {};
    const chips = [['start', 0, 'Start'], ...Object.keys(LISTS).flatMap(k => t[LISTS[k]].map((o, i) => [k, i, k === 'target' ? o.id : k === 'box' ? `Box ${o.id}` : `${NAMES[k]} ${i + 1}`]))];
    return `
      <label>Name<input data-text="title" maxlength="60" autocomplete="off" value="${app.esc(t.title)}"></label>
      <label>Description<input data-text="about" maxlength="200" autocomplete="off" value="${app.esc(t.about)}" placeholder="One line for the list"></label>
      <h3 class="group-name">${t.boxes.length ? 'Area you can walk in' : 'Shooting area'}</h3>
      <div class="two">${number('wide', 'Feet wide', a.x1 - a.x0, LIMITS.wide, 1)}${number('deep', 'Feet deep', a.z1 - a.z0, LIMITS.deep)}</div>
      <h3 class="group-name">Stage brief</h3>
      <label>Start position<textarea data-text="start" maxlength="1000" rows="2" placeholder="${app.esc(START)}">${app.esc(b.start || '')}</textarea></label>
      <label>Procedure<textarea data-text="procedure" maxlength="1000" rows="3" placeholder="${app.esc(PROCEDURE)}">${app.esc(b.procedure || '')}</textarea></label>
      <label>Notes<textarea data-text="notes" maxlength="1000" rows="2" placeholder="Anything else a shooter should know">${app.esc(b.notes || '')}</textarea>
        <small>Leave a box empty to use the gray text. Rounds, points and targets are filled in for you.</small></label>
      ${choice('scoring', 'Scoring', t.scoring || SCORING[0], SCORING.map(x => [x, x]))}
      <h3 class="group-name">On the stage</h3>
      <div class="st-chips">${chips.map(([k, i, name]) => `<button type="button" data-select="${k}-${i}">${name}</button>`).join('')}</div>`;
  }
  function itemPanel() {
    const { kind } = s.sel, o = item(s.stage);
    const head = `<div class="b-head"><h3>${kind === 'target' ? `${TYPES[o.type]} ${o.id}` : kind === 'box' ? `Shooting box ${o.id}` : NAMES[kind]}</h3>
      <button type="button" class="small-btn" data-do="done">Done</button></div>`;
    const foot = `<div class="b-item-actions"><button type="button" class="small-btn" data-do="duplicate">Duplicate</button><button type="button" class="small-btn" data-do="remove">Remove</button></div>`;
    if (kind === 'start') return `${head}${place(o, [s.stage.area.z0, s.stage.area.z1])}<p class="hint">Where the shooter stands at the beep.</p>`;
    if (kind === 'barrel') return head + place({ x: o[0], z: o[1] }) + foot;
    if (kind === 'box') {
      const at = spotOf(s.stage, s.sel);
      return `${head}${place(at, [s.stage.area.z0, s.stage.area.z1])}<div class="two">${number('box-wide', 'Feet wide', o.x1 - o.x0, LIMITS.box)}${number('box-deep', 'Feet deep', o.z1 - o.z0, LIMITS.box)}</div>
        <p class="hint">With boxes on the stage, you can only shoot from inside one. You can still walk anywhere in the dashed area.</p>${foot}`;
    }
    if (kind === 'wall') {
      const p = o.port;
      return `${head}${place(o)}
        <div class="two">${number('w', 'Feet long', o.w, LIMITS.wall)}${number('h', 'Feet high', o.h ?? WALL_HEIGHT, LIMITS.wallHeight)}</div>
        ${number('turn', 'Turned, in degrees (90 runs downrange)', o.turn || 0, LIMITS.wallTurn, 5)}
        <label class="check"><input type="checkbox" data-check="port" ${p ? 'checked' : ''}> Port to shoot through</label>
        ${p ? `<div class="two">${number('port-x', 'Port, feet right of the wall\'s middle', p.x - o.x, [-20, 20])}${number('port-y', 'Height of its middle, feet', p.y, LIMITS.portMiddle)}</div>
        <div class="two">${number('port-w', 'Port width, feet', p.w, LIMITS.portWidth, 0.1)}${number('port-h', 'Port height, feet', p.h, LIMITS.portHeight, 0.1)}</div>
        <p class="hint">You shoot standing, with your eyes 5.5 feet up.</p>` : ''}${foot}`;
    }
    const turn = number('turn', 'Turned, in degrees', o.turn || 0, LIMITS.turn, 5);
    if (kind === 'noshoot') return `${head}${place(o)}<div class="two">${number('y', 'Shoulder height, feet', o.y ?? SHOULDERS, LIMITS.shoulders)}${turn}</div>
      <p class="hint">This one stands by itself. To hang a no-shoot on a target, select the target.</p>${foot}`;
    const steel = isSteel(o), boxes = s.stage.boxes;
    return `${head}
      ${choice('type', 'Kind', o.type, Object.entries(TYPES))}${place(o)}
      ${steel ? '' : `<div class="two">${number('y', 'Shoulder height, feet', o.y ?? SHOULDERS, o.type === 'swinger' ? LIMITS.swingerShoulders : LIMITS.shoulders)}${o.type === 'swinger' ? '' : turn}</div>
      ${choice('cover', 'Hard cover', o.cover || '', [['', 'None'], ...Object.entries(COVERS).map(([k, c]) => [k, c.name])])}
      ${cardPicture(o)}`}
      <div class="two">${number('shots', 'Shots needed', roundsFor(o), LIMITS.shots, 1)}
      ${boxes.length ? choice('only', 'Shoot it from', o.only || '', [['', 'Any box'], ...boxes.map(b => [b.id, `Box ${b.id} only`])]) : ''}</div>${foot}`;
  }
  // The target up close, with its hard cover and the no-shoots hung in front of it.
  function cardPicture(t) {
    const points = shape => shape.map(p => p.join()).join(' '), p = openPoints(t), front = t.noshoots || [];
    const share = (n, all) => Math.round(n / all * 100);
    return `<div class="b-card">
      <svg viewBox="-52 -22 104 122" role="img" aria-label="${t.id} up close">
        <polygon class="c-card" points="${points(CARD.edge)}"/>
        <clipPath id="card-clip"><polygon points="${points(CARD.edge)}"/></clipPath>
        ${t.cover ? COVERS[t.cover].shapes.map(x => `<polygon class="c-black" clip-path="url(#card-clip)" points="${points(x)}"/>`).join('') : ''}
        ${[CARD.bodyC, CARD.bodyA, CARD.headA].map(x => `<polygon class="c-line" points="${points(x)}"/>`).join('')}
        ${front.map((n, i) => `<polygon class="c-white" data-front="${i}" transform="translate(${n.x} ${n.y})${n.flip ? ' translate(0 75) scale(1 -1)' : ''}" points="${points(CARD.edge)}"/>`).join('')}
      </svg>
      <p class="hint${legal(t) ? '' : ' st-warn'}">Lower A-zone ${share(p.body.length, p.bodyAll)}% open, upper ${share(p.head.length, p.headAll)}%.${legal(t) ? '' : ' That\'s under USPSA\'s minimum.'}</p>
      ${front.map((n, i) => `<div class="b-front"><strong>No-shoot ${i + 1}</strong>
        <button type="button" class="small-btn" data-flip="${i}">Flip</button><button type="button" class="small-btn" data-unhang="${i}">Remove</button>
        <div class="two">${number(`front-x-${i}`, 'Right, cm', n.x, LIMITS.noshootX, 1)}${number(`front-y-${i}`, 'Down, cm', n.y, LIMITS.noshootY, 1)}</div></div>`).join('')}
      ${front.length ? '<p class="hint">Drag a no-shoot in the picture to move it.</p>' : ''}
      ${front.length < MAX_NOSHOOTS ? '<button type="button" class="ghost" data-do="hang">Hang a no-shoot in front</button>' : ''}</div>`;
  }

  // Typed numbers and choices, by the name of their field.
  function setNumber(name, v) {
    const [, front, axis, i] = name.match(/^(front)-(x|y)-(\d)$/) || [];
    change(stage => {
      const o = item(stage), at = s.sel && spotOf(stage, s.sel);
      if (name === 'wide') resizeArea(stage, v, stage.area.z1 - stage.area.z0);
      else if (name === 'deep') resizeArea(stage, stage.area.x1 - stage.area.x0, v);
      else if (name === 'x') moveTo(stage, s.sel, v, at.z);
      else if (name === 'z') moveTo(stage, s.sel, at.x, v);
      else if (name === 'box-wide') Object.assign(o, fitBox(stage.area, { ...o, x1: o.x0 + v }));
      else if (name === 'box-deep') Object.assign(o, fitBox(stage.area, { ...o, z1: o.z0 + v }));
      else if (front) o.noshoots[i][axis] = v;
      else if (name.startsWith('port-')) { const k = name.slice(5); fitPort(o, { ...o.port, [k]: k === 'x' ? o.x + v : v }); }
      else {
        // Leave out anything that's back to its usual value.
        const usual = { y: SHOULDERS, h: WALL_HEIGHT, turn: 0, shots: isSteel(o) ? 1 : 2 }[name];
        if (v === usual) delete o[name]; else o[name] = v;
        if (o.port) fitPort(o, o.port);
      }
    });
  }
  function setChoice(name, v) {
    change(stage => {
      const o = item(stage);
      if (name === 'scoring') { if (v === SCORING[0]) delete stage.scoring; else stage.scoring = v; }
      else if (name === 'type') {
        // S1 stays S1 between the two poppers. Otherwise the letter changes with the kind.
        const id = isSteel(o) && isSteel({ type: v }) ? o.id : nextId({ targets: stage.targets.filter(x => x !== o) }, v);
        for (const k of Object.keys(o)) if (!['x', 'z', 'only'].includes(k) && isSteel({ type: v })) delete o[k];
        Object.assign(o, { id, type: v });
        if (v === 'swinger') { delete o.turn; if (o.y < LIMITS.swingerShoulders[0]) delete o.y; }
      } else if (v) o[name] = v; else delete o[name];
    });
  }
  function hang() {
    change(stage => {
      const o = item(stage), has = o.noshoots || [];
      o.noshoots = [...has, { ...(FRONT.find(f => !has.some(n => Math.hypot(n.x - f.x, n.y - f.y) < 10)) || FRONT[0]) }];
    });
  }
  const unhang = i => change(stage => { const o = item(stage); o.noshoots.splice(i, 1); if (!o.noshoots.length) delete o.noshoots; });

  panel.oninput = e => {
    const k = e.target.dataset.text;
    if (!k) return;
    change(stage => {
      if (k === 'title' || k === 'about') stage[k] = e.target.value;
      else stage.brief = { ...stage.brief, [k]: e.target.value };
    }, `text-${k}`);
  };
  panel.onchange = e => {
    const f = e.target, d = f.dataset;
    if (d.num) {
      const v = Number(f.value), lo = Number(f.min), hi = Number(f.max);
      if (f.value === '' || !Number.isFinite(v)) return drawPanel();
      if (v < lo || v > hi) app.notice(`Use a number from ${lo} to ${hi}.`, { timeout: 4000 });
      setNumber(d.num, d.num === 'shots' ? Math.round(clamp(v, [lo, hi])) : clamp(v, [lo, hi]));
    } else if (d.pick) setChoice(d.pick, f.value);
    else if (d.check) change(stage => { const w = item(stage); if (f.checked) fitPort(w, {}); else delete w.port; });
  };
  // Dragging a no-shoot in the target's picture. The picture is redrawn as it moves, so the
  // panel, which stays, holds the pointer.
  let hung = null;
  panel.onpointerdown = e => {
    const el = e.target.closest('[data-front]');
    if (!el) return;
    e.preventDefault();
    const i = Number(el.dataset.front), n = item(s.stage).noshoots[i], svg = el.ownerSVGElement;
    hung = { i, n, to: svg.getScreenCTM().inverse(), before: s.stage };
    hung.p = new DOMPoint(e.clientX, e.clientY).matrixTransform(hung.to);
    panel.setPointerCapture(e.pointerId);
  };
  panel.onpointermove = e => {
    if (!hung) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(hung.to), next = structuredClone(hung.before);
    Object.assign(item(next).noshoots[hung.i], {
      x: clamp(Math.round(hung.n.x + p.x - hung.p.x), LIMITS.noshootX), y: clamp(Math.round(hung.n.y + p.y - hung.p.y), LIMITS.noshootY),
    });
    s.stage = next;
    draw();
  };
  panel.onpointerup = panel.onpointercancel = () => {
    if (!hung) return;
    const { before } = hung, after = s.stage;
    hung = null;
    if (after === before) return;
    s.stage = before;
    s.tag = '';
    change(stage => { Object.assign(stage, after); });
  };

  // ---------- buttons ----------
  function fail(text) {
    const box = q('.error');
    box.textContent = text;
    box.hidden = false;
    box.scrollIntoView({ block: 'nearest' });
  }
  function leave(hash) {
    keepDraft(app, key, null);
    now = null;
    location.hash = hash;
  }
  const acts = {
    undo,
    duplicate,
    remove: removeItem,
    done: () => select(null),
    hang,
    walk: () => open(cleanStage({ ...check(), title: s.stage.title.trim() || 'New stage' })),
    save: () => {
      const title = s.stage.title.trim();
      if (!s.stage.targets.length) return fail('Add at least one target.');
      if (!title) {
        select(null);
        fail('Give the stage a name.');
        return panel.querySelector('[data-text="title"]').focus();
      }
      const done = cleanStage({ ...check(), title });
      save(done);
      leave(`#/stage/${done.id}`);
    },
    discard: () => {
      if (!confirm(own ? 'Discard your changes to this stage?' : 'Discard this stage?')) return;
      leave(back);
    },
    delete: () => {
      if (!confirm(`Delete "${own.title}"? Its plan and run history go too.`)) return;
      remove();
      leave('#/stages');
    },
  };
  root.onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.add) add(d.add);
    else if (d.do) acts[d.do]();
    else if (d.select) { const [kind, i] = d.select.split('-'); select(kind, Number(i)); }
    else if (d.flip) change(stage => { const n = item(stage).noshoots[d.flip]; if (n.flip) delete n.flip; else n.flip = true; });
    else if (d.unhang) unhang(Number(d.unhang));
  };
  root.onkeydown = e => {
    // Inside a text box, Ctrl+Z is the box's own undo.
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !e.target.matches('input, textarea')) { e.preventDefault(); undo(); }
  };
  new ResizeObserver(() => { if (!drag) drawBuilderMap(); }).observe(map);
  draw();
  check();
}
