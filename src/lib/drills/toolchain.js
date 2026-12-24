// Who said that: the order the FPGA tools run in, which one is talking, and what to do about it.
// Every message is what the real tool printed for the small design beside it. tests/drills/messages.test.js runs them again.
import { pick, shuffle } from './random.js';

export const TOOLS = {
  yosys: { name: 'Yosys', from: 'blinky.v', to: 'blinky.json', job: 'Yosys reads Verilog and turns it into cells. It doesn\'t know where on the chip anything goes.' },
  nextpnr: { name: 'nextpnr', from: 'blinky.json', and: 'pins.pcf', to: 'blinky.asc', job: 'nextpnr picks a spot on the chip for every cell and runs the wires between them.' },
  icepack: { name: 'icepack', from: 'blinky.asc', to: 'blinky.bin', job: 'icepack only packs the finished layout into the bits the chip loads. It has no opinions about your design.' },
  loader: { name: 'openFPGALoader', from: 'blinky.bin', to: 'the board', job: 'openFPGALoader copies a finished file to the board over USB. It never looks at the design.' },
};
export const ORDER = Object.keys(TOOLS);

const CLK = '\'clk$SB_IO_IN_$glb_clk\'';
export const SAID = {
  syntax: { tool: 'yosys', text: 'blinky.v:3: ERROR: syntax error, unexpected TOK_ENDMODULE', why: 'It points at a line of Verilog, and Yosys is the only one that reads Verilog.',
    code: 'module blinky(input clk, output reg led);\n  always @(posedge clk) led <= ~led\nendmodule',
    fix: [
      { say: 'Put the missing semicolon at the end of line 2', ok: true, why: 'The message says line 3 because that\'s where Yosys noticed. The slip is often one line higher.' },
      { say: 'Take out line 3', why: 'Line 3 is fine. It\'s only where Yosys noticed that the line before never ended.' },
      { say: 'Change endmodule to end', why: 'A module really does finish with endmodule. Look at what comes just before it.' },
      { say: 'Make led a wire', why: 'led is given its value in an always block, so reg is right. The word to look at is "unexpected".' },
    ] },
  missing: { tool: 'yosys', text: 'ERROR: Module `\\debounce\' referenced in module `\\blinky\' in cell `\\u0\' is not part of the design.', why: 'It\'s about modules and what\'s inside them, so it comes from the tool that reads your Verilog.',
    code: 'module blinky(input clk, input btn, output led);\n  debounce u0(.clk(clk), .d(btn), .q(led));\nendmodule',
    fix: [
      { say: 'Give Yosys the file that debounce is written in', ok: true, why: 'Yosys only knows the files you hand it. This one uses a module from another file.' },
      { say: 'Add debounce to the pin file', why: 'The pin file is for wires that leave the chip. debounce is a module inside it.' },
      { say: 'Rename u0 to debounce', why: 'u0 is just the name of this copy. What\'s missing is the module it\'s a copy of.' },
      { say: 'Go on and run nextpnr', why: 'There\'s nothing to give it. Yosys stopped before it wrote blinky.json.' },
    ] },
  typo: { tool: 'yosys', text: 'blinky.v:2: Warning: Identifier `\\buton\' is implicitly declared.\nWarning: Wire blinky.\\buton is used but has no driver.', why: 'It points at a line of Verilog, and Yosys is the only one that reads Verilog.',
    code: 'module blinky(input clk, input button, output led);\n  assign led = buton;\nendmodule',
    fix: [
      { say: 'Fix the spelling on line 2', ok: true, why: 'Verilog quietly makes a new wire for a name it hasn\'t seen. Putting <code>`default_nettype none</code> at the top of a file turns this into an error.' },
      { say: 'Leave it, it\'s only a warning', why: 'It does build, and then the button does nothing. There\'s a new wire called buton with nothing driving it.' },
      { say: 'Add buton to the pin file', why: 'The pin goes to the port, and the port is called button.' },
      { say: 'Add a line that says wire buton;', why: 'That hushes the first warning. The wire still has nothing driving it.' },
    ] },
  speed: { tool: 'nextpnr', text: `Info: Max frequency for clock ${CLK}: 32.25 MHz (PASS at 12.00 MHz)`, why: 'Speed depends on how long the wires are, and nobody knows that until everything has a place.' },
  spot: { tool: 'nextpnr', text: 'Info: constrained \'led\' to bel \'X17/Y0/io0\'', why: 'X17/Y0 is a spot on the chip. Handing out spots is place and route.' },
  full: { tool: 'nextpnr', text: 'Info: \t         ICESTORM_LC:     357/   5280     6%', why: 'It knows how many cells your chip has. Yosys can count cells, but it never asks which chip they\'ll go in.' },
  nopin: { tool: 'nextpnr', text: 'ERROR: IO \'led\' is unconstrained in PCF (override this error with --pcf-allow-unconstrained)', why: 'PCF is the pin file, and only nextpnr reads that.',
    code: 'set_io clk 35\nset_io btn 10',
    fix: [
      { say: 'Add a line for led to the pin file', ok: true, why: 'Every wire that leaves the chip needs a pin, and only you know where the LED is soldered.' },
      { say: 'Use --pcf-allow-unconstrained, like it says', why: 'That does build. nextpnr then picks any free pin, and your LED isn\'t on it.' },
      { say: 'Give led a starting value in the Verilog', why: 'The Verilog is fine. What\'s missing is which leg of the chip led comes out on.' },
      { say: 'Run a slower clock', why: 'There\'s nothing about speed in that message. It\'s about a pin.' },
    ] },
  slow: { tool: 'nextpnr', text: `ERROR: Max frequency for clock ${CLK}: 32.25 MHz (FAIL at 48.00 MHz)`, why: 'Speed depends on how long the wires are, and nobody knows that until everything has a place.',
    fix: [
      { say: 'Put a register in the middle of the slowest path, or run a slower clock', ok: true, why: 'Either the path gets shorter or the clock gets longer. Those are the only two ways out.' },
      { say: 'Load it anyway', why: 'It may even seem to work on your desk. Some flip-flop is getting its data too late, and one warm day can be enough to show it.' },
      { say: 'Move led to a pin nearer the clock', why: 'That shortens one wire. The slow path is 31 ns of logic in the middle of the design.' },
      { say: 'Tell icepack to aim for 48 MHz', why: 'icepack only packs what nextpnr decided. It can\'t make anything faster.' },
    ] },
  pack: { tool: 'icepack', text: 'Parsing ascii file..\nWriting bitstream file..', why: 'Text goes in and a bitstream comes out. That\'s the whole job of icepack.' },
  cable: { tool: 'loader', text: 'unable to open ftdi device: -3 (device not found)\nError: Failed to claim cable', why: 'FTDI makes the USB chip on the board, and only the last tool talks to the board.',
    fix: [
      { say: 'Check the USB cable is in, and that it carries data', ok: true, why: 'Plenty of cables only charge. It catches everybody once.' },
      { say: 'Build the design again', why: 'The design is finished. What\'s missing is a board to put it on.' },
      { say: 'Add the FTDI chip to the pin file', why: 'The pin file is about pins on the FPGA. The FTDI is the USB chip next to it.' },
      { say: 'Make the design smaller', why: 'It fits. As far as your computer can tell, there\'s no board there at all.' },
    ] },
};

