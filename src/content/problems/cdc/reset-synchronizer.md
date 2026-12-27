---
title: Let go of reset gently
topic: "a reset synchronizer in Verilog"
track: cdc
order: 4
difficulty: easy
tags: [interview, cdc, reset, metastability]
top: reset_sync
clock: clk
skills: ["Reset synchronizers", "Sync vs async reset"]
summary: Reset should hit at once and leave on a clock edge. Two flip-flops do both.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: arst_n, dir: in, about: "Reset from outside, active low, any time it likes" }
  - { name: rst_n, dir: out, about: "Reset for this clock domain, active low" }
starter: |
  module reset_sync (
    input  wire clk,
    input  wire arst_n,
    output wire rst_n
  );

  endmodule
solution: |
  module reset_sync (
    input  wire clk,
    input  wire arst_n,
    output wire rst_n
  );
    reg meta, safe;

    always @(posedge clk or negedge arst_n)
      if (!arst_n) begin
        meta <= 1'b0;
        safe <= 1'b0;
      end else begin
        meta <= 1'b1;    // a constant: it walks in once reset lets go
        safe <= meta;
      end

    assign rst_n = safe;
  endmodule
hints:
  - "Going into reset must work even if the clock is stopped, so it can't wait for an edge. Put `negedge arst_n` in the sensitivity list."
  - "Coming out must line up with the clock. Feed a constant 1 into a chain of two flip-flops that arst_n clears."
  - "arst_n is never used as data here. It only clears the flip-flops, and the 1 walks through once it lets go."
phases:
  - { name: "In reset", cycles: 3, set: { arst_n: 0 } }
  - { name: "Leaves reset after two clock edges", cycles: 6, set: { arst_n: 1 } }
  - { name: "Goes into reset without waiting for the clock", cycles: 4, set: { arst_n: { seq: [1, 0, 0, 1] } } }
  - { name: "One short reset still gives two edges of reset", cycles: 8, set: { arst_n: { seq: [1, 1, 1, 0, 1, 1, 1, 1] } } }
  - { name: "A second reset on the way out starts over", cycles: 8, set: { arst_n: { seq: [0, 1, 0, 1, 1, 1, 1, 1] } } }
  - { name: "Random resets", cycles: 200, set: { arst_n: { p: 0.8 } } }
mistakes:
  late: "One clock late. Either there's a third flip-flop, or going into reset is waiting for a clock edge when it should happen right away."
  early: "One clock early. rst_n comes from the first flip-flop, the one that might be metastable. Use the second."
  inverted: "Upside down. Both resets are active low."
why: "Resets break real chips. The question to expect is why only the release matters, and the answer shows whether you understand recovery time or memorised a circuit."
debrief: |
  Going into reset at a bad moment does no harm, because every flip-flop is being forced to a known value anyway. Coming out is the dangerous part. If reset lets go right at a clock edge, some flip-flops see that edge as "still in reset" and others don't. Half of a state machine moves and half stays, and a one-hot state register can wake up with no bits set, or two. Flip-flops have a rule about this, called recovery and removal time, and it's setup and hold for the reset pin.

  With this circuit, only the first flip-flop can be caught that way. The second gives it a whole clock to settle, and everything after sees a release that's lined up with the clock.

  Use one of these per clock domain, each on its own clock. Sharing one across two domains puts the original problem back in the second. And if one domain has to wake up before another, chain them: feed the first one's output into the next one's `meta` where the constant 1 is now.
---

`arst_n` comes from a button, a power chip or another clock domain. It can change at any moment. Turn it into `rst_n`, a reset the rest of this clock domain can use safely.

- **Going in is immediate.** When `arst_n` falls, `rst_n` falls with it, without waiting for a clock edge.
- **Coming out is lined up.** After `arst_n` rises, `rst_n` stays 0 through the first rising edge of `clk` and goes to 1 after the second.
- If `arst_n` falls again before that, start over.

`rst_n` should come straight from a flip-flop.
