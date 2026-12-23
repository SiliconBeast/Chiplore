---
title: It works with my laptop
kind: fix
order: 10
difficulty: hard
tags: [uart, fsm]
top: uart_rx
clock: clk
summary: The same serial receiver reads one sender perfectly and garbles another.
report: "Perfect with my laptop. With the customer's box we get garbage. Their clock is 3% fast, but the datasheet says a serial link should live with that. Last month we changed the board clock, and the receiver went from 14 clocks per bit to 8."
ports:
  - { name: clk, dir: in, about: "Clock, 8 per bit" }
  - { name: rst, dir: in, about: "Synchronous reset" }
  - { name: rx, dir: in, about: "Serial line, idle high" }
  - { name: valid, dir: out, about: "High for one clock when a byte is done" }
  - { name: data, dir: out, width: 8, about: "The byte" }
design: |
  module uart_rx (
    input  wire       clk,
    input  wire       rst,
    input  wire       rx,
    output reg        valid,
    output reg  [7:0] data
  );
    localparam BIT  = 8;     // clocks per bit
    localparam HALF = 3;     // clocks to wait after the start edge

    localparam IDLE = 2'd0, START = 2'd1, DATA = 2'd2, STOP = 2'd3;
    reg [1:0] state;
    reg [3:0] tick;
    reg [2:0] nbit;

    wire sample = (state == DATA) && (tick == BIT - 1);

    always @(posedge clk) begin
      valid <= 1'b0;
      if (rst) begin
        state <= IDLE;
        tick  <= 4'd0;
        nbit  <= 3'd0;
      end else begin
        tick <= tick + 4'd1;
        case (state)
          IDLE: begin
            tick <= 4'd0;
            nbit <= 3'd0;
            if (!rx) state <= START;
          end
          START: if (tick == HALF) begin
            tick  <= 4'd0;
            state <= rx ? IDLE : DATA;       // still low? then it's real
          end
          DATA: if (sample) begin
            tick <= 4'd0;
            data <= {rx, data[7:1]};
            nbit <= nbit + 3'd1;
            if (nbit == 3'd7) state <= STOP;
          end
          STOP: if (tick == BIT - 1) begin
            valid <= rx;
            state <= IDLE;
          end
        endcase
      end
    end
  endmodule
bug:
  - { from: "HALF = 3;", to: "HALF = 6;" }
span: 100
watch: [clk, rx, state, tick, nbit, sample, valid, data]
radix: { state: dec, tick: dec, nbit: dec }
hints:
  - "`sample` marks the moment the receiver reads the line. On each pulse, ask how far you are from the next edge of `rx`."
  - "Look at the bytes that came out right, too. Is it sampling in the middle of the bit there?"
  - "6 was the right number of clocks for a 14-clock bit. What does it have to be for 8?"
phases:
  - { name: "Reset", cycles: 4, set: { rst: 1, rx: 1 } }
  - { name: "A sender that's exactly on time", cycles: 110, set: { rst: 0, rx: { uart: [0x35], baud: 8, lead: 6, gap: 2 } } }
  - { name: "A sender 3% fast", cycles: 210, set: { rx: { uart: [0x35, 0xA6], baud: 7.75, lead: 6, gap: 2 } } }
  - { name: "A sender 3% slow", cycles: 210, set: { rx: { uart: [0x35, 0xA6], baud: 8.25, lead: 6, gap: 2 } } }
  - { name: "Random bytes, 3% fast", cycles: 700, set: { rx: { uart: { random: 8 }, baud: 7.75, lead: 6, gap: 1 } } }
observe:
  events: [{ on: valid, fields: [data] }]
skills: ["Reading a failure", "UART transmitter"]
debrief: |
  The receiver waits half a bit after the start edge so every later sample lands mid-bit. Nobody updated that half when the clock changed. The samples landed on the last clock of each bit, so there was nothing to spare: a sender 3% fast is a quarter of a clock early on every bit, and by the third data bit the receiver is reading the next one.

  With a sender that was exactly on time it still read the right values, by one clock. So the first wrong value was there in the very first good byte. Passing isn't the same as having margin. Write the constant as `BIT / 2 - 1` and there's only one number to change.
learn: { title: "UART transmitter, in the problem bank", href: "/practice/fsm/uart-tx/" }
---

A serial receiver: start bit, 8 data bits with the low bit first, stop bit. Eight clocks per bit.

- `valid` is high for one clock per byte, with the byte on `data`.
- Senders are up to 3% fast or slow. Every byte still has to come out right.
- The bytes are checked, not the exact clock they arrive on.
