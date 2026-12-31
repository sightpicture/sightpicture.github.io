// The setup every stage uses: where you stand, how far each step takes you, and the floor each
// stage needs. The only choice is how far back you start.

export const STARTS = [6, 10]; // feet from the screen to your start spot. app.js says them too.
export const START = 10;       // until you choose
export const GAIN = 4;        // stage feet for each real foot you move
export const CLOSEST = 3.5;   // nearer the screen than this, the camera often loses your hips
// Every screen shows the same slice of the stage, 35 degrees across. That's a third more than a
// 65-inch TV would at true size, which keeps wide stages in view without the picture swinging.
// It stays that wide wherever you start and as you move up. If it widened the way a real window
// does, that would cancel most of each step: at 40 feet a target wouldn't grow at all.
export const SCREEN = { width: 6.3, distance: 10 }; // feet, for its shape only

const round = feet => Math.ceil(feet * 2 - 0.01) / 2;
// The floor a stage needs, in real feet: wide by deep, how close to the screen you get, and how
// far behind the start spot you go.
export function floorNeeded(stage, start = START) {
  const a = stage.area, deep = (a.z1 - a.z0) / GAIN, behind = (stage.start.z - a.z0) / GAIN;
  return { wide: round((a.x1 - a.x0) / GAIN), deep: round(deep), nearest: start + behind - deep, behind: round(behind), total: start + round(behind) };
}
// Says so when a stage brings you too close to the screen, or '' when it doesn't.
export function tooClose(stage, start) {
  const { nearest } = floorNeeded(stage, start);
  return nearest < CLOSEST ? `Its front edge is ${Math.max(0, Math.round(nearest * 2) / 2)} ft from the screen, where the camera can lose you.` : '';
}
export const feet = n => `${n} ft`;
export const floorText = stage => { const f = floorNeeded(stage); return `${f.wide} by ${f.deep} ft`; };

const textSize = high => Math.max(1.2, high / 24);
export const dimsRoom = high => 4 + 1.6 * textSize(high); // what they need below the area
// Lines along the back and left of the shooting area on a map, marked with real feet. The text
// is sized for a map `high` feet from top to bottom.
export function dimensions(stage, high) {
  const { x0, x1, z0, z1 } = stage.area, f = floorNeeded(stage), y = -z0 + 3.4, x = x0 - 1.3, size = textSize(high);
  return `<g class="m-dims"><path d="M${x0} ${y - 0.5}v1M${x1} ${y - 0.5}v1M${x0} ${y}H${x1}M${x - 0.5} ${-z0}h1M${x - 0.5} ${-z1}h1M${x} ${-z0}V${-z1}"/>
    <text x="${(x0 + x1) / 2}" y="${y + size}" style="font-size:${size}px">${feet(f.wide)}</text><text class="m-side" x="${x - 0.7}" y="${-(z0 + z1) / 2}" style="font-size:${size}px">${feet(f.deep)}</text></g>`;
}

// Your room from above, in real feet: the screen, your start spot and the floor you'll use.
export function roomMap(stage, start) {
  const f = floorNeeded(stage, start), a = stage.area, left = (a.x0 - stage.start.x) / GAIN, right = (a.x1 - stage.start.x) / GAIN;
  const top = f.nearest, bottom = start + (stage.start.z - a.z0) / GAIN, side = Math.max(4.6, -left + 1.8, right + 5);
  const at = right + 0.8;
  return `<svg class="stage-map room-map" role="img" aria-label="Your room from above: ${floorText(stage)} of clear floor, with your start spot ${start} feet from the screen" viewBox="${-side} -1.5 ${side * 2} ${bottom + 3}">
    <rect class="m-wall" x="-2.4" y="-0.15" width="4.8" height="0.3"/><text y="-0.8">SCREEN</text>
    <rect class="m-area" x="${left}" y="${top}" width="${right - left}" height="${bottom - top}"/>
    <rect class="m-start" x="-0.5" y="${start - 0.1}" width="1" height="0.2"/>
    <g class="m-dims"><path d="M${at - 0.2} 0h.4M${at - 0.2} ${start}h.4M${at} 0V${start}M${left} ${bottom + 0.3}v.4M${right} ${bottom + 0.3}v.4M${left} ${bottom + 0.5}H${right}M${left - 0.6} ${top}h.4M${left - 0.6} ${bottom}h.4M${left - 0.4} ${top}V${bottom}"/>
      <text class="m-after" x="${at + 0.3}" y="${start / 2}">${feet(start)} to start</text><text x="${(left + right) / 2}" y="${bottom + 1}">${feet(f.wide)}</text><text class="m-side" x="${left - 0.6}" y="${(top + bottom) / 2}">${feet(f.deep)}</text></g></svg>`;
}
