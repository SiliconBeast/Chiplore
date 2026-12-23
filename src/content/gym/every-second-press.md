---
title: Every second press disappears
kind: fix
order: 11
difficulty: hard
tags: [cdc]
top: press_count
clock: clk
summary: A counter on another clock sees half of the button presses.
report: "Press the button once, the count goes up. Press again, nothing. Third press, it counts. The button side is clean, one pulse per press. We checked it on a scope."
ports:
  - { name: clk, dir: in, about: "Fast clock, button side" }
  - { name: clk_b, dir: in, about: "Slower clock, counter side" }
  - { name: rst, dir: in, about: "Reset, held long enough for both clocks to see it" }
  - { name: press, dir: in, about: "One clk pulse per press" }
  - { name: count, dir: out, width: 4, about: "Presses so far, on clk_b" }
design: |
  module press_count (
    input  wire       clk,
    input  wire       clk_b,
    input  wire       rst,
    input  wire       press,
    output reg  [3:0] count
  );
    // clk side: flip a level on every press. A level can't be missed.
    reg flag;
    always @(posedge clk)
      if (rst)        flag <= 1'b0;
      else if (press) flag <= ~flag;

    // clk_b side: two flip-flops to synchronize, one more to remember.
    reg s1, s2, s3;
    wire hit = s2 ^ s3;

    always @(posedge clk_b)
      if (rst) begin
        {s1, s2, s3} <= 3'b000;
        count        <= 4'd0;
      end else begin
        {s1, s2, s3} <= {flag, s1, s2};
        if (hit) count <= count + 4'd1;
      end
  endmodule
bug:
  - { from: "hit = s2 ^ s3", to: "hit = s2 & ~s3" }
watch: [clk, press, flag, clk_b, s1, s2, s3, hit, count]
radix: { count: dec }
hints:
  - "Follow one press all the way: `press`, `flag`, `s1`, `s2`, `hit`, `count`. Then follow the second one. Where does the trail stop?"
  - "`flag` goes up on the first press. What does it do on the second?"
  - "`hit` has to fire when `s2` changes. Right now it fires when `s2` rises."
phases:
  - { name: "Reset", cycles: 8, set: { rst: 1, press: 0, clk_b: { clock: 14 } } }
  - { name: "First press", cycles: 10, set: { rst: 0, press: { at: [1] }, clk_b: { clock: 14 } } }
  - { name: "Second press", cycles: 10, set: { press: { at: [1] }, clk_b: { clock: 14 } } }
  - { name: "Third press", cycles: 10, set: { press: { at: [2] }, clk_b: { clock: 14 } } }
  - { name: "Six more", cycles: 64, set: { press: { at: [2, 12, 21, 33, 41, 52] }, clk_b: { clock: 14 } } }
observe:
  final: [count]
skills: ["Reading a failure", "Synchronizers"]
debrief: |
  A pulse can fall between two edges of the other clock, so the design sends a level that flips on every press. Up means one press and down means the next. The receiver only looked for up.

  When a bug hits exactly every second time, look for something with two states. The fix is one character, because the crossing itself was right. Only the reading of it was wrong.
learn: { title: "Pulse synchronizer, in the problem bank", href: "/practice/cdc/pulse-synchronizer/" }
---

Button presses arrive on `clk`. The counter lives on `clk_b`, which is slower and unrelated.

- Each `press` is one `clk` wide. Presses are far enough apart for the slow side to keep up.
- `count` goes up by one for every press.
- The final count is checked after each group of presses, not the exact clock it changes.
