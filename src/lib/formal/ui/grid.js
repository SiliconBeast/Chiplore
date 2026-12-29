// Where every state goes on the map. No DOM, so it can be tested and used at build time.
//
// One register becomes a block of rows, two registers become the two sides. With more, the
// registers are split over the sides so the map stays about as wide as it is high.

/** @param {{ name: string, width: number, at: number }[]} vars  from explore() */
export function layout(vars) {
  const total = vars.reduce((n, v) => n + v.width, 0);
  if (vars.length === 1) {
    const v = vars[0], low = total <= 4 ? total : Math.ceil(total / 2);
    return finish([{ ...v, from: 0, width: low }], total > low ? [{ ...v, from: low, width: total - low }] : [], true);
  }
  let best = null;
  for (let m = 1; m < 2 ** vars.length - 1; m++) {
    const x = vars.filter((_, i) => (m >> i) & 1), y = vars.filter((_, i) => !((m >> i) & 1));
    const wx = x.reduce((n, v) => n + v.width, 0), wy = total - wx;
    const cost = Math.abs(wx - wy) * 4 + (wy > wx ? 2 : 0) + x.length + (m & 1 ? 0 : 1);
    if (!best || cost < best.cost) best = { x, y, cost };
  }
  return finish(best.x.map((v) => ({ ...v, from: 0 })), best.y.map((v) => ({ ...v, from: 0 })), false);
}

function finish(x, y, one) {
  const wide = (side) => 2 ** side.reduce((n, v) => n + v.width, 0);
  const along = (side, s) => { let at = 0, k = 0; for (const v of side) { at |= ((s >> (v.at + v.from)) & (2 ** v.width - 1)) << k; k += v.width; } return at; };
  const back = (side, n) => { let s = 0, k = 0; for (const v of side) { s |= ((n >> k) & (2 ** v.width - 1)) << (v.at + v.from); k += v.width; } return s; };
  return { x, y, one, cols: wide(x), rows: wide(y), of: (s) => [along(x, s), along(y, s)], at: (c, r) => back(x, c) | back(y, r) };
}

/** "wp = 3, rp = 1" */
export const describe = (vars, s) => vars.map((v) => `${v.name} = ${(s >> v.at) & (2 ** v.width - 1)}`).join(', ');

export const count = (n) => n.toLocaleString('en');
