// The sniffer on a board. This sends itself a numbered frame four times a
// second and prints what your sniffer makes of it. Hold the button and one bit
// of every frame gets flipped on the way.
module sniffer_board (
  input  wire       clk,     // 460,800 Hz
  input  wire       rst,
  input  wire       damage,
  output wire [4:0] led,     // last frame good, last frame bad, then the good count
  output wire       tx       // 57600 baud
);
  // The line runs at 28,800 bits a second.
  reg  [3:0] div;
  reg        bclk;
  wire       tick = (div == 4'd4);
  always @(posedge clk)
    if (rst) begin div <= 4'd0; bclk <= 1'b0; end
    else     begin div <= div + 4'd1; bclk <= div[3]; end
  wire brst;
  board_reset stretch (.clk(clk), .rst(rst), .tick(tick), .slow_rst(brst));

  // The sender: preamble, start byte, the frame's number as two hex digits, CRC.
  function [7:0] digit(input [3:0] n);
    digit = (n < 4'd10) ? 8'h30 + {4'd0, n} : 8'h37 + {4'd0, n};
  endfunction
  reg  [12:0] k;
  reg  [7:0]  number;
  reg         hurt;
  wire [23:0] head  = 24'h5555d5;
  wire [15:0] body  = {digit(number[7:4]), digit(number[3:0])};
  wire        in_body = (k >= 13'd24) && (k < 13'd40);
  wire [4:0]  hi    = 5'd23 - k[4:0];
  wire [3:0]  bi    = 4'd7 - k[3:0];              // 24 gives 15, 39 gives 0
  wire        din   = body[bi];
  wire [7:0]  check;
  crc8 sum (.clk(bclk), .clr(brst || k == 13'd0), .en(in_body), .din(din), .crc(check));
  wire        clean = (k < 13'd24) ? head[hi] : in_body ? din : (k < 13'd48) ? check[~k[2:0]] : 1'b0;
  wire        line  = clean ^ (hurt && k == 13'd30);
  always @(posedge bclk) begin
    if (brst) begin k <= 13'd0; number <= 8'd0; hurt <= 1'b0; end
    else if (k == 13'd7199) begin k <= 13'd0; number <= number + 8'd1; hurt <= damage; end
    else k <= k + 13'd1;
  end

  wire        valid, ok;
  wire [15:0] data;
  wire [7:0]  good_count, bad_count;
  sniffer dut (.clk(bclk), .rst(brst), .din(line), .valid(valid), .ok(ok), .data(data),
               .good_count(good_count), .bad_count(bad_count));

  // Eight characters per frame: the two bytes, a space, "ok " or "BAD", new line.
  reg        seen, start;
  reg  [3:0] at;
  reg  [7:0] ch;
  wire       busy;
  always @(posedge clk) begin
    start <= 1'b0;
    if (rst || brst) begin seen <= 1'b0; at <= 4'd8; ch <= 8'd0; end
    else begin
      seen <= valid;
      if (valid && !seen) at <= 4'd0;
      else if (!at[3] && !busy && !start) begin
        start <= 1'b1;
        at    <= at + 4'd1;
        case (at[2:0])
          3'd0: ch <= data[15:8];
          3'd1: ch <= data[7:0];
          3'd2: ch <= " ";
          3'd3: ch <= ok ? "o" : "B";
          3'd4: ch <= ok ? "k" : "A";
          3'd5: ch <= ok ? " " : "D";
          3'd6: ch <= 8'd13;
          3'd7: ch <= 8'd10;
        endcase
      end
    end
  end
  board_tx printer (.clk(clk), .rst(rst), .start(start), .data(ch), .tx(tx), .busy(busy));

  wire any = (good_count != 8'd0) || (bad_count != 8'd0);
  assign led = {good_count[2:0], any && !ok, any && ok};
endmodule
