# Adds up an 8 by 8 table along its rows and down its columns, and times both.
# After a change: node scripts/riscv-board-rom.mjs
#   0x200   the table, in the slow memory, through the cache
#   0x1000  store: send a character      0x1004  load: 1 while the line is busy
#   0x1008  store: the LEDs              0x100c  load: a counter that goes up every clock
#   0x1200  the text, read only. The assembler puts it at 0x200, so x20 is added.
      lui  x20, 0x1
      li   x7, 0x200          # fill the table with 1 to 64
      li   x5, 1
      li   x6, 65
fill: sw   x5, 0(x7)
      addi x7, x7, 4
      addi x5, x5, 1
      bne  x5, x6, fill
again:
      la   x10, rows
      li   x21, 4             # step to the next one
      li   x22, 32            # step to the next eight
      call walk
      la   x10, cols
      li   x21, 32
      li   x22, 4
      call walk
      addi x18, x18, 1
      sw   x18, 8(x20)
      li   x5, 200000         # about a second of doing nothing
wait: addi x5, x5, -1
      bnez x5, wait
      j    again

# add up the table, stepping x21 inside and x22 outside, and print x10, the sum and the clocks
walk: mv   x19, x1
      call print
      li   x7, 0x200
      li   x13, 0
      li   x8, 8
      lw   x16, 12(x20)       # start the clock
outer: mv  x9, x7
      li   x11, 8
inner: lw  x12, 0(x9)
      add  x13, x13, x12
      add  x9, x9, x21
      addi x11, x11, -1
      bnez x11, inner
      add  x7, x7, x22
      addi x8, x8, -1
      bnez x8, outer
      lw   x17, 12(x20)       # and stop it
      sub  x16, x17, x16
      mv   x11, x13
      call number
      la   x10, in
      call print
      mv   x11, x16
      call number
      la   x10, clocks
      call print
      jalr x0, 0(x19)

# print the text at x10, up to the 0 at its end
print:
      add  x10, x10, x20
next: lw   x6, 0(x10)
      beqz x6, done
      addi x10, x10, 4
busy: lw   x5, 4(x20)
      bnez x5, busy
      sw   x6, 0(x20)
      j    next
done: ret

# print x11, 0 to 9999, as four digits
number:
      li   x12, 1000
digit:
      li   x6, 48             # '0'
less: blt  x11, x12, send
      sub  x11, x11, x12
      addi x6, x6, 1
      j    less
send: lw   x5, 4(x20)
      bnez x5, send
      sw   x6, 0(x20)
      li   x5, 1
      beq  x12, x5, done
      li   x5, 10
      beq  x12, x5, ones
      li   x5, 100
      beq  x12, x5, tens
      li   x12, 100
      j    digit
tens: li   x12, 10
      j    digit
ones: li   x12, 1
      j    digit

      .data
rows:   .word 13, 10, 'r', 'o', 'w', 's', ' ', 0
cols:   .word 'c', 'o', 'l', 's', ' ', 0
in:     .word ' ', 'i', 'n', ' ', 0
clocks: .word ' ', 'c', 'l', 'o', 'c', 'k', 's', 13, 10, 0
