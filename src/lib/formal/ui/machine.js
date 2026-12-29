// A state machine as a drawing you can walk. ELK places the states and routes the arrows,
// this draws them, and a dot moves along an arrow when the clock ticks. The dot goes where
// Chiplore's simulator says, running the learner's own code, so the drawing can't be wrong
// about what happens next without it showing.
//
//   const v = new MachineView(el);
//   await v.set(await machines(code));
import { Simulator } from '../../../sim/engine.js';
import { simNetlist } from '../replay.js';
import { el, tween, MS } from '../../explorables/kit.js';

const H = 36, FONT = 7.3;
const cut = (t, n = 30) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

let elk = null;
export async function place(m) {
  if (!elk) { const E = await import('elkjs/lib/elk.bundled.js'); elk = new (E.default ?? E)(); }
  const g = await elk.layout({
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered', 'elk.direction': 'RIGHT', 'elk.edgeRouting': 'ORTHOGONAL',
      'elk.layered.spacing.nodeNodeBetweenLayers': '34', 'elk.spacing.nodeNode': '34', 'elk.spacing.edgeNode': '16', 'elk.spacing.edgeEdge': '12', 'elk.layered.spacing.edgeEdgeBetweenLayers': '12', 'elk.layered.spacing.edgeNodeBetweenLayers': '16',
      'elk.spacing.edgeLabel': '4', 'elk.edgeLabels.inline': 'false', 'elk.layered.edgeLabels.sideSelection': 'ALWAYS_UP',
      'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF', 'elk.layered.nodePlacement.bk.fixedAlignment': 'BALANCED', 'elk.padding': '[top=14,left=30,bottom=14,right=14]',
    },
    children: m.states.map((s) => ({ id: `s${s.value}`, width: Math.max(64, s.name.length * 8.2 + 34), height: H, ...(s.value === m.reset ? { layoutOptions: { 'elk.layered.layering.layerConstraint': 'FIRST' } } : {}) })),
    // A state that stays put is the "otherwise" of its other arrows, so it needs no arrow of its own.
    edges: m.arrows.filter((a) => a.from !== a.to).map((a) => ({ id: `${a.from}>${a.to}`, sources: [`s${a.from}`], targets: [`s${a.to}`], labels: a.label ? [{ text: cut(a.label), width: cut(a.label).length * FONT + 6, height: 14 }] : [] })),
  });
  return { w: g.width, h: g.height, nodes: new Map(g.children.map((n) => [+n.id.slice(1), n])), edges: new Map(g.edges.map((e) => [e.id, e])) };
}

/** Corners rounded off, like the wires in the schematic. */
function path(e) {
  let d = '';
  for (const s of e.sections ?? []) {
    const p = [s.startPoint, ...(s.bendPoints ?? []), s.endPoint];
    d += `M${p[0].x} ${p[0].y}`;
    for (let i = 1; i < p.length - 1; i++) {
      const [a, b, c] = [p[i - 1], p[i], p[i + 1]], la = Math.hypot(b.x - a.x, b.y - a.y), lc = Math.hypot(c.x - b.x, c.y - b.y), r = Math.min(7, la / 2, lc / 2);
      if (!r) continue;
      d += `L${b.x + ((a.x - b.x) / la) * r} ${b.y + ((a.y - b.y) / la) * r}Q${b.x} ${b.y} ${b.x + ((c.x - b.x) / lc) * r} ${b.y + ((c.y - b.y) / lc) * r}`;
    }
    d += `L${p.at(-1).x} ${p.at(-1).y}`;
  }
  return d;
}

/** What's worth saying about a machine, worst first. */
export function remarks(m) {
  const out = [], name = (s) => `<span class="mono">${esc(s.name)}</span>`, list = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0]);
  if (!m.walked) return ['There are too many states here to walk them all, so this shows what the code draws, not what can happen.'];
  const live = m.states.filter((s) => s.reach >= 0), dead = m.states.filter((s) => s.reach < 0), stuck = live.filter((s) => s.stuck);
  if (stuck.length) out.push(`${list(stuck.map(name))} ${stuck.length > 1 ? 'have' : 'has'} no way out. Once the design is there, only a reset gets it back.`);
  if (dead.length) out.push(`${list(dead.map(name))} ${dead.length > 1 ? 'are' : 'is'} in the code, but nothing ever leads there.`);
  const never = m.arrows.filter((a) => a.from !== a.to && a.taken === false && live.some((s) => s.value === a.from));
  if (never.length) { const n = (v) => name(m.states.find((s) => s.value === v)); out.push(`${never.length > 1 ? 'These arrows are' : 'This arrow is'} drawn in the code and never taken: ${list(never.map((a) => `${n(a.from)} to ${n(a.to)}`))}.`); }
  if (!out.length) out.push('Every state can be reached, and every state has a way out.');
  return out;
}

