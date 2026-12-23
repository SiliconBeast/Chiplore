#include "chip.h"

int list[6] = { 31, 4, 15, 9, 26, 5 };

KEEP int total(const int *a, int n) {
  int sum = 0;
  for (int i = 0; i < n; i++)
    sum += a[i];
  return sum;
}

int main(void) {
  return total(list, 6);
}
