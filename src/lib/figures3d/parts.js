// Small shared pieces for the lesson figures.
import { Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry } from 'three';
import { C, LAYER, block, join } from '../dive/kit.js';
import { surface } from '../dive/surface.js';
import { alongPath, approach } from './orbit.js';

export { C, LAYER, block, join };

// `grain` is what the surface is like: ['mould', { size: 2 }]. See src/lib/dive/surface.js.
const made = ({ grain, ...x }) => { const m = new MeshStandardMaterial(x); return grain ? surface(m, ...grain) : m; };
export const matte = (color, x) => made({ color, roughness: 0.55, metalness: 0, ...x });
export const metal = (color, x) => made({ color, roughness: 0.36, metalness: 0.45, ...x });
/** Clear plastic: you see what's inside it. */
export const glass = (color, opacity, x) => matte(color, { transparent: true, opacity, depthWrite: false, roughness: 0.25, ...x });

export function solid(geometry, mat, { cast = true, receive = true } = {}) {
  const m = new Mesh(geometry, mat);
  m.castShadow = cast; m.receiveShadow = receive;
  return m;
}

/** A group that can be put on and taken off: it sinks into place from above, and fades as it leaves. */
export class Layer extends Group {
  constructor(lift = 1.6) { super(); this.lift = lift; this.on = true; this.amount = 1; this.ghost = 1; this.faint = 1; }
  /** Returns true while it's moving. */
  step(dt) {
    const to = this.on ? 1 : 0;
    if (this.amount === to && this.faint === this.ghost && this.settled) return false;
    this.amount = approach(this.amount, to, dt, 6); this.faint = approach(this.faint, this.ghost, dt, 9);
    this.settled = this.amount === to && this.faint === this.ghost;
    this.position.y = (this.rest ?? 0) + (1 - this.amount) * this.lift;
    this.visible = this.amount > 0.01;
    const seen = this.amount * this.faint;
    this.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material; m.userData.full ??= { opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite, cast: o.castShadow };
      const { full } = m.userData;
      m.opacity = full.opacity * seen;
      const clear = full.transparent || seen < 1;
      if (m.transparent !== clear) { m.transparent = clear; m.needsUpdate = true; }
      m.depthWrite = full.depthWrite && seen > 0.5; o.castShadow = full.cast && seen > 0.6;
    });
    return !this.settled;
  }
}

/** A burst of charge along a path: it runs once, then the dots are gone. */
export class Charge {
  constructor(color, count = 22, r = 0.055) {
    this.count = count; this.t = Infinity; this.life = 1.9;
    this.mesh = new InstancedMesh(new SphereGeometry(r, 12, 8), new MeshBasicMaterial({ color, toneMapped: false }), count);
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mx = new Matrix4();
  }
  send(path) { this.path = path; this.t = 0; }
  step(dt) {
    this.t += dt;
    const on = this.path && this.t < this.life;
    this.mesh.visible = !!on;
    if (!on) return false;
    for (let i = 0; i < this.count; i++) {
      const f = (this.t - (i / this.count) * 0.8) / 1.1, s = f <= 0 || f >= 1 ? 0 : Math.min(1, f * 10, (1 - f) * 10);
      const p = alongPath(this.path, f);
      this.mx.makeScale(s, s, s).setPosition(p[0], p[1], p[2]);
      this.mesh.setMatrixAt(i, this.mx);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    return true;
  }
}
