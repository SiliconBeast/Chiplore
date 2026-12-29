// Runs twice: on your Verilog, and again on the gates of the finished chip.
// It only touches the ports, because that is all the finished chip has.
`timescale 1ns/1ps
module breathe_tb;
  reg clk = 0, rst_n = 0;
  wire led;
  breathe dut (.clk(clk), .rst_n(rst_n), .led(led));
  always #10 clk = ~clk;

  integer lit, last, i, flash;
  initial begin
    repeat (4) @(posedge clk);
    #1 rst_n = 1;
    last = -1;
    // Each flash is 256 clocks. While it fades up, each one is lit for one clock more than the last.
    for (flash = 0; flash < 20; flash = flash + 1) begin
      lit = 0;
      for (i = 0; i < 256; i = i + 1) begin
        @(posedge clk); #5;
        if (led === 1'bx) $fatal(1, "led is unknown in flash %0d", flash);
        lit = lit + led;
      end
      if (lit != last + 1) $fatal(1, "flash %0d was lit for %0d clocks, expected %0d", flash, lit, last + 1);
      last = lit;
    end
    $display("20 flashes, each one clock brighter than the last.");
    $finish;
  end
endmodule
