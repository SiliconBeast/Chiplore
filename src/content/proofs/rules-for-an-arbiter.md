---
title: Rules for an arbiter
topic: "write SystemVerilog assertions for an arbiter"
kind: rules
order: 4
difficulty: medium
summary: Three requests, one grant. Write the rules that say what a fair referee does, and catch four that cheat.
top: arbiter
given: |
  // Three blocks want the bus. Each clock, one of them gets it.
  // Whoever had it last goes to the back of the queue.
  module arbiter (
    input  wire       clk,
    input  wire       rst,
    input  wire [2:0] req,
    output reg  [2:0] grant     // for the clock right after req
  );
    reg [1:0] last;
    always @(posedge clk)
      if (rst) begin
        grant <= 3'b000;
        last  <= 2;
      end else begin
        grant <= 3'b000;
        case (last)
          0: if      (req[1]) begin grant <= 3'b010; last <= 1; end
             else if (req[2]) begin grant <= 3'b100; last <= 2; end
             else if (req[0]) begin grant <= 3'b001; last <= 0; end
          1: if      (req[2]) begin grant <= 3'b100; last <= 2; end
             else if (req[0]) begin grant <= 3'b001; last <= 0; end
             else if (req[1]) begin grant <= 3'b010; last <= 1; end
          default:
             if      (req[0]) begin grant <= 3'b001; last <= 0; end
             else if (req[1]) begin grant <= 3'b010; last <= 1; end
             else if (req[2]) begin grant <= 3'b100; last <= 2; end
        endcase
      end
  endmodule
starter: |
  initial assume (rst);

  // $past(x) is x one clock ago. Both of these have to be over
  // before a grant means anything: the reset now, and the one before.
  always @(posedge clk) if (!rst && !$past(rst)) begin
    // grant answers $past(req)

  end
solution: |
  initial assume (rst);

  // $past(x) is x one clock ago. Both of these have to be over
  // before a grant means anything: the reset now, and the one before.
  always @(posedge clk) if (!rst && !$past(rst)) begin
    // grant answers $past(req)
    one_at_most: assert ((grant & (grant - 3'd1)) == 0);
    asked_for:   assert ((grant & ~$past(req)) == 0);
    somebody:    assert ($past(req) == 0 || grant != 0);
    turns:       assert (!(grant != 0 && grant == $past(grant)) || $past(req) == grant);
  end
bugs:
  - id: two-at-once
    title: "It granted two at once"
    nudge: "How many bits of `grant` may be 1 at the same time?"
    edit: [{ from: "0: if      (req[1]) begin grant <= 3'b010; last <= 1; end", to: "0: if      (req[1]) begin grant <= {req[2], 2'b10}; last <= 1; end" }]
  - id: uninvited
    title: "It granted somebody who never asked"
    nudge: "Compare `grant` with what was asked for one clock ago."
    edit: [{ from: "else if (req[0]) begin grant <= 3'b001; last <= 0; end\n        1:", to: "else begin grant <= 3'b001; last <= 0; end\n        1:" }]
  - id: nobody
    title: "It left somebody waiting with the bus free"
    nudge: "If there was a request, can `grant` be zero?"
    edit: [{ from: "else if (req[1]) begin grant <= 3'b010; last <= 1; end\n        default:", to: "else if (0) begin grant <= 3'b010; last <= 1; end\n        default:" }]
  - id: greedy
    title: "It let the same one win twice in a row"
    nudge: "Say two blocks keep asking. Is it fine for one of them to get two turns in a row?"
    edit: [{ from: "if      (req[0]) begin grant <= 3'b001; last <= 0; end", to: "if      (req[0]) begin grant <= 3'b001; last <= 2; end" }]
hints:
  - "Start with safety: at most one bit of `grant` is 1. `(grant & (grant - 3'd1)) == 0` says that, or spell out the four values that are allowed."
  - "\"Only who asked\" is `(grant & ~$past(req)) == 0`. \"Somebody, if anybody asked\" is the other direction."
  - "Fair: if the same block wins twice in a row, nobody else can have been asking. `$past(grant)` is who had it before."
learn: { title: What you may assume, href: /learn/verification/what-you-may-assume/ }
skills: ["Properties"]
debrief: |
  Four rules, and together they say nearly everything there is to say about an arbiter: one at most, only who asked, somebody if anybody asked, and turns. You never wrote a single input. The solver tried every pattern of requests there is.

  Notice how little the rules know about the design. None of them mentions `last`. You could throw this arbiter away, write another, and the same four lines would check it. People ship rules like these with a bus protocol, so that anybody who builds a block for it can prove it behaves.
---
A testbench for an arbiter needs stimulus, a model and a scoreboard. Rules need none of that. You say what's always true, and the solver looks for a run where it isn't.

Write rules that are **proven** on this arbiter and **broken** by each of the four hidden copies. Each copy differs by a line or so. Don't assume anything about `req`: it's an input, so it may do whatever it likes.
