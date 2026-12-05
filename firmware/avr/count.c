// Count in binary on six LEDs, PB0 to PB5.
#define F_CPU 16000000UL
#include <avr/io.h>
#include <util/delay.h>

int main(void) {
  DDRB = 0x3F;                 // PB0..PB5 are outputs
  uint8_t n = 0;
  for (;;) {
    PORTB = n & 0x3F;          // the low six bits of n
    n++;
    _delay_ms(200);
  }
}
