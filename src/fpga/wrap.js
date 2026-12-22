// Turns a student's module into something a real board can run, without
// touching the student's code. We write one extra Verilog file, a "board top",
// that owns every physical pin and instantiates the student's module inside it:
//
//   board pins ──► sync / debounce / clock divider ──► your module ──► LEDs, serial
//
// It also hides the board's quirks so the student's design reads the same in
// simulation and on hardware: 1 means "LED on" and "button pressed" even where
// the pin itself is active-low. Plus the constraints file (.pcf for iCE40, .cst
// for Gowin) that tells place-and-route which pin is which.
import { VIRTUAL_INPUTS, clockModes } from './boards.js';

const CLOCK_NAMES = /^(clk|clock|i_clk|clk_i|sys_clk|clk_in|clkin)$/i;
const RESET_NAMES = /^(rst|reset|arst|srst|rst_n|reset_n|arst_n|srst_n|rstn|resetn|nrst|nreset|i_rst|i_rst_n|rst_ni)$/i;
const ACTIVE_LOW = /(_n|_ni|n)$/i;
const TX_NAMES = /(^|_)(tx|txd|uart_tx|serial_out|o_tx)$/i;
const HEADER_NAMES = /^(gpio|hdr|header|pmod)/i;
const RX_NAMES = /(^|_)(rx|rxd|uart_rx|serial_in|i_rx)$/i;

export const WRAPPER_TOP = 'chiplore_board';

/** The input port the board clock should drive, or null for a design with no clock. */
export function findClock(ports) {
  return ports.find((p) => p.direction === 'input' && p.width === 1 && CLOCK_NAMES.test(p.name))?.name ?? null;
}

/** Which button the "one tick per press" clock uses: the first one on the board. */
export function tickButton(board) {
  return board.resources.find((r) => r.kind === 'button');
}

/**
 * A sensible first mapping: outputs onto LEDs in order, resets onto the
 * power-on reset, serial names onto the serial pins, gpio onto the header pins,
 * other inputs onto buttons.
 * Returns { [port]: [{ src, invert }] } with one entry per bit, LSB first.
 */
export function autoMap(ports, board, clockMode = 'board') {
  const clock = findClock(ports);
  const leds = board.resources.filter((r) => r.kind === 'led').map((r) => r.id);
  const header = board.resources.filter((r) => r.kind === 'header').map((r) => r.id);
  const reserved = clockMode === 'button' && clock ? tickButton(board)?.id : null;
  const buttons = board.resources.filter((r) => r.kind === 'button' && r.id !== reserved).map((r) => r.id);
  const map = {};
  for (const p of ports) {
    if (p.name === clock) continue;
    const bits = [];
    for (let i = 0; i < p.width; i++) {
      let src = null;
      let invert = false;
      if (p.direction === 'output') {
        if (p.width === 1 && TX_NAMES.test(p.name)) src = 'uart_tx';
        else if (HEADER_NAMES.test(p.name)) src = header.shift() ?? null;
        else src = leds.shift() ?? null;
      } else if (p.direction === 'input') {
        if (p.width === 1 && RESET_NAMES.test(p.name)) { src = 'por'; invert = ACTIVE_LOW.test(p.name); }
        else if (p.width === 1 && RX_NAMES.test(p.name)) src = 'uart_rx';
        else src = buttons.shift() ?? 'zero';
      }
      bits.push({ src, invert });
    }
    map[p.name] = bits;
  }
  return map;
}

/** Every source an input bit can come from, and every sink an output bit can drive. */
export function choices(board) {
  const res = board.resources;
  return {
    input: [...res.filter((r) => r.kind === 'button' || r.kind === 'uart_rx'), ...VIRTUAL_INPUTS],
    output: res.filter((r) => r.kind === 'led' || r.kind === 'uart_tx' || r.kind === 'header'),
  };
}

const bitsFor = (hz) => Math.max(1, Math.ceil(Math.log2(hz + 1)));

/**
 * Write the board top and constraints.
 * @param {{ ports: object[], top: string, board: object, map: object, clockMode?: string }} o
 * @returns {{ ok: boolean, errors: string[], warnings: string[], files: Record<string,string>, top: string, constraints: string }}
 */
