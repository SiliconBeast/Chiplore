// The reel as a solid thing: chips in carrier tape, one per day, fed past you a pocket at a time. The film
// is still on over the days that aren't out yet. Same information as the flat drawing (reel.js).
import { CylinderGeometry, DoubleSide, Group, MeshBasicMaterial, PlaneGeometry, Raycaster, SphereGeometry, Vector2 } from 'three';
import { painted } from '../dive/kit.js';
import { block, glass, join, matte, metal, solid } from '../figures3d/parts.js';
import { approach } from '../figures3d/orbit.js';
import { LAMP } from './reel.js';

const PITCH = 3, SIDE = 7, LONG = PITCH * (SIDE * 2 + 3), DEEP = 0.62;

/** The top of a chip: its day, laser-marked. */
function face(day, on, blank) {
  return painted(320, 400, (g, w, h) => {
    g.fillStyle = '#222428'; g.fillRect(0, 0, w, h);
    if (blank) return;
    g.fillStyle = on ? '#E7EAF0' : '#8A94A6'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `900 ${day > 99 ? 130 : 176}px "Doto Variable", monospace`; g.fillText(String(day), w / 2, h * 0.58);
  });
}

/** The film: flat over the closed pockets, then rolled back on itself where it's been peeled. */
function film() {
  const g = new PlaneGeometry(1, 2.7, 60, 1).rotateX(-Math.PI / 2), p = g.attributes.position, R = 0.55, TURN = 3.7;
  for (let i = 0; i < p.count; i++) {
    const s = (p.getX(i) + 0.5) * (LONG / 2 + R * TURN) - R * TURN; // length along the film from where it lifts off
    if (s >= 0) p.setXY(i, s, 0); else { const a = -s / R; p.setXY(i, -Math.sin(a) * R, R - Math.cos(a) * R); }
  }
  g.computeVertexNormals();
  return g;
}

