---
title: Test a memory with byte enables
kind: test
order: 2
difficulty: medium
tags: [memory]
top: regs
clock: clk
summary: Writing a value and reading it back isn't enough. Four broken memories show why.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: we, dir: in, about: "Write this cycle" }
  - { name: be, dir: in, width: 2, about: "Byte enables: be[0] for bits 7:0, be[1] for 15:8" }
  - { name: addr, dir: in, width: 3, about: "Which of the eight words" }
  - { name: wdata, dir: in, width: 16, about: "Data to write" }
  - { name: rdata, dir: out, width: 16, about: "The word at addr, one clock later" }
design: |
  module regs (
    input  wire        clk,
    input  wire        we,
    input  wire [1:0]  be,
    input  wire [2:0]  addr,
    input  wire [15:0] wdata,
    output reg  [15:0] rdata
  );
    reg [7:0] lo [0:7];
    reg [7:0] hi [0:7];
    wire [2:0] row = addr;

    always @(posedge clk) begin
      if (we && be[0]) lo[row] <= wdata[7:0];
      if (we && be[1]) hi[row] <= wdata[15:8];
      rdata <= {hi[row], lo[row]};
    end
  endmodule
bugs:
  - id: alias
    title: "Addresses 4 to 7 land on 0 to 3"
    nudge: "If two addresses shared one word, would your test notice? It wouldn't if it reads each word back right after writing it."
    edit: [{ from: "row = addr", to: "row = {1'b0, addr[1:0]}" }]
  - id: be-ignored
    title: "Byte enables do nothing"
    nudge: "After you write one byte, look at the other one."
    edit: [{ from: "we && be[0]", to: "we" }, { from: "we && be[1]", to: "we" }]
  - id: be-swapped
    title: "Byte enables are swapped"
    nudge: "Write only one half, then check both halves."
    edit: [{ from: "we && be[0]", to: "we && be[1]" }, { from: "if (we && be[1]) hi", to: "if (we && be[0]) hi" }]
  - id: leak
    title: "The high byte is written even when we is low"
    nudge: "Has your test ever left `be` and `wdata` busy during a cycle that wasn't a write?"
    edit: [{ from: "we && be[1]", to: "be[1]" }]
starter: |
  module tb;
    logic clk = 0;
    always #5 clk = ~clk;

    logic we;
    logic [1:0] be;
    logic [2:0] addr;
    logic [15:0] wdata, rdata;
    regs dut (.clk(clk), .we(we), .be(be), .addr(addr), .wdata(wdata), .rdata(rdata));

    task write(input logic [2:0] a, input logic [15:0] d, input logic [1:0] b);
      we = 1; addr = a; wdata = d; be = b;
      @(negedge clk);
      we = 0; be = 0;
    endtask

    task check(input logic [2:0] a, input logic [15:0] want);
      addr = a;
      @(negedge clk);
      if (rdata !== want) $error("word %0d is %h, should be %h", a, rdata, want);
    endtask

    initial begin
      we = 0; be = 0; addr = 0; wdata = 0;
      @(negedge clk);

      for (int i = 0; i < 8; i++) begin
        write(i, 16'hA5A5, 2'b11);
        check(i, 16'hA5A5);
      end

      $finish;
    end
  endmodule
solution: |
  module tb;
    logic clk = 0;
    always #5 clk = ~clk;

    logic we;
    logic [1:0] be;
    logic [2:0] addr;
    logic [15:0] wdata, rdata;
    regs dut (.clk(clk), .we(we), .be(be), .addr(addr), .wdata(wdata), .rdata(rdata));

    task write(input logic [2:0] a, input logic [15:0] d, input logic [1:0] b);
      we = 1; addr = a; wdata = d; be = b;
      @(negedge clk);
      we = 0; be = 0;
    endtask

    task check(input logic [2:0] a, input logic [15:0] want);
      addr = a;
      @(negedge clk);
      if (rdata !== want) $error("word %0d is %h, should be %h", a, rdata, want);
    endtask

    initial begin
      we = 0; be = 0; addr = 0; wdata = 0;
      @(negedge clk);

      // A different value in every word, and read back only when all are written.
      for (int i = 0; i < 8; i++) write(i, 16'h1080 + i * 16'h0101, 2'b11);
      for (int i = 0; i < 8; i++) check(i, 16'h1080 + i * 16'h0101);

      // One half at a time: the other half stays.
      write(3, 16'hFFFF, 2'b01);
      check(3, 16'h13FF);
      write(5, 16'hFFFF, 2'b10);
      check(5, 16'hFF85);

      // Busy inputs, but no write.
      we = 0; be = 2'b11; addr = 6; wdata = 16'hDEAD;
      @(negedge clk);
      be = 0;
      check(6, 16'h1686);
      $finish;
    end
  endmodule
hints:
  - "The starter writes the same value to every word. If all eight addresses pointed at one word, it would still pass."
  - "Write all eight words first, each with its own value. Then read all eight."
  - "For the byte enables, write one half with new data and check that the other half still has the old data."
  - "One more: set `be` and `wdata`, keep `we` low, and check that nothing changed."
skills: ["Self-checking tests", "Finding bugs"]
debrief: |
  Reading a word back right after writing it proves very little. If an address bit is missing, two addresses share a word, and you only find out when you write both before you read either. So memory tests give every word its own value and separate the writing from the reading.

  The rest is about what must *not* happen. The other byte mustn't change, and nothing may change without `we`. Tests for things that shouldn't happen are the ones people forget, because the spec rarely says them out loud.
---

Eight 16-bit words, with a write enable for each byte.

- On a clock edge with `we` high, the bytes picked by `be` are written to word `addr`. The other byte keeps its value.
- With `we` low, nothing is written, whatever `be` and `wdata` are doing.
- `rdata` is the word at `addr`, one clock later. There is no reset, so a word is unknown until it's written.
