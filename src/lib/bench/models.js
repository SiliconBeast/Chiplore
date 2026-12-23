// What each part looks like in 3D. The still pieces of a part are built once per kind and shared by every copy;
// only what moves or lights up belongs to one part. make() returns { g, upd }: upd(state, part, seconds) poses the
// part and says whether it's still moving.
import { Color, Group, MeshPhysicalMaterial, MeshStandardMaterial, SphereGeometry, TorusGeometry } from 'three';
import { Build, MONO, contact, decal, fillet, halo, leg, loft, moulded, plate, rod, slab, solid, turned } from './looks.js';
import { HUE, SEGMENTS } from './parts.js';

const ETCH = 'rgba(226,231,238,.9)', DIM = 'rgba(214,221,230,.74)';
const write = (g, s, x, y, size, align = 'center', color = ETCH, weight = 500) => { g.font = `${weight} ${size}px ${MONO}`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(s, x, y); };
/** How far apart the wires of a bundle run, in cells. */
export const spread = (bits) => Math.min(0.3, 1.2 / bits);

/** Legs along both edges, each soldered to its pad. */
function legs(b, w, d, def, high = 0.55) {
  for (const [side, list] of [[-1, def.in], [1, def.out]]) for (const [, bits, row] of list ?? []) for (let i = 0; i < bits; i++) {
    const width = bits > 1 ? spread(bits) * 0.62 : 0.42, z = row + 0.5 - d / 2 + (i - (bits - 1) / 2) * spread(bits);
    b.add('tin', leg(side, width, high), side * w / 2, 0, z).add('solder', fillet(width), side * (w / 2 + 0.86), 0, z);
  }
  return b;
}

