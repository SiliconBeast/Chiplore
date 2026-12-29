// What the bits of one iCE40 logic tile mean: 16 rows of 54 switches, eight cells stacked two rows each.
// Layout from Project IceStorm's logic tile page. The cell's own 20 bits sit in columns 36 to 45, the rest is wiring.
export const COLS = 54, ROWS = 16;
const FROM = 36;
/** Where row n of the lookup table is stored, as an index into the cell's 20 bits. */
const LUT = [4, 14, 15, 5, 6, 16, 17, 7, 3, 13, 12, 2, 1, 11, 10, 0];
export const cellBox = (z) => ({ row: 2 * z, col: FROM, rows: 2, cols: 10 });

/** 'lut' | 'ff' | 'carry' | 'set' for a cell's own bits, 'wire' for the rest. */
export function role(row, col) {
  if (col < FROM || col > FROM + 9) return 'wire';
  const i = (row % 2) * 10 + col - FROM;
  return i === 8 ? 'carry' : i === 9 ? 'ff' : i > 17 ? 'set' : 'lut';
}
/** Read one cell back out of a tile. */
export function readCell(tile, z) {
  const b = [...tile[2 * z].slice(FROM, FROM + 10), ...tile[2 * z + 1].slice(FROM, FROM + 10)].map(Number);
  return { lut: LUT.map((i) => b[i]), carry: !!b[8], ff: !!b[9] };
}
/** How many switches in the tile are on, split into the cells' own and the wiring. */
export function tally(tile) {
  const n = { cells: 0, wire: 0 };
  tile.forEach((r, i) => [...r].forEach((v, c) => { if (v === '1') n[role(i, c) === 'wire' ? 'wire' : 'cells'] += 1; }));
  return n;
}
