// A simulated ATmega328P (the chip on many hobby boards), built on avr8js (MIT, Wokwi).
// Loaded only when a lesson needs it. Runs in real time: 16 MHz of simulated clock
// per second of wall time, a slice per animation frame.

import { CPU, avrInstruction, AVRIOPort, AVRTimer, portBConfig, portDConfig, timer0Config } from 'avr8js';

export const MHZ = 16;
/** I/O register addresses in data space (datasheet, "Register Summary"). */
export const REG = { PINB: 0x23, DDRB: 0x24, PORTB: 0x25, PIND: 0x29, DDRD: 0x2a, PORTD: 0x2b };

/** Intel HEX text to a program-memory image. */
export function parseHex(text) {
  const bytes = new Uint8Array(32 * 1024);
  for (const line of text.split('\n')) {
    if (line[0] !== ':') continue;
    const n = parseInt(line.slice(1, 3), 16);
    const addr = parseInt(line.slice(3, 7), 16);
    const type = parseInt(line.slice(7, 9), 16);
    if (type !== 0) continue;
    for (let i = 0; i < n; i++) bytes[addr + i] = parseInt(line.slice(9 + i * 2, 11 + i * 2), 16);
  }
  return new Uint16Array(bytes.buffer);
}

export class Avr {
  constructor(hexText) {
    this.cpu = new CPU(parseHex(hexText));
    this.portB = new AVRIOPort(this.cpu, portBConfig);
    this.portD = new AVRIOPort(this.cpu, portDConfig);
    this.timer = new AVRTimer(this.cpu, timer0Config);
    this.running = false;
    this.raf = 0;
    this.onFrame = () => {};
  }
  get ms() { return this.cpu.cycles / (MHZ * 1000); }
  read(addr) { return this.cpu.data[addr]; }
  /** Write a register as if the program had (fires the port listeners). */
  write(addr, value) { this.cpu.writeData(addr, value & 0xff); }
  /** Run `cycles` clock cycles as fast as we can. */
  step(cycles) {
    const end = this.cpu.cycles + cycles;
    while (this.cpu.cycles < end) { avrInstruction(this.cpu); this.cpu.tick(); }
  }
  start() {
    if (this.running) return;
    this.running = true;
    let last = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      const dt = Math.min(50, now - last); last = now;
      this.step(Math.round(dt * MHZ * 1000));
      this.onFrame();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }
  stop() { this.running = false; cancelAnimationFrame(this.raf); }
}
