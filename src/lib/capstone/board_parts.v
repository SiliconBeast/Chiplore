// Shared by the capstone board demos. Everything here expects the 460,800 Hz
// clock: 8 ticks a bit gives 57600 baud, which any serial terminal can read.

// Sends one byte: start bit, 8 data bits (lowest first), stop bit.
module board_tx (
  input  wire       clk,
  input  wire       rst,
  input  wire       start,
  input  wire [7:0] data,
  output wire       tx,
  output wire       busy
);
  reg [9:0] frame;
  reg [2:0] div;
  reg [3:0] left;
  assign busy = (left != 4'd0);
  assign tx   = busy ? frame[0] : 1'b1;
  always @(posedge clk) begin
    if (rst) begin
      left <= 4'd0; div <= 3'd0; frame <= 10'h3ff;
    end else if (!busy) begin
      if (start) begin frame <= {1'b1, data, 1'b0}; left <= 4'd10; div <= 3'd0; end
    end else begin
      div <= div + 3'd1;
      if (div == 3'd7) begin frame <= {1'b1, frame[9:1]}; left <= left - 4'd1; end
    end
  end
endmodule

// Stretches the power-on reset so a slower clock sees it too. tick is a pulse
// halfway between that clock's edges, so the release never lands on one.
module board_reset (
  input  wire clk,
  input  wire rst,
  input  wire tick,
  output wire slow_rst
);
  reg [2:0] n;
  assign slow_rst = !n[2];
  always @(posedge clk)
    if (rst) n <= 3'd0;
    else if (tick && !n[2]) n <= n + 3'd1;
endmodule

// A monitor for a serial terminal. It makes a pixel clock slow enough to send
// one character per pixel, starts a new line when the picture's line ends, and
// jumps back to the top-left corner on every vertical sync.
module board_screen (
  input  wire       clk,
  input  wire       rst,
  output reg        pclk,     // the pixel clock: 4,800 pixels a second
  output wire       prst,     // reset for the design on that clock
  input  wire       hsync,
  input  wire       vsync,
  input  wire       de,
  input  wire [5:0] rgb,
  output wire       tx
);
  reg [6:0] div;
  wire tick = (div == 7'd20);          // the pins changed long ago and won't change soon
  always @(posedge clk) begin
    if (rst) begin div <= 7'd0; pclk <= 1'b0; end
    else begin
      div  <= (div == 7'd95) ? 7'd0 : div + 7'd1;
      pclk <= (div >= 7'd48) && (div < 7'd95);
    end
  end
  board_reset stretch (.clk(clk), .rst(rst), .tick(tick), .slow_rst(prst));

  // One letter per colour, by which of red, green and blue are bright.
  reg [7:0] letter;
  always @(*) begin
    case ({rgb[5], rgb[3], rgb[1]})
      3'b000:  letter = (rgb == 6'd0) ? " " : ".";
      3'b001:  letter = "b";
      3'b010:  letter = "O";
      3'b011:  letter = "c";
      3'b100:  letter = "r";
      3'b101:  letter = "m";
      3'b110:  letter = "y";
      default: letter = "#";
    endcase
  end

  reg        old_vs;
  reg  [1:0] eol, home;               // characters still to send for each
  reg        start;
  reg  [7:0] data;
  wire       busy;
  always @(posedge clk) begin
    start <= 1'b0;
    if (rst || prst) begin
      old_vs <= 1'b1; eol <= 2'd0; home <= 2'd0; data <= 8'd0;
    end else if (tick) begin
      old_vs <= vsync;
      if (de)                    begin start <= 1'b1; data <= letter; eol <= 2'd2; end
      else if (eol != 2'd0)      begin start <= 1'b1; data <= eol[1] ? 8'd13 : 8'd10; eol <= eol - 2'd1; end
      else if (old_vs && !vsync) begin start <= 1'b1; data <= 8'd27; home <= 2'd2; end
      else if (home != 2'd0)     begin start <= 1'b1; data <= home[1] ? "[" : "H"; home <= home - 2'd1; end
    end
  end
  board_tx line (.clk(clk), .rst(rst), .start(start), .data(data), .tx(tx), .busy(busy));
endmodule
