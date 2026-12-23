# What the chip runs on a real board. The main program looks for primes and prints them. It
# never looks at the timer. The handler counts half seconds on the LEDs, and never prints.
# After a change: node scripts/riscv-board-rom.mjs
#   0x1000  store: send a character (it waits if the queue is full)
#   0x1010  the time in clocks    0x1014  when to interrupt    0x1020  the LEDs
#   0x200   the text, read only
      la   x5, tick
      csrw mtvec, x5
      lui  x20, 0x1
      li   x21, 230400        # half a second at 460,800 Hz
      sw   x21, 0x14(x20)
      li   x28, 0
      li   x5, 0x80
      csrw mie, x5
      csrsi mstatus, 8
again:
      la   x10, title
print:
      lw   x6, 0(x10)
      beqz x6, first
      sw   x6, 0(x20)
      addi x10, x10, 4
      j    print

first: li  x18, 2             # n
try:  li   x11, 2             # does any d from 2 to n - 1 go into it?
next: beq  x11, x18, prime
      mv   x12, x18
sub:  sub  x12, x12, x11      # the remainder, by taking d away again and again
      bge  x12, x11, sub
      beqz x12, no
      addi x11, x11, 1
      j    next

prime:
      mv   x10, x18
      call number
no:   addi x18, x18, 1
      li   x5, 1000
      blt  x18, x5, try
      j    again

# print a space and x10, 0 to 999: count how many 100s and 10s come out
number:
      li   x6, 32
      sw   x6, 0(x20)
      li   x12, 100
      li   x13, 0             # has a digit been printed yet?
digit:
      li   x6, 48             # '0'
less: blt  x10, x12, out
      sub  x10, x10, x12
      addi x6, x6, 1
      li   x13, 1
      j    less
out:  li   x7, 1
      beq  x12, x7, send      # the last digit always prints
      beqz x13, skip
send: sw   x6, 0(x20)
skip: li   x7, 10
      beq  x12, x7, ones
      blt  x12, x7, back
      li   x12, 10
      j    digit
ones: li   x12, 1
      j    digit
back: ret

# The timer says it's time. Only the handler uses x28 and x29, so there's nothing to save.
tick: addi x28, x28, 1
      sw   x28, 0x20(x20)
      lw   x29, 0x14(x20)     # the old time plus half a second, so it never drifts
      add  x29, x29, x21
      sw   x29, 0x14(x20)
      mret

      .data
title: .word 13, 10, 'P', 'r', 'i', 'm', 'e', 's', ':', 0
