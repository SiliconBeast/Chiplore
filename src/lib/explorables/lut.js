// A 4-input lookup table: 16 stored bits, and four wires that pick one of them.
// Row numbers read abcd as a binary number, a first, so a is worth 8 and d is worth 1.
export const INPUTS = ['a', 'b', 'c', 'd'];
export const row = ({ a, b, c, d }) => a * 8 + b * 4 + c * 2 + d;
export const inputsOf = (n) => ({ a: (n >> 3) & 1, b: (n >> 2) & 1, c: (n >> 1) & 1, d: n & 1 });
/** Fill a table from a function of { a, b, c, d }. */
export const fill = (fn) => Array.from({ length: 16 }, (_, n) => (fn(inputsOf(n)) ? 1 : 0));
/** The table as Yosys writes it: row 15 is the leftmost bit. */
export const init = (bits) => `16'h${[...bits].reverse().join('').match(/.{4}/g).map((n) => parseInt(n, 2).toString(16)).join('').toUpperCase()}`;
/** The four picks on the way out: a chooses a half, b a quarter, c a pair, d the row. Each level lists the rows still in play. */
export function route(n) {
  return [8, 4, 2, 1].map((size) => { const from = Math.floor(n / size) * size; return [from, from + size - 1]; });
}

export const PRESETS = [
  { id: 'and', label: 'a & b & c & d', fn: (i) => i.a & i.b & i.c & i.d },
  { id: 'gt', label: 'abcd > 11', fn: (i) => row(i) > 11 },
  { id: 'xor', label: 'a ^ b ^ c ^ d', fn: (i) => i.a ^ i.b ^ i.c ^ i.d },
  { id: 'mux', label: 'a ? b : c', fn: (i) => (i.a ? i.b : i.c) },
];

/** LUTs for one wide AND, OR or XOR of n inputs. Each table takes four wires in and gives one back, so it gets rid of three. */
export const lutsFor = (n, k = 4) => (n <= 1 ? 0 : Math.ceil((n - 1) / (k - 1)));
/** How many tables a signal passes through on the way, when they're arranged as a tree. */
export const levelsFor = (n, k = 4) => { let d = 0; for (let have = 1; have < n; have *= k) d += 1; return d; };
