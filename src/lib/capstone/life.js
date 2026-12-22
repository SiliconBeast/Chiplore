// The Life board as eight 8-bit rows, bit 7 on the left, for the benches.
export const GLIDER = [0b01000000, 0b00100000, 0b11100000, 0, 0, 0, 0, 0];

/** One generation using a learner's life_row (a combinational Live), one row at a time. Unknown bits give null. */
export function stepWithRow(live, rows) {
  return rows.map((row, i) => {
    const { next } = live.eval({ above: rows[(i + 7) % 8] ?? 0, row: row ?? 0, below: rows[(i + 1) % 8] ?? 0 });
    return /x/.test(next) ? null : parseInt(next, 2);
  });
}

/** Read all eight rows out of a life_board without clocking it. */
export function readBoard(live) {
  return Array.from({ length: 8 }, (_, raddr) => {
    const { rdata } = live.eval({ we: 0, step: 0, raddr });
    return /x/.test(rdata) ? null : parseInt(rdata, 2);
  });
}

export const cellAt = (rows, y, x) => (rows[y] == null ? null : (rows[y] >> (7 - x)) & 1);
export const population = (rows) => rows.reduce((n, r) => n + [...(r ?? 0).toString(2)].filter((c) => c === '1').length, 0);
