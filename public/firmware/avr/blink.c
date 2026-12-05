// Blink the LED on PB5 (Arduino-style pin 13) twice a second.
#define F_CPU 16000000UL
#include <avr/io.h>
#include <util/delay.h>

int main(void) {
  DDRB |= (1 << PB5);          // PB5 is an output
  for (;;) {
    PORTB ^= (1 << PB5);       // flip the LED
    _delay_ms(250);
  }
}
