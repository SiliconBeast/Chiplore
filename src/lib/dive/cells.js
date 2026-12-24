// Level 3: standard cells. 1 unit = 4 µm. Rows are 0.68 units (2.72 µm) tall, the height of the cells in
// the open SkyWater 130 nm library. The inverter at the origin is left out: that one is level 4.
import { BufferAttribute, Color, Group, Mesh, PlaneGeometry, RepeatWrapping } from 'three';
import { Nets } from './nets.js';
import { LEVELS, ramp, ratio } from './rig.js';
import { LOGIC } from './die.js';
import { C, LAYER, boxes, join, material, mesh, painted, ribbon, rng, sheen } from './kit.js';

export const ROW = 0.68, POLY = 0.115;
const ROWS = 14, HALF = 10.2;              // modelled in full this far out; a texture beyond
const TILE = 12 * ROW;
const M1 = 0.11, M1H = 0.03;

/** One row of cells: widths in poly pitches. Leaves room for the inverter in row 0. */
function fill(r, from, to) {
  const out = [];
  for (let x = from; x < to - 0.2;) {
    let n = [1, 2, 2, 3, 3, 4, 6][(r() * 7) | 0], w = (n + 2) * POLY;
    if (x + w > to) { n = Math.floor((to - x) / POLY + 1e-6) - 2; w = (n + 2) * POLY; if (n < 1) break; }
    out.push({ x: x + w / 2, w, n });
    x += w;
  }
  return out;
}

function tile(g, W) {
  const k = W / TILE, r = rng(21);
  g.fillStyle = '#2A353E'; g.fillRect(0, 0, W, W);
  for (let i = 0; i < 12; i++) {
    const mid = (i + 0.5) * ROW, up = i % 2 ? -1 : 1;
    for (const c of fill(r, 0, TILE)) {
      const box = (x, z, w, d, col) => { g.fillStyle = col; g.fillRect((c.x + x - w / 2) * k, (mid + up * z - d / 2) * k, w * k, d * k); };
      box(0, -0.145, c.w - 0.12, 0.22, '#2B6F56'); box(0, 0.165, c.w - 0.12, 0.16, '#2B6F56');
      for (let f = 0; f < c.n; f++) box((f - (c.n - 1) / 2) * POLY, 0, 0.038, 0.55, '#96606F');
      for (let f = 0; f <= c.n; f++) if (r() < 0.6) box((f - c.n / 2) * POLY, r() < 0.5 ? -0.17 : 0.17, 0.045, 0.26, '#8C98BA');
    }
    g.fillStyle = '#8C98BA'; g.fillRect(0, (i * ROW - 0.06) * k, W, 0.12 * k);
  }
  g.fillStyle = '#8C98BA'; g.fillRect(0, W - 0.06 * k, W, 0.06 * k);
}

