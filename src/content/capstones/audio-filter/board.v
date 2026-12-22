// The filter on a board. There's no microphone, so this makes its own hissy
// tone, runs it through your fir_serial, and draws both in a serial terminal,
// one line per sample, 16 samples a second so you can read it: '.' is the noisy
// input, '#' is your output.
module filter_board (
  input  wire       clk,     // 460,800 Hz
  input  wire       rst,
  output wire [4:0] led,     // your output as a level meter
  output wire       tx       // 57600 baud
);
  // A triangle wave, a whine at half the sample rate, and noise from a shift register.
  reg  [4:0]  phase;
  reg  [14:0] lfsr;
  wire signed [7:0] wave  = phase[4] ? 8'sd64 - $signed({1'b0, phase[3:0], 3'b000}) : $signed({1'b0, phase[3:0], 3'b000}) - 8'sd64;
  wire signed [7:0] hiss  = $signed({{3{lfsr[4]}}, lfsr[4:0]});
  wire signed [7:0] whine = phase[0] ? 8'sd24 : -8'sd24;
  wire signed [7:0] x     = wave + hiss + whine;

  reg         in_valid;
  wire        out_valid;
  wire [7:0]  y;
  fir_serial filter (.clk(clk), .rst(rst), .in_valid(in_valid), .x(x), .y(y), .out_valid(out_valid));

  // Signed -128..127 to a column 0..31: flip the sign bit, keep the top five.
  wire [4:0] xcol = {~x[7], x[6:3]};
  reg  [4:0] ycol;

  reg  [5:0] at;             // 0..31 the plot, 32 and 33 the line end
  reg [14:0] rest;           // clocks left before the next line
  reg        waiting, start;
  reg  [7:0] data;
  wire       busy;
  always @(posedge clk) begin
    in_valid <= 1'b0;
    start    <= 1'b0;
    if (rst) begin
      phase <= 5'd0; lfsr <= 15'd1; at <= 6'd0; rest <= 15'd0; waiting <= 1'b1; in_valid <= 1'b1; ycol <= 5'd16; data <= 8'd0;
    end else if (waiting) begin
      if (out_valid) begin ycol <= {~y[7], y[6:3]}; waiting <= 1'b0; at <= 6'd0; end
    end else if (rest != 15'd0) begin
      rest <= rest - 15'd1;
    end else if (!busy && !start) begin
      start <= 1'b1;
      data  <= at == 6'd32 ? 8'd13 : at == 6'd33 ? 8'd10 : at[4:0] == ycol ? "#" : at[4:0] == xcol ? "." : " ";
      at    <= at + 6'd1;
      if (at == 6'd33) begin          // line done: next sample
        phase <= phase + 5'd1;
        lfsr  <= {lfsr[13:0], lfsr[14] ^ lfsr[13]};
        in_valid <= 1'b1;
        waiting  <= 1'b1;
        rest     <= 15'd26000;
      end
    end
  end
  board_tx line (.clk(clk), .rst(rst), .start(start), .data(data), .tx(tx), .busy(busy));

  assign led = {ycol > 5'd23, ycol > 5'd19, ycol > 5'd15, ycol > 5'd11, ycol > 5'd7};
endmodule
