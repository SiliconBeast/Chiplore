---
title: Rotate by any amount
topic: "a barrel shifter in Verilog"
track: combinational
order: 8
difficulty: easy
tags: [interview, mux, shifter]
top: rotate
summary: Bits that fall off one end come back at the other, any distance, in one go.
ports:
  - { name: d, dir: in, width: 8, about: "The byte to rotate" }
  - { name: amt, dir: in, width: 3, about: "How far, 0 to 7" }
  - { name: right, dir: in, about: "0 = rotate left, 1 = rotate right" }
  - { name: q, dir: out, width: 8, about: "The rotated byte" }
starter: |
  module rotate (
    input  wire [7:0] d,
    input  wire [2:0] amt,
    input  wire       right,
    output wire [7:0] q
  );

  endmodule
solution: |
  module rotate (
    input  wire [7:0] d,
    input  wire [2:0] amt,
    input  wire       right,
    output wire [7:0] q
  );
    // Right by n is the same as left by 8 - n. In 3 bits, 8 - n is just -n.
    wire [2:0] n = right ? -amt : amt;

    // One row of 2:1 muxes per bit of n: move by 4, then by 2, then by 1.
    wire [7:0] s4 = n[2] ? {d[3:0],  d[7:4]}  : d;
    wire [7:0] s2 = n[1] ? {s4[5:0], s4[7:6]} : s4;
    assign     q  = n[0] ? {s2[6:0], s2[7]}   : s2;
  endmodule
hints:
  - "Any distance from 0 to 7 is a sum of 4, 2 and 1. Those are the three bits of `amt`."
  - "Build three stages. Each one either passes its input through or rotates it by a fixed distance, and a fixed rotation is only wiring."
  - "You don't need a second set of stages for the other direction. Going right by 3 lands in the same place as going left by 5."
phases:
  - { name: "Rotate left, every byte and every distance", set: { d: all, amt: all, right: 0 } }
  - { name: "Rotate right, every byte and every distance", set: { d: all, amt: all, right: 1 } }
mistakes:
  reversed: "Mirrored. Check the order inside your concatenations: the first item is the top bits."
why: "It shows whether you think in hardware. A software answer loops amt times. A hardware answer is three rows of muxes, and the follow-up is how many rows a 64-bit one needs."
debrief: |
  Three stages of eight 2:1 muxes, so 24 muxes, and the depth grows with the log of the width. A 64-bit rotator needs six stages. That's called a barrel shifter, and nearly every CPU has one.

  The usual follow-up is a plain shift, where zeros come in instead of the lost bits. You can rotate first and then mask off the bits that wrapped, which lets one rotator serve shift left, shift right and rotate.

  `(d << amt) | (d >> (8 - amt))` also works here. It asks the tool for two shifters and a subtractor, and then you hope it notices they can be shared.
---

Rotate the byte `d` by `amt` places. Nothing is lost: a bit pushed off one end comes back in at the other.

- With `right` at 0, rotate left. `8'b1000_0011` left by 1 is `8'b0000_0111`.
- With `right` at 1, rotate right. `8'b1000_0011` right by 1 is `8'b1100_0001`.
- With `amt` at 0, `q` is `d`.

No clock. Try to do it without a `*`, a `%` or a loop.