export function makers() {
  const used = [];
  /** A message that hasn't come up yet, from a tool that hasn't either if there's one left. */
  const draw = (r, ok) => {
    const pool = Object.entries(SAID).filter(([id, s]) => !used.includes(id) && ok(s)), fresh = pool.filter(([, s]) => !used.some((id) => SAID[id].tool === s.tool));
    const [id, said] = pick(r, fresh.length ? fresh : pool.length ? pool : Object.entries(SAID).filter(([, s]) => ok(s)));
    used.push(id);
    return { id, ...said };
  };
  const order = (r) => ({ kind: 'order', tray: shuffle(r, ORDER), ask: 'Your Verilog goes through four tools on its way to the board. Put each one where it belongs.',
    hint: 'Yosys reads Verilog. nextpnr reads the pin file too. icepack makes the file the chip loads, and openFPGALoader is the only one that needs a cable.' });
  const who = (r) => {
    const s = draw(r, (x) => !x.fix || x.tool === 'yosys');
    return { kind: 'who', said: s, want: ORDER.indexOf(s.tool), options: ORDER.map((t) => TOOLS[t].name), ask: 'You ran the build and this went past. Who said it?',
      hint: 'Don\'t try to understand all of it. Find one word that gives it away: a line of Verilog, a spot on the chip, a file, or a cable.' };
  };
  const fix = (r) => {
    const s = draw(r, (x) => x.fix), options = shuffle(r, s.fix);
    return { kind: 'fix', said: s, show: s.code, want: options.findIndex((o) => o.ok), options: options.map((o) => o.say), why: options.map((o) => o.why), ask: s.tool === 'loader' ? 'The build is done. You tried to load it, and got this. What do you do?' : s.text.includes('Warning') ? 'The build went through, but it said this. What do you do?' : 'The build stopped here. What do you do?',
      hint: `This is ${TOOLS[s.tool].name} talking. ${TOOLS[s.tool].job} So what could it be missing?` };
  };
  return [order, who, who, fix, fix];
}

/** @param {any} got  for order: slot -> tool, in order. Otherwise the option picked, or -1. */
export function check(q, got) {
  if (q.kind === 'order') {
    const empty = ORDER.filter((_, i) => !got[i]).length;
    if (empty) return { ok: false, blank: true, say: empty === 1 ? 'One place is still empty.' : `${empty} places are still empty.` };
    const bad = ORDER.flatMap((t, i) => (got[i] === t ? [] : [i]));
    if (!bad.length) return { ok: true, bad, say: 'Verilog to cells, cells to places, places to bits, bits to the board. Each tool writes the file the next one reads.' };
    const t = TOOLS[got[bad[0]]], slot = TOOLS[ORDER[bad[0]]];
    return { ok: false, bad, say: `${t.name} can't do anything with <code>${slot.from}</code>. ${t.job}` };
  }
  if (got < 0) return { ok: false, blank: true, say: 'Pick one first.' };
  if (q.kind === 'who') return got === q.want ? { ok: true, say: `<b>${TOOLS[q.said.tool].name}</b>. ${q.said.why}` } : { ok: false, say: `Not ${q.options[got]}. ${TOOLS[ORDER[got]].job}` };
  return { ok: got === q.want, say: q.why[got] };
}
