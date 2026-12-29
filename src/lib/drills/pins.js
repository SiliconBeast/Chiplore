// Write the pin file: which leg of the FPGA each wire comes out on. runPcf() reads the file the way nextpnr-ice40 does
// and stops at the same mistakes with the same words. tests/drills/messages.test.js holds it against the real tool.
import { BOARDS } from '../../fpga/boards.js';
import { pick, shuffle } from './random.js';

const BOARD = BOARDS.icebreaker;
/** The pins an iCE40UP5K has in its 48-pin package. The other numbers are power, ground and configuration. */
export const PACKAGE = [2, 3, 4, 6, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 23, 25, 26, 27, 28, 31, 32, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48].map(String);

/**
 * @param {string} text   a .pcf file
 * @param {string[]} ports  the design's wires, a bus as led[0], led[1]...
 * @returns {{ error: string|null, kind?: string, line?: number, port?: string, warnings: string[], map: Record<string,string> }}
 */
export function runPcf(text, ports) {
  const map = {}, warnings = [], stray = [];
  const stop = (kind, error, more) => ({ kind, error, warnings, stray, map, ...more });
  for (const [i, raw] of text.split('\n').entries()) {
    const line = i + 1, words = raw.split('#')[0].trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    if (words[0] !== 'set_io') return stop('command', `unsupported PCF command '${words[0]}' (on line ${line})`, { line, word: words[0] });
    const [port, pin, ...more] = words.slice(1).filter((w, k, all) => !(w[0] === '-' && all.slice(0, k).every((x) => x[0] === '-')));
    if (!pin) return stop('syntax', `expected PCF syntax 'set_io cell pin' (on line ${line})`, { line });
    if (!ports.includes(port)) { warnings.push(`unmatched constraint '${port}' (on line ${line})`); stray.push(port); continue; }
    if (!PACKAGE.includes(pin)) return stop('pin', `package does not have a pin named '${pin}' (on line ${line})`, { line, port, pin });
    if (map[port]) return stop('twice', `duplicate pin constraint on '${port}' (on line ${line})`, { line, port });
    if (more.length) warnings.push(`Ignoring trailing PCF settings (on line ${line})`);
    map[port] = pin;
  }
  const missing = ports.find((p) => !map[p]);
  if (missing) return stop('missing', `IO '${missing}' is unconstrained in PCF (override this error with --pcf-allow-unconstrained)`, { port: missing });
  const taken = ports.find((p, i) => ports.findIndex((o) => map[o] === map[p]) < i);
  if (taken) return stop('taken', `Cell '${taken}$sb_io' cannot be bound`, { port: taken, other: ports.find((p) => map[p] === map[taken]), pin: map[taken] });
  return stop(null, null);
}

const part = (id) => BOARD.resources.find((r) => r.id === id);
const CLOCK = { label: '12 MHz clock', loc: BOARD.clock.loc };
const RED = part('led_r'), GREEN = part('led_g'), USER = part('btn_user'), LEDS = ['led1', 'led2', 'led3', 'led4'].map(part), BTNS = ['btn1', 'btn2', 'btn3'].map(part);

const file = (rows) => rows.map(([port, p]) => `set_io ${port} ${p.loc}`).join('\n');
const round = (kind, code, rows, rest) => ({ kind, code, rows, ports: rows.map(([port]) => port), want: Object.fromEntries(rows.map(([port, p]) => [port, p.loc])), ...rest });
/** The parts on offer: the ones the design uses, and a few it doesn't. */
const board = (r, used) => {
  const all = [CLOCK, USER, ...BTNS, RED, GREEN, ...LEDS];
  const spare = shuffle(r, all.filter((p) => !used.includes(p))).slice(0, 3);
  return all.filter((p) => used.includes(p) || spare.includes(p)).map((p) => ({ label: p.label, loc: p.loc }));
};

function simple(r) {
  const button = pick(r, [USER, ...BTNS]), led = pick(r, [RED, GREEN, LEDS[0], LEDS[1]]);
  const [b, l] = pick(r, [['btn', 'led'], ['button', 'light'], ['start', 'lamp']]);
  const rows = [['clk', CLOCK], [b, button], [l, led]];
  return round('simple', `module blinky(\n  input  clk,\n  input  ${b},\n  output ${l}\n);`, rows, {
    given: `set_io clk ${CLOCK.loc}\n`, board: board(r, [CLOCK, button, led]), note: led.activeLow,
    ask: `The clock is wired up. Now put <b>${b}</b> on ${the(button.label)} and <b>${l}</b> on ${the(led.label)}.`,
    hint: `One line for each wire: <code>set_io</code>, then the name from the module, then the pin number. The first line shows you how. For ${b} the number is ${button.loc}.` });
}

function bus(r) {
  const start = pick(r, [0, 1]), leds = LEDS.slice(start, start + 3), name = pick(r, ['led', 'level', 'bar']);
  const rows = [['clk', CLOCK], ...leds.map((p, i) => [`${name}[${i}]`, p])];
  return round('bus', `module ${name === 'led' ? 'counter' : 'meter'}(\n  input        clk,\n  output [2:0] ${name}\n);`, rows, {
    name, given: `set_io clk ${CLOCK.loc}\n`, board: board(r, [CLOCK, ...leds]),
    ask: `<b>${name}</b> is three wires. Put bit 0 on ${lower(leds[0].label)}, bit 1 on ${short(leds[1])} and bit 2 on ${short(leds[2])}.`,
    hint: `Every wire of a bus gets a line of its own, and it's written the way Verilog writes it: <code>${name}[0]</code>, <code>${name}[1]</code>, <code>${name}[2]</code>.` });
}

