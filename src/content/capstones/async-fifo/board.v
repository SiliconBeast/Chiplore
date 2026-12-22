// The FIFO on a board. A writer on one clock types the alphabet as fast as the
// FIFO lets it; a reader on another sends it to a serial terminal, stopping for
// a rest after every line. If one byte were lost or doubled, the error LED
// would come on and stay on. (Both clocks are divided down from one crystal,
// so this shows two rates. Two separate oscillators would drift as well.)
module fifo_board (
  input  wire       clk,     // 460,800 Hz, the reader's clock
  input  wire       rst,
  output wire [2:0] led,     // full, empty, error
  output wire       tx       // 57600 baud
);
  // The writer's clock: one seventh of the reader's.
  reg [2:0] div;
  reg       wclk;
  always @(posedge clk)
    if (rst) begin div <= 3'd0; wclk <= 1'b0; end
    else     begin div <= (div == 3'd6) ? 3'd0 : div + 3'd1; wclk <= (div >= 3'd3); end
  wire wrst;
  board_reset stretch (.clk(clk), .rst(rst), .tick(div == 3'd2), .slow_rst(wrst));

  // Both sides know what comes next: the 95 printable characters, then a new line.
  function [7:0] letter(input [6:0] n);
    letter = (n < 7'd95) ? 8'd32 + {1'b0, n} : (n == 7'd95) ? 8'd13 : 8'd10;
  endfunction
  function [6:0] after(input [6:0] n);
    after = (n == 7'd96) ? 7'd0 : n + 7'd1;
  endfunction

  wire full, empty;
  reg  [6:0] wn;
  always @(posedge wclk)
    if (wrst) wn <= 7'd0;
    else if (!full) wn <= after(wn);

  wire [7:0]  rdata;
  wire        busy;
  reg  [6:0]  rn;
  reg  [16:0] rest;
  reg         err;
  wire        take = !empty && !busy && (rest == 17'd0) && !wrst;
  always @(posedge clk) begin
    if (wrst || rst) begin rn <= 7'd0; rest <= 17'd0; err <= 1'b0; end
    else begin
      if (rest != 17'd0) rest <= rest - 17'd1;
      if (take) begin
        if (rdata != letter(rn)) err <= 1'b1;
        if (rn == 7'd96) rest <= 17'd115200;       // a quarter of a second
        rn <= after(rn);
      end
    end
  end

  async_fifo fifo (.wclk(wclk), .wrst(wrst), .wr_en(!wrst), .wdata(letter(wn)), .full(full),
                   .rclk(clk), .rrst(wrst), .rd_en(take), .rdata(rdata), .empty(empty));
  board_tx line (.clk(clk), .rst(rst), .start(take), .data(rdata), .tx(tx), .busy(busy));
  assign led = {err, empty, full};
endmodule
