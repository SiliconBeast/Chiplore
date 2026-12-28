---
title: A pulse with a receipt
topic: "a pulse synchronizer with acknowledge"
track: cdc
order: 5
difficulty: medium
tags: [interview, cdc, handshake, two-clocks]
top: pulse_ack
clock: aclk
skills: ["Synchronizers", "Metastability"]
summary: Two real clocks. The sender finds out when its pulse has landed, so none can be lost.
ports:
  - { name: aclk, dir: in, about: "The sender's clock" }
  - { name: arst, dir: in, about: "Synchronous reset for the aclk side" }
  - { name: send, dir: in, about: "Send one event, ignored while busy" }
  - { name: busy, dir: out, about: "1 = the last one hasn't been confirmed yet" }
  - { name: bclk, dir: in, about: "The receiver's clock, unrelated to aclk" }
  - { name: brst, dir: in, about: "Synchronous reset for the bclk side" }
  - { name: pulse, dir: out, about: "High for one bclk period per event" }
starter: |
  module pulse_ack (
    input  wire aclk,
    input  wire arst,
    input  wire send,
    output wire busy,
    input  wire bclk,
    input  wire brst,
    output wire pulse
  );
    // On aclk:
    reg flip;            // changes once per event
    reg back1, back2;    // the receiver's copy, coming home

    // On bclk:
    reg b1, b2, b3;      // two to synchronize, one to remember
  endmodule
solution: |
  module pulse_ack (
    input  wire aclk,
    input  wire arst,
    input  wire send,
    output wire busy,
    input  wire bclk,
    input  wire brst,
    output wire pulse
  );
    // On aclk:
    reg flip;            // changes once per event
    reg back1, back2;    // the receiver's copy, coming home

    // On bclk:
    reg b1, b2, b3;      // two to synchronize, one to remember

    assign busy = flip ^ back2;

    always @(posedge aclk)
      if (arst) begin
        flip  <= 1'b0;
        back1 <= 1'b0;
        back2 <= 1'b0;
      end else begin
        if (send && !busy) flip <= ~flip;
        back1 <= b2;
        back2 <= back1;
      end

    always @(posedge bclk)
      if (brst) begin
        b1 <= 1'b0;
        b2 <= 1'b0;
        b3 <= 1'b0;
      end else begin
        b1 <= flip;
        b2 <= b1;
        b3 <= b2;
      end

    assign pulse = b2 ^ b3;
  endmodule
hints:
  - "Start with the toggle synchronizer: a register that flips per event on `aclk`, two flip-flops plus one more on `bclk`, and an XOR."
  - "The receiver's synchronized copy, `b2`, is proof that the event arrived. Send it back through two flip-flops on `aclk`."
  - "The sender is busy while its own flip-flop and the copy that came back disagree."
  - "Every register belongs to exactly one clock. Write one always block for aclk and one for bclk."
phases:
  - { name: "Reset both sides", cycles: 6, set: { bclk: { clock: 27 }, arst: 1, brst: 1, send: 0 } }
  - { name: "One event into a slower clock", cycles: 24, set: { bclk: { clock: 27 }, arst: 0, brst: 0, send: { at: [1] } } }
  - { name: "send is ignored while busy", cycles: 40, set: { bclk: { clock: 27 }, send: { at: [1, 2, 3, 5] } } }
  - { name: "Always sending into a slower clock", cycles: 200, set: { bclk: { clock: 27 }, send: 1 } }
  - { name: "Into a faster clock", cycles: 120, set: { bclk: { clock: 3.7 }, send: { p: 0.4 } } }
  - { name: "Clocks almost the same", cycles: 600, set: { bclk: { clock: 10.3 }, send: { p: 0.3 } } }
mistakes:
  early: "Early. One of the two crossings has a single flip-flop where it needs two."
  late: "Late. busy and pulse are plain XORs on registers you already have, so they don't need a register of their own."
  stuck: "One output never moves. If busy stays at 1, the receiver's copy isn't making it back to the sender."
why: "The toggle synchronizer is the first answer. This is the second one, after they ask what happens when pulses come too fast."
debrief: |
  Without the receipt, two events close together flip the toggle twice between two edges of a slow `bclk`, and the receiver sees no change at all. Both events are gone. With it, the sender can't flip again until the last flip is known to have arrived. You trade speed for certainty.

  And it's slow. Each event waits for two edges of `bclk` to get across and two of `aclk` for the receipt to come back. If you need an event on every cycle, count them on the sending side and pass the count across in Gray code, or use an async FIFO.

  The simulator now runs two real clocks that drift past each other, but it still can't show metastability. A design with one flip-flop per crossing fails here only because it's early. On a real chip it would pass every simulation and fail once a day.

  Resets deserve a sentence too. If only one side is reset while the toggle is 1, the two sides disagree, and the receiver sees an event nobody sent. Reset both together.
---

This time there are two real clocks, `aclk` and `bclk`, with nothing in common. An event on the `aclk` side has to become exactly one pulse on the `bclk` side, and the sender has to know when it's safe to send the next one.

**On `aclk`:**

- When an edge sees `send` at 1 and `busy` at 0, flip a register. Call it `flip`.
- Bring the receiver's `b2` back through two flip-flops, `back1` and `back2`.
- `busy` is 1 while `flip` and `back2` differ.

**On `bclk`:**

- Take `flip` through two flip-flops, `b1` and `b2`, and keep one older copy in `b3`.
- `pulse` is 1 while `b2` and `b3` differ.

`busy` and `pulse` are combinational from those registers. Each side has its own synchronous reset. The checks run three different ratios between the clocks, and compare your outputs once per `aclk` cycle, just before its edge.
