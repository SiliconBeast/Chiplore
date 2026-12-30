---
title: A chip you can type to
topic: "a UART console in Verilog"
capstone: serial-console
stage: 4
top: serial_console
clock: clk
summary: Receiver, parser, four registers, a reply queue and the transmitter, wired into one chip that answers back.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: registers cleared, line idle" }
  - { name: rx, dir: in, about: "Serial line from your keyboard" }
  - { name: tx, dir: out, about: "Serial line back to your screen" }
  - { name: leds, dir: out, width: 8, about: "Register 0, driving eight LEDs" }
starter: |
  module serial_console (
    input  wire       clk,
    input  wire       rst,
    input  wire       rx,
    output wire       tx,
    output wire [7:0] leds
  );
    // Already loaded from your earlier stages: uart_tx, uart_rx, cmd_parser.
    wire       rx_valid, rx_err;
    wire [7:0] rx_data;
    uart_rx #(.CLKS_PER_BIT(8)) receiver (
      .clk(clk), .rst(rst), .rx(rx),
      .valid(rx_valid), .data(rx_data), .frame_err(rx_err)
    );

    // 1. The parser, fed with bytes that arrived without a framing error.
    // 2. Four registers. Register 0 drives the LEDs.
    // 3. Replies: R gives two hex digits and a newline, a bad character gives "?" and a newline.
    // 4. A queue in front of the transmitter, because replies come faster than they can be sent.

  endmodule
