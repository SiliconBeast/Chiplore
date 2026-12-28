---
title: Switch clocks without a glitch
topic: "a glitch-free clock mux in Verilog"
track: cdc
order: 8
difficulty: hard
tags: [interview, cdc, clocking, two-clocks]
top: clk_switch
skills: ["Clocks and edges", "Synchronizers"]
summary: A plain mux on two clocks can cut a pulse in half. This one lets go of the first before it takes the second.
ports:
  - { name: clk_a, dir: in, about: "First clock" }
  - { name: clk_b, dir: in, about: "Second clock, a different speed" }
  - { name: rst_n, dir: in, about: "Asynchronous reset, active low: both clocks off" }
  - { name: sel, dir: in, about: "0 = clk_a, 1 = clk_b, can change at any time" }
  - { name: clk_out, dir: out, about: "The chosen clock, never with a short pulse" }
starter: |
  module clk_switch (
    input  wire clk_a,
    input  wire clk_b,
    input  wire rst_n,
    input  wire sel,
    output wire clk_out
  );
    reg a1, a_on;    // clk_a's request, then its gate
    reg b1, b_on;    // clk_b's request, then its gate
  endmodule
solution: |
  module clk_switch (
    input  wire clk_a,
    input  wire clk_b,
    input  wire rst_n,
    input  wire sel,
    output wire clk_out
  );
    reg a1, a_on;    // clk_a's request, then its gate
    reg b1, b_on;    // clk_b's request, then its gate

    // Ask for your clock only when it's selected and the other one is off.
    always @(posedge clk_a or negedge rst_n)
      if (!rst_n) a1 <= 1'b0;
      else        a1 <= !sel && !b_on;

    always @(posedge clk_b or negedge rst_n)
      if (!rst_n) b1 <= 1'b0;
      else        b1 <= sel && !a_on;

    // Open and close each gate only while its own clock is low.
    always @(negedge clk_a or negedge rst_n)
      if (!rst_n) a_on <= 1'b0;
      else        a_on <= a1;

    always @(negedge clk_b or negedge rst_n)
      if (!rst_n) b_on <= 1'b0;
      else        b_on <= b1;

    assign clk_out = (clk_a & a_on) | (clk_b & b_on);
  endmodule
hints:
  - "Give each clock an AND gate with its own enable, then OR the two. If an enable only changes while its clock is low, that AND gate can't cut a pulse."
  - "A register that updates on the falling edge of clk_a changes right when clk_a goes low. That's the moment you want for clk_a's enable."
  - "Both enables must never be on together. So each side may ask for its clock only when the other side's enable is off."
  - "sel and the other side's enable come from somewhere else. Take them in on the rising edge first, then pass that on the falling edge to the enable."
phases:
  - { name: "Reset: output held low", cycles: 12, set: { clk_a: { seq: [0, 0, 1, 1] }, clk_b: { seq: [0, 0, 0, 1, 1, 1] }, rst_n: 0, sel: 0 } }
  - { name: "Starts on clk_a", cycles: 36, set: { clk_a: { seq: [0, 0, 1, 1] }, clk_b: { seq: [0, 0, 0, 1, 1, 1] }, rst_n: 1, sel: 0 } }
  - { name: "Switch to clk_b: finish, pause, start", cycles: 48, set: { clk_a: { seq: [0, 0, 1, 1] }, clk_b: { seq: [0, 0, 0, 1, 1, 1] }, sel: 1 } }
  - { name: "And back to clk_a", cycles: 48, set: { clk_a: { seq: [0, 0, 1, 1] }, clk_b: { seq: [0, 0, 0, 1, 1, 1] }, sel: 0 } }
  - { name: "Switch at an awkward moment", cycles: 48, set: { clk_a: { seq: [0, 0, 1, 1] }, clk_b: { seq: [0, 0, 0, 1, 1, 1] }, sel: { seq: [0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] } } }
  - { name: "Change your mind halfway through a switch", cycles: 72, set: { clk_a: { seq: [0, 0, 1, 1] }, clk_b: { seq: [0, 0, 0, 1, 1, 1] }, sel: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0] } } }
mistakes:
  inverted: "Upside down. sel = 0 means clk_a."
  stuck: "clk_out never moves. If neither gate ever opens, check that each side waits for the other one's enable to be off, not on."
why: "Clock switching is everyday work in low-power chips, and the obvious answer, a mux, is wrong in a way you can draw on a whiteboard. They want to see you draw it."
debrief: |
  Take `assign clk_out = sel ? clk_b : clk_a;`. If `sel` changes while `clk_a` is high and `clk_b` is low, the output falls early. That short pulse is a clock edge for some flip-flops and not for others, depending on where they sit on the chip. After that, the state of the design is anybody's guess.

  This circuit never lets go in the middle. The old clock finishes its high half, its gate closes while it's low, the other side sees that, and only then does the new gate open. In between, the output rests at 0 for a short while. A gap is harmless, because a flip-flop doesn't mind waiting. A short pulse isn't.

  Know the weak spot. To let go of `clk_a`, the circuit needs edges on `clk_a`. If that clock has stopped, its gate stays as it is and you can never switch away. When you're switching *because* a clock died, you need a detector and a way to force the old gate off.

  Also, each request register can go metastable, and it has only half a period to settle before the falling edge uses it. For fast or unrelated clocks, add another flip-flop. In a real chip you'd take a ready-made cell from the library for this, and on an FPGA you'd use the clock buffer that has it built in.
---

Choose between two running clocks. `sel` can change at any time, and `clk_out` must never have a pulse shorter than the high time of the clock it came from.

Build two identical halves, one for each clock. For `clk_a`:

- `a1` is a register on the **rising** edge of `clk_a`. It's 1 when `sel` picks this clock and the other gate, `b_on`, is off.
- `a_on` is a register on the **falling** edge of `clk_a`. It copies `a1`.

The half for `clk_b` is the mirror image. Then `clk_out` is `clk_a` while `a_on` is 1, `clk_b` while `b_on` is 1, and 0 when neither is.

`rst_n` clears all four registers right away, without a clock.

In the checks, `clk_a` has a period of 4 steps and `clk_b` a period of 6. Your output is compared on every step, so a pulse that's cut short will show up. A "cycle" in the results is one of these steps.
