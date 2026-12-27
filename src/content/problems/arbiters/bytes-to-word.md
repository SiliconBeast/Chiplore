---
title: Four bytes to a word
topic: "a width converter in Verilog"
track: arbiters
order: 6
difficulty: medium
tags: [interview, handshake, valid-ready, datapath]
top: pack4
clock: clk
summary: A narrow stream in, a wide stream out, and no wasted cycles when both sides are willing.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: nothing collected" }
  - { name: in_valid, dir: in, about: "The sender has a byte" }
  - { name: in_data, dir: in, width: 8, about: "That byte" }
  - { name: in_ready, dir: out, about: "You can take it" }
  - { name: out_valid, dir: out, about: "You have a word" }
  - { name: out_data, dir: out, width: 32, about: "First byte in the low 8 bits, checked while out_valid is 1" }
  - { name: out_ready, dir: in, about: "The receiver can take it" }
starter: |
  module pack4 (
    input  wire        clk,
    input  wire        rst,
    input  wire        in_valid,
    input  wire [7:0]  in_data,
    output wire        in_ready,
    output reg         out_valid,
    output reg  [31:0] out_data,
    input  wire        out_ready
  );
    reg [23:0] part;    // up to three bytes, waiting for the fourth
    reg [1:0]  count;   // how many are in it
  endmodule
solution: |
  module pack4 (
    input  wire        clk,
    input  wire        rst,
    input  wire        in_valid,
    input  wire [7:0]  in_data,
    output wire        in_ready,
    output reg         out_valid,
    output reg  [31:0] out_data,
    input  wire        out_ready
  );
    reg [23:0] part;    // up to three bytes, waiting for the fourth
    reg [1:0]  count;   // how many are in it

    // Only the fourth byte needs the output register to be free.
    wire out_free = !out_valid || out_ready;
    assign in_ready = (count != 2'd3) || out_free;

    wire take = in_valid && in_ready;

    always @(posedge clk)
      if (rst) begin
        count     <= 2'd0;
        out_valid <= 1'b0;
      end else begin
        if (out_ready) out_valid <= 1'b0;      // may be set again just below
        if (take) begin
          count <= count + 2'd1;
          if (count == 2'd3) begin
            out_data  <= {in_data, part};
            out_valid <= 1'b1;
          end else begin
            part <= {in_data, part[23:8]};     // the oldest byte ends up lowest
          end
        end
      end
  endmodule
dontcare: { out_data: { when: out_valid, is: 0 } }
hints:
  - "You need room for three waiting bytes, plus a 32-bit output register. The fourth byte goes straight into the output register along with the other three."
  - "When does a byte have to wait? Not when the output is stuck, only when it's stuck and this is the fourth byte."
  - "The output register is free if it's empty, or if the receiver is taking the word on this very edge. Miss the second case and you lose a cycle on every word."
phases:
  - { name: "Reset", cycles: 2, set: { rst: 1, in_valid: 0, in_data: 0, out_ready: 0 } }
  - { name: "11 22 33 44 becomes 44332211", cycles: 6, set: { rst: 0, in_valid: { seq: [1, 1, 1, 1, 0, 0] }, in_data: { seq: [0x11, 0x22, 0x33, 0x44, 0, 0] }, out_ready: 1 } }
  - { name: "Full speed: a word every four cycles", cycles: 24, set: { in_valid: 1, in_data: count, out_ready: 1 } }
  - { name: "Output stuck: three more bytes, then stop", cycles: 14, set: { in_valid: 1, in_data: count, out_ready: 0 } }
  - { name: "Take a word and its replacement on one edge", cycles: 12, set: { in_valid: 1, in_data: count, out_ready: { seq: [1, 0, 0, 0] } } }
  - { name: "Gaps in the input", cycles: 40, set: { in_valid: { seq: [1, 0, 0, 1, 1, 0, 1] }, in_data: random, out_ready: 1 } }
  - { name: "Random soak", cycles: 800, set: { rst: { p: 0.004 }, in_valid: { p: 0.7 }, in_data: random, out_ready: { p: 0.35 } } }
mistakes:
  late: "One clock late. The word should be out right after the edge that takes the fourth byte."
  stuck: "One output never moves. If it's in_ready, remember that the output register frees up on the edge where out_ready is 1."
why: "Width converters sit at the edge of almost every chip, and this is where people find out whether their valid/ready habits hold up. The follow-up is always throughput."
debrief: |
  The easy version stops taking bytes whenever a word is waiting. It works, and it's slow: with a receiver that takes a cycle or two to respond, you'd stall the sender for no reason. Letting the next three bytes in while the word waits hides those delays completely.

  `in_ready` depends on `out_ready` through plain logic, as in the simple pipeline stage. In a long chain that path adds up, and you'd put a skid buffer next to this block.

  Two follow-ups. What if the stream ends after six bytes? You need a `last` flag on the way in, and byte enables on the way out so the receiver knows which bytes are real. And which byte goes first? Low byte first is little-endian, which is what AXI-Stream does. Ask before you start, because getting it wrong looks fine in every test that uses 00000000.
---

Collect bytes from a valid/ready stream and send them on as 32-bit words.

- A byte moves on an edge where `in_valid` and `in_ready` are both 1. A word moves on an edge where `out_valid` and `out_ready` are both 1.
- The first byte goes in bits 7 to 0 and the fourth in bits 31 to 24.
- On the edge that takes a fourth byte, the word goes into the output register and `out_valid` becomes 1.
- While `out_valid` is 1 and `out_ready` is 0, the word holds still.
- Keep taking bytes while a word is waiting. `in_ready` is 0 only when three bytes are collected, a word is waiting, and it isn't being taken in this cycle.

With both sides always willing, that's one byte in per cycle and one word out every four, with no gaps.