solution: |
  module serial_console (
    input  wire       clk,
    input  wire       rst,
    input  wire       rx,
    output wire       tx,
    output wire [7:0] leds
  );
    // Already loaded from your earlier stages: uart_tx, uart_rx, cmd_parser.
    wire       rx_valid, rx_err;
    wire [7:0] rx_data;
    uart_rx #(.CLKS_PER_BIT(8)) receiver (
      .clk(clk), .rst(rst), .rx(rx),
      .valid(rx_valid), .data(rx_data), .frame_err(rx_err)
    );

    wire       wr_en, rd_en, bad;
    wire [1:0] wr_addr, rd_addr;
    wire [7:0] wr_data;
    cmd_parser parser (
      .clk(clk), .rst(rst), .in_valid(rx_valid && !rx_err), .in_byte(rx_data),
      .wr_en(wr_en), .wr_addr(wr_addr), .wr_data(wr_data),
      .rd_en(rd_en), .rd_addr(rd_addr), .bad(bad)
    );

    // Four registers.
    reg [7:0] r0, r1, r2, r3;
    always @(posedge clk) begin
      if (rst) begin
        r0 <= 8'd0; r1 <= 8'd0; r2 <= 8'd0; r3 <= 8'd0;
      end else if (wr_en) begin
        case (wr_addr)
          2'd0: r0 <= wr_data;
          2'd1: r1 <= wr_data;
          2'd2: r2 <= wr_data;
          2'd3: r3 <= wr_data;
        endcase
      end
    end
    assign leds = r0;
    wire [7:0] picked = rd_addr == 2'd0 ? r0 : rd_addr == 2'd1 ? r1 : rd_addr == 2'd2 ? r2 : r3;

    function [7:0] hexchar(input [3:0] n);
      hexchar = (n < 4'd10) ? 8'h30 + n : 8'h37 + n;   // "0".."9", then "A".."F"
    endfunction

    // The queue's bookkeeping, declared up front because the reply logic needs full.
    reg [7:0] q [0:15];
    reg [3:0] wp, rp;
    reg [4:0] used;
    wire      busy;
    wire      full = (used == 5'd16);
    wire      pop  = (used != 5'd0) && !busy;

    // The reply, up to three bytes, fed into the queue one per clock.
    reg [23:0] reply;
    reg [1:0]  left;
    wire       push = (left != 2'd0) && !full;
    always @(posedge clk) begin
      if (rst) begin
        reply <= 24'd0; left <= 2'd0;
      end else if (rd_en) begin
        reply <= {hexchar(picked[7:4]), hexchar(picked[3:0]), 8'h0a};
        left  <= 2'd3;
      end else if (bad) begin
        reply <= {8'h3f, 8'h0a, 8'h00};                     // "?\n"
        left  <= 2'd2;
      end else if (push) begin
        reply <= {reply[15:0], 8'h00};
        left  <= left - 2'd1;
      end
    end

    // A 16-byte queue, then the transmitter.
    always @(posedge clk) begin
      if (rst) begin
        wp <= 4'd0; rp <= 4'd0; used <= 5'd0;
      end else begin
        if (push) begin q[wp] <= reply[23:16]; wp <= wp + 4'd1; end
        if (pop) rp <= rp + 4'd1;
        used <= used + (push ? 5'd1 : 5'd0) - (pop ? 5'd1 : 5'd0);
      end
    end

    uart_tx #(.CLKS_PER_BIT(8)) sender (
      .clk(clk), .rst(rst), .start(pop), .data(q[rp]), .tx(tx), .busy(busy)
    );
  endmodule
hints:
  - "Wire the parser to the receiver with `.in_valid(rx_valid && !rx_err)`. The registers are a plain case on wr_addr inside `if (wr_en)`."
  - "A hex digit back to ASCII: values 0 to 9 add 8'h30, values 10 to 15 add 8'h37 (so 10 becomes 8'h41, 'A')."
  - "Keep the reply in a shift register with a count of bytes left. Each clock that the queue isn't full, push the top byte and shift. Pop the queue into uart_tx whenever its busy is 0."
phases:
  - { name: "Reset: LEDs off, line quiet", cycles: 4, set: { rst: 1, rx: 1 } }
  - { name: "W05A lights the LEDs", cycles: 450, set: { rst: 0, rx: { uart: "W05A", baud: 8 } } }
  - { name: "R0 answers 5A and a newline", cycles: 520, set: { rx: { uart: "R0", baud: 8 } } }
  - { name: "The other registers keep their own values", cycles: 1800, set: { rx: { uart: "W1C3 W27f R1 R2", baud: 8 } } }
  - { name: "Nonsense gets a question mark", cycles: 360, set: { rx: { uart: "Q", baud: 8 } } }
  - { name: "Three reads in a row queue their replies", cycles: 1300, set: { rx: { uart: "R0R1R2", baud: 8, gap: 0 } } }
  - { name: "A byte with a broken stop bit is dropped", cycles: 560, set: { rx: { uart: "W", baud: 8, stop: 0, gap: 6 } } }
  - { name: "And the chip still listens afterwards", cycles: 900, set: { rx: { uart: "W0FFR0", baud: 8 } } }
observe:
  serial: [{ line: tx, baud: 8 }]
  final: [leds]
payoff: { kind: serial, line: tx, baud: 8, show: terminal }
skills: ["UART transmitter", "UART", "States and transitions"]
debrief: |
  You have a chip with a command line. The protocol you just built, single-letter commands with hex arguments, is how a lot of real hardware gets debugged: bring-up boards, bootloaders and test chips almost always have a UART console on two spare pins, because it needs nothing but a cable and a terminal to talk to.

  The queue was the quiet hero. A read command takes 160 clocks to arrive and its reply takes 240 to send. Without somewhere to wait, the second reply of "R0R1R2" would land on top of the first. Any time a fast producer meets a slow consumer, you need a FIFO between them and a rule for what happens when it fills up.
---

All the parts are loaded, exactly as you wrote them: `uart_tx`, `uart_rx` and `cmd_parser`. Now make them a chip.

```
rx ─► uart_rx ─► cmd_parser ─┬─► registers r0..r3 ─► leds = r0
                             └─► reply ─► queue ─► uart_tx ─► tx
```

- **Receiving.** Feed the parser every byte that `uart_rx` delivers **without** a framing error. A byte with `frame_err` is dropped as if it never came.
- **Registers.** Four 8-bit registers, all 0 after reset. A `wr_en` pulse writes `wr_data` into register `wr_addr`. `leds` always shows register 0.
- **Replies.** A read sends back the register's value as two uppercase hex digits and a newline: reading `8'h5A` sends `"5A\n"`. A `bad` pulse sends `"?\n"`. Writes send nothing.
- **Queue.** A reply can be ready long before the transmitter is free, and several commands can arrive before the first reply is out. Put at least 8 bytes of queue between the replies and `uart_tx`.
- Both UARTs use `CLKS_PER_BIT = 8`.

The checks read your `tx` line the way a terminal would, byte by byte, and compare the bytes sent during each check. They also check `leds` at the end of each one. When you pass, you get the terminal: type at your chip and watch it answer.
