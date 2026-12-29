---
title: A flip-flop for every state
topic: "one-hot state machine equivalence"
kind: match
order: 3
difficulty: hard
summary: Rewrite a state machine from two bits to four, one per state, and prove that nobody outside can tell.
given: |
  // A door: opens on a button, stays open for a while,
  // and opens again if something is in the way.
  module door (
    input  wire clk,
    input  wire rst,
    input  wire button,
    input  wire blocked,
    input  wire limit,       // the door got to the end of its track
    output wire motor,
    output wire closing
  );
    localparam SHUT = 0, OPENING = 1, OPEN = 2, CLOSING = 3;
    reg [1:0] state;
    always @(posedge clk)
      if (rst) state <= SHUT;
      else case (state)
        SHUT:    if (button)  state <= OPENING;
        OPENING: if (limit)   state <= OPEN;
        OPEN:    if (!button) state <= CLOSING;
        CLOSING: if (blocked) state <= OPENING;
                 else if (limit) state <= SHUT;
      endcase
    assign motor   = (state == OPENING) || (state == CLOSING);
    assign closing = (state == CLOSING);
  endmodule
starter: |
  // s[0] shut, s[1] opening, s[2] open, s[3] closing.
  // Exactly one of them is 1.
  module door (
    input  wire clk,
    input  wire rst,
    input  wire button,
    input  wire blocked,
    input  wire limit,
    output wire motor,
    output wire closing
  );
    reg [3:0] s;
    always @(posedge clk)
      if (rst) s <= 4'b0001;
      else begin
        s[0] <= (s[0] && !button);
        s[1] <= (s[0] && button);
        s[2] <= 0;
        s[3] <= 0;
      end
    assign motor   = s[1] || s[3];
    assign closing = s[3];
  endmodule
solution: |
  // s[0] shut, s[1] opening, s[2] open, s[3] closing.
  // Exactly one of them is 1.
  module door (
    input  wire clk,
    input  wire rst,
    input  wire button,
    input  wire blocked,
    input  wire limit,
    output wire motor,
    output wire closing
  );
    reg [3:0] s;
    always @(posedge clk)
      if (rst) s <= 4'b0001;
      else begin
        s[0] <= (s[0] && !button) || (s[3] && !blocked && limit);
        s[1] <= (s[0] && button)  || (s[1] && !limit) || (s[3] && blocked);
        s[2] <= (s[1] && limit)   || (s[2] && button);
        s[3] <= (s[2] && !button) || (s[3] && !blocked && !limit);
      end
    assign motor   = s[1] || s[3];
    assign closing = s[3];
  endmodule
uses: { pattern: "reg\\s*\\[\\s*3\\s*:\\s*0\\s*\\]", title: "One flip-flop for each of the four states" }
hints:
  - "Each line answers one question: when is the machine in this state on the next clock? Look at every arrow that points at the state, and don't forget staying put."
  - "OPEN: it comes in from OPENING when `limit` is 1, and it stays while `button` is held. So `s[2] <= (s[1] && limit) || (s[2] && button);`"
  - "In CLOSING, `blocked` comes first. That means every other way out of CLOSING also needs `!blocked`."
learn: { title: Are these two the same?, href: /learn/verification/are-these-two-the-same/ }
skills: ["Equivalence checking"]
debrief: |
  The two designs don't share a single register, and they still agree on every clock of every run. The proof had to work out how they line up: state 2 on the left goes with `0100` on the right.

  This style is called **one-hot**. It spends more flip-flops and less logic between them, because "is it in OPEN?" is one wire instead of a comparison. FPGAs have flip-flops to spare, so their tools often recode your state machine like this without asking, and then prove they got it right, the same way you just did.
---
Two bits are enough for four states. Four bits are often faster: with one flip-flop per state, nothing has to be decoded.

The left design is the one in use. Finish the right one so it does the same thing with a flip-flop for each state. When they differ, the waves show the shortest way to tell them apart from outside.
