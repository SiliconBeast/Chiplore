// Puts every gate of the CPU somewhere on a square of silicon, in rows, the way a place and route tool does:
// pull each gate towards the ones it's wired to, spread them out, then snap them into rows. A real tool also
// cares about wire length to the micrometre, timing and routing space. This one only wants wired things close.
//
// The floorplan is the pipeline: the register file along the back, and the five stages side by side in front.
export const PITCH = 0.46, ROW = 2.72;          // µm, as in the open SkyWater 130 nm library
/** Cell widths in pitches: nand, nor, not, mux, flop, flop with enable. */
export const WIDTH = [3, 3, 3, 11, 16, 28];
export const STAGES = ['F', 'D', 'X', 'M', 'W'];
const HOME = { regs: 'R', fd: 'D', ctl: 'D', dig: 'D', care: 'D', dx: 'X', fa: 'X', fb: 'X', alu: 'X', go: 'X', add: 'A', xm: 'M', mw: 'W' };
const PINS = [2, 2, 1, 3, 1, 2];

/** The glue between the parts has no name of its own, so ask what it feeds. */
export function regionsOf(g) {
  const n = g.kind.length, home = g.part.map((p) => HOME[p] ?? null), pc = new Set(g.outputs.pc);
  const out = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) for (let p = 0; p < PINS[g.kind[i]]; p++) { const s = g.in[3 * i + p] - g.first; if (s >= 0) out[s].push(i); }
  for (let i = 0; i < n; i++) if (!home[i] && pc.has(g.first + i)) home[i] = 'F';
  for (let round = 0, busy = true; busy && round < 60; round++) {
    busy = false;
    for (let i = 0; i < n; i++) if (!home[i]) { const to = out[i].map((o) => home[o]).filter(Boolean); if (to.length) { home[i] = to.includes('F') ? 'F' : to.includes('M') ? 'X' : to[0] === 'A' ? 'X' : to[0] === 'R' ? 'D' : to[0]; busy = true; } }
  }
  return home.map((h) => h ?? 'X');
}

/**
 * @returns {{ size: number, x: Float32Array, z: Float32Array, home: string[], regions: Record<string, number[]> }}
 *   x and z in µm from the middle of the die, one per cell. regions: [x, z, w, d], also in µm.
 */
