---
title: One wrong corner
topic: "equivalence checking in Verilog"
kind: match
order: 1
difficulty: easy
summary: A faster way to work out a distance, wrong for one pair of numbers in 65,536. Random tests would miss it all day.
given: |
  // How far apart are a and b? The plain way.
  module distance (
    input  wire [7:0] a,
    input  wire [7:0] b,
    output wire [7:0] d
  );
    assign d = (a > b) ? a - b : b - a;
  endmodule
starter: |
  // One subtractor instead of two: if a - b went below zero,
  // flip the bits and add one.
  module distance (
    input  wire [7:0] a,
    input  wire [7:0] b,
    output wire [7:0] d
  );
    wire [7:0] diff = a - b;
    wire       neg  = diff[7] ? (a < b) : (a < b) && (diff != 8'h01);
    assign d = neg ? ~diff + 8'd1 : diff;
  endmodule
solution: |
  // One subtractor instead of two: if a - b went below zero,
  // flip the bits and add one.
  module distance (
    input  wire [7:0] a,
    input  wire [7:0] b,
    output wire [7:0] d
  );
    wire [8:0] diff = {1'b0, a} - {1'b0, b};
    wire       neg  = diff[8];
    assign d = neg ? ~diff[7:0] + 8'd1 : diff[7:0];
  endmodule
uses: { pattern: "^(?![\\s\\S]*b\\s*-\\s*a)", title: "Still only one subtraction" }
hints:
  - "The waves show the one pair of numbers where the two differ. Work out `a - b` for it by hand, in 8 bits."
  - "`neg` tries to guess the sign from the 8-bit result. Do the subtraction in 9 bits, `{1'b0, a} - {1'b0, b}`, and the ninth bit is the borrow. No guessing."
learn: { title: Are these two the same?, href: /learn/verification/are-these-two-the-same/ }
skills: ["Equivalence checking"]
debrief: |
  One pair out of 65,536. A test with a thousand random inputs had about a 98% chance of saying this was fine. The comparison looks at all of them at once and hands you the pair that differs.

  That's why chip teams don't test this kind of change, they prove it. Synthesis tools rewrite your code thousands of times, and after each round a tool like this one checks that the netlist still does what the Verilog said.
---
Two subtractors are a waste when you only need one answer. The design on the right does it with one, and it passed a thousand random tests.

Is it the same circuit? Press Compare. If it isn't, you get the inputs that give it away. Fix the right-hand design, and keep it to one subtraction.
