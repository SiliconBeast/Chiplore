#include "chip.h"

char text[] = "hello from C";

KEEP void shout(char *s) {
  for (; *s; s++)
    if (*s >= 'a' && *s <= 'z')
      *s -= 32;
}

int main(void) {
  shout(text);
  for (char *s = text; *s; s++)
    SERIAL = *s;
  return 0;
}
