#include "chip.h"

volatile char asked;

// "interrupt" makes the compiler save
// every register, and end with mret.
__attribute__((interrupt))
void handler(void) {
  if (get_csr(mcause) == 11)
    SERIAL = asked;
  set_csr(mepc, get_csr(mepc) + 4);
}

int main(void) {
  set_csr(mtvec, handler);
  for (char c = 'a'; c <= 'e'; c++) {
    asked = c;
    asm volatile("ecall" : : : "memory");
  }
  return 0;
}
