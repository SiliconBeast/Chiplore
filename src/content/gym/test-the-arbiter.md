---
title: Test an arbiter for fairness
kind: test
order: 4
difficulty: hard
tags: [arbiter, fairness]
top: rr_arb
clock: clk
summary: Every grant looks legal. You have to prove that everyone gets a turn.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: requester 0 is first in line" }
  - { name: req, dir: in, width: 4, about: "One request line each" }
  - { name: gnt, dir: out, width: 4, about: "The winner this cycle, one-hot" }
design: |
  module rr_arb (
    input  wire       clk,
    input  wire       rst,
    input  wire [3:0] req,
    output wire [3:0] gnt
  );
    reg  [1:0] last;                             // who won most recently

    wire [3:0] after = req & (4'b1110 << last);  // requests past the last winner
    wire [3:0] pool  = (after != 4'd0) ? after : req;

    assign gnt = pool & (~pool + 4'd1);          // lowest set bit

    always @(posedge clk) begin
      if (rst) last <= 2'd3;
      else case (gnt)
        4'b0001: last <= 2'd0;
        4'b0010: last <= 2'd1;
        4'b0100: last <= 2'd2;
        4'b1000: last <= 2'd3;
        default: ;
      endcase
    end
  endmodule
bugs:
  - id: multi
    title: "Grants several at once"
    nudge: "Two winners on one bus is a short circuit. Does your test count the bits in `gnt`?"
    edit: [{ from: "pool & (~pool + 4'd1)", to: "pool" }]
  - id: phantom
    title: "Grants somebody who never asked"
    nudge: "Compare `gnt` with `req`. What should `gnt` be when `req` is 0?"
    edit: [{ from: "? after : req", to: "? after : 4'b0001" }]
  - id: greedy
    title: "The last winner goes first again"
    nudge: "Keep two requests high for a few clocks. Who should win on the second one?"
    edit: [{ from: "4'b1110 << last", to: "4'b1111 << last" }]
  - id: sticky-three
    title: "Once requester 3 wins, it never lets go"
    nudge: "Fair between 0 and 1 doesn't mean fair for everyone. Follow a full lap, and then some."
    edit: [{ from: "4'b1000: last <= 2'd3", to: "4'b1000: last <= 2'd2" }]
  - id: amnesia
    title: "One idle cycle and it forgets whose turn it is"
    nudge: "What does the arbiter have to remember while nobody is asking?"
    edit: [{ from: "default: ;", to: "default: last <= 2'd3;" }]
starter: |
  module tb;
    logic clk = 0;
    always #5 clk = ~clk;

    logic rst;
    logic [3:0] req, gnt;
    rr_arb dut (.clk(clk), .rst(rst), .req(req), .gnt(gnt));

    // gnt is combinational: set req, wait a moment, look, then clock.
    task try(input logic [3:0] r, input logic [3:0] want);
      req = r;
      #1;
      if (gnt !== want) $error("req=%b: gnt is %b, should be %b", r, gnt, want);
      @(negedge clk);
    endtask

    initial begin
      rst = 1; req = 0;
      repeat (2) @(negedge clk);
      rst = 0;

      try(4'b0001, 4'b0001);
      try(4'b0100, 4'b0100);
      try(4'b1000, 4'b1000);

      $finish;
    end
  endmodule
solution: |
  module tb;
    logic clk = 0;
    always #5 clk = ~clk;

    logic rst;
    logic [3:0] req, gnt;
    rr_arb dut (.clk(clk), .rst(rst), .req(req), .gnt(gnt));

    int last = 3;   // our own memory of who won

    task try(input logic [3:0] r);
      automatic logic [3:0] want = 0;
      req = r;
      for (int k = 1; k <= 4; k++) begin
        automatic int who = (last + k) % 4;
        if (want == 0 && r[who]) begin
          want = 4'b0001 << who;
          last = who;
        end
      end
      #1;
      if (gnt !== want) $error("req=%b: gnt is %b, should be %b", r, gnt, want);
      @(negedge clk);
    endtask

    initial begin
      rst = 1; req = 0;
      repeat (2) @(negedge clk);
      rst = 0;

      repeat (9) try(4'b1111);     // two full laps
      try(4'b0000);                // an idle cycle in the middle of a lap
      repeat (3) try(4'b1111);
      repeat (200) try($urandom_range(0, 15));
      $finish;
    end
  endmodule
hints:
  - "Start with `try(4'b1111, ...)` over and over. After reset the winners have to be 0, 1, 2, 3, 0, and so on."
  - "Then put a `try(4'b0000, 4'b0000)` in the middle of a lap. The lap should carry on where it stopped."
  - "To go random, keep your own `last` in the testbench. The right winner is the first one asking when you count up from `last + 1`, wrapping after 3."
skills: ["Self-checking tests", "Finding bugs"]
debrief: |
  Look at any single cycle of the greedy version and nothing is wrong. One grant, and it goes to someone who asked. Fairness is a promise about a sequence of cycles, so the test needs a memory: who won last, and who should be next.

  The one that forgets after an idle cycle is the nastiest. It's fair under full load and fair when quiet, and unfair only in between, where real traffic lives. That's a good reason to let a model compute the expected winner and then feed it random requests.
learn: { title: "Round-robin arbiter, in the problem bank", href: "/practice/arbiters/round-robin-arbiter/" }
---

A round-robin arbiter for four requesters.

- Each cycle, `gnt` has one bit set: the first requester after the most recent winner, counting up and wrapping from 3 to 0.
- `gnt` is combinational. With no requests it's 0, and the memory of who won last doesn't change.
- After reset, requester 0 is first in line.
