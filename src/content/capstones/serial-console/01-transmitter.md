---
title: The transmitter
topic: "a UART transmitter in Verilog"
capstone: serial-console
stage: 1
top: uart_tx
clock: clk
summary: Send a byte as a start bit, eight data bits and a stop bit, eight clocks per bit.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: idle, line high" }
  - { name: start, dir: in, about: "Send data. Only listened to while busy is 0" }
  - { name: data, dir: in, width: 8, about: "The byte to send, captured with start" }
  - { name: tx, dir: out, about: "The serial line, idles high" }
  - { name: busy, dir: out, about: "1 while a frame is going out" }
starter: |
  module uart_tx #(
    parameter CLKS_PER_BIT = 8
  ) (
    input  wire       clk,
    input  wire       rst,
    input  wire       start,
    input  wire [7:0] data,
    output reg        tx,
    output reg        busy
  );
    // Frame, first bit out first: start (0), data[0] ... data[7], stop (1)

  endmodule
solution: |
  module uart_tx #(
    parameter CLKS_PER_BIT = 8
  ) (
    input  wire       clk,
    input  wire       rst,
    input  wire       start,
    input  wire [7:0] data,
    output reg        tx,
    output reg        busy
  );
    reg [9:0] frame;   // {stop, data, start}: bit 0 goes out first
    reg [3:0] bitn;    // which of the 10 bits is on the line
    reg [7:0] count;   // clocks spent on this bit

    always @(posedge clk) begin
      if (rst) begin
        tx <= 1'b1; busy <= 1'b0;
        frame <= 10'h3ff; bitn <= 4'd0; count <= 8'd0;
      end else if (!busy) begin
        if (start) begin
          frame <= {1'b1, data, 1'b0};
          tx    <= 1'b0;             // the start bit goes out on the next clock
          busy  <= 1'b1;
          bitn  <= 4'd0;
          count <= 8'd0;
        end
      end else if (count == CLKS_PER_BIT - 1) begin
        count <= 8'd0;
        if (bitn == 4'd9) begin      // the stop bit has had its time
          busy <= 1'b0;
          tx   <= 1'b1;
        end else begin
          bitn <= bitn + 4'd1;
          tx   <= frame[bitn + 4'd1];
        end
      end else begin
        count <= count + 8'd1;
      end
    end
  endmodule
hints:
  - "Two counters: one for clocks within a bit (0 to CLKS_PER_BIT - 1), one for which bit you're on (0 to 9)."
  - "Load all ten bits at once into a shift register or a frame word, `{1'b1, data, 1'b0}`, so bit 0 is the start bit."
  - "Make tx a register and set it to 0 in the same clock that accepts start. Then the start bit is on the line exactly one clock later, as the timing table says."
phases:
  - { name: "Reset: line idles high", cycles: 3, set: { rst: 1 } }
  - { name: "Nothing to send, nothing sent", cycles: 20, set: { rst: 0 } }
  - { name: "Sends 'C' (0x43), LSB first", cycles: 100, set: { data: { text: "C" }, start: { strobe: data } } }
  - { name: "start is ignored while busy", cycles: 120, set: { data: { text: "HI", every: 30 }, start: { strobe: data } } }
  - { name: "Back to back when start stays high", cycles: 170, set: { start: 1, data: { text: "OK", every: 81 } } }
  - { name: "Random soak", cycles: 1500, set: { start: { p: 0.05 }, data: random } }
payoff: { kind: serial, line: tx, baud: 8 }
skills: ["UART transmitter"]
debrief: |
  There is no clock wire in a UART. Both ends agree on a rate in advance, 115,200 bits a second is common, and the receiver times every bit from the falling edge of the start bit. The start bit exists only to give it that edge. The stop bit is there so the line is guaranteed to go high again, which means the next start bit always has an edge to fall from.

  Here a bit lasts 8 clocks so the waves stay readable. On an FPGA with a 50 MHz clock and 115,200 baud, CLKS_PER_BIT would be 434. Same code, one parameter.
---

A UART sends bytes down one wire, one bit at a time, with no clock alongside. The line sits high when nothing is happening. A byte goes out as a **frame** of ten bits:

```
 idle  start  d0  d1  d2  d3  d4  d5  d6  d7  stop  idle
 ‾‾‾‾‾‾|____|‾‾‾‾|___|... eight data bits, LSB first ...|‾‾‾‾‾‾‾‾‾‾
```

Every bit holds the line for `CLKS_PER_BIT` clocks, which is 8 here.

Exact timing, because the checks look at every cycle:

- On a clock edge where `busy` is 0 and `start` is 1, capture `data`.
- From the next cycle, `tx` is 0 (the start bit) for 8 cycles, then `data[0]` for 8 cycles, and so on up to `data[7]`, then 1 (the stop bit) for 8 cycles. That's 80 cycles in all.
- `busy` is 1 for exactly those 80 cycles. On the cycle after the stop bit, `busy` is 0 again and a new `start` is accepted.
- While `busy` is 1, `start` and `data` are ignored.
- Reset leaves the line idle: `tx = 1`, `busy = 0`.

`tx` must be a register. A serial line driven straight from logic can glitch, and a glitch on an idle line looks like a start bit to whatever is listening.

When you pass, a decoder reads your `tx` line back into characters, the way the other end of the cable would.
