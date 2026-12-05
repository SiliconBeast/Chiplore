#!/bin/sh
# Rebuild the precompiled firmware used by the AvrBench lesson component.
# Needs avr-gcc and avr-libc (apt install gcc-avr avr-libc).
set -e
cd "$(dirname "$0")"
OUT=../../public/firmware/avr
mkdir -p "$OUT"
for src in *.c; do
  name=${src%.c}
  avr-gcc -mmcu=atmega328p -Os -o "/tmp/$name.elf" "$src"
  avr-objcopy -O ihex -R .eeprom "/tmp/$name.elf" "$OUT/$name.hex"
  cp "$src" "$OUT/$name.c"
  avr-size "/tmp/$name.elf" | tail -1
done
