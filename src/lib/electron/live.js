// Signals for this page. The home page's nets (src/lib/dive/nets.js) flip when they're told to. Here everything is
// worked out from one number, the time in steps, so you can drag time backwards and every wire follows.
import { DataTexture, FloatType, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, RGBAFormat, RGFormat, UnsignedByteType, Vector3 } from 'three';
import { C, material, painted } from '../dive/kit.js';
import { TRAVEL } from './time.js';

export { TRAVEL };

/** A set of wires. Each holds its value before the last edge, the value after it, and when that edge left. */
export class Live {
  constructor(count) {
    this.count = count; this.width = 64;
    const h = Math.ceil(count / this.width);
    this.data = new Float32Array(this.width * h * 4);
    this.texture = new DataTexture(this.data, this.width, h, RGBAFormat, FloatType); this.texture.needsUpdate = true;
    this.now = { value: 0 }; this.map = { value: this.texture };
    for (let i = 0; i < count; i++) this.data[4 * i + 2] = -1e3;
  }
  /** Follow a trace: `nets` are its net numbers, one per wire here. */
  follow(trace, nets, t) {
    this.now.value = t;
    let moved = false;
    for (let i = 0; i < nets.length; i++) {
      const v = trace.at(nets[i], t), at = trace.last(nets[i], t), o = 4 * i;
      if (this.data[o + 1] === v && this.data[o + 2] === Math.fround(at)) continue;
      this.data[o] = at < 0 ? v : 1 - v; this.data[o + 1] = v; this.data[o + 2] = at; moved = true;
    }
    if (moved) this.texture.needsUpdate = true;
  }
  hold(i, v) { this.data.set([v, v, -1e3, 0], 4 * i); this.texture.needsUpdate = true; }
}

const LOOKUP = 'uniform sampler2D uLive; uniform float uNow;\nvec4 live(float i) { return texelFetch(uLive, ivec2(int(mod(i + 0.5, 64.0)), int((i + 0.5) / 64.0)), 0); }\n';

/** Add something to a kit material without losing what it already does. */
function extend(m, key, change) {
  const before = m.onBeforeCompile, was = m.customProgramCacheKey();
  m.customProgramCacheKey = () => `${was}-${key}`;
  m.onBeforeCompile = (sh, r) => { before(sh, r); change(sh); };
  return m;
}

/** Leaves one column of the adder standing: x is its middle, `amount` how much everything beside it is gone. */
export const soloed = () => ({ value: new Vector3(0, 0.125, 0) });
const SOLO = 'uniform vec3 uSolo; varying float vSide;\n';
const solo = (sh, u, at) => {
  if (!u) return;
  sh.uniforms.uSolo = u;
  sh.vertexShader = `varying float vSide;\n${sh.vertexShader}`.replace('#include <project_vertex>', `#include <project_vertex>\n vSide = ${at};`);
  sh.fragmentShader = `${SOLO}${sh.fragmentShader}`;
};

