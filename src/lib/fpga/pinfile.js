// Pin files for both boards, read the way each board's nextpnr reads them. tests/fpga/virtual-board.test.js holds
// the Gowin half against the real tool; tests/drills/messages.test.js does it for the iCE40 half.
import { explainPcf, runPcf, safe } from '../drills/pins.js';

/** The legs of the GW1NR-9C you can use, in the package on the Tang Nano 9K. The other numbers are power, ground and memory. */
export const QN88P = [[3, 11], [13, 20], [25, 42], [47, 57], [59, 63], [68, 77], [79, 88]].flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => String(a + i)));

/** One name per wire, lowest bit first: led, or led[0], led[1]... for a bus. [2:1] starts at 1, and in [0:2] the last one is the lowest bit. */
export const wires = (ports) => ports.flatMap((p) => (p.width > 1 || p.offset || p.upto ? Array.from({ length: p.width }, (_, i) => `${p.name}[${(p.offset ?? 0) + (p.upto ? p.width - 1 - i : i)}]`) : [p.name]));

/** A .cst file. Same shape of answer as runPcf(). A line it can't read is only a warning, and then the pin is missing. */
export function runCst(text, ports) {
  const map = {}, warnings = [], bad = [], stray = [];
  const stop = (kind, error, more) => ({ kind, error, warnings, bad, stray, map, ...more });
  for (const [i, raw] of text.split('\n').entries()) {
    const line = i + 1;
    if (!raw.trim() || /^\s*\/\//.test(raw)) continue;
    const loc = raw.match(/^IO_LOC +"([^"]+)" +([^ ;]+) *;/);
    if (!loc) { if (!/^IO_PORT +"[^"]+" +.*;/.test(raw)) { warnings.push(`Invalid constraint: ${raw}`); bad.push(line); } continue; }
    const [, port, pin] = loc;
    if (!QN88P.includes(pin)) return stop('pin', `Pin ${pin} not found (pin# style)`, { line, port, pin });
    if (!ports.includes(port)) { stray.push(port); continue; }
    map[port] = pin;
  }
  const missing = ports.find((p) => !map[p]);
  if (missing) return stop('missing', `Unconstrained IO:${missing}`, { port: missing, line: bad[0] });
  const taken = ports.find((p, i) => ports.findIndex((o) => map[o] === map[p]) < i);
  if (taken) return stop('taken', `Can't place ${taken}: pin ${map[taken]} is already taken`, { port: taken, other: ports.find((p) => map[p] === map[taken]), pin: map[taken] });
  return stop(null, null);
}

const CST = {
  pin: ({ pin }) => (/^\d+$/.test(pin) ? `The chip doesn't have a pin ${pin} you can use. Check the number against the board.` : 'The pin is a bare number, with no quotes round it.'),
  missing: ({ port, line, stray }) => (line ? `Line ${line} isn't written the way this tool wants it, so it was skipped and ${port} has no pin. It should look like <code>IO_LOC "${port}" 10;</code>, starting at the left edge.`
    : stray.some((s) => s.toLowerCase() === port.toLowerCase()) ? 'Capital letters count. Use the name exactly as the module spells it.'
      : `Nothing in the file says where ${port} goes.`),
  taken: ({ port, other, pin }) => `<b>${other}</b> and <b>${port}</b> are both on pin ${pin}, and a pin is one piece of metal.`,
};

/** @returns {{ ok: boolean, map: Record<string,string>, error?: string, why?: string, line?: number }} */
export function readPins(board, text, ports) {
  const ice = board.family === 'ice40', got = ice ? runPcf(text, ports) : runCst(text, ports);
  if (!got.error) return { ok: true, map: got.map };
  return { ok: false, map: got.map, error: got.error, line: got.line, why: ice ? explainPcf(got) : CST[got.kind](safe(got)) };
}
