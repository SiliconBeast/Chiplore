// An LED that breathes: it fades up, then down, for ever.
//
// `tick` counts 0 to 255 again and again. The LED is on while tick is below
// `level`, so a bigger level means the LED is on for more of the time, and your
// eye sees that as brighter. Each time tick wraps, level takes one step.
module breathe (
  input  wire clk,
  input  wire rst_n,  // hold low to reset
  output reg  led
);
  reg [7:0] tick;   // where we are inside one flash
  reg [7:0] level;  // how bright right now
  reg       up;     // getting brighter?

  always @(posedge clk) begin
    if (!rst_n) begin
      tick  <= 8'd0;
      level <= 8'd0;
      up    <= 1'b1;
      led   <= 1'b0;
    end else begin
      tick <= tick + 8'd1;
      led  <= tick < level;
      if (tick == 8'd255) begin
        level <= up ? level + 8'd1 : level - 8'd1;
        if (up  && level == 8'd254) up <= 1'b0;
        if (!up && level == 8'd1)   up <= 1'b1;
      end
    end
  end
endmodule
