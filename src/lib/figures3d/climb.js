// The roadmaps: each stage is a step with a small working model on it, and the last step holds what you'd make.
// A signal climbs the wires, and each model does its job when the signal gets there. (docs/figures3d.md)
import { Color, CylinderGeometry, Group, Mesh, MeshBasicMaterial, Raycaster, SphereGeometry, Vector2 } from 'three';
import { focus, tube } from '../dive/kit.js';
import { climb } from '../../data/climb.js';
import * as icons from './models.js';
import * as props from './props.js';
import { alongPath, approach, clamp } from './orbit.js';
import { C, block, join, matte, metal, solid } from './parts.js';
import { STEP, steps, upNext, wire } from './steps.js';

const MODELS = { ...icons.MODELS, ...props.PROPS }, START = { ...icons.START, ...props.PROP_START }, { FIT, LOOP } = icons;
const HOP = 0.75, REST = 1.6; // seconds along a wire, and at the top before the next signal

export function makeBuild(roles, narrow) {
  return async function build(stage) {
    focus.value.set(10, 1e5, 1e6); // the dive's spotlight fades with distance; not here
    const group = new Group(), made = new Map(), state = {};
    const slab = '#2B3950', edge = '#3A4A5E';

    /** Everything for one role, built the first time it's picked. */
    function road(id) {
      if (made.has(id)) return made.get(id);
      const role = roles.find((r) => r.id === id), plan = climb[id], names = [...plan.steps, plan.top], spots = steps(names.length, narrow), root = new Group();
      const list = spots.map((s, i) => {
        const g = new Group(), body = matte(slab, { roughness: 0.62, grain: ['ceramic', { size: 1.6, shade: 0.35 }] }), rim = matte(edge, { emissiveIntensity: 0 });
        const base = solid(block(s.w, STEP.h, s.d, 0, -STEP.h, 0, 0.12), body);
        g.add(base, solid(block(s.w + 0.06, 0.07, s.d + 0.06, 0, -STEP.h - 0.02, 0, 0.03), rim, { cast: false }));
        const units = role.stages[i]?.units ?? [], lamps = units.map((_, u) => {
          const m = matte('#56657B', { emissiveIntensity: 0 });
          g.add(solid(new CylinderGeometry(0.11, 0.11, 0.08, 24).rotateX(Math.PI / 2).translate((u - (units.length - 1) / 2) * 0.42, -STEP.h / 2 + 0.02, s.d / 2 + 0.02), m, { cast: false }));
          return m;
        });
        const model = MODELS[names[i]](), rest = START[names[i]] ?? 0;
        model.g.scale.setScalar((FIT[names[i]] ?? 1) * s.scale * 0.9); model.g.position.set(0, 0.01, -0.12);
        model.play(rest); g.add(model.g); root.add(g);
        return { ...s, g, base, body, rim, lamps, model, rest, run: Infinity, lift: 0 };
      });
      const wires = list.slice(1).map((s, i) => {
        const path = wire(list[i], s, narrow), m = metal('#5B6B82', { emissiveIntensity: 0, metalness: 0.7, grain: ['brushed', { size: 1, bump: 0.4 }] });
        const ends = [path[0], path.at(-1)].map(([x, y, z]) => new CylinderGeometry(0.15, 0.15, 0.06, 24).translate(x, y + 0.02, z));
        root.add(solid(tube(path, 0.055, 0, 10), m), solid(join(ends), m, { cast: false }));
        return { path, m };
      });
      const r = { id, role, plan, root, list, wires, enter: stage.still ? 1 : 0 };
      made.set(id, r); return r;
    }

    const spark = new Mesh(new SphereGeometry(0.13, 20, 14), new MeshBasicMaterial({ color: '#F4FFF9', toneMapped: false })); spark.visible = false; group.add(spark);
    let now = road(roles[0].id), coming = null, leave = 0, over = -1, trip = { leg: -1, t: 0 };
    group.add(now.root);
    const go = (s) => { if (s.run > LOOP) s.run = 0; };
    const count = () => now.list.length;

    function paint(r) {
      const p = state[r.id], done = p?.done ?? [], next = p ? upNext(done, p.empty) : -1;
      r.list.forEach((s, i) => {
        const at = i < r.list.length - 1, is = at ? done[i] : done.length && done.every(Boolean);
        const c = is ? C.green : i === next ? C.gold : null;
        s.rim.color.set(c ?? edge); s.rim.emissive.set(c ?? '#000000'); s.rim.emissiveIntensity = c ? 0.75 : 0;
        s.lamps.forEach((m, u) => { const l = p?.colours[i]?.[u]; m.color.set(l ?? '#56657B'); m.emissive.set(l ?? '#000000'); m.emissiveIntensity = l ? 0.9 : 0; });
      });
      r.wires.forEach((w, i) => { const c = done[i] ? C.green : i === next ? C.gold : '#5B6B82'; w.m.color.set(c); w.m.emissive.set(c); w.m.emissiveIntensity = c === '#5B6B82' ? 0 : 0.25; });
    }

    // Which step is under the pointer.
    const ray = new Raycaster(), spot = new Vector2(), canvas = stage.renderer.domElement;
    const hit = (x, y) => { ray.setFromCamera(spot.set(x, y), stage.camera); const h = ray.intersectObjects(now.list.map((s) => s.g), true)[0]; return h ? now.list.findIndex((s) => { let o = h.object; while (o && o !== s.g) o = o.parent; return !!o; }) : -1; };
    const point = (i) => { if (i === over) return; over = i; canvas.style.cursor = i >= 0 ? 'pointer' : ''; if (i >= 0 && !stage.still) go(now.list[i]); stage.wake(); };
    canvas.addEventListener('pointermove', (e) => { if (e.buttons) return; const r = canvas.getBoundingClientRect(); point(hit(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2)); });
    canvas.addEventListener('pointerleave', () => point(-1));

    const most = 1 + Math.max(...roles.map((r) => r.stages.length));
    const model = {
      group, onPick: null,
      view: narrow
        ? { az: 0.12, pol: 0.86, at: [0, -1.1, 0], size: () => [7.9, count() * 2.75 + 2.6], range: [0.25, 1.4], light: 14 }
        : { az: -0.2, pol: 1.12, at: [0.1, -0.25, 0], size: () => [count() * 3.95 + 2.8, 8.6], range: [0.25, 1.5], light: 14 },
      labels: Array.from({ length: most }, (_, i) => ({
        below: true,
        text: () => (i < count() - 1 ? now.role.stages[i]?.name : i === count() - 1 ? now.plan.made : ''),
        at: () => { const s = now.list[i]; return s && !coming && now.enter >= 1 ? [s.at[0] - s.w / 2 + 0.15, s.at[1] - STEP.h, s.at[2] + s.d / 2] : null; },
      })),
      /** progress: { [role]: { done: [bool per stage], colours: [[css colour or null per unit]] } } */
      set(progress) { Object.assign(state, progress); for (const r of made.values()) paint(r); stage.wake(); },
      pick(id) {
        if ((coming ?? now).id === id) return;
        coming = id === now.id ? null : road(id); if (!coming) return stage.wake();
        paint(coming); spark.visible = false; trip = { leg: -1, t: 0 }; point(-1); stage.wake();
      },
      click({ x, y }) { const i = hit(x, y); if (i >= 0) model.onPick?.(i); },
      update(dt, time) {
        const still = stage.still;
        // Changing roles: these steps drop away, the next ones come up from the left.
        if (coming) {
          leave = still ? 1 : Math.min(1, leave + dt / 0.32);
          if (leave >= 1) { group.remove(now.root); now = coming; coming = null; leave = 0; now.enter = still ? 1 : 0; group.add(now.root); }
        } else if (leave > 0) leave = Math.max(0, leave - dt / 0.32);
        if (now.enter < 1) now.enter = still ? 1 : Math.min(1, now.enter + dt / 1.1);
        const n = now.list.length;
        now.list.forEach((s, i) => {
          const k = clamp(now.enter * 1.6 - (i / n) * 0.6, 0, 1), inn = 1 - (1 - k) ** 3, out = leave * leave;
          s.lift = approach(s.lift, i === over ? 0.22 : 0, still ? 1e3 : dt, 10);
          s.g.position.set(s.at[0], s.at[1] + s.lift - (1 - inn) * 3 - out * 3, s.at[2]);
          s.g.scale.setScalar(Math.max(0.001, inn * (1 - out)));
          s.body.color.set(slab).lerp(new Color('#38496A'), s.lift / 0.22);
          if (s.run <= LOOP) { s.run += dt; s.model.play(s.run >= LOOP ? s.rest : (s.rest + s.run) % LOOP); if (s.run >= LOOP) s.run = Infinity; }
        });
        const settled = !coming && leave === 0 && now.enter >= 1;
        now.wires.forEach((w) => { w.m.transparent = !settled; w.m.opacity = coming ? 1 - leave : clamp((now.enter - 0.7) / 0.3, 0, 1); });
        if (still) return false;
        // The signal: wait on a step while its model works, then ride the wire to the next.
        if (settled) {
          trip.t += dt;
          if (trip.leg < 0) { trip.leg = 0; trip.t = 0; go(now.list[0]); }
          const wait = LOOP * 0.8, last = trip.leg === n - 1;
          if (last ? trip.t > LOOP + REST : trip.t > wait + HOP) { trip.leg = last ? 0 : trip.leg + 1; trip.t = 0; go(now.list[trip.leg]); }
          const f = (trip.t - wait) / HOP; spark.visible = trip.leg < n - 1 && f > 0 && f < 1;
          if (spark.visible) { const p = alongPath(now.wires[trip.leg].path, f * f * (3 - 2 * f)); spark.position.set(...p); }
        }
        return true;
      },
    };
    return model;
  };
}
