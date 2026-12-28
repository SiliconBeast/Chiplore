---
title: One module, three speeds
topic: "parameters in Verilog"
track: sequential
order: 5.3
difficulty: easy
tags: [interview, counter, hierarchy]
top: three_ticks
clock: clk
skills: ["Parameters"]
summary: A tick every fourth clock is nice. Make the number something you can choose.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset" }
  - { name: by3, dir: out, about: "1 for one clock in every 3" }
  - { name: by5, dir: out, about: "1 for one clock in every 5" }
  - { name: by12, dir: out, about: "1 for one clock in every 12" }
starter: |
  // Ticks once every 4 clocks, and only ever 4.
  module tick_every (
    input  wire clk,
    input  wire rst,
    output wire tick
  );
    reg [1:0] n;
    always @(posedge clk)
      if (rst || n == 3) n <= 0;
      else               n <= n + 1;
    assign tick = (n == 3);
  endmodule

  module three_ticks (
    input  wire clk,
    input  wire rst,
    output wire by3,
    output wire by5,
    output wire by12
  );
    tick_every a (.clk(clk), .rst(rst), .tick(by3));
    tick_every b (.clk(clk), .rst(rst), .tick(by5));
    tick_every c (.clk(clk), .rst(rst), .tick(by12));
  endmodule
solution: |
  // Ticks once every N clocks.
  module tick_every #(
    parameter N = 4
  ) (
    input  wire clk,
    input  wire rst,
    output wire tick
  );
    reg [$clog2(N)-1:0] n;
    always @(posedge clk)
      if (rst || n == N - 1) n <= 0;
      else                   n <= n + 1;
    assign tick = (n == N - 1);
  endmodule

  module three_ticks (
    input  wire clk,
    input  wire rst,
    output wire by3,
    output wire by5,
    output wire by12
  );
    tick_every #(.N(3))  a (.clk(clk), .rst(rst), .tick(by3));
    tick_every #(.N(5))  b (.clk(clk), .rst(rst), .tick(by5));
    tick_every #(.N(12)) c (.clk(clk), .rst(rst), .tick(by12));
  endmodule
hints:
  - "Start with `tick_every`. Add `#(parameter N = 4)` between its name and its port list, then look for every place that says 3 and really means the last count, N - 1."
  - "There's one more 4 hiding in there. `reg [1:0] n` only counts to 3, so it never gets to 11."
  - "`$clog2(N)` is how many bits it takes to count from 0 to N - 1. Then choose the number for each copy: `tick_every #(.N(5)) b (...)`."
phases:
  - { name: "Reset", cycles: 2, set: { rst: 1 } }
  - { name: "The first ticks land on clocks 3, 5 and 12", cycles: 12, set: { rst: 0 } }
  - { name: "Each one keeps its own beat", cycles: 120, set: { rst: 0 } }
  - { name: "Reset starts all three again", cycles: 60, set: { rst: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1] } } }
mistakes:
  stuck: "One of them never ticks. Can its counter get as far as N - 1, with the bits it has?"
why: "Nobody keeps an 8-bit FIFO and a 32-bit FIFO as two files. Reusable blocks have parameters, and the width of the counter inside is what people forget."
debrief: |
  A parameter is settled while the design is being built, not while it runs. You end up with three different circuits from one page of Verilog: a 2-bit counter, a 3-bit one and a 4-bit one.

  `[1:0]` was the trap. Change only the 3s, and the copy with N = 12 has a counter that goes round 0, 1, 2, 3 and never ticks at all. When one number depends on another, let the tool work it out, and it can't go stale.
learn: { title: "Modules, wires and regs", href: "/learn/digital-logic/modules-wires-regs/" }
---

`tick_every` gives a one-clock pulse every 4 clocks. The number is baked in. Turn it into a **parameter**, then have `three_ticks` use it three times: every 3 clocks, every 5 and every 12.

A parameter is a constant you can set from outside. It goes before the ports, and each copy can choose its own value. Here's a register of any width:

```verilog
module reg_n #(
  parameter WIDTH = 8
) (
  input  wire             clk,
  input  wire [WIDTH-1:0] d,
  output reg  [WIDTH-1:0] q
);
  always @(posedge clk) q <= d;
endmodule

reg_n               small (.clk(clk), .d(x), .q(y));  // 8 bits
reg_n #(.WIDTH(32)) big   (.clk(clk), .d(p), .q(r));  // 32 bits
```

After reset, the first tick of each comes on its own Nth clock, and then every N after that.