export class MachineView {
  constructor(root) {
    this.root = root;
    root.classList.add('fm');
  }

  /** @param {object} b  from machines(). which: which machine of b.list */
  async set(b, which = 0) {
    this.b = b;
    const m = (this.m = b.list[which]);
    const lay = (this.lay = await place(m));
    if (this.m !== m) return;
    const { root } = this, nm = (v) => m.states.find((s) => s.value === v).name;
    const inputs = b.inputs.filter((i) => i.name && i.name !== m.rst);
    root.innerHTML = `${b.list.length > 1 ? `<div class="fm-pick"><label>Register <select data-fm-pick>${b.list.map((x, i) => `<option value="${i}"${i === which ? ' selected' : ''}>${esc(x.reg.name)}</option>`).join('')}</select></label></div>` : ''}
      <div class="fm-notes">${remarks(m).map((t) => `<p>${t}</p>`).join('')}</div>
      <div class="fm-box" tabindex="0" role="group" aria-label="Drawing of the state machine in ${esc(m.reg.name)}"></div>
      <div class="fm-walk"><div class="fm-in" data-fm-in></div><div class="fm-go"><button type="button" class="btn sm go" data-fm-clock>Clock</button><button type="button" class="btn sm" data-fm-reset>Reset</button><p class="fm-say" data-fm-say role="status" aria-live="polite"></p></div></div>
      <table class="fm-table"><caption class="caps">Every arrow</caption><thead class="sr-only"><tr><th>From</th><th>To</th><th>When</th></tr></thead><tbody>${m.states.map((s) => {
        const out = m.arrows.filter((a) => a.from === s.value), away = out.filter((a) => a.to !== a.from), stay = out.find((a) => a.to === a.from);
        const when = (a) => (a.mixed ? '<span class="quiet">it depends on more than the inputs</span>' : a.label ? esc(a.label) : away.length === 1 && !stay ? '<span class="quiet">always</span>' : '');
        return [...away.map((a) => `<tr data-a="${a.from}>${a.to}"${a.taken === false ? ' class="never"' : ''}><td>${esc(s.name)}</td><td>${esc(nm(a.to))}</td><td>${when(a)}${a.taken === false && s.reach >= 0 ? ' <span class="quiet">never happens</span>' : ''}</td></tr>`),
          ...(stay ? [`<tr class="stay${stay.taken === false ? ' never' : ''}"><td>${esc(s.name)}</td><td>stays</td><td class="quiet">${away.length ? 'otherwise' : 'always'}</td></tr>`] : [])].join('');
      }).join('')}</tbody></table>`;
    const $ = (s) => root.querySelector(s);
    $('[data-fm-pick]')?.addEventListener('change', (e) => this.set(b, +e.target.value));

    // ---- the drawing
    const svg = (this.svg = el('svg', { viewBox: `0 0 ${lay.w} ${lay.h}`, width: lay.w, height: lay.h, 'aria-hidden': 'true' }, $('.fm-box')));
    this.paths = new Map();
    const wires = el('g', {}, svg), nodes = el('g', {}, svg);
    for (const a of m.arrows) {
      const e = lay.edges.get(`${a.from}>${a.to}`);
      if (!e) continue;
      const g = el('g', { class: `fm-a${a.taken === false ? ' never' : ''}`, 'data-a': e.id }, wires), end = e.sections[0].endPoint, prev = (e.sections[0].bendPoints ?? []).at(-1) ?? e.sections[0].startPoint;
      this.paths.set(e.id, el('path', { d: path(e), class: 'fm-w' }, g));
      const dx = Math.sign(end.x - prev.x), dy = Math.sign(end.y - prev.y);
      el('path', { d: `M${end.x - dx * 8 - dy * 4.5} ${end.y - dy * 8 - dx * 4.5}L${end.x} ${end.y}L${end.x - dx * 8 + dy * 4.5} ${end.y - dy * 8 + dx * 4.5}`, class: 'fm-h' }, g);
      const l = e.labels?.[0];
      if (l) { const t = el('text', { x: l.x + l.width / 2, y: l.y + 11, 'text-anchor': 'middle' }, g); t.textContent = l.text; const full = el('title', {}, g); full.textContent = a.label; }
    }
    this.nodes = new Map();
    for (const s of m.states) {
      const n = lay.nodes.get(s.value), dead = s.reach === -1;
      const g = el('g', { class: `fm-s${dead ? ' never' : s.stuck ? ' stuck' : ''}`, transform: `translate(${n.x} ${n.y})` }, nodes);
      el('rect', { width: n.width, height: n.height, rx: n.height / 2 }, g);
      const t = el('text', { x: n.width / 2, y: n.height / 2 + 4.5, 'text-anchor': 'middle' }, g);
      t.textContent = s.name;
      if (s.value === m.reset) el('path', { d: `M-24 ${H / 2}H-3M-9 ${H / 2 - 4.5}L-2 ${H / 2}L-9 ${H / 2 + 4.5}`, class: 'fm-w' }, g);
      this.nodes.set(s.value, g);
    }
    this.dot = el('circle', { r: 5, class: 'fm-dot' }, svg);
    root.querySelectorAll('tr[data-a]').forEach((r) => {
      const on = (v) => svg.querySelector(`[data-a="${r.dataset.a}"]`)?.classList.toggle('on', v);
      r.addEventListener('pointerenter', () => on(true));
      r.addEventListener('pointerleave', () => on(false));
    });

    // ---- walking it
    this.values = Object.fromEntries(inputs.map((i) => [i.name, 0]));
    $('[data-fm-in]').innerHTML = inputs.map((i) => (i.bits.length === 1
      ? `<button type="button" class="fm-bit" aria-pressed="false" data-i="${esc(i.name)}"><span>${esc(i.name)}</span><b class="dots">0</b></button>`
      : `<label class="fm-bit"><span>${esc(i.name)}</span><input type="number" min="0" max="${2 ** Math.min(31, i.bits.length) - 1}" value="0" data-i="${esc(i.name)}"></label>`)).join('');
    root.querySelectorAll('[data-i]').forEach((x) => (x.tagName === 'INPUT'
      ? x.addEventListener('input', () => { this.values[x.dataset.i] = Math.max(0, Math.min(+x.max, Math.floor(+x.value || 0))); })
      : x.addEventListener('click', () => { const v = (this.values[x.dataset.i] ^= 1); x.setAttribute('aria-pressed', String(!!v)); x.querySelector('b').textContent = v; })));
    $('[data-fm-clock]').addEventListener('click', () => this.tick());
    $('[data-fm-reset]').addEventListener('click', () => this.home());
    this.home();
  }