export function kinds(M) {
  const cache = new Map();
  /** The still pieces of a part, built the first time and shared after that. */
  const still = (key, build, w, d) => {
    if (!cache.has(key)) { const b = new Build(); build(b); cache.set(key, { set: b.done(), shade: contact(w, d) }); }
    const { set, shade } = cache.get(key), g = new Group();
    for (const [mat, geo] of set) { const m = solid(geo, M[mat]); m.userData.shared = true; g.add(m); }
    const c = shade.clone(); c.userData.shared = true; g.add(c);
    return g;
  };
  const own = (geo, mat, x, y, z) => { const m = solid(geo, mat, x, y, z); return m; };
  const shared = (geo, mat, x, y, z) => { const m = solid(geo, mat, x, y, z); m.userData.shared = true; return m; };
  const geo = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };

  /** A black chip with legs, a dimple by pin one, and whatever is lasered on top. */
  const chip = (key, def, etch) => {
    const [w, d] = def.size, g = still(`chip ${key}`, (b) => legs(b.add('epoxy', moulded(w - 0.1, 0.95, d - 0.1), 0, 0.12, 0), w, d, def), w, d);
    g.add(decal(w, d, 64, (c) => {
      const r = c.createRadialGradient(0.68, 0.72, 0.02, 0.62, 0.66, 0.24); r.addColorStop(0, 'rgba(0,0,0,.7)'); r.addColorStop(0.75, 'rgba(0,0,0,.45)'); r.addColorStop(0.88, 'rgba(255,255,255,.22)'); r.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = r; c.beginPath(); c.arc(0.65, 0.69, 0.26, 0, 7); c.fill();
      etch(c, w, d);
    }, 1.075));
    return { g };
  };
  const named = (key, def, name) => chip(key, def, (c, w) => {
    write(c, name, w / 2, 0.98, Math.min(1.02, (w - 2.4) / (name.length * 0.6)));
    for (const [n, , r] of def.in) write(c, n, 0.42, r + 0.5, 0.86, 'left', DIM);
    for (const [n, , r] of def.out) write(c, n, w - 0.42, r + 0.5, 0.86, 'right', DIM);
  });
  const gate = (t, def) => chip(t, def, (c) => { c.translate(1.42, 0.42); c.scale(0.083, 0.083); c.strokeStyle = ETCH; c.lineWidth = 1.8; c.lineCap = c.lineJoin = 'round'; c.stroke(new Path2D(def.icon)); });

  /** A lamp window: dull plastic until it's lit. */
  const lamp = (color, off = 0.2) => { const m = new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0, roughness: 0.35 }), base = new Color(color); return { m, set: (on, k = 1.4) => { m.emissiveIntensity = on ? k : 0; m.color.copy(base).multiplyScalar(on ? 1 : off); } }; };

  return {
    verilog: (p, def) => named(`v ${JSON.stringify([def.size, def.in, def.out])}`, def, p.top || 'verilog'),
    flop: (p, def) => named('flop', def, 'flip-flop'),
    counter: (p, def) => named('counter', def, 'counter'),
    and: (p, def) => gate('and', def), or: (p, def) => gate('or', def), xor: (p, def) => gate('xor', def), not: (p, def) => gate('not', def),

    // A slide switch: folded steel shell, a slot, and a ridged slider.
    switch(p, def) {
      const g = still('switch', (b) => {
        legs(b, 6, 3, def);
        b.add('black', slab(5.5, 0.35, 2.5, 0.1), 0, 0.02, 0);
        b.add('steel', loft(5.4, 2.4, 0.22, [[0.3, 0], [1.0, 0], [1.09, 0.03], [1.14, 0.12]]));
        for (const s of [-1, 1]) b.add('steel', plate([[-0.45, -0.3], [0.45, -0.3], [0.45, 0.3], [-0.45, 0.3]], 0.09), s * 1.6, 0.03, 1.42).add('solder', fillet(0.7), s * 1.6, 0, 1.6);
        b.add('hole', slab(3.7, 0.03, 1.15, 0.08, 0.01), 0, 1.135, 0);
      }, 5.6, 2.6);
      const k = shared(geo('slider', () => { const b = new Build().add('w', loft(1.45, 0.95, 0.08, [[0, 0], [0.55, 0], [0.6, 0.05]])); for (const x of [-0.45, -0.15, 0.15, 0.45]) b.add('w', loft(0.16, 0.95, 0.03, [[0.5, 0], [0.76, 0.02], [0.8, 0.05]]), x); return b.done()[0][1]; }), M.white, 0, 1.0, 0);
      g.add(k);
      let x = null;
      return { g, upd: (r, q) => { const to = q.v ? 1.08 : -1.08; x = x === null ? to : x + (to - x) * 0.35; if (Math.abs(to - x) < 0.01) x = to; k.position.x = x; return x !== to; } };
    },
    // A tact switch: steel lid crimped over a black body.
    button(p, def) {
      const g = still('button', (b) => {
        legs(b, 5, 5, def);
        b.add('black', slab(4.6, 0.75, 4.6, 0.18), 0, 0.04, 0);
        b.add('steel', loft(4.3, 4.3, 0.35, [[0.7, -0.02], [0.98, -0.02], [1.05, 0.02], [1.08, 0.1]]));
        for (const s of [-1, 1]) b.add('steel', slab(0.9, 0.55, 0.08, 0.03, 0.02), 0, 0.3, s * 2.31).add('steel', slab(0.08, 0.55, 0.9, 0.03, 0.02), s * 2.31, 0.3, 0);
        for (const x of [-1, 1]) for (const z of [-1, 1]) b.add('black', turned([[0, 0.14], [0.2, 0.12], [0.29, 0.04], [0.3, 0]], 24), x * 1.62, 1.07, z * 1.62);
        b.add('hole', rod(1.5, 0.02, 48), 0, 1.07, 0);
        b.add('steel', new TorusGeometry(1.52, 0.05, 8, 48).rotateX(Math.PI / 2), 0, 1.09, 0);
      }, 4.6, 4.6);
      const k = shared(geo('plunger', () => turned([[0, 0.9], [0.9, 0.9], [1.24, 0.87], [1.33, 0.78], [1.36, 0]], 56)), M.black, 0, 0.95, 0);
      g.add(k);
      let y = 0.95;
      return { g, upd: (r) => { const to = r.o.y ? 0.55 : 0.95; y += (to - y) * 0.5; if (Math.abs(to - y) < 0.01) y = to; k.position.y = y; return y !== to; } };
    },
    // A crystal: pressed can, welded flange, marking lasered into the nickel.
    clock(p, def) {
      const g = still('clock', (b) => {
        legs(b, 6, 3, def, 0.32);
        b.add('black', slab(5.9, 0.14, 2.9, 1.4, 0.03)).add('nickel', loft(5.7, 2.7, 1.35, [[0.14, 0], [0.26, 0], [0.3, 0.05]]));
        b.add('nickel', loft(5.0, 2.1, 1.05, [[0.28, -0.05], [0.36, 0], [1.05, 0], [1.2, 0.05], [1.28, 0.16], [1.3, 0.3]]));
      }, 5.8, 2.8);
      g.add(decal(5, 2, 60, (c) => write(c, `${p.hz ?? 2} Hz`, 2.5, 1.02, 0.98, 'center', 'rgba(26,30,36,.88)', 600), 1.31));
      return { g };
    },
    // A panel knob: knurled skirt, turned aluminium face, a white line you can read from across the room.
    dial(p, def) {
      const g = still('dial', (b) => { legs(b, 7, 7, def, 0.4); b.add('black', slab(6.8, 0.55, 5.6, 0.35)).add('nickel', rod(1.0, 0.75, 40)); }, 6.8, 5.6), k = new Group();
      const teeth = geo('knurl', () => { const pts = []; for (let i = 0; i < 240; i++) { const a = i / 240 * Math.PI * 2, r = 2.02 + Math.cos(a * 40) * 0.055; pts.push([Math.cos(a) * r, Math.sin(a) * r]); } return plate(pts, 1.15, 0.05); });
      k.add(shared(teeth, M.black, 0, 0.66, 0), shared(geo('skirt', () => turned([[2.05, 0.32], [2.2, 0.26], [2.26, 0.08], [2.2, 0]], 64)), M.black, 0, 0.6, 0));
      const line = shared(geo('pointer', () => slab(0.2, 0.05, 1.35, 0.06, 0.02)), M.white, 0, 1.845, -1.0); k.add(line);
      g.add(k, shared(geo('cap', () => turned([[0, 0.05], [1.62, 0.05], [1.7, 0.03], [1.72, 0]], 64)), M.spun, 0, 1.8, 0));
      line.position.y = 1.86;
      g.add(decal(7, 7, 48, (c) => { for (let i = 0; i < 16; i++) { const a = (-225 + i * 18) * Math.PI / 180, big = i % 5 === 0; c.beginPath(); c.moveTo(3.5 + Math.cos(a) * 2.38, 3.5 + Math.sin(a) * 2.38); c.lineTo(3.5 + Math.cos(a) * (big ? 2.62 : 2.52), 3.5 + Math.sin(a) * (big ? 2.62 : 2.52)); c.strokeStyle = ETCH; c.lineWidth = 0.08; c.stroke(); } }, 0.56));
      return { g, upd: (r, q) => { k.rotation.y = -(-135 + (q.v || 0) * 18) * Math.PI / 180; } };
    },
    // A 5 mm LED: clear coloured epoxy, and inside it the cup with the die and the bond wire you can see in a real one.
    led(p, def) {
      const col = HUE[p.hue] ?? HUE.red, base = new Color(col);
      const g = still('led', (b) => {
        legs(b, 3, 3, def, 0.3);
        b.add('tin', slab(0.5, 0.7, 0.42, 0.05, 0.02), -0.42, 0.1, 0).add('tin', turned([[0.12, 0.72], [0.42, 1.02], [0.5, 1.02], [0.36, 0.62], [0, 0.6]], 28), -0.2, 0, 0).add('tin', slab(0.34, 0.85, 0.36, 0.05, 0.02), 0.52, 0.1, 0);
        const w = []; for (let i = 0; i <= 8; i++) { const t = i / 8; w.push([-0.2 + t * 0.7, 0.8 + Math.sin(t * Math.PI) * 0.45 + t * 0.14]); }
        for (let i = 0; i < 8; i++) { const [ax, ay] = w[i], [bx, by] = w[i + 1], l = Math.hypot(bx - ax, by - ay); b.add('gold', rod(0.028, l, 6).rotateZ(Math.atan2(ax - bx, by - ay)), ax, ay, 0); }
      }, 2.2, 2.2);
      const die = new MeshStandardMaterial({ color: '#C9CDD4', emissive: col, emissiveIntensity: 0 });
      const glass = new MeshPhysicalMaterial({ color: col, roughness: 0.07, clearcoat: 1, clearcoatRoughness: 0.04, transparent: true, opacity: 0.5, emissive: col, emissiveIntensity: 0, envMapIntensity: 1.3 });
      const body = shared(geo('dome', () => turned([[1.38, 0], [1.42, 0.06], [1.42, 0.3], [1.36, 0.36], [1.16, 0.38], [1.14, 0.95], [1.1, 1.24], [0.98, 1.55], [0.76, 1.83], [0.45, 2.02], [0.18, 2.09], [0, 2.1]].reverse(), 48)), glass);
      body.renderOrder = 3; body.userData.mine = true; body.castShadow = false;
      const d = own(slab(0.26, 0.1, 0.26, 0.02, 0.01), die, -0.2, 0.72, 0), spill = halo(col, 6, 0.13, 0.9), core = halo(col, 2.1, 2.16, 0.55);
      g.add(d, body, spill, core);
      return { g, upd: (r) => { const on = !!r.i.a; die.emissiveIntensity = on ? 6 : 0; glass.emissiveIntensity = on ? 0.95 : 0.07; glass.opacity = on ? 0.88 : 0.6; glass.color.copy(base).multiplyScalar(on ? 1 : 0.8); spill.visible = core.visible = on; } };
    },
    // Four windows in one black package.
    bar(p, def) {
      const g = still('bar', (b) => { legs(b, 8, 3, def); b.add('black', moulded(7.7, 1.1, 2.8, 0.1), 0, 0.06, 0); for (let i = 0; i < 4; i++) b.add('hole', slab(1.42, 0.02, 1.92, 0.1, 0.005), -2.7 + i * 1.8, 1.155, 0); }, 7.8, 2.9);
      const win = geo('window', () => slab(1.24, 0.09, 1.74, 0.08, 0.04)), ls = [0, 1, 2, 3].map((i) => { const l = lamp(HUE.amber, 0.22), h = halo(HUE.amber, 1.9, 1.28, 0.34); h.position.x = -2.7 + i * 1.8; const w = shared(win, l.m, h.position.x, 1.16, 0); w.userData.mine = true; g.add(w, h); return [l, h]; });
      return { g, upd: (r) => ls.forEach(([l, h], i) => { const on = !!((r.i.d >> (3 - i)) & 1); l.set(on, 1.25); h.visible = on; }) };
    },
    // Seven segments: light pipes set in a glossy black face.
    digit(p, def) {
      const g = still('digit', (b) => { legs(b, 6, 9, def); b.add('black', slab(5.7, 1.35, 8.7, 0.12, 0.05), 0, 0.05, 0).add('gloss', slab(5.45, 0.05, 8.45, 0.1, 0.02), 0, 1.39, 0); }, 5.8, 8.8), lean = 0.1, on3 = 1.435, ls = {};
      const bar = (long) => plate([[-long, 0], [-long + 0.27, -0.27], [long - 0.27, -0.27], [long, 0], [long - 0.27, 0.27], [-long + 0.27, 0.27]], 0.04, 0.015);
      const across = geo('seg across', () => bar(1.12)), down = geo('seg down', () => { const s = bar(1.28).rotateY(Math.PI / 2), a = s.attributes.position; for (let i = 0; i < a.count; i++) a.setX(i, a.getX(i) - a.getZ(i) * lean); s.computeVertexNormals(); return s; });
      const at = { a: [0, -2.72], b: [1.24, -1.36], c: [1.24, 1.36], d: [0, 2.72], e: [-1.24, 1.36], f: [-1.24, -1.36], g: [0, 0] };
      for (const s in at) { const l = ls[s] = lamp('#F2303C', 0.1), [x, z] = at[s], m = shared('adg'.includes(s) ? across : down, l.m, x - z * lean, on3, z); m.userData.mine = true; m.castShadow = false; g.add(m); }
      const glow = halo('#FF3B46', 5, 1.5, 0.2); g.add(glow);
      return { g, upd: (r) => { for (const s in ls) ls[s].set(SEGMENTS[(r.i.d || 0) & 15].includes(s), 1.05); } };
    },
    // A small full-range speaker: pressed frame, rubber surround, paper cone, metal dust cap.
    speaker(p, def) {
      const g = still('speaker', (b) => {
        legs(b, 7, 7, def, 0.4);
        b.add('steel', turned([[2.55, 0.98], [2.75, 0.95], [3.2, 0.95], [3.3, 0.9], [3.32, 0.8], [3.25, 0.72], [2.9, 0.6], [2.7, 0], [0, 0]], 72));
        b.add('hole', rod(2.7, 0.62, 48)).add('black', slab(0.9, 0.6, 4.4, 0.1), -3.0, 0.03, 0.5);
        for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2; b.add('hole', rod(0.16, 0.02, 20), Math.cos(a) * 3.02, 0.955, Math.sin(a) * 3.02); }
      }, 6.4, 6.4), move = new Group();
      const cone = shared(geo('cone', () => turned([[0.7, -0.42], [0.95, -0.34], [1.0, -0.27], [1.35, -0.17], [1.4, -0.1], [1.75, 0.0], [1.8, 0.07], [2.15, 0.17]], 72)), M.paper);
      const ring = shared(geo('surround', () => new TorusGeometry(2.36, 0.24, 14, 72).rotateX(Math.PI / 2).scale(1, 0.7, 1)), M.rubber, 0, 0.17, 0);
      const cap = shared(geo('dust', () => new SphereGeometry(0.98, 36, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.42, 1)), M.nickel, 0, -0.3, 0);
      move.add(cone, ring, cap); move.position.y = 0.88; g.add(move);
      return { g, upd: (r, q, t) => { move.position.y = 0.88 + (r.i.on ? Math.sin(t * 70) * 0.07 : 0); return !!r.i.on; } };
    },
  };
}
