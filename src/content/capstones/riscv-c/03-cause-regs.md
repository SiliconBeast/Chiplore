---
title: Stopping on purpose
topic: "RISC-V ecall and mcause in Verilog"
capstone: riscv-c
stage: 3
top: cause_regs
clock: clk
summary: "The timer can stop your CPU. Now a program can stop itself, and the handler has to know which of them it was."
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: everything 0, so interrupts are off" }
  - { name: en, dir: in, about: "A csr instruction happens on this edge" }
  - { name: op, dir: in, width: 2, about: "1 = write, 2 = set bits, 3 = clear bits" }
  - { name: addr, dir: in, width: 12, about: "Which register" }
  - { name: wdata, dir: in, width: 32, about: "The instruction's value" }
  - { name: rdata, dir: out, width: 32, about: "What was in the register before" }
  - { name: irq, dir: in, about: "The timer is asking" }
  - { name: valid, dir: in, about: "There's a real instruction in Execute, and it's about to move on" }
  - { name: ecall, dir: in, about: "And it's an ecall" }
  - { name: ebreak, dir: in, about: "Or an ebreak. Never both" }
  - { name: pc, dir: in, width: 32, about: "Its address" }
  - { name: trap, dir: out, about: "Go to the handler, on this edge" }
  - { name: mret, dir: in, about: "The handler is done: go back, on this edge" }
  - { name: mtvec, dir: out, width: 32, about: "Where the handler starts" }
  - { name: mepc, dir: out, width: 32, about: "Where to go back to" }
starter: |
  module cause_regs (
    input  wire        clk,
    input  wire        rst,
    // csrrw, csrrs, csrrc
    input  wire        en,
    input  wire [1:0]  op,
    input  wire [11:0] addr,
    input  wire [31:0] wdata,
    output reg  [31:0] rdata,
    // going, and coming back
    input  wire        irq,
    input  wire        valid,
    input  wire        ecall,
    input  wire        ebreak,
    input  wire [31:0] pc,
    output wire        trap,
    input  wire        mret,
    output reg  [31:0] mtvec,
    output reg  [31:0] mepc
  );
    reg        mie, mpie;             // two bits of mstatus: enabled now, and enabled before
    reg        mtie;                  // one bit of mie: the timer may interrupt
    reg [31:0] mcause;

    wire want = irq && mtie && mie;
    // To do: ecall and ebreak are reasons to go too. Do they have to wait for mie?
    assign trap = valid && want;
    // To do: tell the handler which of the three it was.
    wire [31:0] cause = 32'h80000007;

    always @(*)
      case (addr)
        12'h300: rdata = {24'h000018, mpie, 3'b000, mie, 3'b000};
        12'h304: rdata = {24'd0, mtie, 7'd0};
        12'h305: rdata = mtvec;
        12'h341: rdata = mepc;
        12'h342: rdata = mcause;
        12'h344: rdata = {24'd0, irq, 7'd0};
        default: rdata = 32'd0;
      endcase

    reg [31:0] next;
    always @(*)
      case (op)
        2'b10:   next = rdata | wdata;
        2'b11:   next = rdata & ~wdata;
        default: next = wdata;
      endcase

    always @(posedge clk)
      if (rst) begin
        mie    <= 1'b0;
        mpie   <= 1'b0;
        mtie   <= 1'b0;
        mtvec  <= 32'd0;
        mepc   <= 32'd0;
        mcause <= 32'd0;
      end else if (trap) begin
        mepc   <= pc;
        mcause <= cause;
        mpie   <= mie;
        mie    <= 1'b0;
      end else if (mret) begin
        mie    <= mpie;
        mpie   <= 1'b1;
      end else if (en)
        case (addr)
          12'h300: begin mie <= next[3]; mpie <= next[7]; end
          12'h304: mtie   <= next[7];
          12'h305: mtvec  <= {next[31:2], 2'b00};
          12'h341: mepc   <= {next[31:2], 2'b00};
          12'h342: mcause <= next;
          default: ;
        endcase
  endmodule
