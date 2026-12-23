// The roadmaps board (routes.js) as a solid thing: bare copper for the role you picked, mask over the others,
// a lamp per unit in the colour of what you've earned, and a green trace as far as you've got.
import { Color, CylinderGeometry, Group, PlaneGeometry, SphereGeometry, MeshBasicMaterial, Vector3 } from 'three';
import { painted, ribbon } from '../dive/kit.js';
import { C, Charge, block, join, matte, metal, solid } from './parts.js';
import { approach } from './orbit.js';
import { BOARD, laneAt, plan } from './routes.js';

const TOP = 0.02, PRINT = { rtl: 'RTL', dv: 'VERIFY', pd: 'LAYOUT', fpga: 'FPGA', hw: 'PCB', fw: 'EMBEDDED' };

export function makeBuild(roles, narrow) {
  return async function build(stage) {
    await document.fonts.load('900 40px "Doto Variable"', 'CHIPLORE').catch(() => {});
    const lanes = plan(roles), group = new Group();
    group.add(solid(block(BOARD.w, 0.34, BOARD.d, 0, -0.36, 0, 0.1), matte('#12583C', { roughness: 0.42 })));
    group.add(solid(block(BOARD.w - 0.02, 0.1, BOARD.d - 0.02, 0, -0.24, 0, 0.03), matte('#8F8D62')));
    // Printed on the board: where you start.
    const ink = painted(1024, 160, (g) => { g.fillStyle = '#fff'; g.font = '900 92px "Doto Variable", monospace'; g.textBaseline = 'middle'; g.fillText('CHIPLORE ROADMAPS', 8, 84); });
    group.add(solid(new PlaneGeometry(4.6, 0.72).rotateX(-Math.PI / 2).translate(-6.6, TOP + 0.004, BOARD.d / 2 - 0.42), matte('#C9E8D8', { map: ink, alphaMap: ink, transparent: true, depthWrite: false }), { cast: false }));

    const bare = new Color('#EDB04A'), covered = new Color('#1F7A53'), lit = new Color('#3FE093'), dark = new Color('#26313F');
    const fingers = metal(C.gold, { metalness: 0.8, roughness: 0.3 }), legs = metal('#C9D0DB', { metalness: 0.75 });
    group.add(solid(join(lanes.map((l) => block(0.72, 0.03, 0.32, -10.9, 0, l.path[0][1], 0.01))), fingers));
    for (const side of [-1, 1]) for (const z of [-1, 1]) {
      const ring = solid(new CylinderGeometry(0.3, 0.3, 0.03, 32).translate(side * (BOARD.w / 2 - 0.5), TOP, z * (BOARD.d / 2 - 0.5)), fingers);
      const hole = solid(new CylinderGeometry(0.17, 0.17, 0.035, 32).translate(side * (BOARD.w / 2 - 0.5), TOP + 0.002, z * (BOARD.d / 2 - 0.5)), new MeshBasicMaterial({ color: C.bg }), { cast: false });
      group.add(ring, hole);
    }

    const roads = lanes.map((l) => {
      const flat = (pts) => ribbon(pts, 0.17, 0.05, 0);
      const runs = l.runs.map((pts) => { const m = solid(flat(pts), metal('#fff', { metalness: 0.55, roughness: 0.36 })); group.add(m); return m; });
      const vias = l.vias.map(([x, z]) => { const m = solid(new CylinderGeometry(0.24, 0.24, 0.07, 32).translate(x, 0.035, z), metal('#fff', { metalness: 0.55, roughness: 0.34 })); group.add(m); return m; });
      group.add(solid(join(l.vias.map(([x, z]) => new CylinderGeometry(0.1, 0.1, 0.096, 24).translate(x, 0.048, z))), new MeshBasicMaterial({ color: '#0B1A14' }), { cast: false }));
      const lamps = l.lamps.map((row) => row.map(([x, z]) => {
        group.add(solid(join([block(0.09, 0.09, 0.22, x - 0.15, 0, z, 0.02), block(0.09, 0.09, 0.22, x + 0.15, 0, z, 0.02)]), legs), solid(block(0.24, 0.08, 0.2, x, 0, z, 0.02), matte('#D9DED2')));
        const m = solid(new SphereGeometry(0.11, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2).translate(x, 0.075, z), matte('#4A586B', { emissiveIntensity: 0 }), { cast: false });
        group.add(m); return m;
      }));
      // The job at the end of the road.
      const [cx, cz] = l.chip, body = matte('#151C26', { roughness: 0.45 });
      group.add(solid(block(1.9, 0.26, 0.74, cx, 0.06, cz, 0.04), body));
      group.add(solid(join([-1, 1].flatMap((s) => [-0.72, -0.36, 0, 0.36, 0.72].map((x) => block(0.13, 0.12, 0.1, cx + x, 0, cz + s * 0.41, 0.02)))), legs));
      const name = painted(512, 160, (g, w, h) => { g.fillStyle = '#fff'; g.font = '900 104px "Doto Variable", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(PRINT[l.id] ?? l.id.toUpperCase(), w / 2, h / 2 + 6, w - 20); });
      const label = matte('#ffffff', { map: name, alphaMap: name, transparent: true, depthWrite: false, emissive: '#ffffff', emissiveMap: name, emissiveIntensity: 0 });
      const face = new PlaneGeometry(1.7, 0.53).rotateX(-Math.PI / 2);
      group.add(solid(face.translate(cx, 0.324, cz), label, { cast: false }));
      return { ...l, spots: l.vias, runs, vias, lamps, label, body, on: 0 };
    });

    const pulse = new Charge('#F4FFF9', 14, 0.07); pulse.life = 4.2;
    group.add(pulse.mesh);
    let picked = roads[0], state = {}, next = 0;
    const send = () => pulse.send(picked.path.map(([x, z]) => [x, 0.1, z]));
    const model = {
      group, onPick: null,
      view: narrow
        ? { az: -Math.PI / 2 + 0.12, pol: 0.98, at: [-0.4, 0, 0], size: () => [9.4, 13.4], range: [0.2, 1.35], light: 13 }
        : { az: 0.1, pol: 0.78, at: [0, 0, 0.45], size: () => [27.6, 7.6], range: [0.05, 1.35], light: 13 },
      labels: [
        { text: 'You', at: () => [-10.9, 0.05, picked.path[0][1]] },
        { text: () => (narrow ? roles.find((r) => r.id === picked.id).name : ''), at: () => [picked.chip[0], 0.3, picked.chip[1]] },
        ...[0, 1, 2, 3, 4, 5].map((s) => ({ text: () => roles.find((r) => r.id === picked.id).stages[s]?.name ?? '', at: () => picked.spots[s] && [picked.spots[s][0], 0.08, picked.spots[s][1]] })),
      ],
      /** state: { [role]: { done: [bool per stage], colours: [[css colour or null per unit]] } } */
      set(progress) { state = progress; for (const r of roads) r.lamps.forEach((row, s) => row.forEach((m, u) => { const c = state[r.id]?.colours[s]?.[u]; m.material.color.set(c ?? '#4A586B'); m.material.emissive.set(c ?? '#000000'); m.material.emissiveIntensity = c ? 0.9 : 0; })); stage.wake(); },
      pick(id) { picked = roads.find((r) => r.id === id) ?? picked; next = 0; if (!stage.still) send(); stage.wake(); },
      click({ x, y }) {
        const o = stage.camera.position.clone(), d = new Vector3(x, y, 0.5).unproject(stage.camera).sub(o);
        const k = -o.y / d.y, id = laneAt(lanes, o.x + d.x * k, o.z + d.z * k);
        if (id) model.onPick?.(id);
      },
      update(dt) {
        let busy = false;
        for (const r of roads) {
          const to = r === picked ? 1 : 0;
          r.on = approach(r.on, to, dt, 7); busy ||= r.on !== to;
          const done = state[r.id]?.done ?? [];
          const paint = (m, green) => {
            m.material.color.copy(covered).lerp(bare, r.on); if (green) m.material.color.lerp(lit, 0.35 + r.on * 0.5);
            m.material.emissive.copy(lit).multiplyScalar(green ? 0.12 + r.on * 0.3 : 0);
            m.position.y = r.on * 0.02;
          };
          r.runs.forEach((m, s) => paint(m, s < r.vias.length ? done[s] : done.length && done.every(Boolean)));
          r.vias.forEach((m, s) => paint(m, done[s]));
          r.label.color.copy(dark).lerp(new Color('#ffffff'), 0.45 + r.on * 0.55); r.label.emissiveIntensity = r.on * 0.45;
        }
        if (!stage.still && dt < 1) { next += dt; if (next > 5) { next = 0; send(); } pulse.step(dt * 0.42); }
        return busy || !stage.still;
      },
    };
    return model;
  };
}
