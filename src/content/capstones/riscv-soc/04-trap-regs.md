---
title: Where was I?
topic: "RISC-V trap CSRs in Verilog"
capstone: riscv-soc
stage: 4
top: trap_regs
clock: clk
summary: "Five registers that decide whether to listen, where to go, and how to get back."
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: everything 0, so interrupts are off" }
  - { name: en, dir: in, about: "A csr instruction happens on this edge" }
  - { name: op, dir: in, width: 2, about: "1 = write, 2 = set bits, 3 = clear bits" }
  - { name: addr, dir: in, width: 12, about: "Which register" }
  - { name: wdata, dir: in, width: 32, about: "The instruction's value" }
  - { name: rdata, dir: out, width: 32, about: "What was in the register before" }
  - { name: irq, dir: in, about: "The timer is asking" }
  - { name: want, dir: out, about: "And it's allowed to" }
  - { name: trap, dir: in, about: "The CPU is taking the interrupt on this edge" }
  - { name: pc, dir: in, width: 32, about: "The instruction it interrupts" }
  - { name: mret, dir: in, about: "The handler is done: go back, on this edge" }
  - { name: mtvec, dir: out, width: 32, about: "Where the handler starts" }
  - { name: mepc, dir: out, width: 32, about: "Where to go back to" }
starter: |
  module trap_regs (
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
    output wire        want,
    input  wire        trap,
    input  wire [31:0] pc,
    input  wire        mret,
    output reg  [31:0] mtvec,
    output reg  [31:0] mepc
  );
    reg        mie, mpie;             // two bits of mstatus: enabled now, and enabled before
    reg        mtie;                  // one bit of mie: the timer may interrupt
    reg [31:0] mcause;

    // To do: three things have to be true.
    assign want = 1'b0;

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
      end
      // To do: on a trap, remember where we were and stop listening.
      // To do: on mret, listen again if we were listening before.
      else if (en)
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
  module trap_regs (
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
    output wire        want,
    input  wire        trap,
    input  wire [31:0] pc,
    input  wire        mret,
    output reg  [31:0] mtvec,
    output reg  [31:0] mepc
  );
    reg        mie, mpie;             // two bits of mstatus: enabled now, and enabled before
    reg        mtie;                  // one bit of mie: the timer may interrupt
    reg [31:0] mcause;

    assign want = irq && mtie && mie;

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
        mcause <= 32'h80000007;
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
  - "`want` is the timer asking, the timer being allowed (`mtie`), and interrupts being on at all (`mie`)."
  - "On a trap four things happen on one edge: `mepc` gets `pc`, `mcause` gets the reason, `mpie` gets what `mie` was, and `mie` goes to 0."
  - "On `mret`, `mie` gets `mpie` back, and `mpie` goes to 1."
