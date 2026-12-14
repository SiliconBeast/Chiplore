// The monitor for the video capstone. It doesn't read your x and y counters: like a
// real monitor it only sees hsync, vsync, de and rgb, locks onto the sync edges, and
// works out where each pixel lands from how long ago the last edge was.
//
// The mode it expects is Chiplore's 32 x 24: 40 clocks a line, 29 lines a frame,
// the picture starting 6 clocks after hsync falls (3 sync + 3 back porch) and
// 4 lines after vsync falls. Get your porches wrong and the picture moves, the
// same way it would on a real screen.

export const MODE = { cols: 40, rows: 29, picW: 32, picH: 24, hStart: 6, vStart: 4 };

// Cell kinds
export const PIC = 1, BLANK = 2, SYNC = 3, BAD = 4, EMPTY = 0;

const bit = (v) => (v === '1' ? 1 : v === '0' ? 0 : -1);
const num = (v) => (v == null || /x/i.test(v) ? -1 : parseInt(v, 2));

function newFrame(cols, rows) {
  return { cols, rows, kind: new Uint8Array(cols * rows), rgb: new Uint8Array(cols * rows), order: new Int32Array(cols * rows).fill(-1), n: 0 };
}

function put(f, col, row, kind, rgb) {
  if (col < 0 || row < 0 || col >= f.cols || row >= f.rows) return;
  const i = row * f.cols + col;
  f.kind[i] = kind;
  f.rgb[i] = rgb;
  f.order[i] = f.n++;
}

function kindOf(s, hasRgb) {
  const de = bit(s.de), hs = bit(s.hsync), vs = bit(s.vsync), c = hasRgb ? num(s.rgb) : 0;
  if (de === 1) return [PIC, hasRgb ? Math.max(0, c) : 0b111111];
  if (hasRgb && c > 0) return [BAD, c];               // colour while blanking
  if (hs === 0 || vs === 0) return [SYNC, 0];
  return [BLANK, 0];
}

/**
 * A monitor that locks onto sync edges. Feed it one sample per clock with push();
 * it calls onFrame(frame) each time a frame is complete (at a vsync falling edge).
 */
export function createMonitor({ hasRgb = true, onFrame } = {}) {
  const { cols, rows, hStart, vStart } = MODE;
  let prevH = 1, prevV = 1, sinceH = -1, line = -1, locked = false, cycles = 0, lastEdge = 0;
  let frame = newFrame(cols, rows);
  return {
    get locked() { return locked; },
    get frame() { return frame; },
    push(s) {
      cycles++;
      const hs = bit(s.hsync), vs = bit(s.vsync);
      if (prevV === 1 && vs === 0) {
        if (locked) onFrame?.(frame);
        frame = newFrame(cols, rows);
        locked = true; line = 0; lastEdge = cycles;
      }
      if (prevH === 1 && hs === 0) { sinceH = 0; if (line >= 0) line++; lastEdge = cycles; } else if (sinceH >= 0) sinceH++;
      prevH = hs === -1 ? prevH : hs;
      prevV = vs === -1 ? prevV : vs;
      if (!locked || sinceH < 0) return;
      let col = sinceH - hStart, row = line - vStart;
      if (col < 0) { col += cols; row -= 1; }
      if (row < 0) row += rows;
      const [k, c] = kindOf(s, hasRgb);
      put(frame, col, row, k, c);
    },
    /** Clocks since the last sync edge of either kind: a monitor gives up after a while. */
    get quiet() { return cycles - lastEdge; },
  };
}

/** Every complete frame in a list of samples. */
export function framesOf(samples, opts = {}) {
  const out = [];
  const m = createMonitor({ ...opts, onFrame: (f) => out.push(f) });
  for (const s of samples) m.push(s);
  return { frames: out, locked: m.locked, partial: m.frame };
}

/** For blocks that take x and y as inputs (stages 2, 3): paint each sample at its own coordinates. */
export function xyFrame(samples, { cols = 64, rows = 32 } = {}) {
  const f = newFrame(cols, rows);
  for (const s of samples) {
    const x = num(s.x), y = num(s.y), c = num(s.rgb);
    if (x < 0 || y < 0) continue;
    const inside = x < MODE.picW && y < MODE.picH;
    put(f, x, y, inside ? PIC : c > 0 ? BAD : BLANK, Math.max(0, c));
  }
  return f;
}

/** 6-bit {r1 r0 g1 g0 b1 b0} to a CSS colour. */
export function css(rgb) {
  const lv = [0, 85, 170, 255];
  return `rgb(${lv[(rgb >> 4) & 3]}, ${lv[(rgb >> 2) & 3]}, ${lv[rgb & 3]})`;
}

const TONE = { [EMPTY]: '#0B1017', [BLANK]: '#141C27', [SYNC]: '#4A3A1A', [BAD]: '#F0697F' };

/**
 * Draw a frame. `upto` limits drawing to the first n pixels in arrival order (for the
 * beam animation); `beam` marks the pixel being drawn. `picture` outlines where the
 * visible area should be.
 */
export function drawFrame(canvas, f, { upto = Infinity, beam = false, picture = true } = {}) {
  const ctx = canvas.getContext('2d');
  const s = Math.floor(canvas.width / f.cols);
  ctx.fillStyle = '#0B1017';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  let beamAt = -1, beamN = -1;
  for (let i = 0; i < f.kind.length; i++) {
    const o = f.order[i];
    if (o < 0 || o >= upto) continue;
    if (o > beamN) { beamN = o; beamAt = i; }
    const k = f.kind[i];
    ctx.fillStyle = k === PIC ? css(f.rgb[i]) : TONE[k];
    const x = (i % f.cols) * s, y = Math.floor(i / f.cols) * s;
    if (k === BAD) {
      ctx.fillStyle = css(f.rgb[i]);
      ctx.fillRect(x, y, s, s);
      ctx.strokeStyle = '#F0697F';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);
    } else ctx.fillRect(x, y, s - (k === PIC ? 0 : 1), s - (k === PIC ? 0 : 1));
  }
  if (picture) {
    ctx.strokeStyle = 'rgba(169, 178, 193, .55)';
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, MODE.picW * s - 1, MODE.picH * s - 1);
    ctx.setLineDash([]);
  }
  if (beam && beamAt >= 0) {
    const x = (beamAt % f.cols) * s + s / 2, y = Math.floor(beamAt / f.cols) * s + s / 2;
    ctx.fillStyle = '#E7EAF0';
    ctx.beginPath();
    ctx.arc(x, y, Math.max(2, s * 0.45), 0, Math.PI * 2);
    ctx.fill();
  }
}

/** How many pixels in two frames disagree (picture and blanking alike). */
export function frameDiff(a, b) {
  let n = 0;
  for (let i = 0; i < Math.min(a.kind.length, b.kind.length); i++) if (a.kind[i] !== b.kind[i] || (a.kind[i] === PIC && a.rgb[i] !== b.rgb[i])) n++;
  return n;
}

/** The colour-bar pattern from stage 2, as the background for the sprite bench. */
export function bars(x, y) {
  if (x >= 32 || y >= 24) return 0;
  if (y < 16) { const b = 7 - (x >> 2); return ((b >> 2) & 1) * 0b110000 | ((b >> 1) & 1) * 0b001100 | (b & 1) * 0b000011; }
  return ((x >> 2) & 1) ^ ((y >> 2) & 1) ? 0b111111 : 0b010101;
}