// Ways to break one line of a file.
const BREAKS = {
  caps: ([port, p]) => `set_io ${port.toUpperCase()} ${p.loc}`,
  swapped: ([port, p]) => `set_io ${p.loc} ${port}`,
  command: ([port, p]) => `setio ${port} ${p.loc}`,
  short: ([port]) => `set_io ${port}`,
  off: ([port, p]) => `# set_io ${port} ${p.loc}`,
  pin: ([port, p]) => `set_io ${port} ${p.loc}1`,
};
function repair(r) {
  const button = pick(r, [USER, ...BTNS]), rows = [['clk', CLOCK], ['btn', button], ['red', RED], ['green', GREEN]];
  const [first, second, crossed] = shuffle(r, [1, 2, 3]), [k1, k2] = shuffle(r, Object.keys(BREAKS));
  const lines = rows.map((row) => file([row]));
  lines[first] = BREAKS[k1](rows[first]);
  lines[second] = BREAKS[k2](rows[second]);
  // One line that nextpnr has nothing against: a real pin, but not the one the part is on.
  const wrong = BTNS.concat(LEDS).find((p) => p !== button);
  lines[crossed] = `set_io ${rows[crossed][0]} ${wrong.loc}`;
  return round('repair', 'module traffic(\n  input  clk,\n  input  btn,\n  output red,\n  output green\n);', rows, {
    given: `${lines.join('\n')}\n`, board: board(r, [CLOCK, button, RED, GREEN, wrong]),
    ask: `This file has <b>three</b> mistakes. btn belongs on ${the(button.label)}, red on the red LED and green on the green one. Fix it.`,
    hint: 'Check it as often as you like. nextpnr stops at the first thing it can\'t read, so you find them one at a time. The last one it won\'t mention at all: compare the numbers with the board.' });
}
const lower = (label) => label[0].toLowerCase() + label.slice(1).replace(/ \(.*/, '');
const the = (label) => (/\d$/.test(lower(label)) ? lower(label) : `the ${lower(label)}`); // the red LED, but snap-off LED 2
const short = (p) => `LED ${p.id.slice(3)}`;

export const makers = () => [simple, bus, repair];

const clean = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
/** A result with every name in it safe to put on the page. The names come out of files people typed. */
export const safe = (got) => Object.fromEntries(Object.entries(got).map(([k, v]) => [k, typeof v === 'string' ? clean(v) : k === 'stray' ? v.map(clean) : v]));
const quote = (word, text) => `<code class="said">${word}: ${clean(text)}</code>`;
/** @param {string} text  the file as it stands */
export function check(q, text) {
  if (text.trim() === q.given.trim() && q.kind !== 'repair') return { ok: false, blank: true, say: 'Nothing new in the file yet. Add a line under the first one.' };
  const got = runPcf(text, q.ports);
  if (got.error) return { ok: false, line: got.line, say: got.kind === 'taken' ? EXPLAIN.taken(safe(got), q) : `${got.kind === 'missing' && got.warnings.length ? quote('Warning', got.warnings[0]) : ''}${quote('ERROR', got.error)}${EXPLAIN[got.kind](safe(got), q)}` };
  const off = q.ports.filter((p) => got.map[p] !== q.want[p]);
  if (off.length) {
    const p = off[0], there = q.board.find((b) => b.loc === got.map[p]);
    return { ok: false, say: `nextpnr is happy with that file. It has no idea what's soldered where. But you put <b>${p}</b> on pin ${got.map[p]}, and ${there ? `that's ${the(there.label)}` : 'nothing you need is on that one'}.` };
  }
  return { ok: true, say: RIGHT[q.kind](q) };
}
const EXPLAIN = {
  command: ({ line, word }) => (/^\/\//.test(word) ? `Comments in this file start with <code>#</code>, not <code>//</code>.` : `The only command you need is <code>set_io</code>, spelled just like that. Look at line ${line}.`),
  syntax: ({ line }) => `Line ${line} needs three things with spaces between them: set_io, the name, and the pin.`,
  pin: ({ pin }) => (/^\d+$/.test(pin) ? `The chip doesn't have a pin ${pin} you can use. Check the number against the board.` : 'Just the number goes there, with nothing stuck to it. No commas or semicolons in this file.'),
  twice: ({ port }) => `${port} already has a pin further up. It can only be soldered to one.`,
  missing({ port, stray }, q) {
    if (q?.name && stray.includes(q.name)) return `<b>${q.name}</b> on its own is three wires. Name them one at a time, like <code>${q.name}[0]</code>.`;
    if (stray.some((s) => s.toLowerCase() === port)) return 'Capital letters count. Use the name exactly as the module spells it.';
    if (stray.some((s) => /^\d+$/.test(s))) return 'The name goes first and the pin number after it.';
    return stray.length ? `There's no wire called ${stray[0]} in the module, so that line did nothing and ${port} is still without a pin.` : `Nothing in the file says where ${port} goes.`;
  },
  taken: ({ port, other, pin }) => `nextpnr won't do that. <b>${other}</b> and <b>${port}</b> are both on pin ${pin}, and a pin is one piece of metal.`,
};
/** What went wrong, in plain words, for a result of runPcf(). */
export const explainPcf = (got, q) => EXPLAIN[got.kind](safe(got), q);
const RIGHT = {
  simple: (q) => `That's a whole pin file. ${q.note ? 'One thing to know about that LED: it lights when the pin is <b>0</b>. The pin file can\'t change that, so your Verilog has to.' : 'Three wires leave the chip, and each one has a pin.'}`,
  bus: () => 'One line per wire. Mix up two of them and the build still passes, but your counter counts in a very odd order.',
  repair: () => 'Fixed. The tool found two of them. The third was a perfectly good pin with the wrong thing on it, and nothing but your own eyes catches that.',
};