solution: |
  module cause_regs (
    input  wire        clk,
    input  wire        rst,
    // csrrw, csrrs, csrrc
    input  wire        en,
    input  wire [1:0]  op,
    input  wire [11:0] addr,
    input  wire [31:0] wdata,
    output reg  [31:0] rdata,
    // going, and coming back
    input  wire        irq,
    input  wire        valid,
    input  wire        ecall,
    input  wire        ebreak,
    input  wire [31:0] pc,
    output wire        trap,
    input  wire        mret,
    output reg  [31:0] mtvec,
    output reg  [31:0] mepc
  );
    reg        mie, mpie;             // two bits of mstatus: enabled now, and enabled before
    reg        mtie;                  // one bit of mie: the timer may interrupt
    reg [31:0] mcause;

    wire want = irq && mtie && mie;
    // Asked from outside, or asked by the program itself. mie only has a say in the first.
    assign trap = valid && (want || ecall || ebreak);
    // If both happen at once the timer goes first. The ecall comes back when the handler is done.
    wire [31:0] cause = want ? 32'h80000007 : ecall ? 32'd11 : 32'd3;

    always @(*)
      case (addr)
        12'h300: rdata = {24'h000018, mpie, 3'b000, mie, 3'b000};
        12'h304: rdata = {24'd0, mtie, 7'd0};
        12'h305: rdata = mtvec;
        12'h341: rdata = mepc;
        12'h342: rdata = mcause;
        12'h344: rdata = {24'd0, irq, 7'd0};
        default: rdata = 32'd0;
      endcase

    reg [31:0] next;
    always @(*)
      case (op)
        2'b10:   next = rdata | wdata;
        2'b11:   next = rdata & ~wdata;
        default: next = wdata;
      endcase

    always @(posedge clk)
      if (rst) begin
        mie    <= 1'b0;
        mpie   <= 1'b0;
        mtie   <= 1'b0;
        mtvec  <= 32'd0;
        mepc   <= 32'd0;
        mcause <= 32'd0;
      end else if (trap) begin
        mepc   <= pc;
        mcause <= cause;
        mpie   <= mie;
        mie    <= 1'b0;
      end else if (mret) begin
        mie    <= mpie;
        mpie   <= 1'b1;
      end else if (en)
        case (addr)
          12'h300: begin mie <= next[3]; mpie <= next[7]; end
          12'h304: mtie   <= next[7];
          12'h305: mtvec  <= {next[31:2], 2'b00};
          12'h341: mepc   <= {next[31:2], 2'b00};
          12'h342: mcause <= next;
          default: ;
        endcase
  endmodule
dontcare: { rdata: { when: en, is: 0 } }
hints:
  - "`trap = valid && (want || ecall || ebreak)`. An `ecall` goes through even when interrupts are off."
  - "The causes are 0x80000007 for the timer, 11 for `ecall` and 3 for `ebreak`. If the timer wants in on the same clock as an `ecall`, it's the timer's trap."
  - "Everything that happens on a trap stays as it was: `mepc` gets `pc`, MPIE gets MIE, MIE goes to 0. Only `mcause` has something to choose from."
