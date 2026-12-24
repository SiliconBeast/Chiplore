// One transistor, cut out of the silicon and made of glass, so you can watch the channel form as the gate voltage
// moves. How strong the channel is comes from strength(), which the flat drawing and the words use too.
import { Group, InstancedMesh, Matrix4, MeshBasicMaterial, SphereGeometry } from 'three';
import { rng } from '../dive/kit.js';
import { C, LAYER, block, glass, join, matte, metal, solid } from './parts.js';
import { approach } from './orbit.js';
import { VDD, strength } from './mosfet.js';

const SEA = 150, FILM = 170, DEEP = 1.15; // charges in source and drain, charges in the channel, half the depth
const BODY = 110;                        // the other kind of charge, the one the block itself is full of
const L = 0.62;                          // half the channel's length

export async function build(stage) {
  const group = new Group(), dice = rng(4);
  const bulk = glass('#4A6485', 0.3), ends = glass('#2FA874', 0.34), film = ['film', { size: 1.4, bump: 0.5, shade: 0.3 }], poly = metal(LAYER.poly, { metalness: 0.15, roughness: 0.5, grain: film }), oxide = glass('#D9FBEA', 0.55);
  group.add(solid(block(4.8, 1.5, DEEP * 2, 0, -1.5, 0, 0.04), bulk, { cast: false }));
  // Something for the glass block to stand on and throw light at.
  group.add(solid(block(4.8, 0.05, DEEP * 2, 0, -1.56, 0, 0.02), matte('#3A434D', { roughness: 0.6, grain: ['polished', { size: 2 }] })));
  const end = (s) => block(1.42, 0.52, DEEP * 2 - 0.1, s * (L + 0.78), -0.525, 0, 0.12);
  group.add(solid(join([end(-1), end(1)]), ends, { cast: false }));
  group.add(solid(block(L * 2 + 0.2, 0.09, DEEP * 2, 0, 0.004, 0, 0.01), oxide, { cast: false }));
  group.add(solid(block(L * 2 + 0.16, 0.5, DEEP * 2, 0, 0.1, 0, 0.05), poly));
  const plugs = [-1, 1].flatMap((s) => [-0.55, 0.55].map((z) => block(0.42, 0.85, 0.42, s * 1.5, 0, z, 0.03)));
  group.add(solid(join(plugs), metal(LAYER.plug, { metalness: 0.75, grain: film })));
  group.add(solid(join([-1, 1].map((s) => block(0.62, 0.16, DEEP * 2, s * 1.5, 0.85, 0, 0.04))), metal(LAYER.metal1, { metalness: 0.7, grain: film })));
  const channel = matte(C.bright, { emissive: C.bright, emissiveIntensity: 1.1, transparent: true, opacity: 0, depthWrite: false });
  group.add(solid(block(L * 2 + 0.3, 0.1, DEEP * 2 + 0.01, 0, -0.105, 0, 0.02), channel, { cast: false }));

  const ball = new MeshBasicMaterial({ color: '#CFFFE6', toneMapped: false });
  const dots = new InstancedMesh(new SphereGeometry(0.04, 10, 8), ball, SEA + FILM);
  dots.frustumCulled = false; group.add(dots);
  const sea = Array.from({ length: SEA }, (_, i) => ({ x: (i % 2 ? 1 : -1) * (L + 0.2 + dice() * 1.2), y: -0.07 - dice() * 0.38, z: (dice() * 2 - 1) * (DEEP - 0.18), a: dice() * 6.3, b: 0.6 + dice() }));
  const run = Array.from({ length: FILM }, () => ({ f: dice(), z: (dice() * 2 - 1) * (DEEP - 0.14), y: -0.03 - dice() * 0.05, v: 0.8 + dice() * 0.4 }));
  // The block's own charge. A gate voltage first pushes it down and away, and only then does a channel form.
  const own = new MeshBasicMaterial({ color: '#FFD58A', toneMapped: false, transparent: true, opacity: 0.75 }), rest = new InstancedMesh(new SphereGeometry(0.032, 8, 6), own, BODY);
  rest.frustumCulled = false; group.add(rest);
  const body = [];
  while (body.length < BODY) { const x = (dice() * 2 - 1) * 2.25, y = -0.08 - dice() * 1.3; if (Math.abs(x) > L + 0.02 && y > -0.62) continue; body.push({ x, y, z: (dice() * 2 - 1) * (DEEP - 0.12), a: dice() * 6.3, b: 0.5 + dice() }); }
  const mx = new Matrix4();

  let kind = 'n', gate = 0, on = 0, bare = 0, clock = 0;
  const gold = '#FFD58A', mint = '#CFFFE6';
  return {
    group,
    view: { az: 0.42, pol: 1.24, at: [0, -0.4, 0], size: () => [6.2, 4.3], light: 4 },
    labels: [
      { text: () => `Gate ${gate.toFixed(1)} V`, at: () => [0, 0.6, 0] },
      { text: () => (kind === 'n' ? 'Source 0 V' : 'Source 1.8 V'), at: () => [-1.5, 1.01, 0] }, { text: 'Drain', at: () => [1.5, 1.01, 0] },
      { text: () => (strength(kind, gate) ? 'Channel' : ''), at: () => [0.1, -0.12, DEEP], below: true },
    ],
    set(k, volts) {
      kind = k; gate = volts;
      ball.color.set(k === 'n' ? mint : gold); own.color.set(k === 'n' ? gold : mint); ends.color.set(k === 'n' ? '#2FA874' : '#C99233'); bulk.color.set(k === 'n' ? '#4A6485' : '#3E6E62');
      channel.color.set(k === 'n' ? C.bright : C.gold); channel.emissive.set(k === 'n' ? C.bright : C.gold);
      stage.wake();
    },
    update(dt) {
      const to = strength(kind, gate);
      on = approach(on, to, dt, 8); bare = approach(bare, Math.min(1, (kind === 'n' ? gate : VDD - gate) / 0.9), dt, 8); if (dt < 1) clock += dt;
      channel.opacity = on ? 0.25 + on * 0.6 : 0;
      body.forEach((s, i) => {
        // Squeezed towards the bottom under the gate, by less and less towards the sides.
        const deep = 0.55 * bare * Math.max(0, 1 - Math.max(0, Math.abs(s.x) - L * 0.7) / 0.5), y = -1.42 + ((s.y + 1.42) * (1.42 - deep)) / 1.42;
        mx.makeTranslation(s.x + Math.sin(clock * s.b + s.a) * 0.04, y + Math.cos(clock * s.b * 1.2 + s.a) * 0.03, s.z + Math.sin(clock * s.b * 0.7 + s.a * 2) * 0.04);
        rest.setMatrixAt(i, mx);
      });
      rest.instanceMatrix.needsUpdate = true;
      sea.forEach((s, i) => {
        mx.makeTranslation(s.x + Math.sin(clock * s.b + s.a) * 0.05, s.y + Math.cos(clock * s.b * 1.3 + s.a) * 0.03, s.z + Math.sin(clock * s.b * 0.8 + s.a * 2) * 0.05);
        dots.setMatrixAt(i, mx);
      });
      run.forEach((r, i) => {
        if (!stage.still && dt < 1) r.f = (r.f + dt * r.v * 0.55) % 1;
        const s = i / FILM < on ? Math.min(1, r.f * 12, (1 - r.f) * 12) : 0;
        mx.makeScale(s, s, s).setPosition(-L - 0.25 + r.f * (L * 2 + 0.5), r.y, r.z);
        dots.setMatrixAt(SEA + i, mx);
      });
      dots.instanceMatrix.needsUpdate = true;
      return !stage.still; // charge never sits still
    },
  };
}