export function buildCells(cut) {
  const group = new Group();
  const r = rng(77);
  const list = [], metals = [], push = (...b) => (b[6] === LAYER.metal1 || b[6] === LAYER.plug ? metals : list).push(b);
  const edge = (ROWS + 0.5) * ROW;
  const spots = [];                       // where upper wires may land: [x, z]
  for (let row = -ROWS; row <= ROWS; row++) {
    const z = row * ROW, up = row % 2 ? -1 : 1;
    const half = (3 * POLY) / 2;
    const cells = row ? fill(r, -HALF, HALF) : [...fill(r, -HALF, -half), ...fill(r, half, HALF)];
    for (const c of cells) {
      push(c.w - 0.12, 0.006, 0.22, c.x, 0.002, z - up * 0.145, LAYER.active);
      push(c.w - 0.12, 0.006, 0.16, c.x, 0.002, z + up * 0.165, LAYER.active);
      for (let f = 0; f < c.n; f++) push(0.038, 0.045, 0.55, c.x + (f - (c.n - 1) / 2) * POLY, 0.007, z, LAYER.poly);
      for (let f = 0; f <= c.n; f++) {
        const x = c.x + (f - c.n / 2) * POLY, k = r();
        if (k < 0.3) push(0.042, M1H, 0.24, x, M1, z - up * 0.22, LAYER.metal1);           // to the supply
        else if (k < 0.55) push(0.042, M1H, 0.2, x, M1, z + up * 0.24, LAYER.metal1);      // to ground
        else if (k < 0.8) { push(0.042, M1H, 0.36, x, M1, z, LAYER.metal1); spots.push([x, z]); } // an output, joining both
        if (k < 0.8) { push(0.04, M1, 0.04, x, 0.004, z - up * 0.14, LAYER.plug); push(0.04, M1, 0.04, x, 0.004, z + up * 0.165, LAYER.plug); }
      }
    }
  }
  for (let row = -ROWS; row <= ROWS + 1; row++) push(2 * HALF, M1H, 0.12, 0, M1, (row - 0.5) * ROW, LAYER.metal1);
  const flesh = material({ roughness: 0.5, metalness: 0.1, grain: ['film', { close: true, size: 0.5, bump: 0.4, shade: 0.3 }] }, { cut });
  const wiring = material({ roughness: 0.38, metalness: 0.7, grain: ['film', { close: true, size: 0.9, bump: 0.3, shade: 0.2 }] }, { cut });
  group.add(boxes(list, flesh), boxes(metals, wiring));

  // Bare silicon under the modelled patch, and a repeating picture of the same cells out to the block's edge.
  const bare = material({ color: '#2A353E', roughness: 0.55, metalness: 0.2, grain: ['polished', { close: true, size: 0.8 }] }, { cut });
  const floor = new Mesh(new PlaneGeometry(2 * HALF, 2 * edge).rotateX(-Math.PI / 2), bare);
  floor.receiveShadow = true; group.add(floor);
  const map = painted(2048, 2048, tile, 16);
  map.wrapS = map.wrapT = RepeatWrapping;
  const far = sheen(material({ map, roughness: 0.5, metalness: 0.15 }, { cut }), 0.1);
  // From far off the rows blur into one green. Placement regions and the power grid keep it reading as a chip.
  const rowsOnly = far.onBeforeCompile;
  far.onBeforeCompile = (sh) => {
    rowsOnly(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      vec2 cell = floor(vMapUv / vec2(2.5, 1.5)), grid = abs(fract(vMapUv / 5.0) - 0.5);
      float shade = fract(sin(dot(cell, vec2(12.99, 78.23))) * 43758.5), wide = smoothstep(0.02, 0.2, fwidth(vMapUv.x));
      float light = dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2));
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.22, 0.86, 0.6), vec3(0.62, 0.72, 0.5), fract(shade * 7.0)) * light * (0.6 + 0.7 * shade), wide * 0.9);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.47, 0.4), wide * 0.6 * step(0.482, max(grid.x, grid.y)));`);
  };
  far.customProgramCacheKey = () => 'dive-far';
  const k = 1 / ratio(3), [sx, , sz] = LEVELS[3].slot, [lx, lz, lw, ld] = LOGIC;
  const x0 = (lx - lw / 2 - sx) * k, x1 = (lx + lw / 2 - sx) * k, z0 = (lz - ld / 2 - sz) * k, z1 = (lz + ld / 2 - sz) * k;
  const parts = [[x0, x1, z0, -edge], [x0, x1, edge, z1], [x0, -HALF, -edge, edge], [HALF, x1, -edge, edge]].map(([a, b, c, d]) => {
    const g = new PlaneGeometry(b - a, d - c).rotateX(-Math.PI / 2).translate((a + b) / 2, 0, (c + d) / 2);
    const p = g.attributes.position, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { uv[2 * i] = p.getX(i) / TILE; uv[2 * i + 1] = 1 - (p.getZ(i) + ROW / 2) / TILE; }
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    return g;
  });
  group.add(mesh(join(parts), far, { cast: false }));
  // The modelled patch wears the same picture until we are close enough to tell the difference.
  const skin = far.clone(); skin.onBeforeCompile = far.onBeforeCompile; skin.customProgramCacheKey = far.customProgramCacheKey;
  skin.transparent = true; skin.clippingPlanes = far.clippingPlanes;
  const cover = new PlaneGeometry(2 * HALF, 2 * edge).rotateX(-Math.PI / 2).translate(0, 0.16, 0);
  for (let i = 0, p = cover.attributes.position; i < p.count; i++) cover.attributes.uv.setXY(i, p.getX(i) / TILE, 1 - (p.getZ(i) + ROW / 2) / TILE);
  const patch = mesh(cover, skin, { cast: false });
  group.add(patch);

  // The routing above: purple layer runs across the rows, blue layer along them. It lifts off as we go in.
  const wires = [];
  const clear = (x, z) => Math.abs(x) > 0.5 || Math.abs(z) > 0.6;
  for (let tries = 0; wires.length < 46 && tries < 4000; tries++) {
    const [ax, az] = spots[(r() * spots.length) | 0], [bx, bz] = spots[(r() * spots.length) | 0];
    const dx = Math.abs(ax - bx), dz = Math.abs(az - bz);
    if (dx < 0.8 || dx > 5 || dz < 0.6 || dz > 3.5 || Math.hypot(ax, az) > 7) continue;
    if (!clear(ax, 0) || (Math.abs(az) < 0.5 && ax * bx < 0) || (Math.abs(bz) < 0.5 && ax * bx < 0)) continue;
    if (wires.some((w) => Math.abs(w.a[0] - ax) < 0.09 || Math.abs(w.b[1] - bz) < 0.09)) continue;
    wires.push({ a: [ax, az], b: [bx, bz] });
  }
  const nets = new Nets(wires.map((_, i) => `n${i}`), 5);
  const upper = new Group();
  const over = (color) => material({ color, metalness: 0.7, roughness: 0.36, transparent: true, grain: ['film', { close: true, size: 0.9, bump: 0.3, shade: 0.2 }] }, { nets });
  const lower = over(LAYER.metal2), higher = over(LAYER.metal1), via = material({ color: '#D5DAE3', metalness: 0.7, roughness: 0.4, transparent: true });
  upper.add(mesh(join(wires.map((w, i) => ribbon([w.a, [w.a[0], w.b[1]]], 0.05, 0.035, 0.22, i))), lower));
  const along = wires.map((w, i) => {
    const g = ribbon([[w.a[0], w.b[1]], w.b], 0.05, 0.035, 0.32, i), n = g.attributes.aNet, d = Math.abs(w.a[1] - w.b[1]);
    for (let j = 0; j < n.count; j++) n.setX(j, n.getX(j) + d); // the edge carries on from the first piece
    return g;
  });
  upper.add(mesh(join(along), higher));
  upper.add(boxes(wires.flatMap((w) => [[0.05, 0.09, 0.05, w.a[0], 0.13, w.a[1]], [0.06, 0.11, 0.06, w.a[0], 0.23, w.b[1]], [0.05, 0.2, 0.05, w.b[0], 0.13, w.b[1]]]), via));
  group.add(upper);

  // The cell we are heading for.
  const hw = (3 * POLY) / 2 + 0.02, hz = ROW / 2 + 0.02;
  const frame = material({ color: C.bright, emissive: C.bright, emissiveIntensity: 0.9, transparent: true });
  const marker = mesh(ribbon([[-hw, -hz], [hw, -hz], [hw, hz], [-hw, hz], [-hw, -hz]], 0.016, 0.01, 0.16), frame, { cast: false });
  group.add(marker);

  const white = new Color('#ffffff'), dim = new Color('#8d97a8');
  return {
    group, nets,
    labels: [
      { text: 'One inverter', at: [0, 0.2, -0.36] }, { text: 'Power rail', at: [-1.2, 0.15, 0.34] }, { text: 'Wiring', at: [0.9, 0.4, -1.3] },
    ],
    update(now, z) {
      skin.opacity = 1 - ramp(z, 2.55, 2.85); patch.visible = skin.opacity > 0;
      const lift = ramp(z, 3.05, 3.6), focus = ramp(z, 3.3, 3.95);
      upper.position.y = lift * 2.6; upper.visible = lift < 1 && skin.opacity < 1;
      lower.opacity = higher.opacity = via.opacity = (1 - lift) * (1 - skin.opacity);
      frame.opacity = ramp(z, 2.5, 2.85) * (1 - ramp(z, 3.2, 3.6)); marker.visible = frame.opacity > 0; // unseen, it would still hide what's behind it
      flesh.color.copy(white).lerp(dim, focus);
      wiring.color.copy(white).lerp(dim, focus);
      far.color.copy(white).lerp(dim, focus);
    },
  };
}
