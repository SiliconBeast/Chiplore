// One byte, two readings. `byte` is always a plain 0..255; nothing about it says
// whether the top bit is worth 128 or -128. That is the point of the figure.

/** What bit i is worth. In the signed reading only the top bit changes, to -128. */
export const weight = (i, signed) => (signed && i === 7 ? -128 : 2 ** i);

export const bit = (byte, i) => (byte >> i) & 1;
export const value = (byte, signed) => hops(byte, signed).reduce((v, h) => v + h.w, 0);

/** The set bits as jumps along a number line from 0, biggest first. */
export function hops(byte, signed) {
  const out = [];
  let at = 0;
  for (let i = 7; i >= 0; i--) if (bit(byte, i)) {
    const w = weight(i, signed);
    out.push({ i, w, from: at, to: at + w });
    at += w;
  }
  return out;
}

export const addOne = (byte) => (byte + 1) & 255;
export const flipAll = (byte) => byte ^ 255;
export const range = (signed) => (signed ? [-128, 127] : [0, 255]);

export const toBinary = (byte) => byte.toString(2).padStart(8, '0');
export const hexDigits = (byte) => byte.toString(16).toUpperCase().padStart(2, '0');
