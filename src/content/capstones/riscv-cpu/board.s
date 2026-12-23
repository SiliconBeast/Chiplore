# What the CPU runs on a real board. Multiplying and dividing are both done by hand.
# After a change: node scripts/riscv-board-rom.mjs
#   0x1000  store: send a character      0x1004  load: 1 while the line is busy
#   0x1008  store: the LEDs              0x200   the text, read only
      lui  x20, 0x1           # x20 = 0x1000, where the console lives
again:
      la   x10, hello
      call print
      li   x18, 0             # n
line: mv   x10, x18
      call number
      la   x10, times
      call print
      mv   x10, x18
      call number
      la   x10, equals
      call print
      li   x10, 0             # n * n, by adding n to itself n times
      mv   x11, x18
sq:   beqz x11, show
      add  x10, x10, x18
      addi x11, x11, -1
      j    sq
show: call number
      la   x10, newline
      call print
      sw   x18, 8(x20)
      li   x5, 60000          # about a quarter of a second of doing nothing
wait: addi x5, x5, -1
      bnez x5, wait
      addi x18, x18, 1
      li   x5, 16
      blt  x18, x5, line
      j    again

# print the text at x10, up to the 0 at its end
print:
      lw   x6, 0(x10)
      beqz x6, done
      addi x10, x10, 4
busy: lw   x7, 4(x20)
      bnez x7, busy
      sw   x6, 0(x20)
      j    print
done: ret

# print x10, 0 to 999, in decimal: count how many 100s and 10s come out
number:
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
send: lw   x7, 4(x20)
      bnez x7, send
      sw   x6, 0(x20)
skip: li   x7, 10
      beq  x12, x7, ones
      blt  x12, x7, back
      li   x12, 10
      j    digit
ones: li   x12, 1
      j    digit
back: ret

      .data
hello:   .word 13, 10, 'H', 'e', 'l', 'l', 'o', ' ', 'f', 'r', 'o', 'm', ' ', 'y', 'o', 'u', 'r', ' ', 'C', 'P', 'U', 13, 10, 0
times:   .word ' ', 'x', ' ', 0
equals:  .word ' ', '=', ' ', 0
newline: .word 13, 10, 0
