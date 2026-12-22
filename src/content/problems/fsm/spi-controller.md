---
title: SPI controller
track: fsm
order: 7
difficulty: hard
tags: [interview, fsm, serial, spi]
top: spi_ctrl
clock: clk
skills: ["SPI", "States and transitions"]
summary: Send a byte to a sensor and read one back at the same time, over four wires.
ports:
  - { name: clk, dir: in, about: "Clock, twice the speed of sclk" }
  - { name: rst, dir: in, about: "Synchronous reset" }
  - { name: start, dir: in, about: "Send tx, ignored while cs_n is 0" }
  - { name: tx, dir: in, width: 8, about: "Byte to send" }
  - { name: miso, dir: in, about: "Data from the chip" }
  - { name: cs_n, dir: out, about: "Chip select, active low" }
  - { name: sclk, dir: out, about: "SPI clock, idles low" }
  - { name: mosi, dir: out, about: "Data to the chip, checked while cs_n is 0" }
  - { name: done, dir: out, about: "One-cycle pulse: rx is ready" }
  - { name: rx, dir: out, width: 8, about: "Byte received, checked while done is 1" }
starter: |
  module spi_ctrl (
    input  wire       clk,
    input  wire       rst,
    input  wire       start,
    input  wire [7:0] tx,
    input  wire       miso,
    output reg        cs_n,
    output reg        sclk,
    output wire       mosi,
    output reg        done,
    output reg  [7:0] rx
  );

  endmodule
solution: |
  module spi_ctrl (
    input  wire       clk,
    input  wire       rst,
    input  wire       start,
    input  wire [7:0] tx,
    input  wire       miso,
    output reg        cs_n,
    output reg        sclk,
    output wire       mosi,
    output reg        done,
    output reg  [7:0] rx
  );
    reg [7:0] sh;       // what's left to send, next bit on top
    reg [2:0] bitn;
    assign mosi = sh[7];

    always @(posedge clk)
      if (rst) begin
        cs_n <= 1'b1;
        sclk <= 1'b0;
        done <= 1'b0;
      end else begin
        done <= 1'b0;
        if (cs_n) begin
          if (start) begin
            cs_n <= 1'b0;
            sh   <= tx;
            bitn <= 3'd0;
          end
        end else if (!sclk) begin
          sclk <= 1'b1;               // rising: both sides read
          rx   <= {rx[6:0], miso};
        end else begin
          sclk <= 1'b0;               // falling: both sides move on
          sh   <= {sh[6:0], 1'b0};
          bitn <= bitn + 3'd1;
          if (bitn == 3'd7) begin
            cs_n <= 1'b1;
            done <= 1'b1;
          end
        end
      end
  endmodule
dontcare: { mosi: { when: cs_n, is: 1 }, rx: { when: done, is: 0 } }
hints:
  - "Each bit takes two clocks: one with sclk low, one with sclk high. sclk itself can tell you which half you're in."
  - "Going high is the moment to read miso. Going low is the moment to change mosi. They never happen on the same edge."
  - "mosi can be the top bit of a shift register, so the first bit is there as soon as cs_n falls."
  - "The falling edge of the eighth bit is the end: raise cs_n and pulse done on that same edge."
phases:
  - { name: "Reset: not selected, clock low", cycles: 3, set: { rst: 1, start: 0, tx: 0, miso: 0 } }
  - { name: "Sends A5, most significant bit first", cycles: 22, set: { rst: 0, start: { at: [1] }, tx: 0xA5, miso: 0 } }
  - { name: "Reads a byte while it sends one", cycles: 22, set: { start: { at: [1] }, tx: 0x3C, miso: { seq: [0, 0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0] } } }
  - { name: "tx can change and start is ignored mid-byte", cycles: 22, set: { start: { at: [1, 4, 9, 13] }, tx: random, miso: random } }
  - { name: "start held high: bytes back to back", cycles: 70, set: { start: 1, tx: random, miso: random } }
  - { name: "Random soak", cycles: 800, set: { rst: { p: 0.004 }, start: { p: 0.2 }, tx: random, miso: random } }
mistakes:
  late: "A clock late. On the edge that sees start, cs_n falls and the first bit is already on mosi. The first rising edge of sclk is one clock after that."
  reversed: "Backwards. SPI sends the most significant bit first."
  inverted: "Upside down. cs_n is active low, and sclk rests at 0."
why: "Every board has an SPI device on it. This checks whether you can turn a timing diagram into a state machine, and whether you know why reading and changing data happen on opposite edges."
debrief: |
  Data moves on one edge and is read on the other, so each side has half a clock of `sclk` for the signal to travel and settle, with no shared clock tree between the two chips. This is mode 0: the clock idles low and data is read on the rising edge. Modes 1 to 3 are the other combinations of idle level and edge, and mixing them up is the most common reason a new sensor returns nonsense.

  Notice that there's no "read" command here. SPI always does both. To read, you send bytes you don't care about, and the chip fills in the other wire while the clock runs.

  The limit in practice is `miso`. The chip only changes it after it sees `sclk` fall, and then it has to travel back, all within half a period. When a bus works at 10 MHz and fails at 40, that round trip is usually why, and controllers fix it by reading `miso` half a cycle later. In a real design `miso` also comes from outside your clock domain, so check its timing against `sclk`.
---

Build the controller side of SPI in mode 0. One byte goes out on `mosi` while another comes in on `miso`, both most significant bit first.

When `cs_n` is 1 and an edge sees `start`:

1. On that edge, `cs_n` goes to 0 and `mosi` shows the top bit of `tx`. `sclk` stays 0.
2. On the next edge, `sclk` goes to 1, and you read the value `miso` has at that edge.
3. On the edge after, `sclk` goes to 0 and `mosi` moves to the next bit.
4. Repeat 2 and 3 until eight bits have gone. The eighth time `sclk` goes to 0, `cs_n` goes to 1 and `done` is 1 for one cycle, with the received byte on `rx`.

So `cs_n` is low for 16 clocks. `tx` is read only on the start edge. `start` is ignored while `cs_n` is 0, and accepted in the `done` cycle.

`mosi` is checked while `cs_n` is 0, and `rx` while `done` is 1. On reset, `cs_n` is 1 and `sclk` and `done` are 0, even in the middle of a byte.
