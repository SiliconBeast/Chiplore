// Designs the capstone benches synthesize next to yours, for comparison.

// fir8 with weights loaded at run time instead of fixed: what eight real multipliers cost.
export const FIR8_LOADABLE = `module fir8_loadable (
  input wire clk, input wire rst, input wire in_valid, input wire [7:0] x,
  input wire load, input wire [2:0] k, input wire [7:0] w,
  output reg [7:0] y, output reg out_valid);
  reg signed [7:0] h [0:7];
  reg signed [7:0] d1, d2, d3, d4, d5, d6, d7;
  wire signed [7:0] d0 = x;
  always @(posedge clk) if (load) h[k] <= w;
  wire signed [15:0] acc = h[0]*d0 + h[1]*d1 + h[2]*d2 + h[3]*d3 + h[4]*d4 + h[5]*d5 + h[6]*d6 + h[7]*d7;
  wire [7:0] rounded;
  round_sat out (.acc(acc), .y(rounded));
  always @(posedge clk) begin
    out_valid <= 1'b0;
    if (rst) begin {d1, d2, d3, d4, d5, d6, d7} <= 56'd0; y <= 8'd0; end
    else if (in_valid) begin {d1, d2, d3, d4, d5, d6, d7} <= {d0, d1, d2, d3, d4, d5, d6}; y <= rounded; out_valid <= 1'b1; end
  end
endmodule`;