export async function build(stage) {
  await document.fonts.load('900 40px "Doto Variable"', '0123456789').catch(() => {});
  const group = new Group(), tape = matte('#26282C', { roughness: 0.48, grain: ['mould', { size: 2.4, bump: 0.7, shade: 0.25 }] }), dark = new MeshBasicMaterial({ color: '#0A0F16' });
  // What doesn't change as it moves: the floor and the two edges.
  group.add(solid(join([block(LONG, 0.1, 2.7, 0, -DEEP - 0.1, 0, 0.02), block(LONG, DEEP + 0.1, 1.1, 0, -DEEP - 0.1, -1.85, 0.05), block(LONG, DEEP + 0.1, 0.45, 0, -DEEP - 0.1, 1.55, 0.05)]), tape));

  const body = block(1.5, 0.42, 1.95, 0, 0, 0, 0.06), at = body.attributes.position, uv = body.attributes.uv;
  for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i) / 1.5 + 0.5, 0.5 - at.getZ(i) / 1.95);
  const legs = join([-1, 1].flatMap((s) => [-0.66, -0.22, 0.22, 0.66].flatMap((z) => [block(0.16, 0.06, 0.2, s * 0.82, 0.16, z, 0.01), block(0.06, 0.24, 0.2, s * 0.91, -0.02, z, 0.01), block(0.18, 0.06, 0.2, s * 1.0, -0.04, z, 0.01)])));
  const rib = block(0.62, DEEP, 2.7, PITCH / 2, -DEEP, 0, 0.04), hole = new CylinderGeometry(0.27, 0.27, 0.012, 28), dot = new SphereGeometry(0.11, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  const tin = metal('#CDD0D3', { metalness: 0.88, roughness: 0.32, grain: ['plated', { size: 0.8 }] });

  const slots = [...Array(SIDE * 2 + 1)].map(() => {
    const g = new Group(), chip = new Group();
    g.add(solid(rib, tape));
    for (const x of [-PITCH / 4, PITCH / 4]) { const h = solid(hole, dark, { cast: false, receive: false }); h.position.set(x, 0.002, -1.9); g.add(h); }
    const top = matte('#ffffff', { roughness: 0.66, grain: ['mould', { size: 1.6, bump: 1.6, shade: 0.4 }] }), lamp = matte('#3A4A5E', { emissiveIntensity: 0 }), light = solid(dot, lamp, { cast: false });
    light.position.set(-0.52, 0.415, -0.74);
    chip.add(solid(body, top), solid(legs, tin), light); chip.position.y = -DEEP + 0.04;
    g.add(chip); group.add(g);
    return { g, chip, top, lamp, day: null, key: '', lift: 0, spin: 0 };
  });
  const cover = solid(film(), glass('#BFD4EE', 0.2, { side: DoubleSide, roughness: 0.15, metalness: 0.1 }), { cast: false, receive: false });
  cover.position.y = 0.02; group.add(cover);

  let day = 0, now = null, look = () => 'none', last = 0, show = null;
  const dress = (s) => {
    const l = s.day < 1 ? 'none' : look(s.day), on = s.day === day, key = `${s.day}/${l}/${on}`;
    if (key === s.key) return;
    s.key = key; s.chip.visible = l !== 'none';
    s.top.map?.dispose(); s.top.map = face(s.day, on, l === 'sealed'); s.top.needsUpdate = true;
    const c = LAMP[l] ?? '#3A4A5E';
    s.lamp.color.set(c); s.lamp.emissive.set(c); s.lamp.emissiveIntensity = l === 'won' || l === 'clean' ? 1.4 : 0;
  };

  const model = {
    group, onPick: null, labels: [],
    view: { az: 0, pol: 0.72, at: [0, 0, -0.1], range: [0.25, 1.2], light: 12, size: () => [4, 4.9] },
    show(d, f) {
      look = f;
      if (now == null) now = d - (stage.still ? 0 : 3); // it feeds in when the page opens
      day = d; last = d; while (look(last + 1) !== 'sealed') last++;
      stage.wake();
    },
    /** The day's chip comes up out of its pocket and turns over once; a lost one only shrugs. */
    celebrate(d, won) { if (!stage.still) show = { day: d, won, t: 0 }; stage.wake(); },
    click(point) {
      const ray = new Raycaster(); ray.setFromCamera(new Vector2(point.x, point.y), stage.camera);
      const hit = ray.intersectObjects(slots.filter((s) => s.chip.visible).map((s) => s.chip), true)[0], s = hit && slots.find((o) => o.chip === hit.object.parent);
      if (s && look(s.day) !== 'sealed') model.onPick?.(s.day);
    },
    update(dt) {
      now = Math.abs(day - now) > SIDE * 2 ? day : approach(now, day, dt, 5);
      const mid = Math.round(now);
      let busy = now !== day;
      if (show && (show.t += dt) > 1.5) show = null;
      slots.forEach((s) => {
        // Each slot keeps its day while that's in view, so only the ones that come round the end change.
        if (s.day == null || Math.abs(s.day - mid) > SIDE) { const taken = new Set(slots.map((o) => o.day)); for (let d = mid - SIDE; d <= mid + SIDE; d++) if (!taken.has(d)) { s.day = d; break; } }
        dress(s);
        s.g.position.x = (s.day - now) * PITCH;
        const up = s.day === day ? 0.62 : 0;
        s.lift = approach(s.lift, up, dt, 7); if (s.lift !== up) busy = true;
        let y = s.lift, rx = 0, rz = 0;
        if (show?.day === s.day) {
          const f = Math.min(1, show.t / 1.4), ease = f * f * (3 - 2 * f), hop = Math.sin(f * Math.PI);
          if (show.won) { y += hop * 0.9; rx = -ease * Math.PI * 2; } else rz = Math.sin(f * Math.PI * 5) * 0.12 * (1 - f);
        }
        s.chip.position.y = -DEEP + 0.04 + y; s.chip.rotation.set(rx, 0, rz);
      });
      cover.position.x = (last + 0.5 - now) * PITCH + 0.35;
      return busy || !!show;
    },
  };
  return model;
}
