// Frames for the packet sniffer: 0x55 0x55, 0xD5, two data bytes, CRC-8 of the data. Most significant bit first.
import { rng } from '../judge/stimulus.js';

export const bitsOf = (byte) => Array.from({ length: 8 }, (_, i) => (byte >> (7 - i)) & 1);

export function crc8(bytes) {
  let c = 0;
  for (const b of bytes) for (const d of bitsOf(b)) c = ((c << 1) & 255) ^ (((c >> 7) ^ d) ? 7 : 0);
  return c;
}

/** The 48 bits of one frame. */
export const frameBits = (a, b) => [0x55, 0x55, 0xd5, a, b, crc8([a, b])].flatMap(bitsOf);

/** Text as frames of two characters (padded with a space), some zeros between them, each bit flipped with probability `noise`. */
export function lineFor(text, { noise = 0, seed = 1, gap = 12 } = {}) {
  const rand = rng(seed);
  const line = new Array(gap).fill(0);
  let flips = 0;
  for (let i = 0; i < text.length; i += 2) {
    const c = (k) => (text.charCodeAt(i + k) || 32) & 255;
    line.push(...frameBits(c(0), c(1)), ...new Array(gap).fill(0));
  }
  for (let i = 0; i < line.length; i++) if (rand() < noise) { line[i] ^= 1; flips++; }
  return { line, flips, frames: Math.ceil(text.length / 2) };
}
