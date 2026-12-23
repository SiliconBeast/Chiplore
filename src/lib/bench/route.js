// Lays copper on a two-layer board: A* over a grid of cells, 45-degree corners, and a via when a trace has to duck
// under another one. Pure, so the 3D board, the flat board and the tests all get the same traces.
const DIRS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const TURN = 0.6, VIA = 5, CROSS = 70, CROWD = 2.5, HUG = 1.5; // costs, in cells of extra length

/**
 * @param blocked  1 where a part sits (the top layer can't go there)
 * @param soft     1 right beside a part, which works but looks cramped
 */
export function router(W, H, blocked, soft) {
  const N = W * H, own = new Int16Array(N * 2).fill(-1), at = (x, y, l) => l * N + y * W + x;
  /** What it costs to run right beside somebody else's trace. */
  const crowd = (x, y, l, net) => {
    let c = 0;
    for (const [dx, dy] of DIRS) {
      const a = x + dx, b = y + dy;
      if (a < 0 || b < 0 || a >= W || b >= H) continue;
      const o = own[at(a, b, l)];
      if (o >= 0 && o !== net) c += CROWD;
    }
    return c;
  };
  return {
    /** Keep other nets off a pad. */
    claim(x, y, net) { if (x >= 0 && y >= 0 && x < W && y < H) own[at(x, y, 0)] = net; },
    /** @returns {[number, number, 0 | 1][]} cells from start to end, with the layer each one is on */
    find(sx, sy, tx, ty, net) {
      const g = new Float32Array(N * 2).fill(1e9), from = new Int32Array(N * 2).fill(-1), dir = new Int8Array(N * 2).fill(-1);
      const done = new Uint8Array(N * 2), heap = [];
      const push = (k, f) => {
        let i = heap.length; heap.push([f, k]);
        while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= f) break; [heap[i], heap[p]] = [heap[p], heap[i]]; i = p; }
      };
      const pop = () => {
        const top = heap[0], end = heap.pop();
        if (heap.length) {
          heap[0] = end;
          for (let i = 0; ;) {
            let c = 2 * i + 1;
            if (c >= heap.length) break;
            if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
            if (heap[c][0] >= heap[i][0]) break;
            [heap[i], heap[c]] = [heap[c], heap[i]]; i = c;
          }
        }
        return top[1];
      };
      const est = (x, y) => { const a = Math.abs(x - tx), b = Math.abs(y - ty); return Math.max(a, b) + 0.41 * Math.min(a, b); };
      const s = at(sx, sy, 0), t = at(tx, ty, 0);
      g[s] = 0; dir[s] = 0; push(s, est(sx, sy));
      while (heap.length) {
        const k = pop();
        if (done[k]) continue;
        done[k] = 1;
        if (k === t) break;
        const l = k >= N ? 1 : 0, r = k - l * N, x = r % W, y = (r - x) / W;
        const step = (nx, ny, nl, cost, d) => {
          const n = at(nx, ny, nl);
          if (done[n] || (!nl && blocked[ny * W + nx] && n !== t)) return;
          const o = own[n];
          let c = cost + (o >= 0 && o !== net ? CROSS : 0) + (o === net ? -cost * 0.7 : crowd(nx, ny, nl, net)) + (soft[ny * W + nx] ? HUG : 0);
          if (dir[k] >= 0 && d >= 0 && d !== dir[k]) {
            let q = Math.abs(d - dir[k]); q = Math.min(q, 8 - q);
            if (q > 2) return; // copper never doubles back
            c += q * TURN;
          }
          if (g[k] + c < g[n]) { g[n] = g[k] + c; from[n] = k; dir[n] = d >= 0 ? d : dir[k]; push(n, g[n] + est(nx, ny)); }
        };
        DIRS.forEach(([dx, dy], d) => { const a = x + dx, b = y + dy; if (a > 0 && b > 0 && a < W - 1 && b < H - 1) step(a, b, l, dx && dy ? 1.41 : 1, d); });
        if (l === 0 || !blocked[r]) step(x, y, 1 - l, VIA, -1);
      }
      if (from[t] < 0) return [[sx, sy, 0], [tx, ty, 0]];
      const path = [];
      for (let k = t; k >= 0; k = from[k]) { const l = k >= N ? 1 : 0, r = k - l * N; path.unshift([r % W, (r - r % W) / W, l]); own[k] = net; }
      return path;
    },
  };
}