/** A wire made by ribbon(): green where it carries a 1, with a bright tip where an edge is running along it. */
export function wire(params, live, opts, column) {
  return extend(material({ metalness: 0.5, roughness: 0.4, ...params }, opts), `live${column ? 1 : 0}`, (sh) => {
    solo(sh, column, 'transformed.x');
    sh.uniforms.uLive = live.map; sh.uniforms.uNow = live.now;
    sh.vertexShader = `attribute vec2 aNet; varying vec2 vNet;\n${sh.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n vNet = aNet;');
    sh.fragmentShader = `${LOOKUP}varying vec2 vNet;\n${sh.fragmentShader}`
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${column ? `float away = uSolo.z * smoothstep(uSolo.y, uSolo.y + 0.02, abs(vSide - uSolo.x));
        if (away > 0.9) discard;
        diffuseColor.a *= 1.0 - away;` : ''}
        vec4 net = live(floor(vNet.y + 0.5));
        float front = uNow - net.z;
        float lit = vNet.x < front ? net.y : net.x;
        float tip = exp(-abs(vNet.x - front) * 16.0) * step(front, 1.3);
        vec3 one = vec3(0.03, 0.46, 0.2);
        diffuseColor.rgb = mix(diffuseColor.rgb, one, lit * 0.93);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += one * lit * 0.45 + vec3(0.3, 1.0, 0.62) * tip * 1.5;');
  });
}

/** Boxes, one per wire, that show its value and flash when it changes. The instance needs an `aId` attribute: which wire. */
export function lamp(params, live, opts, { lit = 0.93, glow = 0.34, delay = 0, column } = {}) {
  return extend(material(params, opts), `lamp${lit}-${glow}-${delay}-${column ? 1 : 0}`, (sh) => {
    solo(sh, column, 'instanceMatrix[3].x');
    sh.uniforms.uLive = live.map; sh.uniforms.uNow = live.now;
    sh.vertexShader = `${LOOKUP}attribute float aId; varying vec2 vLit;\n${sh.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 net = live(aId); float age = uNow - net.z - ${delay.toFixed(2)};
      vLit = vec2(age > 0.0 ? net.y : net.x, age > 0.0 ? exp(-age * 0.9) : 0.0);`);
    sh.fragmentShader = `varying vec2 vLit;\n${sh.fragmentShader}`
      .replace('#include <color_fragment>', `#include <color_fragment>\n vec3 one = vec3(0.03, 0.46, 0.2);\n diffuseColor.rgb = mix(diffuseColor.rgb, one, vLit.x * ${lit.toFixed(2)});
        float near = 1.0${column ? ' - 0.92 * uSolo.z * smoothstep(uSolo.y, uSolo.y + 0.02, abs(vSide - uSolo.x))' : ''}; diffuseColor.rgb *= near;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance += (one * vLit.x * ${glow.toFixed(2)} + vec3(0.3, 1.0, 0.62) * vLit.y * 0.5); totalEmissiveRadiance *= near;`);
  });
}

/** Thousands of cells: two bytes each, the value and how recently it changed. */
export class Crowd {
  constructor(count) {
    this.count = count; const h = Math.ceil(count / 128);
    /** Turned down when we're looking at the adder and not at the crowd around it. */
    this.dim = { value: 1 };
    this.data = new Uint8Array(128 * h * 2);
    this.texture = new DataTexture(this.data, 128, h, RGFormat, UnsignedByteType); this.texture.needsUpdate = true;
  }
  /** `fade` is how many steps a flash lasts. Only the first `many` of `ids` are looked up. */
  follow(trace, first, now, fade, ids, many = ids.length) {
    const { from, times, start } = trace, t = Math.min(now, trace.held ?? Infinity);
    for (let k = 0; k < many; k++) {
      const i = ids[k], net = first + i, a = from[net], b = from[net + 1];
      let lo = a, hi = b; while (lo < hi) { const m = (lo + hi) >> 1; if (times[m] <= t) lo = m + 1; else hi = m; }
      this.data[2 * i] = (start[net] ^ (lo - a)) & 1 ? 255 : 0;
      this.data[2 * i + 1] = lo > a ? 255 * Math.exp((times[lo - 1] - t) / fade) : 0;
    }
    this.texture.needsUpdate = true;
  }
}
export function crowdMaterial(params, crowd, opts) {
  return extend(material(params, opts), 'crowd', (sh) => {
    sh.uniforms.uCrowd = { value: crowd.texture }; sh.uniforms.uDim = crowd.dim;
    sh.vertexShader = `uniform sampler2D uCrowd; attribute float aId; varying vec2 vLit;\n${sh.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      vLit = texelFetch(uCrowd, ivec2(int(mod(aId + 0.5, 128.0)), int((aId + 0.5) / 128.0)), 0).rg;`);
    sh.fragmentShader = `uniform float uDim; varying vec2 vLit;\n${sh.fragmentShader}`
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.44, 0.2), vLit.x * 0.85) * uDim;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += (vec3(0.02, 0.3, 0.13) * vLit.x * 0.3 + vec3(0.35, 1.0, 0.66) * vLit.y * vLit.y * 0.95) * uDim;');
  });
}

/** Instances with their own wire number. */
export function numbered(geometry, mat, ids, place, { cast = true } = {}) {
  const g = geometry.clone(), m = new InstancedMesh(g, mat, ids.length), mx = new Matrix4();
  g.setAttribute('aId', new InstancedBufferAttribute(Float32Array.from(ids), 1));
  ids.forEach((_, i) => { place(mx, i); m.setMatrixAt(i, mx); });
  m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false;
  return m;
}

/** Flat 0s and 1s that change with their wire, lying on the ground and read from the front. */
export function digits(live, ids, at, size, { delay = 0 } = {}) {
  const atlas = painted(256, 128, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.font = '900 150px "Doto Variable"'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('0', w / 4, h / 2 + 6); g.fillText('1', (3 * w) / 4, h / 2 + 6);
  });
  const m = extend(material({ color: '#7F8DA3', emissive: '#7F8DA3', emissiveIntensity: 0.5, transparent: true, alphaMap: atlas, depthWrite: false }), `digit${delay}`, (sh) => {
    sh.uniforms.uLive = live.map; sh.uniforms.uNow = live.now;
    sh.vertexShader = `${LOOKUP}attribute float aId; varying vec2 vLit;\n${sh.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 net = live(aId); float age = uNow - net.z - ${delay.toFixed(2)};
      vLit = vec2(age > 0.0 ? net.y : net.x, age > 0.0 ? exp(-age * 0.9) : 0.0);
      vAlphaMapUv = vec2((uv.x + step(0.5, vLit.x)) * 0.5, uv.y);`);
    sh.fragmentShader = `varying vec2 vLit;\n${sh.fragmentShader}`
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(0.2, 0.85, 0.5), vLit.x) + vec3(0.3, 0.6, 0.45) * vLit.y;');
  });
  return numbered(new PlaneGeometry(size, size).rotateX(-Math.PI / 2), m, ids, (mx, i) => mx.makeTranslation(...at(i)), { cast: false });
}

export const FRAME = { color: C.bright, emissive: C.bright, emissiveIntensity: 0.9, transparent: true };
