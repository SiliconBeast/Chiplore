---
title: Skip the boring ones
topic: "a logic analyzer match counter"
capstone: logic-analyzer
stage: 3
top: la_top
clock: clk
summary: "Ignore the first few matches and capture around the one you actually care about."
ports:
  - { name: clk, dir: in, about: "Sample clock" }
  - { name: rst, dir: in, about: "Synchronous reset" }
  - { name: arm, dir: in, about: "One-cycle pulse: start looking" }
  - { name: probe, dir: in, width: 4, about: "The four wires being recorded" }
  - { name: mask, dir: in, width: 4, about: "1 = this wire matters" }
  - { name: value, dir: in, width: 4, about: "What the wires that matter should be" }
  - { name: skip, dir: in, width: 4, about: "How many matches to let go by first" }
  - { name: rd_addr, dir: in, width: 4, about: "Which stored sample to read, 0 = oldest" }
  - { name: rdata, dir: out, width: 4, about: "That sample, once done; 0 before" }
  - { name: done, dir: out, about: "1 once the capture has stopped" }
starter: |
  module la_top (
    input  wire       clk,
    input  wire       rst,
    input  wire       arm,
    input  wire [3:0] probe,
    input  wire [3:0] mask,
    input  wire [3:0] value,
    input  wire [3:0] skip,
    input  wire [3:0] rd_addr,
    output wire [3:0] rdata,
    output wire       done
  );
    // Already loaded from your earlier stages: la_trigger, la_capture.
    // This captures around the first match. skip isn't used yet.
    la_capture cap (.clk(clk), .rst(rst), .arm(arm), .probe(probe), .mask(mask),
                    .value(value), .rd_addr(rd_addr), .rdata(rdata), .done(done));
  endmodule
solution: |
  module la_top (
    input  wire       clk,
    input  wire       rst,
    input  wire       arm,
    input  wire [3:0] probe,
    input  wire [3:0] mask,
    input  wire [3:0] value,
    input  wire [3:0] skip,
    input  wire [3:0] rd_addr,
    output wire [3:0] rdata,
    output wire       done
  );
    reg  [3:0] left;       // matches still to let go by
    reg        skipping;
    wire       hit, seen;

    // Every match but the last one we skip arms the counter again.
    wire again = skipping && hit && (left != 4'd1);

    // One trigger that only counts. It disarms itself after every match, so
    // we arm it again each time. No match can slip through while we do: the
    // wires matched last cycle, so a new match can't start on this one.
    la_trigger counter (.clk(clk), .rst(rst), .arm((arm && skip != 4'd0) || again),
                        .probe(probe), .mask(mask), .value(value),
                        .trig(hit), .triggered(seen));

    always @(posedge clk) begin
      if (rst) begin
        skipping <= 1'b0;
        left     <= 4'd0;
      end else if (arm) begin
        skipping <= (skip != 4'd0);
        left     <= skip;
      end else if (skipping && hit) begin
        left <= left - 4'd1;
        if (left == 4'd1) skipping <= 1'b0;
      end
    end

    // The capture sees every match too. Arming it again on each one we skip
    // calls it off just in time, and because it never stops recording, the
    // 8 samples before the match we do want are really the 8 before it.
    la_capture cap (.clk(clk), .rst(rst), .arm(arm || (skipping && hit)),
                    .probe(probe), .mask(mask), .value(value),
                    .rd_addr(rd_addr), .rdata(rdata), .done(done));
  endmodule
hints:
  - "You have a part that spots one match and a part that captures around one match. Use a second la_trigger just to count, and let la_capture run underneath."
  - "la_trigger disarms itself each time it fires. Arm it again on the cycle its trig comes out, until you've skipped enough."
  - "la_capture will go for the first match too. Arming it again on the cycle the counter's trig comes out cancels that capture before it finishes."
  - "Don't leave la_capture alone until the last moment. After a finished capture it has stopped recording, so the 8 samples before your match would be old ones. Arm it on arm, always."
phases:
  - { name: "Reset", cycles: 3, set: { rst: 1, arm: 0, probe: 0, mask: 1, value: 1, skip: 0, rd_addr: 0 } }
  - { name: "Fill the buffer", cycles: 20, set: { rst: 0, probe: { seq: [2, 4, 6, 8, 10, 12, 14] } } }
  - { name: "skip 0: the first match, like last stage", cycles: 34, set: { arm: { at: [0] }, probe: { seq: [2, 4, 6, 5, 7, 8, 10, 12, 14] }, rd_addr: count } }
  - { name: "skip 2: capture around the third match", cycles: 60, set: { arm: { at: [0] }, skip: 2, probe: { seq: [0, 2, 3, 5, 4, 6, 8, 9, 10, 12] } } }
  - { name: "Matches two cycles apart: none of them missed", cycles: 40, set: { arm: { at: [0] }, skip: 5, probe: { seq: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] } } }
  - { name: "Arming halfway through starts the count again", cycles: 80, set: { arm: { at: [0, 9] }, skip: 3, probe: { seq: [0, 1, 2, 4, 5, 6, 8] } } }
  - { name: "Random soak", cycles: 3000, set: { arm: { p: 0.02 }, probe: random, rd_addr: random, mask: { pick: [1, 2, 4, 8, 3, 12] }, value: 15, skip: { pick: [0, 1, 2, 3, 7] } } }
payoff: { kind: analyzer, show: skip }
skills: ["Clocks and edges", "Counters"]
debrief: |
  This is how you catch the bug that only shows up on the 200th packet. A plain trigger stops at the first packet, every time, and the buffer is far too small to record all 200. Counting costs a few flip-flops, and it lets a tiny memory look at any moment you can describe. Bench analyzers take the same idea further with a list of steps: wait for this, then count that, then trigger on something else.

  You also reused a part for a job it wasn't written for. `la_trigger` was built to stop a recording; here a second copy of it just counts. That works because its behaviour was pinned down exactly: it fires once, on the first cycle of a match, and then waits to be armed.
---

Your analyzer catches the first match after you arm it. Often that's the wrong one: the first pulse is fine, and the fifth is the one with the glitch. So add one more setting, `skip`: how many matches to let go by before the one you capture.

Both your parts are compiled in, `la_trigger` and `la_capture`. The ports are the same as last stage, plus `skip`.

- After `arm`, count matches the way `la_trigger` does: a match is the first cycle where the probes fit the pattern and didn't the cycle before.
- Let the first `skip` of them go by. Capture around the next one, with the matching sample at `rd_addr` 8, exactly like last stage.
- `skip` 0 captures the first match, so nothing changes from last stage. `skip` is read on the cycle `arm` is 1.
- Matches can be as close as two cycles apart (match, no match, match). Don't miss any.
- The 8 samples before the match are the 8 that really came before it, even if some of them were skipped matches or an old capture was sitting in the buffer when you armed.
- `done` is 0 from the cycle after `arm` until the new capture has stopped, even if an old capture was finished before. `rdata` is 0 whenever `done` is 0.
- Arming again at any point starts over, count included. `rst` stops everything.

You don't need a new kind of trigger or a new memory. The whole stage is a counter and some wiring that decides who gets armed when.
