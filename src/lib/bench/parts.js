// The parts drawer: how each part behaves. What they look like is in models.js (3D) and flat.js (2D).
// Sizes are in cells. Pins are [name, bits, row]: inputs on the left edge, outputs on the right.
export const HUE = { red: '#F0697F', amber: '#F2B35A', green: '#3FBF86', blue: '#7FA2FF' };
export const HZ = [0.5, 1, 2, 3, 4, 6, 8, 12, 20, 30];
export const PIN_MAX = 13, BITS_MAX = 16;

const rising = (s, clk) => { const up = s.clk === 0 && clk === 1; s.clk = clk; return up; };
const gate = (n, icon, y, two = true) => ({
  n, icon, size: [5, 3], in: two ? [['a', 1, 0], ['b', 1, 2]] : [['a', 1, 1]], out: [['y', 1, 1]], f: (i) => ({ y: y(i) }),
});

/** f(inputs, state, part) returns the outputs. `state` lasts as long as the part is on the board. */
export const PARTS = {
  verilog: { n: 'Your Verilog' },
  switch: { n: 'Switch', size: [6, 3], out: [['y', 1, 1]], f: (i, s, p) => ({ y: p.v ? 1 : 0 }) },
  button: { n: 'Button', size: [5, 5], out: [['y', 1, 2]], f: (i, s) => ({ y: s.down ? 1 : 0 }) },
  dial: { n: 'Dial', size: [7, 7], out: [['q', 4, 3]], f: (i, s, p) => ({ q: p.v || 0 }) },
  clock: { n: 'Clock', size: [6, 3], out: [['clk', 1, 1]], f: (i, s) => ({ clk: s.level || 0 }) },
  led: { n: 'LED', size: [3, 3], in: [['a', 1, 1]] },
  bar: { n: 'Four lights', size: [8, 3], in: [['d', 4, 1]] },
  digit: { n: 'Digit', size: [6, 9], in: [['d', 4, 4]] },
  speaker: { n: 'Speaker', size: [7, 7], in: [['note', 4, 2], ['on', 1, 5]] },
  and: gate('AND', 'M6 5h7a8 8 0 0 1 0 16H6zM1 9h5M1 17h5M21 13h4', (i) => i.a & i.b),
  or: gate('OR', 'M5 5q12 0 16 8-4 8-16 8 5-8 0-16M1 9h6M1 17h6M21 13h4', (i) => i.a | i.b),
  xor: gate('XOR', 'M8 5q10 0 14 8-4 8-14 8 5-8 0-16M4 5q5 8 0 16M22 13h3', (i) => i.a ^ i.b),
  not: gate('NOT', 'M6 5v16l13-8zM19 13a2 2 0 1 1 4 0 2 2 0 1 1-4 0M1 13h5', (i) => 1 - i.a, false),
  flop: { n: 'Flip-flop', size: [8, 5], in: [['d', 1, 2], ['clk', 1, 4]], out: [['q', 1, 2]],
    f: (i, s) => { if (rising(s, i.clk)) s.q = i.d; return { q: s.q || 0 }; } },
  counter: { n: 'Counter', size: [9, 5], in: [['clk', 1, 2], ['reset', 1, 4]], out: [['q', 4, 2]],
    f: (i, s) => { if (rising(s, i.clk)) s.q = ((s.q || 0) + 1) % 16; if (i.reset) s.q = 0; return { q: s.q || 0 }; } },
};
/** The order they sit in the tray. */
export const TRAY = ['verilog', 'switch', 'button', 'dial', 'clock', 'led', 'bar', 'digit', 'speaker', 'and', 'or', 'xor', 'not', 'flop', 'counter'];

/** Which segments of the digit are lit for 0 to f. */
export const SEGMENTS = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg', 'abcefg', 'cdefg', 'adef', 'bcdeg', 'adefg', 'aefg'];

/** Size and pins of a chip with these ports: [{ name, direction, width }]. */
export function chipShape(ports = []) {
  const side = (dir) => ports.filter((p) => p.direction === dir);
  const ins = side('input'), outs = side('output'), rows = Math.max(ins.length, outs.length, 1);
  const place = (l) => l.map((p, i) => [p.name, p.width, 2 + rows - l.length + i * 2]);
  const letters = Math.max(0, ...ins.map((p) => p.name.length)) + Math.max(0, ...outs.map((p) => p.name.length));
  return { size: [Math.max(12, Math.min(20, Math.ceil(letters * 0.54 + 3))), rows * 2 + 2], in: place(ins), out: place(outs) };
}

/** Why a compiled design can't be a chip on this board, in words, or '' if it can. */
export function chipProblem(ports) {
  const both = ports.find((p) => p.direction !== 'input' && p.direction !== 'output');
  if (both) return `${both.name} is an inout. Pins on this bench are either inputs or outputs.`;
  const wide = ports.find((p) => p.width > BITS_MAX);
  if (wide) return `${wide.name} is ${wide.width} bits wide. A bundle on this bench carries up to ${BITS_MAX}.`;
  for (const dir of ['input', 'output']) if (ports.filter((p) => p.direction === dir).length > PIN_MAX) return `That's more than ${PIN_MAX} ${dir}s, and the chip would hang off the board.`;
  return ports.length ? '' : 'This module has no ports, so there is nothing to wire up.';
}
