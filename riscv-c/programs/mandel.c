#include "chip.h"

#define COLS 64
#define ROWS 24
#define ONE 1024      // fixed point: 1.0 is stored as 1024

static const char shades[] = " .:-=+*#%@";

int main(void) {
  int dx = 3 * ONE / COLS, dy = 5 * ONE / (2 * ROWS);
  for (int row = 0; row < ROWS; row++) {
    int cy = row * dy - 5 * ONE / 4;
    for (int col = 0; col < COLS; col++) {
      int cx = col * dx - 9 * ONE / 4;
      int x = 0, y = 0, n = 0;
      for (; n < 27; n++) {
        int xx = x * x / ONE, yy = y * y / ONE;
        if (xx + yy > 4 * ONE) break;
        y = 2 * x * y / ONE + cy;
        x = xx - yy + cx;
      }
      SERIAL = shades[n / 3];
    }
    SERIAL = '\r';
    SERIAL = '\n';
    LED = row;
  }
  return 0;
}
