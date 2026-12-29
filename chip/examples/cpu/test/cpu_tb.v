// Runs a real program on the CPU: add up 1 to 10, store the answer, load it back, store it again.
`timescale 1ns / 1ps
module cpu_tb;
  reg         clk = 0, rst = 1;
  wire [31:0] pc, mem_addr, mem_wdata, rd_data;
  wire        mem_valid, mem_we, rd_we;
  wire [4:0]  rd;
  reg  [31:0] instr, data;
  integer     ticks = 0, stores = 0;

  cpu dut (.clk(clk), .rst(rst), .pc(pc), .instr(instr), .mem_valid(mem_valid), .mem_we(mem_we),
           .mem_addr(mem_addr), .mem_wdata(mem_wdata), .mem_rdata(data), .rd_we(rd_we), .rd(rd), .rd_data(rd_data));

  // Slow enough for the finished gates, where every gate takes a moment.
  always #200 clk = ~clk;

  always @(*)
    case (pc)
      32'd0:   instr = 32'h00000513;  //       addi x10, x0, 0    the sum
      32'd4:   instr = 32'h00a00593;  //       addi x11, x0, 10   what's left to add
      32'd8:   instr = 32'h00b50533;  // loop: add  x10, x10, x11
      32'd12:  instr = 32'hfff58593;  //       addi x11, x11, -1
      32'd16:  instr = 32'hfe059ce3;  //       bne  x11, x0, loop
      32'd20:  instr = 32'h04a02023;  //       sw   x10, 64(x0)
      32'd24:  instr = 32'h04002603;  //       lw   x12, 64(x0)
      32'd28:  instr = 32'h04c02223;  //       sw   x12, 68(x0)
      default: instr = 32'h0000006f;  // done: jal  x0, done
    endcase

  always @(posedge clk) begin
    ticks <= ticks + 1;
    if (!rst && mem_valid && mem_we) begin
      data   <= mem_wdata;
      stores <= stores + 1;
      if (mem_wdata !== 32'd55) $fatal(1, "Stored %0d at address %0d. 1 to 10 should add up to 55.", mem_wdata, mem_addr);
    end
    if (ticks == 60) begin
      if (stores !== 2 || pc !== 32'd32) $fatal(1, "The program never finished: pc is %0d after %0d ticks.", pc, ticks);
      $display("1 + 2 + ... + 10 = 55, stored, loaded back and stored again.");
      $finish;
    end
  end

  initial begin
    data = 0;
    repeat (3) @(negedge clk);
    rst = 0;
  end
endmodule
