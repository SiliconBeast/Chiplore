// Where the beam is, for two real screen modes. The numbers are the ones in the Linux kernel's list of 60 Hz modes:
// https://docs.kernel.org/fb/viafb.html
export const MODES = {
  vga: { name: '640 × 480', mhz: 25.175, h: { visible: 640, front: 16, sync: 96, back: 48 }, v: { visible: 480, front: 10, sync: 2, back: 33 } },
  svga: { name: '800 × 600', mhz: 40, h: { visible: 800, front: 40, sync: 128, back: 88 }, v: { visible: 600, front: 1, sync: 4, back: 23 } },
};
export const total = (a) => a.visible + a.front + a.sync + a.back;
/** Which part of a line (or of a frame) position n is in. */
export const part = (a, n) => (n < a.visible ? 'visible' : n < a.visible + a.front ? 'front' : n < a.visible + a.front + a.sync ? 'sync' : 'back');
/** Syncs are drawn active-low, the way 640 x 480 has them. */
export function beam(m, x, y) {
  const w = total(m.h), h = total(m.v), hp = part(m.h, x), vp = part(m.v, y);
  return { hp, vp, hsync: +(hp !== 'sync'), vsync: +(vp !== 'sync'), de: +(hp === 'visible' && vp === 'visible'), us: (y * w + x) / m.mhz, line: w / m.mhz, hz: (m.mhz * 1e6) / (w * h), w, h };
}
