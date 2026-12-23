# What runs before main: point sp at the top of the memory, call main, and stop.
# The answer main returns is in a0 when the program ends.
    .section .text.init
    .globl _start
_start:
    la   sp, _stack
    call main
end:
    j    end