export function place(g) {
  const n = g.kind.length, home = regionsOf(g), area = {};
  home.forEach((h, i) => { area[h] = (area[h] ?? 0) + WIDTH[g.kind[i]]; });
  // The adder: 32 columns, nine rows. Bit 0 on the right, as you'd write it.
  const adderW = 32 * 3, adderRows = 9, ROOM = 5, CLEAR = 2;   // empty ground around it, for the numbers
  const front = STAGES.map((s) => (area[s] ?? 0) / 0.74 + (s === 'X' ? (adderW + 2 * ROOM) * (adderRows + 2 * CLEAR) : 0));
  const back = area.R / 0.84, total = front.reduce((a, b) => a + b, 0) + back;
  const cols = Math.ceil(Math.sqrt(total * (ROW / PITCH)) / 2) * 2, gap = 6;
  const rowsBack = Math.ceil(back / cols), usable = cols - gap * 4, rowsFront = Math.ceil(front.reduce((a, b) => a + b, 0) / usable);
  const rows = rowsBack + 1 + rowsFront, x0 = -cols / 2, z0 = -rows / 2;
  const box = { R: [x0, z0, cols, rowsBack] };                  // in pitches and rows, from the top left
  let x = x0;
  STAGES.forEach((s, i) => { const w = i === 4 ? x0 + cols - x : Math.round((front[i] / front.reduce((a, b) => a + b, 0)) * usable); box[s] = [x, z0 + rowsBack + 1, w, rowsFront]; x += w + gap; });
  const [ex, ez, ew, eh] = box.X, ax = Math.round(ex + (ew - adderW) / 2), az = ez + Math.round((eh - adderRows) * 0.55);
  box.A = [ax, az, adderW, adderRows];

  const px = new Float64Array(n), pz = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (g.adder[i] >= 0) { const bit = Math.floor(g.adder[i] / 9); px[i] = ax + adderW - 3 * bit - 1.5; pz[i] = az + (g.adder[i] % 9) + 0.5; continue; }
    const [bx, bz, bw, bh] = box[home[i]];
    px[i] = bx + bw * ((i * 0.618034) % 1); pz[i] = bz + bh * ((i * 0.754878) % 1);
  }
  const near = Array.from({ length: n }, () => []), sinks = new Map();
  for (let i = 0; i < n; i++) for (let p = 0; p < PINS[g.kind[i]]; p++) { const s = g.in[3 * i + p]; if (s >= g.first) { if (!sinks.has(s)) sinks.set(s, []); sinks.get(s).push(i); } }
  for (const [s, list] of sinks) if (list.length <= 40) for (const i of list) { near[i].push(s - g.first); near[s - g.first].push(i); }
  const groups = ['R', ...STAGES].map((h) => [h, [...home.keys()].filter((i) => home[i] === h)]);
  for (let round = 0; round < 60; round++) {
    const nx = px.slice(), nz = pz.slice();
    for (let i = 0; i < n; i++) if (g.adder[i] < 0 && near[i].length) {
      let sx = px[i], sz = pz[i]; for (const j of near[i]) { sx += px[j]; sz += pz[j]; }
      nx[i] = sx / (near[i].length + 1); nz[i] = sz / (near[i].length + 1);
    }
    px.set(nx); pz.set(nz);
    // Spread: even out one direction, then the other, inside bands of it.
    for (const [h, list] of groups) spread(list, box[h], round % 2 === 0);
  }
  function spread(list, [bx, bz, bw, bh], first) {
    const bands = 12, [u, v, u0, v0, uw, vw] = first ? [px, pz, bx, bz, bw, bh] : [pz, px, bz, bx, bh, bw];
    const even = (l, a, from, span) => { l.sort((p, q) => a[p] - a[q] || p - q); let sum = 0; const all = l.reduce((t, i) => t + WIDTH[g.kind[i]], 0); for (const i of l) { const w = WIDTH[g.kind[i]]; a[i] = from + (span * (sum + w / 2)) / all; sum += w; } };
    even(list, u, u0, uw);
    for (let b = 0; b < bands; b++) { const a = u0 + (uw * b) / bands; even(list.filter((i) => u[i] >= a && u[i] < a + uw / bands), v, v0, vw); }
  }
  // Rows. Each row of a region is one or two stretches (the adder is in the way), filled left to right.
  for (const [h, list] of groups) {
    const [bx, bz, bw, bh] = box[h], spans = [];
    for (let r = 0; r < bh; r++) {
      const at = bz + r, cut = h === 'X' && at >= az - CLEAR && at < az + adderRows + CLEAR;
      if (cut) spans.push([at, bx, ax - ROOM - bx], [at, ax + adderW + ROOM, bx + bw - ax - adderW - ROOM]); else spans.push([at, bx, bw]);
    }
    const need = list.reduce((t, i) => t + WIDTH[g.kind[i]], 0), have = spans.reduce((t, s) => t + s[2], 0);
    if (need > have) throw new Error(`The ${h} part doesn't fit`);
    // By row first, then hand each stretch its share.
    const byRow = list.slice().sort((p, q) => pz[p] - pz[q] || p - q);
    let k = 0, left = need, room = have;
    for (let s = 0; s < spans.length;) {
      const pair = [spans[s++]]; if (s < spans.length && spans[s][0] === pair[0][0]) pair.push(spans[s++]);
      const wide = pair.reduce((t, q) => t + q[2], 0), want = (left * wide) / room, row = [];
      let used = 0;
      while (k < byRow.length && (used < want - 1 || s >= spans.length) && used + WIDTH[g.kind[byRow[k]]] <= wide - (pair.length > 1 ? 28 : 0)) { used += WIDTH[g.kind[byRow[k]]]; row.push(byRow[k++]); }
      left -= used; room -= wide;
      row.sort((p, q) => px[p] - px[q] || p - q);
      let j = 0;
      pair.forEach(([at, from, span], q) => {
        const mine = []; let w = 0;
        while (j < row.length && w + WIDTH[g.kind[row[j]]] <= span && (q === pair.length - 1 || px[row[j]] < from + span || w < used * (span / wide) - 14)) { w += WIDTH[g.kind[row[j]]]; mine.push(row[j++]); }
        let free = span - w, x1 = from;
        mine.forEach((i, m) => { const g0 = Math.floor(free / (mine.length - m + 1)); x1 += g0; free -= g0; px[i] = x1 + WIDTH[g.kind[i]] / 2; pz[i] = at + 0.5; x1 += WIDTH[g.kind[i]]; });
      });
      if (j < row.length) throw new Error(`Row too full in ${h}`);
    }
    if (k < byRow.length) throw new Error(`${byRow.length - k} gates of ${h} have no row`);
  }
  const um = ([a, b, w, d]) => [(a + w / 2) * PITCH, (b + d / 2) * ROW, w * PITCH, d * ROW];
  return { width: cols * PITCH, depth: rows * ROW, x: Float32Array.from(px, (a) => a * PITCH), z: Float32Array.from(pz, (a) => a * ROW), home, regions: Object.fromEntries(Object.entries(box).map(([k, b]) => [k, um(b)])) };
}
