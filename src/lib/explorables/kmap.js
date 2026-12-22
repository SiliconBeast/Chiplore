// Four-variable Karnaugh maps: exact two-level minimisation, small enough to brute force.
// A minterm is abcd read as a binary number, a on the left. A cube is { mask, value }:
// mask has a 1 for each variable the term still mentions, value says what it must be.

export const VARS = ['a', 'b', 'c', 'd'];
export const GRAY = [0, 1, 3, 2]; // 00 01 11 10: neighbours differ in one bit
/** Row (ab) and column (cd) of the map to a minterm number. */
export const cellAt = (row, col) => (GRAY[row] << 2) | GRAY[col];

export const covers = (cube, m) => (m & cube.mask) === cube.value;
export const members = (cube) => Array.from({ length: 16 }, (_, m) => m).filter((m) => covers(cube, m));
export const literals = (cube) => [8, 4, 2, 1].filter((b) => cube.mask & b).length;

const CUBES = [];
for (let mask = 0; mask < 16; mask++) for (let value = 0; value < 16; value++) if ((value & ~mask) === 0) CUBES.push({ mask, value });

/** Every loop that can't be doubled again without swallowing a 0. */
export function primes(on, dc = []) {
  const ok = new Set([...on, ...dc]);
  const fits = CUBES.filter((c) => members(c).every((m) => ok.has(m)));
  return fits.filter((c) => members(c).some((m) => on.includes(m))
    && !fits.some((d) => d !== c && (d.mask & c.mask) === d.mask && d.mask !== c.mask && (c.value & d.mask) === d.value));
}

/** The smallest sum of products: fewest terms, then fewest letters. Exact. */
export function minimise(on, dc = []) {
  if (!on.length) return [];
  const p = primes(on, dc).sort((x, y) => literals(x) - literals(y) || y.value - x.value);
  let best = null, cost = [Infinity, Infinity];
  const better = (n, l) => n < cost[0] || (n === cost[0] && l < cost[1]);
  const go = (left, chosen, lits) => {
    if (!better(chosen.length, lits)) return;
    if (!left.length) { best = chosen; cost = [chosen.length, lits]; return; }
    // Branch on the cell with the fewest loops that reach it: essential ones settle themselves.
    let tight = null;
    for (const m of left) {
      const by = p.filter((c) => covers(c, m));
      if (!tight || by.length < tight.length) tight = by;
    }
    for (const c of tight) go(left.filter((m) => !covers(c, m)), [...chosen, c], lits + literals(c));
  };
  go([...on], [], 0);
  return best;
}

/** A cube as [{ v: 'a', inv: true }, ...]; empty means the constant 1. */
export const term = (cube) => VARS.map((v, i) => ({ v, bit: 8 >> i })).filter(({ bit }) => cube.mask & bit)
  .map(({ v, bit }) => ({ v, inv: !(cube.value & bit) }));

/** Where a cube sits on the map: the rows and columns it covers. */
export const footprint = (cube) => ({
  rows: [0, 1, 2, 3].filter((r) => ((GRAY[r] << 2) & cube.mask & 12) === (cube.value & 12)),
  cols: [0, 1, 2, 3].filter((c) => (GRAY[c] & cube.mask & 3) === (cube.value & 3)),
});

/** Split rows or columns into runs. [0, 3] wraps round the edge, so it is two runs with an open side each. */
export function runs(list) {
  if (list.length === 2 && list[0] === 0 && list[1] === 3) return [{ from: 0, to: 0, open: 'start' }, { from: 3, to: 3, open: 'end' }];
  return [{ from: list[0], to: list[list.length - 1], open: null }];
}
