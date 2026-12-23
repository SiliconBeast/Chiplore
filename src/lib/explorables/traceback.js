// The model behind the "Trace it back" explorable. A small design with one real bug, the
// test that caught it, and which signals feed which. Nothing here types in the answer:
// a value is wrong when the working design, run on the same inputs, disagrees.
import { applyPatch } from '../gym/patch.js';

/** The working design. The page runs the broken copy. */
export const design = `module packet_sum (
  input  wire       clk,
  input  wire       rst,
  input  wire       valid,
  input  wire       last,
  input  wire [7:0] data,
  output reg  [7:0] total,
  output reg        done
);
  // high while waiting for the first byte of a packet
  reg        first;
  reg  [7:0] acc;
  wire [7:0] sum = first ? data : acc + data;

  always @(posedge clk)
    if (rst) first <= 1'b1;
    else if (valid && last) first <= 1'b1;
    else if (valid) first <= 1'b0;

  always @(posedge clk)
    if (valid) acc <= sum;

  always @(posedge clk) begin
    done <= valid && last && !rst;
    if (valid && last) total <= sum;
  end
endmodule`;

export const bug = [{ from: 'else if (valid && last) first', to: 'else if (last) first' }];
export const broken = applyPatch(design, bug);
export const file = 'packet_sum.v';

// Three packets. `null` is a gap: valid is low and data means nothing. The gap in the third
// packet has last high, which the interface allows.
const PACKETS = [[3, 4, 5], [10, null, 20], [5, 7, null, 8, 2, 6, 4]];
const bytes = PACKETS.flatMap((p) => p.map((b, i) => ({ valid: +(b != null), last: +(i === p.length - 1), data: b ?? 0 })));
bytes[PACKETS[0].length + PACKETS[1].length + 2].last = 1;
const idle = { valid: 0, last: 0, data: 0 };
const vectors = [{ ...idle, rst: 1 }, ...bytes, idle, idle];
const row = (k) => vectors.map((v) => v[k] ?? 0);

export const stimulus = { clock: 'clk', inputs: { rst: row('rst'), valid: row('valid'), last: row('last'), data: row('data') } };
export const expected = PACKETS.map((p) => p.reduce((n, b) => n + (b ?? 0), 0));

/** Signals in the figure, top to bottom. `line` drives it, `from` feeds that line. */
export const signals = {
  valid: { from: [] },
  last: { from: [] },
  data: { from: [] },
  first: { reg: true, line: "else if (last) first <= 1'b1;", from: ['valid', 'last'] },
  sum: { line: 'sum = first ? data : acc + data;', from: ['first', 'data', 'acc'] },
  acc: { reg: true, line: 'if (valid) acc <= sum;', from: ['valid', 'sum'] },
  total: { reg: true, line: 'if (valid && last) total <= sum;', from: ['valid', 'last', 'sum'] },
};

/** One number per clock, the value just before that clock's rising edge. `null` where it's still unknown. */
export function table(trace) {
  return Object.fromEntries(Object.keys(signals).map((n) => [n, trace.cycles.map((c) => (/^[01]+$/.test(c.values[n]) ? parseInt(c.values[n], 2) : null))]));
}

/** Wrong only where the value matters: data, and sum built from it, mean nothing in a gap. */
export const isWrong = (got, want, name, k) => want[name][k] != null && !(name === 'sum' && !want.valid[k]) && got[name][k] !== want[name][k];

/** The clock whose rising edge, or whose inputs, set the value seen in clock k. */
export const causeAt = (name, k) => (signals[name].reg ? k - 1 : k);

/** First clock of the wrong stretch that includes clock k. */
export function startOf(got, want, name, k) {
  while (k > 0 && isWrong(got, want, name, k - 1)) k--;
  return k;
}

/** The first wrong total: where the test goes red. */
export const failure = (got, want) => want.total.findIndex((_, k) => isWrong(got, want, 'total', k));

/** Walk from the failure to the line whose inputs are all right. [{ name, seen, k }], effect first. */
export function trail(got, want) {
  const out = [];
  let name = 'total', seen = failure(got, want);
  for (;;) {
    const k = signals[name].reg ? startOf(got, want, name, seen) : seen;
    out.push({ name, seen, k });
    const at = causeAt(name, k);
    const next = signals[name].from.find((n) => isWrong(got, want, n, at));
    if (!next) return out;
    name = next; seen = at;
  }
}
