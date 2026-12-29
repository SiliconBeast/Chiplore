// The Blink lesson's drawn boards: what each one starts with, and what to try on it. HALF counts the page's slow clock.
import { SLOWER } from '../lib/fpga/virtual-board.js';

const code = (half) => `module blink #(parameter HALF = ${half}) (
  input  wire clk,
  output reg  led = 0
);
  reg [23:0] n = 0;

  always @(posedge clk)
    if (n == HALF - 1) begin
      n   <= 0;
      led <= ~led;
    end else
      n <= n + 1;
endmodule`;
/** With a button that holds the light on. Both pins are active-low, so an AND does it. */
const held = (half) => code(half).replace('  output reg  led = 0\n', '  input  wire btn,\n  output wire led\n').replace('  reg [23:0] n = 0;\n', '  reg [23:0] n = 0;\n  reg lit = 0;\n').replace('led <= ~led;', 'lit <= ~lit;').replace('endmodule', '\n  assign led = lit & btn;\nendmodule');

const near = (hz, want) => Math.abs(hz - want) < want * 0.06;
/** Each goal looks at the board as it runs, and is met the moment it's true. */
const goals = (first, second, button) => [
  { id: 'fast', say: 'Make it blink twice as fast.', hint: 'HALF is how many ticks each half of a blink lasts.', met: (vb) => vb.lamps.some((l) => near(vb.watch(l.led.id).hz, 2)) },
  { id: 'move', say: `Move it to ${second.say}, on pin ${second.pin}.`, hint: 'The Verilog can stay as it is.', met: (vb) => vb.lamps.some((l) => l.led.loc === second.pin && vb.watch(l.led.id).hz > 0.2) },
  { id: 'hold', say: `Keep it lit for as long as ${button.say} (pin ${button.pin}) is held down.`, hint: 'You need a new input and a line in the pin file. Both the LED and the button are 0 when they\'re on.',
    // Held for a second without a flip, and lit all that time. It has to have blinked by itself before that.
    met: (vb) => vb.held.has(button.id) && vb.lamps.some((l) => { const w = vb.watch(l.led.id), f = vb.seen[l.led.id].flips; return w.on && w.still > 1.1 && f.length > 1; }) },
];

const FIRST = { icebreaker: { say: 'the red LED', pin: '11' }, tangnano9k: { say: 'LED 0', pin: '10' } };
export const LABS = {
  icebreaker: {
    file: 'pins.pcf', code: code(6000), pins: 'set_io clk 35\nset_io led 11\n',
    goals: goals(FIRST.icebreaker, { say: 'the green LED', pin: '37' }, { say: 'the user button', pin: '10', id: 'btn_user' }),
    answer: { code: held(3000), pins: 'set_io clk 35\nset_io led 37\nset_io btn 10\n' },
  },
  tangnano9k: {
    file: 'pins.cst', code: code(13500), pins: 'IO_LOC "clk" 52;\nIO_LOC "led" 10;\n',
    goals: goals(FIRST.tangnano9k, { say: 'LED 3', pin: '14' }, { say: 'button S1', pin: '3', id: 's1' }),
    answer: { code: held(6750), pins: 'IO_LOC "clk" 52;\nIO_LOC "led" 14;\nIO_LOC "btn" 3;\n' },
  },
};
/** The real board's number for the same blink. */
export const realHalf = (half) => half * SLOWER;
