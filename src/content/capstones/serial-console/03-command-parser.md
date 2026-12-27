---
title: Reading commands
topic: "a UART command parser in Verilog"
capstone: serial-console
stage: 3
top: cmd_parser
clock: clk
summary: Turn a stream of typed characters into register writes and reads, and complain about everything else.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: waiting for a command" }
  - { name: in_valid, dir: in, about: "A character has arrived" }
  - { name: in_byte, dir: in, width: 8, about: "The character, in ASCII" }
  - { name: wr_en, dir: out, about: "Pulse: write wr_data to register wr_addr" }
  - { name: wr_addr, dir: out, width: 2, about: "Register to write" }
  - { name: wr_data, dir: out, width: 8, about: "Value to write" }
  - { name: rd_en, dir: out, about: "Pulse: read register rd_addr" }
  - { name: rd_addr, dir: out, width: 2, about: "Register to read" }
  - { name: bad, dir: out, about: "Pulse: that character made no sense here" }
starter: |
  module cmd_parser (
    input  wire       clk,
    input  wire       rst,
    input  wire       in_valid,
    input  wire [7:0] in_byte,
    output reg        wr_en,
    output reg  [1:0] wr_addr,
    output reg  [7:0] wr_data,
    output reg        rd_en,
    output reg  [1:0] rd_addr,
    output reg        bad
  );
    // "W" addr hi lo   writes a register, e.g. W2A5
    // "R" addr         reads one,         e.g. R2
    // Verilog reads "A" as the 8-bit ASCII code 8'h41, so in_byte == "W" just works.

  endmodule
