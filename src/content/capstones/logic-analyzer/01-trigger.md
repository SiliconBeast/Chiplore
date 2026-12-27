---
title: A trigger that waits for the moment
topic: "a logic analyzer trigger in Verilog"
capstone: logic-analyzer
stage: 1
top: la_trigger
clock: clk
summary: "Fire once, on the cycle the probes start to match a pattern, and only after you've armed it."
ports:
  - { name: clk, dir: in, about: "Sample clock" }
  - { name: rst, dir: in, about: "Synchronous reset: disarmed, nothing seen" }
  - { name: arm, dir: in, about: "One-cycle pulse: start watching" }
  - { name: probe, dir: in, width: 4, about: "The four wires you're watching" }
  - { name: mask, dir: in, width: 4, about: "1 = this wire matters" }
  - { name: value, dir: in, width: 4, about: "What the wires that matter should be" }
  - { name: trig, dir: out, about: "One-cycle pulse, the cycle after the match starts" }
  - { name: triggered, dir: out, about: "Stays 1 after firing, until the next arm" }
starter: |
  module la_trigger (
    input  wire       clk,
    input  wire       rst,
    input  wire       arm,
    input  wire [3:0] probe,
    input  wire [3:0] mask,
    input  wire [3:0] value,
    output reg        trig,
    output reg        triggered
  );
    wire match = ((probe ^ value) & mask) == 4'b0000;

    always @(posedge clk) begin
      trig      <= match;      // fires on every matching cycle, armed or not
      triggered <= triggered | match;
      if (rst) begin
        trig      <= 1'b0;
        triggered <= 1'b0;
      end
    end
  endmodule
solution: |
  module la_trigger (
    input  wire       clk,
    input  wire       rst,
    input  wire       arm,
    input  wire [3:0] probe,
    input  wire [3:0] mask,
    input  wire [3:0] value,
    output reg        trig,
    output reg        triggered
  );
    // A wire we don't care about can't spoil the match: XOR finds the
    // differences, the mask throws away the ones that don't matter.
    wire match = ((probe ^ value) & mask) == 4'b0000;
    reg  armed, was;

    always @(posedge clk) begin
      trig <= 1'b0;
      was  <= match;                          // last cycle's match, for the edge
      if (rst) begin
        armed     <= 1'b0;
        triggered <= 1'b0;
        was       <= 1'b0;
      end else if (arm) begin
        armed     <= 1'b1;
        triggered <= 1'b0;
      end else if (armed && match && !was) begin
        trig      <= 1'b1;                    // the match just started: fire once
        triggered <= 1'b1;
        armed     <= 1'b0;                    // and stop watching
      end
    end
  endmodule
hints:
  - "Matching is the easy half: `((probe ^ value) & mask) == 0`. The rest is about *when* to fire."
  - "Keep last cycle's match in a register. The trigger moment is `match && !was`, the first cycle of a match."
  - "Arming is a little state machine with one bit: armed goes to 1 on arm, back to 0 when you fire. Don't fire while it's 0."
phases:
  - { name: "Reset", cycles: 3, set: { rst: 1, arm: 0, probe: 0, mask: 0, value: 0 } }
  - { name: "Not armed yet: a match does nothing", cycles: 8, set: { rst: 0, mask: 15, value: 5, probe: { seq: [0, 1, 5, 5, 0, 5, 0, 0] } } }
  - { name: "Armed, fires once on the first matching cycle", cycles: 12, set: { arm: { seq: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, probe: { seq: [0, 0, 3, 5, 5, 5, 0, 5, 0, 5, 5, 0] } } }
  - { name: "A match already going when you arm is not an edge", cycles: 10, set: { arm: { seq: [0, 1, 0, 0, 0, 0, 0, 0, 0, 0] }, probe: { seq: [5, 5, 5, 5, 5, 0, 0, 5, 5, 0] } } }
  - { name: "Masked wires don't count", cycles: 10, set: { arm: { seq: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, mask: 3, value: 1, probe: { seq: [0, 4, 8, 13, 13, 2, 9, 0, 0, 0] } } }
  - { name: "Random soak", cycles: 2000, set: { arm: random, probe: random, mask: random, value: random, rst: 0 } }
payoff: { kind: analyzer, show: trigger }
skills: ["Clocks and edges", "States and transitions"]
debrief: |
  The starter fires on every matching cycle. On a real bus that's useless: the pattern you're looking for usually sits there for many cycles, and what you want is the instant it starts, once. That's why every logic analyzer has an arm button and an edge trigger, and why "trigger on level" is a separate, rarer setting.

  Next stage this trigger goes inside a capture buffer, and the cycle it fires on becomes the middle of the picture.
---

A logic analyzer is a recorder for wires. It watches a few signals, waits for something interesting, and keeps what happened around that moment. The part that decides what "interesting" means is the trigger, and it's what you build first.

Four probe wires come in. You set a pattern with two numbers:

- `mask` says which wires matter. A 0 bit means "don't care".
- `value` says what the wires that matter should be.

The probes **match** when every wire that matters equals its bit of `value`.

The trigger is armed by a one-cycle pulse on `arm`. Once armed, it waits for the **first cycle of a match**: the probes match now, and didn't on the cycle before. On the clock edge that sees that cycle, `trig` goes to 1 for one cycle, `triggered` goes to 1 and stays there, and the trigger disarms itself. Arming again clears `triggered`.

- If the probes were already matching when you armed, that's not an edge. Wait for them to stop matching and start again.
- While not armed, nothing fires.
- `rst` disarms and clears `triggered`. Treat the cycle before reset ended as not matching.

| probe (mask 1111, value 0101) | 0000 | 0101 | 0101 | 0000 | 0101 |
|---|---|---|---|---|---|
| trig, one cycle later | 0 | 1 | 0 | 0 | 0 |

The last 0101 doesn't fire because the trigger disarmed itself after the first one.
