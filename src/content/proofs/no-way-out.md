---
title: No way out
topic: "find a deadlock in a state machine"
kind: fsm
order: 1
difficulty: easy
summary: The coffee machine works all morning and then freezes. Its code, drawn as a state machine, shows where.
top: coffee
states: [IDLE, HEAT, BREW, DONE, REFILL]
arrows: [[HEAT, REFILL], [REFILL, HEAT]]
starter: |
  module coffee (
    input  wire clk,
    input  wire rst,
    input  wire start,
    input  wire hot,
    input  wire water,       // there's water in the tank
    input  wire cup_taken,
    output wire heater,
    output wire pump
  );
    localparam IDLE = 0, HEAT = 1, BREW = 2, DONE = 3, REFILL = 4;
    reg [2:0] state;
    reg [1:0] t;
    always @(posedge clk)
      if (rst) begin
        state <= IDLE;
        t     <= 0;
      end else case (state)
        IDLE:   if (start) state <= HEAT;
        HEAT:   if (!water)   state <= REFILL;
                else if (hot) state <= BREW;
        BREW:   begin
                  t <= t + 1;
                  if (t == 3) state <= DONE;
                end
        DONE:   if (cup_taken) state <= IDLE;
        REFILL: if (!water) state <= REFILL;
        default: state <= IDLE;
      endcase
    assign heater = (state == HEAT);
    assign pump   = (state == BREW);
  endmodule
solution: |
  module coffee (
    input  wire clk,
    input  wire rst,
    input  wire start,
    input  wire hot,
    input  wire water,       // there's water in the tank
    input  wire cup_taken,
    output wire heater,
    output wire pump
  );
    localparam IDLE = 0, HEAT = 1, BREW = 2, DONE = 3, REFILL = 4;
    reg [2:0] state;
    reg [1:0] t;
    always @(posedge clk)
      if (rst) begin
        state <= IDLE;
        t     <= 0;
      end else case (state)
        IDLE:   if (start) state <= HEAT;
        HEAT:   if (!water)   state <= REFILL;
                else if (hot) state <= BREW;
        BREW:   begin
                  t <= t + 1;
                  if (t == 3) state <= DONE;
                end
        DONE:   if (cup_taken) state <= IDLE;
        REFILL: if (water) state <= HEAT;
        default: state <= IDLE;
      endcase
    assign heater = (state == HEAT);
    assign pump   = (state == BREW);
  endmodule
hints:
  - "Look for the state with no arrow leaving it."
  - "REFILL says what to do while there's no water. It never says what to do once there is. Going back to HEAT makes sense, because that's where it came from."
learn: { title: The state machine in your code, href: /learn/verification/the-state-machine-in-your-code/ }
skills: ["State machine extraction"]
debrief: |
  Reading the code, REFILL looks harmless. It even has an `if`. In the drawing, it's the one state with nothing coming out of it.

  A state you can't leave is called a **deadlock**, and it's a favourite of test benches to miss: the test has to run the machine dry, fill it up again, and then notice that nothing happens. The tool didn't run anything. It read the arrows out of the logic.
---
It makes coffee, it stops when the tank is empty, and after that it never makes coffee again. Turning it off and on helps.

Press Draw it to pull the state machine out of the code. Walk it with the switches if you like. Then fix the design so that it goes back to heating once there's water.
