---
title: The state nobody visits
topic: "unreachable states in Verilog"
kind: fsm
order: 2
difficulty: medium
summary: The washing machine has a spin cycle. It's in the code, it's in the drawing, and it has never once happened.
top: washer
states: [IDLE, FILL, WASH, DRAIN, SPIN]
arrows: [[DRAIN, SPIN], [SPIN, IDLE], [DRAIN, FILL]]
starter: |
  // Fill, wash, drain. Do that twice, then spin.
  module washer (
    input  wire clk,
    input  wire rst,
    input  wire start,
    input  wire full,
    input  wire empty,
    output wire valve,
    output wire motor,
    output wire fast
  );
    localparam IDLE = 0, FILL = 1, WASH = 2, DRAIN = 3, SPIN = 4;
    reg [2:0] state;
    reg [2:0] t;
    reg       round;
    always @(posedge clk)
      if (rst) begin
        state <= IDLE;
        t     <= 0;
        round <= 0;
      end else case (state)
        IDLE:  if (start) begin state <= FILL; round <= 0; end
        FILL:  if (full)  begin state <= WASH; t <= 0; end
        WASH:  begin
                 t <= t + 1;
                 if (t == 7) state <= DRAIN;
               end
        DRAIN: if (empty) begin
                 round <= round + 1;
                 if (round == 2) begin state <= SPIN; t <= 0; end
                 else            state <= FILL;
               end
        SPIN:  begin
                 t <= t + 1;
                 if (t == 7) state <= IDLE;
               end
        default: state <= IDLE;
      endcase
    assign valve = (state == FILL);
    assign motor = (state == WASH) || (state == SPIN);
    assign fast  = (state == SPIN);
  endmodule
solution: |
  // Fill, wash, drain. Do that twice, then spin.
  module washer (
    input  wire clk,
    input  wire rst,
    input  wire start,
    input  wire full,
    input  wire empty,
    output wire valve,
    output wire motor,
    output wire fast
  );
    localparam IDLE = 0, FILL = 1, WASH = 2, DRAIN = 3, SPIN = 4;
    reg [2:0] state;
    reg [2:0] t;
    reg       round;
    always @(posedge clk)
      if (rst) begin
        state <= IDLE;
        t     <= 0;
        round <= 0;
      end else case (state)
        IDLE:  if (start) begin state <= FILL; round <= 0; end
        FILL:  if (full)  begin state <= WASH; t <= 0; end
        WASH:  begin
                 t <= t + 1;
                 if (t == 7) state <= DRAIN;
               end
        DRAIN: if (empty) begin
                 round <= round + 1;
                 if (round == 1) begin state <= SPIN; t <= 0; end
                 else            state <= FILL;
               end
        SPIN:  begin
                 t <= t + 1;
                 if (t == 7) state <= IDLE;
               end
        default: state <= IDLE;
      endcase
    assign valve = (state == FILL);
    assign motor = (state == WASH) || (state == SPIN);
    assign fast  = (state == SPIN);
  endmodule
hints:
  - "There's no arrow into SPIN, or only one that's never taken. What would have to be true for it to be taken?"
  - "`round` is one bit wide. What's the biggest number it can hold?"
learn: { title: The state machine in your code, href: /learn/verification/the-state-machine-in-your-code/ }
skills: ["State machine extraction"]
debrief: |
  `round` is one bit, so it can be 0 or 1 and never 2. Yosys saw that `round == 2` is always false and dropped the arrow altogether. No warning, no error: the spin cycle just wasn't in the hardware.

  The count was off by one as well. It starts at 0, so on the second drain it's 1.

  Unreachable states are worth a look even when nothing is broken. Either the code is wrong, like here, or it's dead weight that somebody will have to understand one day.
---
Customers say the clothes come out soaking. The spin cycle is right there in the code, with its own timer and its own motor speed.

Draw the machine and see which state never lights up. Then make it wash twice and spin.
