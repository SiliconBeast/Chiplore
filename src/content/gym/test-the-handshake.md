---
title: Test a valid/ready stage
kind: test
order: 5
difficulty: hard
tags: [handshake, valid-ready]
top: stage
clock: clk
summary: One register, one handshake, four bugs. One of them never corrupts a single word.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: empty" }
  - { name: in_valid, dir: in, about: "The sender has a word" }
  - { name: in_ready, dir: out, about: "The stage can take it" }
  - { name: in_data, dir: in, width: 8, about: "The word" }
  - { name: out_valid, dir: out, about: "The stage has a word" }
  - { name: out_ready, dir: in, about: "The receiver can take it" }
  - { name: out_data, dir: out, width: 8, about: "The word" }
design: |
  module stage (
    input  wire       clk,
    input  wire       rst,
    input  wire       in_valid,
    output wire       in_ready,
    input  wire [7:0] in_data,
    output reg        out_valid,
    input  wire       out_ready,
    output reg  [7:0] out_data
  );
    // Room for a new word if we're empty, or if ours leaves on this edge.
    assign in_ready = !out_valid || out_ready;

    always @(posedge clk) begin
      if (rst)           out_valid <= 1'b0;
      else if (in_ready) out_valid <= in_valid;

      if (in_valid && in_ready) out_data <= in_data;
    end
  endmodule
bugs:
  - id: overwrite
    title: "Overwrites a word that's still waiting"
    nudge: "Keep offering new words while `out_ready` is low. Does the waiting word survive?"
    edit: [{ from: "if (in_valid && in_ready)", to: "if (in_valid)" }]
  - id: gives-up
    title: "Gives up on a word after one clock"
    nudge: "Send one word, keep `out_ready` low for a few clocks and send nothing else. Is `out_valid` still high?"
    edit: [{ from: "else if (in_ready) out_valid", to: "else out_valid" }]
  - id: half-speed
    title: "Takes a new word only every second clock"
    nudge: "No word is ever lost in this one. Read the spec's line about what happens on the edge when a word leaves."
    edit: [{ from: "!out_valid || out_ready", to: "!out_valid" }]
  - id: reset-keeps
    title: "Reset doesn't empty it"
    nudge: "When does your test reset? A reset is only interesting if there's something to throw away."
    edit: [{ from: "if (rst)           out_valid <= 1'b0;\n    else if (in_ready) out_valid", to: "if (in_ready) out_valid" }]
starter: |
  module tb;
    logic clk = 0;
    always #5 clk = ~clk;

    logic rst, in_valid, in_ready, out_valid, out_ready;
    logic [7:0] in_data, out_data;
    stage dut (.clk(clk), .rst(rst),
               .in_valid(in_valid), .in_ready(in_ready), .in_data(in_data),
               .out_valid(out_valid), .out_ready(out_ready), .out_data(out_data));

    initial begin
      rst = 1; in_valid = 0; in_data = 0; out_ready = 1;
      repeat (2) @(negedge clk);
      rst = 0;

      in_valid = 1; in_data = 8'h11;
      @(negedge clk);
      in_valid = 0;
      if (!out_valid || out_data !== 8'h11) $error("the word didn't come out");
      @(negedge clk);
      if (out_valid) $error("the word came out twice");

      // Nothing here ever makes the stage wait. That's where the bugs are.

      $finish;
    end
  endmodule
solution: |
  module tb;
    logic clk = 0;
    always #5 clk = ~clk;

    logic rst, in_valid, in_ready, out_valid, out_ready;
    logic [7:0] in_data, out_data;
    stage dut (.clk(clk), .rst(rst),
               .in_valid(in_valid), .in_ready(in_ready), .in_data(in_data),
               .out_valid(out_valid), .out_ready(out_ready), .out_data(out_data));

    // What must be in the register right now.
    bit         has = 0;
    logic [7:0] word;

    task step(input logic r, input logic v, input logic [7:0] d, input logic ready);
      rst = r; in_valid = v; in_data = d; out_ready = ready;
      #1;
      if (in_ready !== (!has || ready)) $error("in_ready is %b", in_ready);
      if (r) has = 0;
      else if (!has || ready) begin
        has = v;
        if (v) word = d;
      end
      @(negedge clk);
      if (out_valid !== has) $error("out_valid is %b, should be %b", out_valid, has);
      else if (has && out_data !== word) $error("out_data is %h, should be %h", out_data, word);
    endtask

    initial begin
      rst = 1; in_valid = 0; in_data = 0; out_ready = 1;
      repeat (2) @(negedge clk);

      step(0, 1, 8'h11, 1);
      step(0, 1, 8'h22, 0);   // stalled, with another word knocking
      step(0, 0, 8'h33, 0);   // stalled, nobody knocking
      step(0, 1, 8'h44, 1);   // one leaves and one arrives
      step(1, 0, 8'h00, 0);   // reset with a word inside
      step(0, 0, 8'h00, 1);
      repeat (300) step($urandom_range(0, 19) == 0, $urandom_range(0, 1), $urandom_range(0, 255), $urandom_range(0, 1));
      $finish;
    end
  endmodule
hints:
  - "The whole design is one slot. A model needs two variables: is there a word in it, and which one."
  - "The rule for the slot: if it's empty or `out_ready` is high, it takes whatever the input offers, which may be nothing. Otherwise it doesn't change."
  - "Check `in_ready` as well as the output. It should be high when the slot is empty or `out_ready` is high."
  - "Reset while a word is waiting and `out_ready` is low. On the next clock `out_valid` has to be 0."
skills: ["Self-checking tests", "Finding bugs"]
debrief: |
  Three of the bugs need the receiver to be busy. A handshake exists for exactly that moment, so a test with `out_ready` stuck at 1 isn't testing the handshake at all.

  The half-speed one delivers every word, in order, once. A scoreboard that only compares data will pass it for ever. It breaks a promise about speed, and you only catch that by checking `in_ready`, or by counting clocks. Performance bugs often get as far as silicon for this reason: all the tests are green.
learn: { title: "Pipeline stage, in the problem bank", href: "/practice/arbiters/pipeline-stage/" }
---

One register between a sender and a receiver, using valid and ready.

- A word is transferred on any edge where valid and ready are both high. That goes for the input side and the output side.
- `in_ready` is combinational: high when the stage is empty, or when `out_ready` is high. So when a word leaves, a new one can come in on the same edge.
- While a word waits, `out_valid` and `out_data` don't change.
- Reset empties the stage.
