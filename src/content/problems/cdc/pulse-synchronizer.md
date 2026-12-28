---
title: Pulse across a clock domain
topic: "a pulse synchronizer in Verilog"
track: cdc
order: 3
difficulty: medium
tags: [interview, cdc, handshake]
top: pulse_sync
clock: clk
skills: ["Synchronizers"]
summary: A one-cycle pulse would slip right past a synchronizer. Turn it into a level first.
ports:
  - { name: clk, dir: in, about: "One clock for both sides here (see below)" }
  - { name: rst, dir: in, about: "Synchronous reset" }
  - { name: src_pulse, dir: in, about: "One-cycle pulse in the source domain" }
  - { name: dst_pulse, dir: out, about: "One-cycle pulse in the destination domain" }
starter: |
  module pulse_sync (
    input  wire clk,
    input  wire rst,
    input  wire src_pulse,
    output wire dst_pulse
  );
    reg toggle;          // source side: flips on every pulse
    reg s1, s2, s3;      // destination side: synchronizer plus one more flop

  endmodule
solution: |
  module pulse_sync (
    input  wire clk,
    input  wire rst,
    input  wire src_pulse,
    output wire dst_pulse
  );
    reg toggle;
    reg s1, s2, s3;
    always @(posedge clk) begin
      if (rst) begin
        toggle <= 1'b0;
        s1 <= 1'b0; s2 <= 1'b0; s3 <= 1'b0;
      end else begin
        if (src_pulse) toggle <= ~toggle;
        s1 <= toggle;
        s2 <= s1;
        s3 <= s2;
      end
    end
    assign dst_pulse = s2 ^ s3;
  endmodule
hints:
  - "Source side: a register that flips every time src_pulse is 1. Now the event is a level change, which can't be missed."
  - "Destination side: two flops to synchronize the toggle, then a third so you can compare old and new."
  - "A change on the synchronized toggle, in either direction, is one event. XOR finds it."
phases:
  - { name: "Reset", cycles: 3, set: { rst: 1, src_pulse: 0 } }
  - { name: "One pulse comes out three cycles later", cycles: 8, set: { rst: 0, src_pulse: { seq: [1, 0, 0, 0, 0, 0, 0, 0] } } }
  - { name: "Two pulses, two outputs", cycles: 12, set: { src_pulse: { seq: [1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0] } } }
  - { name: "Spaced-out random pulses", cycles: 200, set: { rst: { p: 0.005 }, src_pulse: { seq: [1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0] } } }
mistakes:
  early: "Your pulse arrives early, so the toggle is skipping a synchronizer stage. Two flops between the toggle and anything that uses it."
  late: "A cycle late. dst_pulse should be combinational: the XOR of the last two synchronizer stages."
why: "Sending a single event (an interrupt, a 'start', a 'done') to another domain is an everyday CDC problem, and the toggle synchronizer is the answer interviewers want to hear."
debrief: |
  A one-cycle pulse from a fast domain can fall entirely between two edges of a slow clock, so a plain synchronizer would never see it. Converting it to a toggle turns "something happened for a moment" into "the level is different now", which waits around until the other side notices.

  The catch: if pulses arrive faster than the destination can see each toggle (roughly one per three destination cycles), two flips cancel out and you lose events. When that can happen, you need a handshake or an async FIFO instead.

  Both halves share a clock here to keep the first version simple. With two clocks the structure is the same: the toggle goes in the source domain, the three flops in the destination. "A pulse with a receipt" does it that way.
---

Send an event from one clock domain to another. In the source domain, `src_pulse` is high for exactly one cycle per event. In the destination, `dst_pulse` should be high for exactly one cycle per event.

Build the classic **toggle synchronizer**:

1. Source side: a `toggle` register that flips every time `src_pulse` is 1.
2. Destination side: two flops to synchronize `toggle` (`s1`, `s2`), and a third (`s3`) holding the previous value.
3. `dst_pulse` is 1 whenever `s2` and `s3` differ.

To keep this first version simple, both halves run on `clk`. Pulses arrive at least four cycles apart.
