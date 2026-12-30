---
title: The receiver
topic: "a UART receiver in Verilog"
capstone: serial-console
stage: 2
top: uart_rx
clock: clk
summary: Find the start bit, sample every bit in its middle, and still get the byte right when the sender's clock is off.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: waiting for a start bit" }
  - { name: rx, dir: in, about: "The serial line from the other end. Not synchronized to clk" }
  - { name: valid, dir: out, about: "One-clock pulse when a byte has arrived" }
  - { name: data, dir: out, width: 8, about: "The byte, read when valid is 1" }
  - { name: frame_err, dir: out, about: "With valid: 1 if the stop bit was 0" }
starter: |
  module uart_rx #(
    parameter CLKS_PER_BIT = 8
  ) (
    input  wire       clk,
    input  wire       rst,
    input  wire       rx,
    output reg        valid,
    output reg  [7:0] data,
    output reg        frame_err
  );
    // rx comes from another chip with its own clock. Synchronize it before you use it.

  endmodule
solution: |
  module uart_rx #(
    parameter CLKS_PER_BIT = 8
  ) (
    input  wire       clk,
    input  wire       rst,
    input  wire       rx,
    output reg        valid,
    output reg  [7:0] data,
    output reg        frame_err
  );
    localparam IDLE = 2'd0, START = 2'd1, BITS = 2'd2, STOP = 2'd3;

    reg       s1, s2;     // two-flop synchronizer: only s2 is safe to use
    reg [1:0] state;
    reg [7:0] count;
    reg [2:0] n;
    reg [7:0] shift;

    always @(posedge clk) begin
      s1    <= rst ? 1'b1 : rx;
      s2    <= rst ? 1'b1 : s1;
      valid <= 1'b0;
      if (rst) begin
        state <= IDLE; count <= 8'd0; n <= 3'd0;
        shift <= 8'd0; data <= 8'd0; frame_err <= 1'b0;
      end else begin
        case (state)
          IDLE:
            if (!s2) begin state <= START; count <= 8'd0; end
          START:                                   // wait half a bit, then look again
            if (count == CLKS_PER_BIT / 2 - 1) begin
              count <= 8'd0;
              state <= s2 ? IDLE : BITS;           // back high already: it was a glitch
              n     <= 3'd0;
            end else count <= count + 8'd1;
          BITS:                                    // now a whole bit apart: always mid-bit
            if (count == CLKS_PER_BIT - 1) begin
              count <= 8'd0;
              shift <= {s2, shift[7:1]};           // LSB arrives first
              n     <= n + 3'd1;
              if (n == 3'd7) state <= STOP;
            end else count <= count + 8'd1;
          STOP:
            if (count == CLKS_PER_BIT - 1) begin
              count     <= 8'd0;
              valid     <= 1'b1;
              data      <= shift;
              frame_err <= !s2;
              state     <= IDLE;
            end else count <= count + 8'd1;
        endcase
      end
    end
  endmodule
hints:
  - "First two flip-flops in a row on rx (s1 <= rx; s2 <= s1) and use only s2. Then a state machine: IDLE, START, BITS, STOP."
  - "From the falling edge, wait CLKS_PER_BIT / 2 clocks. You're now in the middle of the start bit. If the line is high again, it was a glitch: go back to IDLE."
  - "From the middle of the start bit, every bit's middle is exactly CLKS_PER_BIT clocks further on. Count 8 of them into a shift register, LSB first, then one more for the stop bit."
phases:
  - { name: "Reset, idle line", cycles: 4, set: { rst: 1, rx: 1 } }
  - { name: "One byte: 'A'", cycles: 130, set: { rst: 0, rx: { uart: "A", baud: 8 } } }
  - { name: "A few bytes with gaps between them", cycles: 460, set: { rx: { uart: "Chip", baud: 8, gap: 3 } } }
  - { name: "Bytes back to back, no gap", cycles: 380, set: { rx: { uart: "lore", baud: 8, gap: 0 } } }
  - { name: "A short glitch is not a start bit", cycles: 120, set: { rx: { seq: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0] } } }
  - { name: "Sender's clock 3% fast", cycles: 420, set: { rx: { uart: "Fast", baud: 7.75 } } }
  - { name: "Sender's clock 3% slow", cycles: 440, set: { rx: { uart: "Slow", baud: 8.25 } } }
  - { name: "A broken stop bit is flagged", cycles: 130, set: { rx: { uart: "X", baud: 8, stop: 0, gap: 4 } } }
  - { name: "Random bytes", cycles: 1250, set: { rx: { uart: { random: 12 }, baud: 8, gap: 1 } } }
observe:
  events: [{ on: valid, fields: [data, frame_err] }]
payoff: { kind: serial, line: rx, baud: 8, show: events }
skills: ["UART transmitter", "UART", "Synchronizers"]
debrief: |
  Sampling in the middle is the whole trick. Two clocks that are both "115,200 baud" never quite agree: one crystal is 20 ppm fast, the other's divider rounds down. Every bit the receiver is a little early or late, and the error adds up across the frame. Start in the middle of the start bit and you have half a bit of margin to spend by the stop bit, roughly 5% of clock mismatch. Sample on the edge and you have none.

  Real receivers usually count at 16 times the bit rate and take a majority vote of three samples around the middle, which also rejects a noise spike in the middle of a bit. Same idea, more samples.

  The two flip-flops on rx are the clock-crossing lesson in miniature. rx changes whenever the other chip likes, so the first flip-flop can go metastable. The second one gives it a whole clock to make up its mind.
---

The other end of the cable. `rx` comes from a different chip with a different clock, so you can't know when its edges land. All you get is the line, and the promise that a bit lasts about `CLKS_PER_BIT` (8) of your clocks.

**About** matters. The sender's clock is never exactly yours. The checks include a sender running 3% fast and one 3% slow, and you have to read them both correctly. The way to do that is to sample each bit in its **middle**, as far from both edges as you can get:

1. **Synchronize first.** Pass `rx` through two flip-flops and only ever look at the second one.
2. **Wait for a falling edge.** The line idles high, so the first 0 is the start of a start bit.
3. **Go to the middle of the start bit**, half a bit later. If the line is back to 1, that was a glitch, not a start bit. Ignore it and go back to waiting.
4. **Sample 8 data bits**, one bit-time apart, each in its middle. The first one is `data[0]`.
5. **Sample the stop bit** the same way. It should be 1.
6. **Pulse `valid` for one clock** with the byte on `data`. `frame_err` is 1 with that pulse if the stop bit was 0, and the byte still comes out.

Then wait for the next falling edge.

These checks don't look at every cycle. A receiver that flags a byte a few clocks after ours is just as right, so the checks compare **what** came out: the list of `valid` pulses in each check, with their `data` and `frame_err`, in order.
