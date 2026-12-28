---
title: Traffic light
topic: "a timed FSM in Verilog"
track: fsm
order: 2
difficulty: medium
tags: [fsm, timer]
top: traffic
clock: clk
skills: ["Traffic light FSM", "States and transitions"]
summary: Green, yellow, red, with timers, and a button for pedestrians.
ports:
  - { name: clk, dir: in, about: "Clock (think one tick per second)" }
  - { name: rst, dir: in, about: "Synchronous reset: start at red" }
  - { name: walk_btn, dir: in, about: "Pedestrian button" }
  - { name: light, dir: out, width: 2, about: "0 red, 1 green, 2 yellow" }
starter: |
  module traffic (
    input  wire       clk,
    input  wire       rst,
    input  wire       walk_btn,
    output reg  [1:0] light
  );
    localparam RED = 2'd0, GREEN = 2'd1, YELLOW = 2'd2;
    reg [3:0] t;   // cycles spent in the current colour

  endmodule
solution: |
  module traffic (
    input  wire       clk,
    input  wire       rst,
    input  wire       walk_btn,
    output reg  [1:0] light
  );
    localparam RED = 2'd0, GREEN = 2'd1, YELLOW = 2'd2;
    reg [3:0] t;
    always @(posedge clk) begin
      if (rst) begin
        light <= RED;
        t     <= 4'd0;
      end else begin
        t <= t + 4'd1;
        case (light)
          RED:    if (t == 4'd3) begin light <= GREEN; t <= 4'd0; end
          GREEN:  if (t == 4'd7 || (walk_btn && t >= 4'd2)) begin light <= YELLOW; t <= 4'd0; end
          YELLOW: if (t == 4'd1) begin light <= RED; t <= 4'd0; end
          default: begin light <= RED; t <= 4'd0; end
        endcase
      end
    end
  endmodule
hints:
  - "Keep one counter t that resets to 0 every time the colour changes."
  - "Red lasts 4 cycles: t goes 0, 1, 2, 3 and the change happens on the edge after t == 3."
  - "In green, leave when t == 7, or when the button is pressed and t is already at least 2."
phases:
  - { name: "Starts at red", cycles: 2, set: { rst: 1, walk_btn: 0 } }
  - { name: "A full cycle with nobody waiting", cycles: 30, set: { rst: 0, walk_btn: 0 } }
  - { name: "Button cuts green short", cycles: 30, set: { walk_btn: { seq: [0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0] } } }
  - { name: "Button held down", cycles: 30, set: { walk_btn: 1 } }
  - { name: "Random soak", cycles: 200, set: { rst: { p: 0.01 }, walk_btn: { p: 0.15 } } }
mistakes:
  late: "Every change is a cycle late. Count the cycles: red should show for 4, green up to 8, yellow 2."
why: "A light is the friendliest example of a state machine with a timer. Real controllers are the same thing with more states and longer counts."
debrief: |
  Here the state register *is* the output, so `light` doubles as the state. That's a neat trick when the outputs are a simple encoding of the state.

  Notice the minimum green time. Without `t >= 2`, a person mashing the button could keep the cars on yellow forever. Every real controller has rules like that, and they're exactly the kind of thing worth writing down as assertions.
---

Cycle through the colours with these timings, counting clock cycles:

| Colour | `light` | Lasts |
| --- | --- | --- |
| Red | 0 | 4 cycles |
| Green | 1 | 8 cycles, unless the button cuts it short |
| Yellow | 2 | 2 cycles |

Then back to red. After reset the light is red and its 4 cycles start counting.

If `walk_btn` is 1 while the light is green and green has already been on for at least 3 cycles (t ≥ 2), go to yellow on the next edge.
