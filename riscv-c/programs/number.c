#include "chip.h"

// The last digit is easy: n % 10.
// Print the ones in front of it first.
KEEP void number(unsigned n) {
  if (n >= 10)
    number(n / 10);
  SERIAL = '0' + n % 10;
}

int main(void) {
  number(2026);
  return 0;
}
