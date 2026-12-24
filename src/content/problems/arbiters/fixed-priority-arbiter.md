---
title: Fixed-priority arbiter
track: arbiters
order: 1
difficulty: easy
tags: [interview, arbiter, one-hot]
top: fp_arb
skills: ["Combinational circuits"]
summary: Four requesters, one shared resource, and a strict pecking order.
ports:
  - { name: req, dir: in, width: 4, about: "Requests. Bit 0 has the highest priority" }
  - { name: gnt, dir: out, width: 4, about: "Grant: one-hot, or zero if nobody asks" }
starter: |
  module fp_arb (
    input  wire [3:0] req,
    output wire [3:0] gnt
  );

  endmodule
solution: |
  module fp_arb (
    input  wire [3:0] req,
    output wire [3:0] gnt
  );
    assign gnt = req & (~req + 4'd1);
  endmodule
hints:
  - "Bit 0 always wins if it's set. Bit 1 wins only if bit 0 isn't set. Keep going."
  - "There's a famous one-liner: req & -req isolates the lowest set bit. In 4-bit unsigned, -req is ~req + 1."
phases:
  - { name: "All 16 request patterns", set: { req: all } }
mistakes:
  reversed: "Your arbiter favours bit 3. Bit 0 is the highest priority here."
why: "Every bus, crossbar and memory controller has an arbiter. The fixed-priority one is the first step, and the two's-complement trick is something interviewers love to see."
debrief: |
  `req & (~req + 1)` works because adding 1 to `~req` ripples a carry up through every trailing 1 of `~req` (which were trailing 0s of `req`) and stops at the first 0 of `~req`, which is the lowest 1 of `req`. Only that bit survives the AND.

  The weakness of fixed priority is starvation: if requester 0 never lets go, requester 3 never gets a turn. The round-robin arbiter fixes that.
---

Four blocks share one resource. Each raises its bit of `req` when it wants it. Grant exactly one of them, using a fixed order: **bit 0 beats bit 1 beats bit 2 beats bit 3.**

`gnt` must be one-hot (exactly one bit set) when any request is set, and zero when nobody is asking. A block can only be granted if it's actually requesting.
