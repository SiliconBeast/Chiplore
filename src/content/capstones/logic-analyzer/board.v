// The analyzer on a board, pointed at the buttons. A button's metal contacts
// bounce for a few milliseconds when you press it, which you never notice and
// a chip always does. Each press of a prints the 16 samples around it.
module analyzer_board (
  input  wire       clk,     // 460,800 Hz
  input  wire       rst,
  input  wire       a,       // the button that triggers
  input  wire       b,
  output wire [2:0] led,     // a, b, and waiting for a press
  output wire       tx       // 57600 baud
);
  // The analyzer samples 1,800 times a second, so 16 samples cover about 9 ms.
  reg  [7:0] div;
  reg        sclk;
  wire       tick = (div == 8'd64);     // halfway between sample clock edges
  always @(posedge clk)
    if (rst) begin div <= 8'd0; sclk <= 1'b0; end
    else     begin div <= div + 8'd1; sclk <= div[7]; end
  wire srst;
  board_reset stretch (.clk(clk), .rst(rst), .tick(tick), .slow_rst(srst));

  reg  [1:0] beat;                      // a ruler: two samples high, two low
  always @(posedge sclk) if (srst) beat <= 2'd0; else beat <= beat + 2'd1;

  reg        arm;
  reg  [4:0] at;
  reg  [1:0] ch;
  wire       done;
  wire [3:0] rdata;
  la_top analyzer (.clk(sclk), .rst(srst), .arm(arm), .probe({beat[1], a & b, b, a}),
                   .mask(4'b0001), .value(4'b0001), .skip(4'd0),
                   .rd_addr(at[3:0] - 4'd2), .rdata(rdata), .done(done));

  localparam ARM = 2'd0, WAIT = 2'd1, PRINT = 2'd2;
  reg  [1:0] state;
  reg        start;
  reg  [7:0] data;
  wire       busy;
  always @(posedge clk) begin
    start <= 1'b0;
    if (rst || srst) begin
      state <= ARM; arm <= 1'b0; at <= 5'd0; ch <= 2'd0; data <= 8'd0;
    end else case (state)
      ARM: if (tick) begin              // hold arm for exactly one sample clock
        arm <= !arm;
        if (arm) state <= WAIT;
      end
      WAIT: if (tick && done) begin state <= PRINT; at <= 5'd0; ch <= 2'd0; end
      default: if (!busy && !start) begin
        start <= 1'b1;
        case (at)
          5'd0:    data <= ch == 2'd0 ? "a" : ch == 2'd1 ? "b" : ch == 2'd2 ? "&" : "t";
          5'd1:    data <= " ";
          5'd18:   data <= 8'd13;
          5'd19:   data <= 8'd10;
          default: data <= rdata[ch] ? "#" : "_";
        endcase
        at <= at + 5'd1;
        if (at == 5'd19) begin
          at <= 5'd0;
          ch <= ch + 2'd1;
          if (ch == 2'd3) state <= ARM;
        end
      end
    endcase
  end
  board_tx line (.clk(clk), .rst(rst), .start(start), .data(data), .tx(tx), .busy(busy));
  assign led = {state == WAIT, b, a};
endmodule