solution: |
  module cmd_parser (
    input  wire       clk,
    input  wire       rst,
    input  wire       in_valid,
    input  wire [7:0] in_byte,
    output reg        wr_en,
    output reg  [1:0] wr_addr,
    output reg  [7:0] wr_data,
    output reg        rd_en,
    output reg  [1:0] rd_addr,
    output reg        bad
  );
    localparam IDLE = 3'd0, W_ADDR = 3'd1, W_HI = 3'd2, W_LO = 3'd3, R_ADDR = 3'd4;

    // A hex digit's value, with bit 4 set if the character isn't one.
    function [4:0] hex(input [7:0] c);
      if (c >= "0" && c <= "9")      hex = {1'b0, c[3:0]};
      else if (c >= "A" && c <= "F") hex = {1'b0, c[3:0] + 4'd9};
      else if (c >= "a" && c <= "f") hex = {1'b0, c[3:0] + 4'd9};
      else                           hex = 5'h10;
    endfunction

    wire [4:0] digit = hex(in_byte);
    wire       addr  = (in_byte >= "0") && (in_byte <= "3");
    wire       blank = (in_byte == " ") || (in_byte == 8'h0d) || (in_byte == 8'h0a);

    reg [2:0] state;
    reg [3:0] hi;

    always @(posedge clk) begin
      wr_en <= 1'b0; rd_en <= 1'b0; bad <= 1'b0;
      if (rst) begin
        state <= IDLE; hi <= 4'd0;
        wr_addr <= 2'd0; wr_data <= 8'd0; rd_addr <= 2'd0;
      end else if (in_valid) begin
        case (state)
          IDLE:
            if (in_byte == "W" || in_byte == "w") state <= W_ADDR;
            else if (in_byte == "R" || in_byte == "r") state <= R_ADDR;
            else if (!blank) bad <= 1'b1;
          W_ADDR:
            if (addr) begin wr_addr <= in_byte[1:0]; state <= W_HI; end
            else begin bad <= 1'b1; state <= IDLE; end
          W_HI:
            if (!digit[4]) begin hi <= digit[3:0]; state <= W_LO; end
            else begin bad <= 1'b1; state <= IDLE; end
          W_LO:
            if (!digit[4]) begin wr_data <= {hi, digit[3:0]}; wr_en <= 1'b1; state <= IDLE; end
            else begin bad <= 1'b1; state <= IDLE; end
          R_ADDR:
            if (addr) begin rd_addr <= in_byte[1:0]; rd_en <= 1'b1; state <= IDLE; end
            else begin bad <= 1'b1; state <= IDLE; end
          default: state <= IDLE;
        endcase
      end
    end
  endmodule
hints:
  - "One state per character you're waiting for: IDLE, then the address, then the high digit, then the low digit. Reads only need IDLE and the address."
  - "ASCII is kind to you. '0' to '9' are 8'h30 to 8'h39, so the value is the low nibble. 'A' to 'F' are 8'h41 to 8'h46 and 'a' to 'f' are 8'h61 to 8'h66, so in both cases the low nibble plus 9 gives 10 to 15."
  - "Keep the high digit in a 4-bit register until the low one arrives, then pulse wr_en with {hi, lo}. Every wrong character pulses bad and goes straight back to IDLE."
phases:
  - { name: "Reset", cycles: 3, set: { rst: 1 } }
  - { name: "A write: W2A5", cycles: 16, set: { rst: 0, in_byte: { text: "W2A5", every: 3 }, in_valid: { strobe: in_byte } } }
  - { name: "A read: R2", cycles: 10, set: { in_byte: { text: "R2", every: 3 }, in_valid: { strobe: in_byte } } }
  - { name: "Lowercase works too", cycles: 30, set: { in_byte: { text: "w1beR3r0", every: 3 }, in_valid: { strobe: in_byte } } }
  - { name: "Spaces and newlines between commands", cycles: 50, set: { in_byte: { text: "W0FF\r\n R0\n W3 00", every: 3 }, in_valid: { strobe: in_byte } } }
  - { name: "Wrong characters pulse bad", cycles: 40, set: { in_byte: { text: "X?W5R9WZ", every: 3 }, in_valid: { strobe: in_byte } } }
  - { name: "A bad digit drops the whole command", cycles: 30, set: { in_byte: { text: "W1G0R1", every: 3 }, in_valid: { strobe: in_byte } } }
  - { name: "Characters back to back", cycles: 30, set: { in_byte: { text: "W2C3R2r1W0aa", every: 1 }, in_valid: { strobe: in_byte } } }
  - { name: "A long session", cycles: 280, set: { in_byte: { text: "W3C4 R3 W00A R0 x R1 W2ff R2 W1 R1 w3Fe\nr3 W27Q R2 ", every: 5 }, in_valid: { strobe: in_byte } } }
observe:
  events:
    - { on: wr_en, fields: [wr_addr, wr_data] }
    - { on: rd_en, fields: [rd_addr] }
    - { on: bad }
payoff: { kind: serial, show: commands }
skills: ["States and transitions"]
debrief: |
  This is a lexer, the first stage of every compiler, built out of flip-flops. Each state is "what I'm expecting next", and every character either moves you forward or sends you back to the start with a complaint. The rule that wrong input resets everything is what makes it safe to type at: one typo costs you one command, not the rest of the session.

  Notice that "W1G0R1" gives you a bad pulse for the G and then another for the 0, because after an error you're back in IDLE and a lone 0 isn't a command. Recovering cleanly after garbage is half the work in any protocol, from this to TCP.
---

Your chip will have four 8-bit registers, numbered 0 to 3. You'll control them by typing. This block reads the characters as they arrive from the receiver and works out what you meant.

Two commands:

| you type | means | output |
|---|---|---|
| `W` *a* *h* *l* | write the hex byte *hl* to register *a* | one-clock pulse on `wr_en` with `wr_addr` = *a*, `wr_data` = *hl* |
| `R` *a* | read register *a* | one-clock pulse on `rd_en` with `rd_addr` = *a* |

So `W2A5` writes `8'hA5` to register 2, and `R2` asks for it back.

- *a* is `0` to `3`. Hex digits are `0` to `9`, `A` to `F` or `a` to `f`. `W` and `R` can be lowercase too.
- Spaces, `\r` and `\n` are ignored **between** commands, so you can press Enter. Inside a command they're mistakes.
- Any character that doesn't fit where it arrives pulses `bad` for one clock, and the command so far is thrown away. The next character starts fresh.
- A character arrives when `in_valid` is 1. The pulse for a finished command (`wr_en`, `rd_en` or `bad`) comes on the next clock. With no `in_valid`, nothing changes.

The checks compare the pulses: every `wr_en` with its address and data, every `rd_en` with its address, and every `bad`, in order. `wr_addr`, `wr_data` and `rd_addr` are only read while their pulse is 1.