export function makeWrapper({ ports, top, board, map, clockMode = 'board' }) {
  const errors = [];
  const warnings = [];
  if (top === WRAPPER_TOP) errors.push(`Your module can't be called ${WRAPPER_TOP}: Chiplore uses that name for the board wrapper. Rename it and build again.`);
  for (const p of ports) if (p.direction !== 'input' && p.direction !== 'output') errors.push(`Port ${p.name} is an inout. The board wrapper only handles inputs and outputs.`);
  const clock = findClock(ports);
  const mode = clockModes(board).find((m) => m.id === clockMode) ?? clockModes(board)[0];
  const byId = Object.fromEntries(board.resources.map((r) => [r.id, r]));
  const tick = mode.id === 'button' && clock ? tickButton(board) : null;

  // Which outputs drive which pin; each pin can only have one driver.
  const drivers = new Map();
  const usedInputs = new Set();
  for (const p of ports) {
    if (p.name === clock) continue;
    const bits = map[p.name] ?? [];
    for (let i = 0; i < p.width; i++) {
      const b = bits[i] ?? { src: null };
      const label = p.width > 1 ? `${p.name}[${i}]` : p.name;
      if (!b.src) continue;
      if (p.direction === 'output') {
        const r = byId[b.src];
        if (!r) { errors.push(`${label} is wired to "${b.src}", which isn't on the ${board.name}.`); continue; }
        if (drivers.has(r.id)) errors.push(`${label} and ${drivers.get(r.id).label} both drive the ${r.label}. A pin can only have one driver.`);
        else drivers.set(r.id, { label, port: p.name, bit: i, width: p.width, invert: !!b.invert });
      } else if (byId[b.src]) {
        if (tick && b.src === tick.id) errors.push(`${label} uses the ${tick.label}, but that button is your clock in "one tick per press" mode.`);
        usedInputs.add(b.src);
      }
    }
  }
  if (tick) usedInputs.add(tick.id);
  if (errors.length) return { ok: false, errors, warnings, files: {}, top: WRAPPER_TOP, constraints: '' };

  const hz = board.clock.hz;
  const id = (s) => `cb_${s}`;
  const L = [];
  const pins = [];   // { name, dir, loc, res }
  pins.push({ name: board.clock.pin, dir: 'input', loc: board.clock.loc, res: { kind: 'clock' } });
  for (const r of board.resources) {
    if (r.kind === 'led') pins.push({ name: r.pin, dir: 'output', loc: r.loc, res: r });      // every LED, so unused ones are driven off
    else if ((r.kind === 'uart_tx' || r.kind === 'header') && drivers.has(r.id)) pins.push({ name: r.pin, dir: 'output', loc: r.loc, res: r });
    else if ((r.kind === 'button' || r.kind === 'uart_rx') && usedInputs.has(r.id)) pins.push({ name: r.pin, dir: 'input', loc: r.loc, res: r });
  }

  L.push(`// Board wrapper for the ${board.name} (${board.fpga}), written by Chiplore.`);
  L.push(`// Your module "${top}" is unchanged. This file owns the board's pins and wires them to it.`);
  L.push(`// In your design 1 always means "LED on" and "button pressed"; pins marked active-low are inverted here.`);
  L.push(`module ${WRAPPER_TOP} (`);
  pins.forEach((p, i) => {
    const comma = i < pins.length - 1 ? ',' : '';
    L.push(`  ${p.dir === 'input' ? 'input ' : 'output'} wire ${p.name}${comma}${p.res.activeLow ? '   // active-low on this board' : ''}`);
  });
  L.push(');');
  L.push(`  wire ${id('board_clk')} = ${board.clock.pin};   // ${hz / 1e6} MHz crystal`);
  L.push('');

  // Buttons and serial in arrive whenever they like, so each goes through two flip-flops first.
  const syncs = pins.filter((p) => p.dir === 'input' && p.res.kind !== 'clock');
  if (syncs.length) {
    L.push('  // Buttons and serial-in change whenever they like, not on our clock edge.');
    L.push('  // Two flip-flops in a row give a metastable first stage a whole cycle to settle.');
    for (const p of syncs) {
      const n = p.res.id;
      const level = p.res.activeLow ? `~${p.name}` : p.name;
      const init = p.res.kind === 'uart_rx' ? "2'b11" : "2'b00";   // serial idles high
      L.push(`  reg [1:0] ${id(`${n}_sync`)} = ${init};`);
      L.push(`  always @(posedge ${id('board_clk')}) ${id(`${n}_sync`)} <= {${id(`${n}_sync`)}[0], ${level}};`);
      L.push(`  wire ${id(n)} = ${id(`${n}_sync`)}[1];`);
    }
    L.push('');
  }

  // The clock the student's design sees.
  let userClk = id('board_clk');
  if (clock && mode.id === 'button') {
    const settle = Math.round(hz / 100);   // 10 ms
    const w = bitsFor(settle);
    userClk = id('tick');
    L.push(`  // One clock edge per press of the ${tick.label}. A button bounces for a few`);
    L.push('  // milliseconds, so the level only changes after it has held still for 10 ms.');
    L.push(`  reg ${id('tick')} = 1'b0;`);
    L.push(`  reg [${w - 1}:0] ${id('tick_count')} = ${w}'d0;`);
    L.push(`  always @(posedge ${id('board_clk')})`);
    L.push(`    if (${id(tick.id)} == ${id('tick')}) ${id('tick_count')} <= ${w}'d0;`);
    L.push(`    else if (${id('tick_count')} == ${w}'d${settle}) begin ${id('tick')} <= ${id(tick.id)}; ${id('tick_count')} <= ${w}'d0; end`);
    L.push(`    else ${id('tick_count')} <= ${id('tick_count')} + 1'b1;`);
    L.push('');
  } else if (clock && mode.hz) {
    const half = Math.round(hz / (2 * mode.hz));
    const w = bitsFor(half);
    userClk = id('slow_clk');
    L.push(`  // ${mode.hz.toLocaleString('en')} ticks a second${mode.hz <= 10 ? ', so you can watch every cycle on the LEDs' : ''}. We count`);
    L.push(`  // ${half.toLocaleString('en')} board cycles, then flip. Fine for a demo; a real design would`);
    L.push('  // keep one fast clock and use a clock enable instead of a clock made from logic.');
    L.push(`  reg ${id('slow_clk')} = 1'b0;`);
    L.push(`  reg [${w - 1}:0] ${id('div')} = ${w}'d0;`);
    L.push(`  always @(posedge ${id('board_clk')})`);
    L.push(`    if (${id('div')} == ${w}'d${half - 1}) begin ${id('div')} <= ${w}'d0; ${id('slow_clk')} <= ~${id('slow_clk')}; end`);
    L.push(`    else ${id('div')} <= ${id('div')} + 1'b1;`);
    L.push('');
  }

  const usesPor = ports.some((p) => p.direction === 'input' && (map[p.name] ?? []).some((b) => b?.src === 'por'));
  if (usesPor) {
    L.push('  // Power-on reset: high for the first 8 ticks of your clock, then low for good.');
    L.push(`  reg [3:0] ${id('por_count')} = 4'd0;`);
    L.push(`  always @(posedge ${userClk}) if (!${id('por_count')}[3]) ${id('por_count')} <= ${id('por_count')} + 1'b1;`);
    L.push(`  wire ${id('por')} = ~${id('por_count')}[3];`);
    L.push('');
  }

  const bitExpr = (b) => {
    if (!b?.src || b.src === 'zero') return b?.invert ? "1'b1" : "1'b0";
    if (b.src === 'one') return b.invert ? "1'b0" : "1'b1";
    const sig = b.src === 'por' ? id('por') : id(b.src);
    return b.invert ? `~${sig}` : sig;
  };
  const conns = [];
  for (const p of ports) {
    if (p.name === clock) { conns.push(`.${p.name}(${userClk})`); continue; }
    if (p.direction === 'input') {
      const bits = map[p.name] ?? [];
      const exprs = [];
      for (let i = p.width - 1; i >= 0; i--) exprs.push(bitExpr(bits[i]));
      conns.push(`.${p.name}(${p.width > 1 ? `{${exprs.join(', ')}}` : exprs[0]})`);
    } else {
      L.push(`  wire ${p.width > 1 ? `[${p.width - 1}:0] ` : ''}${id(`out_${p.name}`)};`);
      conns.push(`.${p.name}(${id(`out_${p.name}`)})`);
    }
  }
  L.push(`  ${top} ${id('design')} (`);
  L.push(conns.map((c) => `    ${c}`).join(',\n'));
  L.push('  );');
  L.push('');

  for (const p of pins.filter((q) => q.dir === 'output')) {
    const d = drivers.get(p.res.id);
    if (!d) { L.push(`  assign ${p.name} = 1'b${p.res.activeLow ? 1 : 0};   // not used: off`); continue; }
    let v = d.width > 1 ? `${id(`out_${d.port}`)}[${d.bit}]` : id(`out_${d.port}`);
    if (d.invert) v = `~${v}`;
    L.push(`  assign ${p.name} = ${p.res.activeLow ? `~${v}` : v};   // ${d.label}`);
  }
  L.push('endmodule');
  L.push('');

  if (!drivers.size) warnings.push('None of your outputs reach an LED or a pin, so the board will look like it does nothing. Wire at least one output in the table.');
  if (clock && mode.id === 'board' && drivers.size) {
    warnings.push(`At ${hz / 1e6} MHz an LED that changes every cycle just looks dimly lit. If your design doesn't count down to a slower rate itself, pick a slower clock to watch it step.`);
  }

  const constraints = board.family === 'ice40'
    ? pins.map((p) => `set_io -nowarn ${p.name} ${p.loc}`).join('\n') + '\n'
    : pins.map((p) => {
      const opts = p.res.kind === 'led' ? 'PULL_MODE=UP DRIVE=8' : p.res.kind?.startsWith('uart') || p.res.kind === 'header' ? 'IO_TYPE=LVCMOS33 PULL_MODE=UP' : 'PULL_MODE=UP';
      return `IO_LOC "${p.name}" ${p.loc};\nIO_PORT "${p.name}" ${opts};`;
    }).join('\n') + '\n';
  const cname = board.family === 'ice40' ? 'chiplore.pcf' : 'chiplore.cst';
  return { ok: true, errors, warnings, files: { 'chiplore_board.v': L.join('\n'), [cname]: constraints }, top: WRAPPER_TOP, constraints: cname, clock, userClk };
}
