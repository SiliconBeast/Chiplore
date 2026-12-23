// The example boards. x and y are cells from the top-left corner. Every chip here is compiled when the site is
// built (src/pages/lab.astro), so opening one never waits for Yosys. A test checks each board still does what it says.
/** What a new chip starts as. */
export const NEW = `module blinker(
  input  clk,
  output reg out
);
  // Flip on every tick.
  always @(posedge clk)
    out <= ~out;
endmodule`;
export const SHELF = {
  traffic: { title: 'Traffic light', say: 'Press the button to cross. The timing is in the Verilog.', sel: 'v', p: [
    { id: 'b', t: 'button', x: 5, y: 7, name: 'WALK' }, { id: 'c', t: 'clock', x: 5, y: 18, hz: 2 },
    { id: 'r', t: 'led', x: 38, y: 3, hue: 'red' }, { id: 'a', t: 'led', x: 38, y: 8, hue: 'amber' }, { id: 'g', t: 'led', x: 38, y: 13, hue: 'green' }, { id: 'd', t: 'digit', x: 37, y: 18, name: 'SECONDS' },
    { id: 'v', t: 'verilog', x: 18, y: 9, code: `module traffic(
  input clk,
  input walk,
  output red,
  output amber,
  output green,
  output reg [3:0] left
);
  localparam GO = 0, SLOW = 1;
  localparam STOP = 2;
  reg [1:0] light = GO;
  reg asked;

  assign green = (light == GO);
  assign amber = (light == SLOW);
  assign red   = (light == STOP);

  always @(posedge clk) begin
    if (walk) asked <= 1;

    if (left != 0) left <= left - 1;
    else case (light)
      GO: if (asked) begin
        light <= SLOW;
        left  <= 3;
        asked <= 0;
      end
      SLOW: begin
        light <= STOP;
        left  <= 9;
      end
      default: begin
        light <= GO;
        left  <= 6;
      end
    endcase
  end
endmodule` }], w: ['c.clk>v.clk', 'b.y>v.walk', 'v.red>r.a', 'v.amber>a.a', 'v.green>g.a', 'v.left>d.d'] },
  synth: { title: 'Tiny synth', say: 'Turn the sound on, flip Play and turn the key. The tune is eight lines of Verilog.', sel: 'v', p: [
    { id: 'c', t: 'clock', x: 5, y: 3, hz: 6 }, { id: 'k', t: 'dial', x: 5, y: 9, v: 3, name: 'KEY' }, { id: 's', t: 'switch', x: 5, y: 21, name: 'PLAY' }, { id: 'o', t: 'speaker', x: 38, y: 5 }, { id: 'l', t: 'bar', x: 38, y: 18, name: 'NOTE' },
    { id: 'v', t: 'verilog', x: 19, y: 10, code: `module tune(
  input clk,
  input [3:0] key,
  input play,
  output [3:0] note,
  output on
);
  reg [2:0] step;
  reg [3:0] jump;

  always @(posedge clk)
    if (play) step <= step + 1;

  // Steps above the key.
  always @(*)
    case (step)
      0: jump = 0;
      1: jump = 2;
      2: jump = 4;
      3: jump = 7;
      4: jump = 5;
      5: jump = 4;
      6: jump = 2;
      default: jump = 3;
    endcase

  assign note = key + jump;
  assign on   = play && step != 7;
endmodule` }], w: ['c.clk>v.clk', 'k.q>v.key', 's.y>v.play', 'v.note>o.note', 'v.on>o.on', 'v.note>l.d'] },
  roll: { title: 'Stop the counter', say: 'Hold the button, let go, see where it lands. No code in this one.', p: [
    { id: 'b', t: 'button', x: 5, y: 6, name: 'HOLD' }, { id: 'c', t: 'clock', x: 5, y: 17, hz: 20 }, { id: 'a', t: 'and', x: 16, y: 12 }, { id: 'n', t: 'counter', x: 26, y: 11 }, { id: 'd', t: 'digit', x: 41, y: 5 }, { id: 'l', t: 'bar', x: 40, y: 20 }], w: ['b.y>a.a', 'c.clk>a.b', 'a.y>n.clk', 'n.q>d.d', 'n.q>l.d'] },
  adder: { title: 'Two-bit adder', say: 'Two switches in, their sum out in binary.', p: [
    { id: 'a', t: 'switch', x: 6, y: 8, name: 'A', v: 1 }, { id: 'b', t: 'switch', x: 6, y: 18, name: 'B' }, { id: 'x', t: 'xor', x: 23, y: 8 }, { id: 'n', t: 'and', x: 23, y: 18 }, { id: 's', t: 'led', x: 40, y: 8, hue: 'green', name: 'ONES' }, { id: 't', t: 'led', x: 40, y: 18, hue: 'amber', name: 'TWOS' }], w: ['a.y>x.a', 'b.y>x.b', 'a.y>n.a', 'b.y>n.b', 'x.y>s.a', 'n.y>t.a'] },
  blank: { title: 'Empty board', say: 'Pull parts up from the tray, then drag from one pin to another.', p: [], w: [] },
};
