// The motor controller on a board. Hold a button and it makes one move after
// another. The first four LEDs are coils A to D, and the same four signals are
// on the header. An FPGA pin can't drive a coil: put a ULN2003 driver board
// in between, and give the motor its own supply, sharing only the ground.
module stepper_board (
  input  wire       clk,     // 460,800 Hz
  input  wire       rst,
  input  wire       fwd,
  input  wire       back,
  input  wire       slow,    // 1 = slow enough to follow on the LEDs
  output wire [4:0] led,     // coils A, B, C, D, then busy
  output wire [3:0] gpio     // coils A, B, C, D
);
  // The motor's clock: 1,800 Hz, so up to 225 steps a second. Slow is 28 Hz.
  reg  [12:0] cnt;
  reg         mclk;
  wire [12:0] half = slow ? 13'd8191 : 13'd127;
  wire        flip = (cnt >= half);
  always @(posedge clk)
    if (rst)       begin cnt <= 13'd0; mclk <= 1'b0; end
    else if (flip) begin cnt <= 13'd0; mclk <= !mclk; end
    else           cnt <= cnt + 13'd1;
  wire fall = flip && mclk;
  wire mrst;
  board_reset stretch (.clk(clk), .rst(rst), .tick(fall), .slow_rst(mrst));

  // The buttons only change on the falling edge, well clear of the rising one.
  reg go, dir;
  always @(posedge clk)
    if (rst) begin go <= 1'b0; dir <= 1'b0; end
    else if (fall) begin go <= fwd || back; dir <= fwd; end

  wire       busy, step;
  wire [1:0] pos;
  wire [3:0] coils;
  stepper_move move (.clk(mclk), .rst(mrst), .go(go), .dir(dir), .count(slow ? 8'd12 : 8'd200),
                     .busy(busy), .step(step), .pos(pos), .coils(coils));
  assign gpio = {coils[0], coils[1], coils[2], coils[3]};
  assign led  = {busy, gpio};
endmodule
