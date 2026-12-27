---
title: Serial transmitter
topic: "a UART transmitter in Verilog"
track: fsm
order: 5
difficulty: hard
tags: [interview, fsm, serial, uart]
top: uart_tx
clock: clk
skills: ["UART transmitter", "States and transitions"]
summary: Turn a byte into a start bit, eight data bits and a stop bit.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: idle" }
  - { name: start, dir: in, about: "Begin sending data (ignored while busy)" }
  - { name: data, dir: in, width: 8, about: "Byte to send, captured when start is accepted" }
  - { name: tx, dir: out, about: "Serial line. Idles high" }
  - { name: busy, dir: out, about: "1 while a frame is going out" }
starter: |
  module uart_tx (
    input  wire       clk,
    input  wire       rst,
    input  wire       start,
    input  wire [7:0] data,
    output reg        tx,
    output wire       busy
  );
    // One bit per clock to keep things short.
    // Frame: start bit (0), data[0] ... data[7], stop bit (1)

  endmodule
solution: |
  module uart_tx (
    input  wire       clk,
    input  wire       rst,
    input  wire       start,
    input  wire [7:0] data,
    output reg        tx,
    output wire       busy
  );
    reg [8:0] sh;
    reg [3:0] n;
    assign busy = (n != 4'd0);
    always @(posedge clk) begin
      if (rst) begin
        tx <= 1'b1;
        n  <= 4'd0;
        sh <= 9'h1ff;
      end else if (!busy) begin
        tx <= 1'b1;
        if (start) begin
          tx <= 1'b0;
          sh <= {1'b1, data};
          n  <= 4'd10;
        end
      end else begin
        tx <= sh[0];
        sh <= {1'b1, sh[8:1]};
        n  <= n - 4'd1;
      end
    end
  endmodule
hints:
  - "Keep a counter of bits left to send. busy is simply 'counter is not zero'."
  - "Load a shift register with {stop bit, data} when the frame starts, and send its bit 0 each cycle."
  - "tx is registered, so the start bit appears on the line in the cycle after start is accepted."
phases:
  - { name: "Idles high after reset", cycles: 3, set: { rst: 1, start: 0, data: 0 } }
  - { name: "Sends 0x55", cycles: 14, set: { rst: 0, start: { seq: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, data: 0x55 } }
  - { name: "Ignores start while busy", cycles: 14, set: { start: { seq: [1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0] }, data: { seq: [0xC3, 0xC3, 0xC3, 0xFF, 0xFF, 0x00, 0, 0, 0, 0, 0, 0, 0, 0] } } }
  - { name: "Back-to-back frames", cycles: 40, set: { start: 1, data: random } }
  - { name: "Random soak", cycles: 300, set: { rst: { p: 0.005 }, start: { p: 0.2 }, data: random } }
mistakes:
  reversed: "The data bits go out in reverse. UART sends the least significant bit first."
  early: "tx changes a cycle early. Register it, so the line only changes on a clock edge."
  inverted: "The line is upside down. It idles at 1, the start bit is 0 and the stop bit is 1."
why: "A UART fits on a whiteboard and still has everything: a state machine, a shift register, a counter, and a protocol with an exact bit order."
debrief: |
  Real UARTs hold each bit for many clock cycles (a baud-rate tick, which is the clock-enable trick from "Tick every fifth cycle"). Swap "every cycle" for "every tick" and this becomes a real transmitter you could wire to a USB-serial adapter.

  Notice that the line idles high. That's so a broken wire (which reads as 0) looks like a never-ending start bit instead of silence.
---

Send bytes over a single wire, one bit per clock cycle. The line `tx` idles at 1. A frame is ten bits:

1. a start bit, 0
2. the eight data bits, **least significant first**
3. a stop bit, 1

When `start` is 1 and the transmitter is idle, capture `data` and begin. `tx` is a register, so the start bit shows up in the cycle after `start`. `busy` is 1 from that cycle until the stop bit has been on the line for one cycle. While busy, `start` is ignored.
