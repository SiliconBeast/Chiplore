/* Unit 5's little computer: 4 KB of program at 0, 4 KB of data at 0x2000. */
ENTRY(_start)
MEMORY {
  program (rx) : ORIGIN = 0x0000, LENGTH = 4K
  data    (rw) : ORIGIN = 0x2000, LENGTH = 4K
}
SECTIONS {
  .text : { *(.text.init) *(.text .text.*) } > program
  .data : { *(.rodata .rodata.* .srodata .srodata.*) *(.data .data.*) *(.sdata .sdata.*) } > data
  .bss  : { *(.sbss .sbss.* .bss .bss.* COMMON) } > data
  _stack = ORIGIN(data) + LENGTH(data);
  /DISCARD/ : { *(.comment) *(.riscv.attributes) *(.note*) *(.eh_frame*) }
}
