// The CPU's gates and where they sit, as one JSON file the page can load (src/pages/riscv/gates.json.js writes it).
import { PITCH, ROW } from './place.js';

const to64 = (a) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
const from64 = (s, Type) => new Type(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer);

export function pack(g, p) {
  const parts = [...new Set(g.part)], homes = [...new Set(p.home)];
  return {
    first: g.first, nets: g.nets, inputs: g.inputs, outputs: g.outputs, parts, homes, width: p.width, depth: p.depth, regions: p.regions,
    kind: to64(g.kind), in: to64(g.in), adder: to64(g.adder), part: to64(Uint8Array.from(g.part, (x) => parts.indexOf(x))), home: to64(Uint8Array.from(p.home, (x) => homes.indexOf(x))),
    x: to64(Int16Array.from(p.x, (v) => Math.round((2 * v) / PITCH))), z: to64(Int16Array.from(p.z, (v) => Math.round((2 * v) / ROW))),
  };
}
export function unpack(j) {
  const { parts, homes, width, depth, regions, x, z, home, files, ...g } = j;
  return {
    gates: { ...g, kind: from64(j.kind, Uint8Array), in: from64(j.in, Uint16Array), adder: from64(j.adder, Int16Array), part: Array.from(from64(j.part, Uint8Array), (i) => parts[i]) },
    plan: { width, depth, regions, home: Array.from(from64(home, Uint8Array), (i) => homes[i]), x: Float32Array.from(from64(x, Int16Array), (v) => (v * PITCH) / 2), z: Float32Array.from(from64(z, Int16Array), (v) => (v * ROW) / 2) },
  };
}