phases:
  - name: "After a reset, nobody listens"
    cycles: 7
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0] }
      irq: { seq: [0, 1, 1, 0, 0, 1, 0] }
      en: { seq: [0, 0, 0, 1, 1, 1, 1] }
      op: { seq: [1, 1, 1, 2, 2, 2, 2] }
      addr: { seq: [0x300, 0x300, 0x300, 0x300, 0x304, 0x344, 0x341] }
      wdata: 0x00000000
      trap: 0
      pc: 0x00000040
      mret: 0
  - name: "Write, set and clear"
    cycles: 12
    set:
      rst: 0
      irq: 0
      en: 1
      op: { seq: [1, 2, 2, 2, 2, 2, 3, 2, 1, 2, 1, 2] }
      addr: { seq: [0x305, 0x305, 0x304, 0x304, 0x300, 0x300, 0x300, 0x300, 0x341, 0x341, 0x342, 0x342] }
      wdata: { seq: [0x63, 0, 0x80, 0, 8, 0, 8, 0, 0x123, 0, 0xffffffff, 0] }
      trap: 0
      pc: 0x00000040
      mret: 0
  - name: "All three, or nothing"
    cycles: 11
    set:
      rst: 0
      irq: { seq: [0, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1] }
      en: { seq: [1, 0, 1, 0, 1, 1, 0, 1, 0, 0, 0] }
      op: { seq: [3, 1, 2, 1, 3, 2, 1, 2, 1, 1, 1] }
      addr: { seq: [0x304, 0x300, 0x300, 0x300, 0x300, 0x304, 0x300, 0x300, 0x300, 0x300, 0x300] }
      wdata: { seq: [0x80, 0, 8, 0, 8, 0x80, 0, 8, 0, 0, 0] }
      trap: 0
      pc: 0x00000040
      mret: 0
  - name: "An interrupt is taken"
    cycles: 6
    set:
      rst: 0
      irq: 1
      en: { seq: [0, 0, 1, 1, 1, 1] }
      op: { seq: [1, 1, 2, 2, 2, 2] }
      addr: { seq: [0x300, 0x300, 0x341, 0x342, 0x300, 0x304] }
      wdata: 0x00000000
      trap: { seq: [1, 0, 0, 0, 0, 0] }
      pc: { seq: [0x2c, 0x40, 0x40, 0x40, 0x40, 0x40] }
      mret: 0
  - name: "And back again"
    cycles: 5
    set:
      rst: 0
      irq: { seq: [0, 0, 0, 1, 0] }
      en: { seq: [0, 0, 1, 0, 0] }
      op: { seq: [1, 1, 2, 1, 1] }
      addr: 0x00000300
      wdata: 0x00000000
      trap: 0
      pc: 0x00000040
      mret: { seq: [0, 1, 0, 0, 0] }
  - name: "Interrupted with interrupts off"
    cycles: 5
    set:
      rst: 0
      irq: 0
      en: { seq: [1, 0, 1, 0, 1] }
      op: { seq: [3, 1, 2, 1, 2] }
      addr: 0x00000300
      wdata: { seq: [8, 0, 0, 0, 0] }
      trap: { seq: [0, 1, 0, 0, 0] }
      pc: { seq: [0x40, 0x7c, 0x40, 0x40, 0x40] }
      mret: { seq: [0, 0, 0, 1, 0] }
  - name: "Everything at random"
    cycles: 2500
    set:
      rst: { p: 0.004 }
      irq: { p: 0.5 }
      en: { p: 0.6 }
      op: { pick: [1, 2, 3] }
      addr: { pick: [0x300, 0x300, 0x304, 0x305, 0x341, 0x342, 0x344] }
      wdata: { pick: [8, 0x80, 0x88, 0, 0xffffffff, 0x1234567b, 0x64] }
      trap: { p: 0.1 }
      pc: { pick: [0, 4, 0x2c, 0x1fc, 0x80] }
      mret: { p: 0.1 }
payoff: { kind: cpu, show: csr }
skills: ["Traps and interrupts"]
debrief: |
  Why does the hardware turn interrupts off when it takes one? Because there's only one `mepc`. If a second interrupt came in before the first handler was done, it would write over the way back, and the main program would be lost.

  And why remember what `mie` was, when it must have been 1 or there wouldn't have been an interrupt? Because interrupts aren't the only thing that uses these registers. A program can also trap by itself, with an illegal instruction for example, and that works even while interrupts are off. The same five registers handle both, and `mcause` says which it was.

  Names to watch: `mie` is a register, and MIE is a bit in `mstatus`. Everybody trips over that once.
---

Somebody taps you on the shoulder while you're reading. You put a finger on the line, turn around, deal with it, and carry on from your finger.

A CPU needs a few registers for that. They aren't part of x0 to x31. They have numbers of their own and special instructions to reach them: `csrrw` writes one, `csrrs` sets bits, `csrrc` clears bits, and each of them hands back what was there before. That part is written for you.

| number | name | holds |
|---|---|---|
| 0x300 | mstatus | bit 3, **MIE**: interrupts are on. Bit 7, **MPIE**: what MIE was before the interrupt |
| 0x304 | mie | bit 7: the timer may interrupt |
| 0x305 | mtvec | where the handler starts |
| 0x341 | mepc | the finger on the line |
| 0x342 | mcause | why. 0x80000007 is the timer |

You write the interesting part:

- **want**: the timer is asking, *and* it's allowed to, *and* interrupts are on.
- **trap**: the CPU goes. Remember `pc` and the reason. Keep the old MIE in MPIE, and turn MIE off.
- **mret**: the CPU comes back. MIE gets its old value from MPIE, and MPIE becomes 1.

A trap and a csr instruction never come on the same edge from our CPU, but the random check tries it. The trap wins, then `mret`, then the instruction.
