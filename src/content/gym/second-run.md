---
title: It only works the first time
kind: fix
order: 9
difficulty: medium
tags: [reset]
top: packer
clock: clk
summary: Fine after power-up. Press reset and every word comes out scrambled.
report: "Power it up and it works all day. Press the reset button and the words come out with the bytes in the wrong places. Pull the plug, plug it back in, and it's fine again."
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset" }
  - { name: in_valid, dir: in, about: "in_data is good this cycle" }
  - { name: in_data, dir: in, width: 8, about: "A byte" }
  - { name: word_valid, dir: out, about: "High for one clock when a word is done" }
  - { name: word, dir: out, width: 32, about: "Four bytes, first byte in the low bits" }
design: |
  module packer (
    input  wire        clk,
    input  wire        rst,
    input  wire        in_valid,
    input  wire [7:0]  in_data,
    output reg         word_valid,
    output reg  [31:0] word
  );
    reg [1:0] n = 2'd0;            // bytes collected so far

    always @(posedge clk) begin
      if (rst) begin
        n          <= 2'd0;
        word_valid <= 1'b0;
      end else begin
        word_valid <= in_valid && (n == 2'd3);
        if (in_valid) begin
          word <= {in_data, word[31:8]};
          n    <= n + 2'd1;
        end
      end
    end
  endmodule
bug:
  - { from: "      n          <= 2'd0;\n", to: "" }
watch: [clk, rst, in_valid, in_data, n, word_valid, word]
radix: { n: dec }
hints:
  - "What does pulling the plug do that the reset button doesn't?"
  - "Look at every register just after reset, both times. Which one isn't back at its starting value?"
  - "Compare the list of registers with the list of lines under `if (rst)`."
phases:
  - { name: "First run after power-up", cycles: 8, set: { rst: { seq: [1, 0, 0, 0, 0, 0, 0, 0] }, in_valid: { seq: [0, 1, 1, 1, 1, 0, 0, 0] }, in_data: { seq: [0, 0x11, 0x22, 0x33, 0x44, 0, 0, 0] } } }
  - { name: "Reset in the middle of a word", cycles: 4, set: { rst: { seq: [0, 0, 1, 0] }, in_valid: { seq: [1, 1, 0, 0] }, in_data: { seq: [0x55, 0x66, 0, 0] } } }
  - { name: "The next word starts clean", cycles: 7, set: { rst: 0, in_valid: { seq: [1, 1, 1, 1, 0, 0, 0] }, in_data: { seq: [0xA1, 0xA2, 0xA3, 0xA4, 0, 0, 0] } } }
  - { name: "Resets at any time", cycles: 300, set: { rst: { p: 0.05 }, in_valid: { p: 0.6 }, in_data: random } }
dontcare: { word: { when: word_valid, is: 0 } }
skills: ["Reading a failure", "Registers"]
debrief: |
  The reset branch forgot `n`. At power-up the FPGA loads the initial value from the declaration, so the first run is perfect. The reset button doesn't reload anything. It only does what's written under `if (rst)`, and if it lands two bytes into a word, `n` stays at 2 and every word after that is off by two.

  A chip has no initial values at all, so this one would have failed on the first power-up. To catch it in simulation, reset in the middle of the work, not just at time zero.
learn: { title: "From red test to root cause", href: "/learn/verification/red-test-to-root-cause/" }
---

`packer` collects bytes into 32-bit words.

- Each byte that arrives with `in_valid` high goes into the word. The first byte ends up in bits 7:0, the fourth in 31:24.
- One clock after the fourth byte, `word_valid` is high for a single clock and `word` holds all four. `word` isn't checked at other times.
- Reset throws away a half-finished word. The next byte is the first byte of a new one.
