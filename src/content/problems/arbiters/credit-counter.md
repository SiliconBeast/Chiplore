---
title: Pay with credits
topic: "credit-based flow control in Verilog"
track: arbiters
order: 7
difficulty: easy
tags: [interview, handshake, counter, flow-control]
top: credits
clock: clk
skills: ["Ready and valid", "Counters"]
summary: When ready takes too long to arrive, count the free slots on your own side instead.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: all 8 credits here" }
  - { name: want, dir: in, about: "There's something to send" }
  - { name: refund, dir: in, about: "The far end freed one slot" }
  - { name: send, dir: out, about: "1 = one item leaves in this cycle" }
  - { name: count, dir: out, width: 4, about: "Credits in hand, 0 to 8" }
starter: |
  module credits (
    input  wire       clk,
    input  wire       rst,
    input  wire       want,
    input  wire       refund,
    output wire       send,
    output reg  [3:0] count
  );

  endmodule
solution: |
  module credits (
    input  wire       clk,
    input  wire       rst,
    input  wire       want,
    input  wire       refund,
    output wire       send,
    output reg  [3:0] count
  );
    assign send = want && (count != 4'd0);

    always @(posedge clk)
      if (rst)                                    count <= 4'd8;
      else if (send && !refund)                   count <= count - 4'd1;
      else if (refund && !send && count != 4'd8)  count <= count + 4'd1;
  endmodule
hints:
  - "A credit is permission to use one slot in a buffer at the far end. You start with one for every slot."
  - "Sending costs one, a refund gives one back. What should the count do when both happen on the same edge?"
  - "send depends on the count as it is now. A refund that arrives in this cycle can only be spent in the next one."
phases:
  - { name: "Reset: eight credits", cycles: 2, set: { rst: 1, want: 0, refund: 0 } }
  - { name: "Eight sends, then stop", cycles: 11, set: { rst: 0, want: 1, refund: 0 } }
  - { name: "At zero, a refund is spent one cycle later", cycles: 8, set: { want: 1, refund: { seq: [1, 0, 0, 1, 1, 0, 0, 0] } } }
  - { name: "Send and refund together leave the count alone", cycles: 12, set: { want: { seq: [0, 0, 0, 1, 1, 1] }, refund: 1 } }
  - { name: "Never more than eight", cycles: 12, set: { want: 0, refund: 1 } }
  - { name: "Send and refund together at eight", cycles: 4, set: { want: 1, refund: 1 } }
  - { name: "Random soak", cycles: 500, set: { rst: { p: 0.01 }, want: { p: 0.6 }, refund: { p: 0.5 } } }
mistakes:
  offbyone: "Off by one. If a send and a refund land on the same edge, the count stays where it is."
  early: "A refund is being spent in the cycle it arrives. send should look only at the registered count."
why: "PCIe and most on-chip networks work this way. The design is four lines, so the conversation is really about why you'd want it and how many credits you need."
debrief: |
  Valid/ready assumes that `ready` tells you about right now. Put four pipeline registers on a long wire and it tells you about four cycles ago. Credits avoid the question: you never send something unless a slot is already reserved for it, so the far end never has to say stop.

  How many do you need? Enough to cover the round trip. If it takes 10 cycles from sending an item to getting its credit back, then with 8 credits you send 8 items every 10 cycles and sit idle for 2. With 10 or more, you never stall.

  The weakness is a lost credit. If one refund goes missing, the link runs a bit slower forever, and nothing reports an error. Real links have a way to check or reset the count for that reason.
---

The buffer you're sending to is far away and holds 8 items. Its "ready" would arrive too late to be useful. Instead, keep count of its free slots on your side.

- `send` is 1 when `want` is 1 and `count` isn't 0. It's combinational.
- On an edge with `send` at 1, `count` goes down by one.
- On an edge with `refund` at 1, `count` goes up by one, but never past 8.
- With both on the same edge, `count` stays the same.
- Reset sets `count` to 8.

A refund that arrives while `count` is 0 doesn't allow a send in that same cycle.
