// The designs the FPGA lessons draw. scripts/fpga-placements.mjs builds each one with the real tools and saves
// where everything landed in src/data/placements/. tests/fpga/placements.test.js builds the small ones again.

/** Six logic cells, small enough to follow every one of them all the way to its bits. */
export const WINK = `module wink (
  input  wire clk,
  input  wire btn,
  output wire led
);
  reg [3:0] n = 0;

  always @(posedge clk)
    if (btn) n <= 0;
    else     n <= n + 1;

  assign led = (n > 11);
endmodule
`;
export const WINK_PINS = 'set_io clk 35\nset_io btn 20\nset_io led 11\n';

/** The first thing anyone runs on a board: half a second on, half a second off. */
export const BLINK = `module blink #(parameter HALF = 6_000_000) (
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
endmodule
`;
export const BLINK_PINS = 'set_io clk 35\nset_io led 11\n';