  #edge(values) {
    const { sim, b } = this;
    for (const [n, v] of Object.entries(values)) sim.set(n, v);
    sim.settle();
    sim.set(b.clock, 1); sim.settle();
    sim.set(b.clock, 0); sim.settle();
  }
  get state() { const v = this.sim.get(this.m.reg.name); return /x/.test(v) ? null : parseInt(v, 2); }

  /** Power up and reset. */
  home() {
    const { b, m } = this;
    this.sim = new Simulator(simNetlist(b), { powerUp: 0 });
    this.sim.set(b.clock, 0);
    for (const i of b.inputs) this.sim.set(i.name ?? 'zfree', 0);
    this.clock = 0;
    if (m.rst) { this.#edge({ [m.rst]: m.active }); this.sim.set(m.rst, 1 - m.active); this.sim.settle(); }
    this.stop?.();
    this.#sit(this.state);
    this.#say(`${m.rst ? 'After a reset' : 'At power-up'} it's in ${this.#name(this.state)}. Set the inputs and press Clock.`);
  }

  #name(v) { return this.m.states.find((s) => s.value === v)?.name ?? '?'; }
  #say(t) { this.root.querySelector('[data-fm-say]').textContent = t; }
  #sit(v) {
    this.nodes.forEach((g, k) => g.classList.toggle('here', k === v));
    this.dot.style.display = 'none';
  }

  tick() {
    this.stop?.();
    const from = this.state;
    this.#edge(this.values);
    const to = this.state;
    this.clock++;
    this.#say(from === to ? `Clock ${this.clock}: stays in ${this.#name(to)}.` : `Clock ${this.clock}: ${this.#name(from)} to ${this.#name(to)}.`);
    const wire = this.paths.get(`${from}>${to}`);
    if (!wire) { this.#sit(to); return; }
    const L = wire.getTotalLength();
    this.#sit(null);
    this.dot.style.display = '';
    const g = wire.parentNode;
    g.classList.add('on');
    const end = () => { g.classList.remove('on'); this.#sit(to); };
    const stop = tween(MS.slow, (k) => { const p = wire.getPointAtLength(L * k); this.dot.setAttribute('cx', p.x); this.dot.setAttribute('cy', p.y); }, end);
    this.stop = () => { stop(); g.classList.remove('on'); };
  }
}
