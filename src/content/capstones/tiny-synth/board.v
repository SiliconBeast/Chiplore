// The synth on a board. The sound comes out as one fast bit on a header pin:
// the higher the sample, the more of the time it's 1. Put a 1k resistor and a
// 100 nF capacitor to ground after it and feed that to an amplified speaker.
// The LEDs show the tune with nothing plugged in.
module synth_board (
  input  wire       clk,     // 460,800 Hz
  input  wire       rst,
  output wire [4:0] led,     // the envelope, then which note is playing
  output wire [0:0] gpio     // the sound
);
  // 460,800 / 58 = 7,945 samples a second. The note table wants 8,000, so it
  // plays about 12 hundredths of a semitone flat. Nobody will complain.
  reg  [5:0] div;
  reg        sclk;
  always @(posedge clk)
    if (rst) begin div <= 6'd0; sclk <= 1'b0; end
    else     begin div <= (div == 6'd57) ? 6'd0 : div + 6'd1; sclk <= (div >= 6'd29); end
  wire srst;
  board_reset stretch (.clk(clk), .rst(rst), .tick(div == 6'd15), .slow_rst(srst));

  wire [3:0] pos;
  wire       gate;
  wire [7:0] level, out;
  synth_player player (.clk(sclk), .rst(srst), .len(12'd2000), .pos(pos), .gate(gate), .level(level), .out(out));

  // Keep adding the sample to an 8-bit number. The carry comes out as often as
  // the sample is big, and that carry is the output bit.
  reg [8:0] sound, glow;
  always @(posedge clk) begin
    if (srst) begin sound <= 9'd0; glow <= 9'd0; end
    else begin
      sound <= {1'b0, sound[7:0]} + {1'b0, out};
      glow  <= {1'b0, glow[7:0]} + {1'b0, level};
    end
  end
  assign gpio[0] = sound[8];
  assign led     = {pos, glow[8]};
endmodule
