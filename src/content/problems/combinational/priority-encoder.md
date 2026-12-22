---
title: Priority encoder
track: combinational
order: 3
difficulty: easy
tags: [interview, encoder]
top: prio_enc
summary: Eight requests, one answer. The highest bit wins.
ports:
  - { name: req, dir: in, width: 8, about: "Request lines. Bit 7 has the highest priority" }
  - { name: idx, dir: out, width: 3, about: "Index of the highest set bit" }
  - { name: valid, dir: out, about: "1 when any request is set" }
starter: |
  module prio_enc (
    input  wire [7:0] req,
    output reg  [2:0] idx,
    output wire       valid
  );
    assign valid = 1'b0;   // fix me

    always @(*) begin
      idx = 3'd0;
      // find the highest set bit of req
    end
  endmodule
solution: |
  module prio_enc (
    input  wire [7:0] req,
    output reg  [2:0] idx,
    output wire       valid
  );
    integer i;
    assign valid = |req;
    always @(*) begin
      idx = 3'd0;
      for (i = 0; i < 8; i = i + 1)
        if (req[i]) idx = i[2:0];
    end
  endmodule
hints:
  - "valid is easy: is any bit of req set? There's a one-character operator for that."
  - "A for loop in an always @(*) block is fine. It doesn't run like software; it unrolls into gates."
  - "If you loop from bit 0 upwards and overwrite idx each time you see a 1, which bit has the last word?"
phases:
  - { name: "All 256 request patterns", set: { req: all } }
mistakes:
  offbyone: "idx is off by one. Bit 0 is index 0, not 1."
  stuck: "idx never changes. Check that the loop (or case) actually assigns idx when it finds a set bit."
why: "Interviewers like it because there are three good answers (casez, a loop, a chain of ifs) and one common bug: letting the lowest bit win instead of the highest."
debrief: |
  The loop works because the *last* assignment in a combinational block wins, so the highest set bit overwrites everything below it. When `req` is 0, `idx` is 0 and `valid` is 0, so the receiver must check `valid` before trusting `idx`.

  An arbiter is a priority encoder with opinions. You'll build one in the arbiters track.
learn: { title: "Multiplexers, decoders and encoders", href: "/learn/digital-logic/multiplexers-and-decoders/" }
---

Eight devices can ask for attention at once by raising a bit of `req`. Bit 7 is the most important, bit 0 the least.

Set `idx` to the position of the **highest** set bit, and `valid` to 1 when at least one request is set. When nothing is requested, `valid` is 0 and `idx` should be 0.

So `req = 8'b0010_0110` gives `idx = 5`, `valid = 1`.
