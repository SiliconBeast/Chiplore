// The chip seen from straight above, drawn on a 2D canvas. The 3D version uses the same patterns as textures, so
// this file is what a block looks like. Also draws the whole die: the page without 3D, and the poster's stand-in.
import { DIE, PADS, PLATE, padAt } from './plan.js';

const TILE = 512; // pixels for one unit of die
export const TINTS = ['#ffffff', '#cfe9e2', '#e6f2c4', '#b9d8cf'];
const tiles = new Map();
const rng = (s) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);

const draw = {
  logic(g) {
    const r = rng(7), rows = 20, h = TILE / rows;
    g.fillStyle = '#223B35'; g.fillRect(0, 0, TILE, TILE);
    for (let y = 0; y < rows; y++) for (let x = 0; x < TILE;) {
      const w = Math.min(TILE - x, 8 + r() * 40);
      g.fillStyle = ['#3F7A66', '#54866F', '#365F57', '#77805F', '#4A7A74'][(r() * 5) | 0];
      g.fillRect(x, y * h + 3, w - 2.5, h - 6); x += w;
    }
  },
  memory(g) {
    g.fillStyle = '#24433F'; g.fillRect(0, 0, TILE, TILE);
    const n = 32, c = TILE / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (y % 16 === 0) continue;
      g.fillStyle = (x + y) % 2 ? '#5FA59B' : '#42807A'; g.fillRect(x * c + 1.5, y * c + 1.5, c - 3, c - 3);
    }
    g.fillStyle = '#223B35'; for (const x of [0, TILE / 2]) g.fillRect(x, 0, 12, TILE);
  },
  math(g) {
    g.fillStyle = '#33463A'; g.fillRect(0, 0, TILE, TILE);
    const n = 16, c = TILE / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const k = (x + y) % 4;
      g.fillStyle = ['#B39A62', '#8F9468', '#5F8F74', '#8F9468'][k]; g.fillRect(x * c + 2, y * c + 2, c - 4, c * 0.52);
      g.fillStyle = '#467A68'; g.fillRect(x * c + 2, y * c + c * 0.62, c - 4, c * 0.22);
    }
  },
};

export function tile(look) {
  if (!tiles.has(look)) {
    const cv = document.createElement('canvas'); cv.width = cv.height = TILE;
    draw[look](cv.getContext('2d')); tiles.set(look, cv);
  }
  return tiles.get(look);
}

/** Set up a canvas so that drawing happens in die units, with the die filling it. */
function inUnits(cv, px, margin = 0) {
  cv.width = cv.height = px;
  const g = cv.getContext('2d'), k = px / (DIE + 2 * margin);
  g.setTransform(k, 0, 0, k, px / 2, px / 2);
  return g;
}

/** The empty die: bare silicon with the floorplan scribed on it. */
function bare(g, plan) {
  g.fillStyle = '#2B3742'; g.fillRect(-DIE / 2, -DIE / 2, DIE, DIE);
  g.lineWidth = 0.012;
  for (const r of plan) {
    g.fillStyle = '#222D37'; g.fillRect(...r.rect);
    g.strokeStyle = '#51626F';
    for (const b of r.blocks) { const [x, z, w, d] = b.rect; g.strokeRect(x + 0.02, z + 0.02, w - 0.04, d - 0.04); }
  }
  g.fillStyle = '#222D37'; g.fillRect(...PLATE);
}
export function scribed(plan, px) { const cv = document.createElement('canvas'); bare(inUnits(cv, px), plan); return cv; }

const ROWS = 22;
/** The name as a grid of metal squares, 22 rows tall. Works for any script the browser has a font for. */
export function letters(name) {
  if (!name) return { cols: 0, on: [] };
  const cv = document.createElement('canvas'); cv.width = 900; cv.height = ROWS;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.font = '700 19px "Geist Variable", system-ui, sans-serif'; g.letterSpacing = '1.4px'; g.textBaseline = 'alphabetic'; g.fillStyle = '#fff';
  const wide = Math.min(270, Math.ceil(g.measureText(name).width));
  g.fillText(name, 0, 17, wide);
  const { data } = g.getImageData(0, 0, wide, ROWS), on = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < wide; x++) if (data[(y * wide + x) * 4 + 3] > 120) on.push([x, y]);
  return { cols: wide, on };
}
/** Where a square of the name goes on the die: [x, z] of its corner, and its size. */
export function letterAt([x, y], cols) { const s = PLATE[3] / ROWS; return [-(cols * s) / 2 + x * s, PLATE[1] + y * s, s]; }

/** Everything, from above. placed: ids of the blocks that are on. */
export function paintDie(cv, { plan, placed, name, picked, px }) {
  const g = inUnits(cv, px, 0.1);
  g.clearRect(-9, -9, 18, 18);
  bare(g, plan);
  g.strokeStyle = '#8C7340'; g.lineWidth = 0.03; g.strokeRect(-2.94, -2.94, 5.88, 5.88);
  const live = new Set();
  plan.forEach((r, i) => {
    for (const b of r.blocks) {
      if (!placed.has(b.id)) continue;
      const [x, z, w, d] = b.rect;
      g.save(); g.beginPath(); g.rect(x, z, w, d); g.clip();
      g.scale(1 / TILE, 1 / TILE); g.fillStyle = g.createPattern(tile(b.look), 'repeat'); g.fillRect(x * TILE, z * TILE, w * TILE, d * TILE);
      g.restore();
      g.globalCompositeOperation = 'multiply'; g.fillStyle = TINTS[i % TINTS.length]; g.fillRect(x, z, w, d); g.globalCompositeOperation = 'source-over';
    }
    if (r.blocks.every((b) => placed.has(b.id))) for (const w of r.wires) {
      live.add(`${w.side}.${w.pad}`);
      g.strokeStyle = '#E7A93A'; g.lineWidth = 0.045; g.beginPath(); g.moveTo(...w.from); g.lineTo(...w.to); g.stroke();
    }
  });
  for (let s = 0; s < 4; s++) for (let i = 0; i < PADS; i++) {
    const [x, z] = padAt(s, i), on = live.has(`${s}.${i}`) || (s === 2 && placed.size > 0);
    g.fillStyle = on ? '#E7A93A' : '#5F5A48'; g.fillRect(x - 0.1, z - 0.1, 0.2, 0.2);
  }
  const { cols, on } = letters(name);
  g.fillStyle = '#E7A93A';
  for (const at of on) { const [x, z, s] = letterAt(at, cols); g.fillRect(x, z, s * 0.9, s * 0.9); }
  const r = plan.find((o) => o.id === picked);
  if (r) { g.strokeStyle = '#63D9A4'; g.lineWidth = 0.035; g.strokeRect(...r.rect); }
}
