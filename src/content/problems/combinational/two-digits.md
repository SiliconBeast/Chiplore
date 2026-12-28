---
title: Two digits, one decoder
topic: "a seven-segment display in Verilog"
track: combinational
order: 2.5
difficulty: easy
tags: [hierarchy, decoder]
top: show_byte
skills: ["Modules and ports"]
summary: The decoder for one digit is written. Use it twice.
ports:
  - { name: value, dir: in, width: 8, about: "The byte to show" }
  - { name: hi, dir: out, width: 7, about: "Segments of the left digit" }
  - { name: lo, dir: out, width: 7, about: "Segments of the right digit" }
starter: |
  // One digit. This part is done.
  module hex7 (
    input  wire [3:0] digit,
    input  wire       blank,  // 1 turns every segment off
    output reg  [6:0] seg
  );
    always @(*)
      if (blank) seg = 7'h00;
      else case (digit)
        4'h0: seg = 7'h3F;  4'h1: seg = 7'h06;  4'h2: seg = 7'h5B;  4'h3: seg = 7'h4F;
        4'h4: seg = 7'h66;  4'h5: seg = 7'h6D;  4'h6: seg = 7'h7D;  4'h7: seg = 7'h07;
        4'h8: seg = 7'h7F;  4'h9: seg = 7'h6F;  4'hA: seg = 7'h77;  4'hB: seg = 7'h7C;
        4'hC: seg = 7'h39;  4'hD: seg = 7'h5E;  4'hE: seg = 7'h79;  4'hF: seg = 7'h71;
      endcase
  endmodule

  module show_byte (
    input  wire [7:0] value,
    output wire [6:0] hi,
    output wire [6:0] lo
  );
    // two copies of hex7 go here

  endmodule
solution: |
  // One digit. This part is done.
  module hex7 (
    input  wire [3:0] digit,
    input  wire       blank,  // 1 turns every segment off
    output reg  [6:0] seg
  );
    always @(*)
      if (blank) seg = 7'h00;
      else case (digit)
        4'h0: seg = 7'h3F;  4'h1: seg = 7'h06;  4'h2: seg = 7'h5B;  4'h3: seg = 7'h4F;
        4'h4: seg = 7'h66;  4'h5: seg = 7'h6D;  4'h6: seg = 7'h7D;  4'h7: seg = 7'h07;
        4'h8: seg = 7'h7F;  4'h9: seg = 7'h6F;  4'hA: seg = 7'h77;  4'hB: seg = 7'h7C;
        4'hC: seg = 7'h39;  4'hD: seg = 7'h5E;  4'hE: seg = 7'h79;  4'hF: seg = 7'h71;
      endcase
  endmodule

  module show_byte (
    input  wire [7:0] value,
    output wire [6:0] hi,
    output wire [6:0] lo
  );
    hex7 left (
      .digit (value[7:4]),
      .blank (value[7:4] == 4'd0),
      .seg   (hi)
    );
    hex7 right (
      .digit (value[3:0]),
      .blank (1'b0),
      .seg   (lo)
    );
  endmodule
hints:
  - "A copy of a module is written `hex7 left (...);`. The first word is which module, the second is a name you make up for this copy. Inside the brackets, `.digit(...)` says what to plug into its digit port."
  - "The left digit is the top four bits, `value[7:4]`. The right one is `value[3:0]`."
  - "A port can take a whole expression. The left copy is blank when `value[7:4] == 4'd0`. The right copy is never blank, so give it `1'b0`."
phases:
  - { name: "Both digits, for bytes with two of them", set: { value: { seq: ["8'h10", "8'h42", "8'h7F", "8'hA5", "8'hC3", "8'hE8", "8'h9B", "8'hD6", "8'hFF"] } }, cycles: 9 }
  - { name: "No zero in front of a small number", set: { value: { seq: [5, 1, 9, 12, 15, 0] } }, cycles: 6 }
  - { name: "Every byte there is", set: { value: all } }
mistakes:
  swapped: "The two digits have changed places. The left one shows the top four bits."
  x: "Something isn't connected. If a port is left out of the list, nothing drives it and its value is unknown."
why: "Real chips are mostly modules inside modules. Wiring up somebody else's block from its port list is a good part of the job."
debrief: |
  You wrote no logic for the segments at all. There are two real copies of the decoder on the chip now, both working at the same time. A software function called twice runs one after the other. Hardware used twice is there twice.

  Name every port when you connect one. Verilog also lets you list the wires in order, like `hex7 left (value[7:4], 1'b0, hi);`, and it works right up to the day someone adds a port in the middle.
learn: { title: "Modules, wires and regs", href: "/learn/digital-logic/modules-wires-regs/" }
---

A display has two digits of seven segments each. `hex7` already knows how to light one of them. Write `show_byte`, which shows a whole byte in hex by using `hex7` twice.

- `hi` is the left digit, from the top four bits. `lo` is the right digit, from the bottom four.
- Leave out a zero in front. `8'h05` shows as a 5 with the left digit dark, and that's what the `blank` port is for.
- The right digit is always lit, so `8'h00` shows one 0.

Leave `hex7` as it is.
