// Light the LED on PB5 while the button on PD2 is held down.
#define F_CPU 16000000UL
#include <avr/io.h>

int main(void) {
  DDRB |= (1 << PB5);          // LED pin: output
  DDRD &= ~(1 << PD2);         // button pin: input
  PORTD |= (1 << PD2);         // turn on the pull-up resistor
  for (;;) {
    if (PIND & (1 << PD2))     // reads 1: not pressed (pulled up)
      PORTB &= ~(1 << PB5);
    else                       // reads 0: pressed, pin shorted to ground
      PORTB |= (1 << PB5);
  }
}