phases:
  - name: "The timer, as before"
    cycles: 12
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      irq: { seq: [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0] }
      valid: 1
      ecall: 0
      ebreak: 0
      pc: { seq: [0x40, 0x40, 0x40, 0x40, 0x40, 0x40, 0x2c, 0x40, 0x40, 0x40, 0x40, 0x40] }
      en: { seq: [0, 0, 1, 1, 1, 0, 0, 0, 1, 1, 0, 0] }
      op: { seq: [1, 1, 1, 2, 2, 1, 1, 1, 2, 2, 1, 1] }
      addr: { seq: [0x300, 0x300, 0x305, 0x304, 0x300, 0x300, 0x300, 0x300, 0x342, 0x341, 0x300, 0x300] }
      wdata: { seq: [0, 0, 0x60, 0x80, 8, 0, 0, 0, 0, 0, 0, 0] }
      mret: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0] }
  - name: "An ecall, with nobody else around"
    cycles: 6
    set:
      rst: 0
      irq: 0
      valid: 1
      ecall: { seq: [1, 0, 0, 0, 0, 0] }
      ebreak: 0
      pc: { seq: [0x34, 0x40, 0x40, 0x40, 0x40, 0x40] }
      en: { seq: [0, 1, 1, 1, 0, 1] }
      op: { seq: [1, 2, 2, 2, 1, 2] }
      addr: { seq: [0x300, 0x342, 0x341, 0x300, 0x300, 0x300] }
      wdata: 0x00000000
      mret: { seq: [0, 0, 0, 0, 1, 0] }
  - name: "An ebreak with interrupts off"
    cycles: 7
    set:
      rst: 0
      irq: 0
      valid: 1
      ecall: 0
      ebreak: { seq: [0, 1, 0, 0, 0, 0, 0] }
      pc: { seq: [0x40, 0x50, 0x40, 0x40, 0x40, 0x40, 0x40] }
      en: { seq: [1, 0, 1, 1, 1, 0, 1] }
      op: { seq: [3, 1, 2, 2, 2, 1, 2] }
      addr: { seq: [0x300, 0x300, 0x342, 0x341, 0x300, 0x300, 0x300] }
      wdata: { seq: [8, 0, 0, 0, 0, 0, 0] }
      mret: { seq: [0, 0, 0, 0, 0, 1, 0] }
  - name: "A bubble asks for nothing"
    cycles: 4
    set:
      rst: 0
      irq: 0
      valid: { seq: [0, 0, 1, 1] }
      ecall: { seq: [1, 0, 0, 0] }
      ebreak: { seq: [0, 1, 0, 0] }
      pc: { seq: [0x54, 0x58, 0x40, 0x40] }
      en: { seq: [0, 0, 1, 1] }
      op: { seq: [1, 1, 2, 2] }
      addr: { seq: [0x300, 0x300, 0x341, 0x342] }
      wdata: 0x00000000
      mret: 0
  - name: "Both on the same clock: the timer goes first"
    cycles: 7
    set:
      rst: 0
      irq: { seq: [0, 1, 0, 0, 0, 0, 0] }
      valid: 1
      ecall: { seq: [0, 1, 0, 0, 1, 0, 0] }
      ebreak: 0
      pc: { seq: [0x40, 0x64, 0x40, 0x40, 0x64, 0x40, 0x40] }
      en: { seq: [1, 0, 1, 0, 0, 1, 1] }
      op: { seq: [2, 1, 2, 1, 1, 2, 2] }
      addr: { seq: [0x300, 0x300, 0x342, 0x300, 0x300, 0x342, 0x341] }
      wdata: { seq: [8, 0, 0, 0, 0, 0, 0] }
      mret: { seq: [0, 0, 0, 1, 0, 0, 0] }
  - name: "At random, with ecalls"
    cycles: 1500
    set:
      rst: { p: 0.004 }
      irq: { p: 0.4 }
      valid: { p: 0.8 }
      ecall: { p: 0.15 }
      ebreak: 0
      pc: { pick: [0, 4, 0x2c, 0x1fc, 0x80] }
      en: { p: 0.6 }
      op: { pick: [1, 2, 3] }
      addr: { pick: [0x300, 0x300, 0x304, 0x305, 0x341, 0x342, 0x342, 0x344] }
      wdata: { pick: [8, 0x80, 0x88, 0, 0xffffffff, 0x1234567b, 0x64] }
      mret: { p: 0.1 }
  - name: "At random, with ebreaks"
    cycles: 1500
    set:
      rst: { p: 0.004 }
      irq: { p: 0.4 }
      valid: { p: 0.8 }
      ecall: 0
      ebreak: { p: 0.15 }
      pc: { pick: [0, 4, 0x2c, 0x1fc, 0x80] }
      en: { p: 0.6 }
      op: { pick: [1, 2, 3] }
      addr: { pick: [0x300, 0x300, 0x304, 0x305, 0x341, 0x342, 0x342, 0x344] }
      wdata: { pick: [8, 0x80, 0x88, 0, 0xffffffff, 0x1234567b, 0x64] }
      mret: { p: 0.1 }
payoff: { kind: cpu, show: cause }
skills: ["Traps and interrupts"]
debrief: |
  Something from outside is an **interrupt**, and something the program did itself is an **exception**. The top bit of `mcause` tells them apart. The hardware treats them almost the same. The difference is who has a choice: an interrupt can wait until `mie` is on, but an `ecall` can't be put off, because the instruction after it expects the work to be done.

  There's a trap in here for whoever writes the handler. After an interrupt, going back to `mepc` is right: that instruction hasn't run yet. After an `ecall`, `mepc` points at the `ecall`, and going back there would do it all over again, forever. So the handler adds 4 first. The hardware could do that, but it doesn't know what the handler wants. A debugger that put an `ebreak` over an instruction wants to return to the very same address, once it has put the old instruction back.
---

Two instructions of RV32I are left that you've never met. They do almost nothing, and whole operating systems hang on them.

- **ecall**, "environment call": the program asks for something it can't or mustn't do itself. When a C program on Linux prints a line, there's an `ecall` at the bottom of it.
- **ebreak**: the program stops where a debugger wants to have a look.

Both are traps, just like your timer interrupt. Same handler, same `mepc`, same `mret`. So the handler has to find out why it was called, and that's what `mcause` is for:

| what happened | mcause | needs interrupts to be on? |
|---|---|---|
| the timer asked | 0x80000007 | yes |
| ebreak | 3 | no |
| ecall | 11 | no |

The starter has your registers from the last unit's fourth stage. It now works out `trap` by itself. You have two lines to write: **when** to go, and **why**. If the timer asks on the very clock that an `ecall` is in Execute, take the timer. The `ecall` will come round again.
