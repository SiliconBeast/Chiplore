// Life on a board. No monitor accepts a 32 x 24 picture, so this one is drawn
// in a serial terminal instead: board_screen reads the same five signals a
// monitor would and prints a character for every pixel.
module life_board_demo (
  input  wire       clk,     // 460,800 Hz
  input  wire       rst,
  output reg  [4:0] led,     // counts generations
  output wire       tx       // 57600 baud
);
  wire       pclk, prst, hsync, vsync, de;
  wire [5:0] rgb;
  life_video card (.clk(pclk), .rst(prst), .hsync(hsync), .vsync(vsync), .de(de), .rgb(rgb));
  board_screen screen (.clk(clk), .rst(rst), .pclk(pclk), .prst(prst),
                       .hsync(hsync), .vsync(vsync), .de(de), .rgb(rgb), .tx(tx));

  reg old_vs;
  always @(posedge pclk) begin
    old_vs <= vsync;
    if (prst) led <= 5'd0;
    else if (old_vs && !vsync) led <= led + 5'd1;
  end
endmodule
