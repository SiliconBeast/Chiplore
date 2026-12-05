// Schematic of a Yosys netlist, laid out by ELK (Eclipse Layout Kernel) and
// drawn in Chiplore's line style. Wires take the value at the wave cursor:
// green for 1, dim for 0, red for X; when the cursor moves, a short pulse runs
// along every wire that changed, from driver to load.
//
//   const s = new SchematicView(el, link);
//   await s.setNetlist(netlist, { file: 'design.v' });
//   s.showValues(trace.snapshots[i], previousSnapshot);

import { topModule, parseSrc } from '../netlist.js';

const NS = 'http://www.w3.org/2000/svg';
const C = { wire: '#64708A', one: '#62D6A2', zero: '#4A5668', x: '#F0697F', bus: '#8A94A6', cell: '#A9B2C1', text: '#C9D0DC', quiet: '#8A94A6', in: '#9DB8FF', out: '#62D6A2', sel: '#3FBF86' };
const el = (tag, attrs = {}, parent) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
};

const OPS = {
  $add: '+', $sub: '−', $mul: '×', $div: '÷', $mod: '%', $pow: '**', $neg: '−', $pos: '+',
  $eq: '=', $ne: '≠', $eqx: '===', $nex: '!==', $lt: '<', $le: '≤', $gt: '>', $ge: '≥',
  $shl: '<<', $shr: '>>', $sshl: '<<<', $sshr: '>>>', $shift: '>>', $shiftx: '>>',
  $logic_not: '!', $logic_and: '&&', $logic_or: '||',
  $reduce_and: '&', $reduce_or: '|', $reduce_xor: '^', $reduce_xnor: '~^', $reduce_bool: '|',
};

function kindOf(type) {
  const t = type.replace(/^\$_?/, '').replace(/_$/, '').toLowerCase();
  if (/^(and|or|xor|nand|nor|xnor|not|buf)$/.test(t)) return t;
  if (t === 'andnot') return 'and';
  if (t === 'ornot') return 'or';
  if (/^(mux|nmux|bwmux)$/.test(t)) return 'mux';
  if (OPS[type]) return 'op';
  if (/latch/.test(t)) return 'latch';
  if (/^(s|a|al)?dff|^dffsr|^ff$/.test(t)) return 'ff';
  return 'box';
}

function ffLabel(type) {
  const t = type.toLowerCase();
  const bits = [];
  if (/adff|_dff_[np][np][01]_|dffe_[np][np][01]/.test(t)) bits.push('async rst');
  if (/sdff/.test(t)) bits.push('sync rst');
  if (/dffe|sdffe|sdffce|adffe/.test(t)) bits.push('en');
  return bits.length ? bits.join(' · ') : '';
}

const isIn = (cell, port) => (cell.port_directions?.[port] ?? (port === 'Y' || port === 'Q' ? 'output' : 'input')) === 'input';

/** Turn the netlist into an ELK graph plus the bookkeeping to draw and link it. */
export function buildGraph(netlist, top) {
  const { mod } = topModule(netlist, top);
  const nodes = [];
  const edges = [];
  const driver = new Map(); // bit -> { node, port, i }
  const meta = new Map();

  for (const [name, p] of Object.entries(mod.ports ?? {})) {
    const id = `${p.direction === 'input' ? 'in' : 'out'}:${name}`;
    const w = Math.max(40, name.length * 7.4 + 22);
    const port = { id: `${id}.p`, width: 0, height: 0, x: p.direction === 'input' ? w : 0, y: 10 };
    nodes.push({ id, width: w, height: 20, ports: [port], layoutOptions: { 'elk.portConstraints': 'FIXED_POS', 'elk.layered.layering.layerConstraint': p.direction === 'input' ? 'FIRST_SEPARATE' : 'LAST_SEPARATE' } });
    meta.set(id, { kind: p.direction === 'input' ? 'in' : 'out', name, width: p.bits.length, bits: p.bits });
    if (p.direction === 'input') p.bits.forEach((b, i) => driver.set(b, { node: id, port: port.id, i, w: p.bits.length }));
  }

  for (const [cname, cell] of Object.entries(mod.cells ?? {})) {
    if (/^\$(scopeinfo|print|check|assert|assume|cover)/.test(cell.type)) continue;
    const kind = kindOf(cell.type);
    const conns = Object.entries(cell.connections ?? {});
    const ins = conns.filter(([p]) => isIn(cell, p));
    const outs = conns.filter(([p]) => !isIn(cell, p));
    const south = new Set(kind === 'mux' ? ['S'] : []);
    const west = ins.filter(([p]) => !south.has(p));
    let w, h;
    if (kind === 'ff' || kind === 'latch') { w = 58; h = Math.max(52, west.length * 18 + 16); }
    else if (kind === 'op') { w = 34; h = Math.max(34, west.length * 16 + 6); }
    else if (kind === 'mux') { w = 26; h = Math.max(40, west.length * 16 + 12); }
    else if (kind === 'box') { const label = cell.type.replace(/^\$/, ''); w = Math.max(48, label.length * 7 + 16); h = Math.max(30, Math.max(west.length, outs.length) * 16 + 8); }
    else if (kind === 'not' || kind === 'buf') { w = 30; h = 22; }
    else { w = 38; h = Math.max(30, west.length * 14 + 4); }
    const ports = [];
    const portY = {};
    const isClk = (p) => p === 'CLK' || p === 'C';
    const order = [...west].sort((a, b) => (isClk(a[0]) ? 1 : 0) - (isClk(b[0]) ? 1 : 0));
    const inset = kind === 'or' || kind === 'xor' || kind === 'nor' || kind === 'xnor' ? 3 : 0;
    order.forEach(([p], i) => {
      // Flip-flops: data pins from the top, the clock at the bottom beside its triangle.
      const y = kind === 'ff' || kind === 'latch' ? (isClk(p) ? h - 12 : 14 + i * 18) : ((i + 1) * h) / (order.length + 1);
      portY[p] = y;
      ports.push({ id: `${cname}.${p}`, width: 0, height: 0, x: inset, y, layoutOptions: { 'elk.port.side': 'WEST' } });
    });
    for (const [p] of ins.filter(([p]) => south.has(p))) ports.push({ id: `${cname}.${p}`, width: 0, height: 0, x: w / 2, y: h - 6, layoutOptions: { 'elk.port.side': 'SOUTH' } });
    outs.forEach(([p], i) => ports.push({ id: `${cname}.${p}`, width: 0, height: 0, x: w, y: kind === 'ff' || kind === 'latch' ? 14 : ((i + 1) * h) / (outs.length + 1), layoutOptions: { 'elk.port.side': 'EAST' } }));
    nodes.push({ id: cname, width: w, height: h, ports, layoutOptions: { 'elk.portConstraints': 'FIXED_POS' } });
    meta.set(cname, { kind, type: cell.type, src: parseSrc(cell.attributes?.src), ins: order.map(([p]) => p), portY, cell });
    for (const [p, bits] of outs) bits.forEach((b, i) => { if (typeof b === 'number') driver.set(b, { node: cname, port: `${cname}.${p}`, i, w: bits.length }); });
  }

  // One edge per (driver port -> load port) pair; constants get a small label node.
  let k = 0;
  const loads = [];
  for (const [cname, cell] of Object.entries(mod.cells ?? {})) {
    if (!meta.has(cname)) continue;
    for (const [p, bits] of Object.entries(cell.connections ?? {})) if (isIn(cell, p)) loads.push({ node: cname, port: `${cname}.${p}`, bits });
  }
  for (const [name, p] of Object.entries(mod.ports ?? {})) if (p.direction === 'output') loads.push({ node: `out:${name}`, port: `out:${name}.p`, bits: p.bits });

  for (const load of loads) {
    const groups = [];
    for (const b of load.bits) {
      const d = typeof b === 'number' ? driver.get(b) : null;
      const key = d ? d.port : typeof b === 'number' ? 'undriven' : 'const';
      const last = groups[groups.length - 1];
      if (last && last.key === key) last.bits.push(b);
      else groups.push({ key, d, bits: [b] });
    }
    for (const g of groups) {
      if (g.key === 'undriven') continue;
      let source = g.d?.port, srcNode = g.d?.node;
      if (g.key === 'const') {
        const id = `const${k++}`;
        const val = g.bits.slice().reverse().join('');
        const label = g.bits.length === 1 ? val : `${g.bits.length}'b${val}`;
        const short = g.bits.length > 4 && /^[01]+$/.test(val) ? `${g.bits.length}'h${parseInt(val, 2).toString(16)}` : label;
        nodes.push({ id, width: short.length * 7 + 8, height: 16, ports: [{ id: `${id}.p`, width: 0, height: 0, x: short.length * 7 + 8, y: 8 }], layoutOptions: { 'elk.portConstraints': 'FIXED_POS' } });
        meta.set(id, { kind: 'const', label: short });
        source = `${id}.p`; srcNode = id;
      }
      const id = `e${k++}`;
      edges.push({ id, sources: [source], targets: [load.port] });
      meta.set(id, { kind: 'edge', bits: g.bits.filter((b) => typeof b === 'number'), width: g.bits.length, from: srcNode, to: load.node });
    }
  }

  return {
    graph: {
      id: 'root',
      layoutOptions: {
        'elk.algorithm': 'layered',
        'elk.direction': 'RIGHT',
        'elk.edgeRouting': 'ORTHOGONAL',
        'elk.layered.mergeEdges': 'true',
        'elk.spacing.nodeNode': '22',
        'elk.layered.spacing.nodeNodeBetweenLayers': '38',
        'elk.layered.spacing.edgeNodeBetweenLayers': '14',
        'elk.layered.spacing.edgeEdgeBetweenLayers': '8',
        'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
        'elk.padding': '[top=16,left=8,bottom=16,right=8]',
      },
      children: nodes,
      edges,
    },
    meta,
  };
}

let elkPromise = null;
function getElk() {
  elkPromise ??= import('elkjs/lib/elk.bundled.js').then((m) => new (m.default ?? m)());
  return elkPromise;
}

export class SchematicView {
  constructor(root, link) {
    this.root = root;
    this.link = link;
    root.classList.add('sv');
    link?.on('select', () => this.#paintSelection());
    link?.on('hover', () => this.#paintSelection());
  }

  async setNetlist(netlist, opts = {}) {
    const { graph, meta } = buildGraph(netlist, opts.top);
    this.meta = meta;
    const elk = await getElk();
    const laid = await elk.layout(graph);
    this.#draw(laid);
    this.#paintSelection();
  }

  #draw(g) {
    const W = Math.ceil(g.width), H = Math.ceil(g.height);
    this.root.innerHTML = '';
    // Small designs are drawn larger so a single flip-flop doesn't look lost; big ones scroll.
    const room = this.root.parentElement?.clientWidth || W;
    const scale = Math.max(1, Math.min(1.6, room / W));
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: Math.round(W * scale), height: Math.round(H * scale), class: 'sv-svg', role: 'img', 'aria-label': 'Schematic of your design' });
    this.svg = svg;
    this.root.appendChild(svg);
    const wires = el('g', { class: 'sv-wires' }, svg);
    const cells = el('g', { class: 'sv-cells' }, svg);
    this.wireEls = new Map();
    this.cellEls = new Map();

    for (const e of g.edges ?? []) {
      const m = this.meta.get(e.id);
      let d = '';
      for (const s of e.sections ?? []) {
        d += `M${s.startPoint.x} ${s.startPoint.y}`;
        for (const b of s.bendPoints ?? []) d += `L${b.x} ${b.y}`;
        d += `L${s.endPoint.x} ${s.endPoint.y}`;
      }
      const grp = el('g', { class: 'sv-wire' }, wires);
      el('path', { d, class: 'hit' }, grp);
      const path = el('path', { d, class: 'w', 'stroke-width': m.width > 1 ? 2.5 : 1.5 }, grp);
      const pulse = el('path', { d, class: 'pulse' }, grp);
      let label = null;
      const s0 = e.sections?.[0];
      if (m.width > 1 && s0) {
        const p = s0.bendPoints?.[0] ?? s0.endPoint;
        const lx = (s0.startPoint.x + p.x) / 2, ly = s0.startPoint.y;
        el('path', { d: `M${lx - 3} ${ly + 4}L${lx + 3} ${ly - 4}`, class: 'slash' }, grp);
        label = el('text', { x: lx + 5, y: ly - 5, class: 'bw' }, grp);
        label.textContent = String(m.width);
      }
      for (const s of e.sections ?? []) for (const j of s.junctionPoints ?? []) el('circle', { cx: j.x, cy: j.y, r: 2.5, class: 'dot' }, grp);
      grp.addEventListener('pointerenter', () => this.link?.hover({ bits: m.bits, source: 'schematic' }));
      grp.addEventListener('pointerleave', () => this.link?.hover(null));
      grp.addEventListener('click', () => this.link?.select({ bits: m.bits, source: 'schematic' }));
      this.wireEls.set(e.id, { grp, path, pulse, label, m });
    }

    for (const n of g.children ?? []) {
      const m = this.meta.get(n.id);
      const grp = el('g', { class: `sv-cell k-${m.kind}`, transform: `translate(${n.x} ${n.y})` }, cells);
      this.#symbol(grp, m, n.width, n.height);
      if (m.kind !== 'const') {
        grp.addEventListener('pointerenter', () => this.link?.hover(m.kind === 'in' || m.kind === 'out' ? { net: m.name, source: 'schematic' } : { cell: n.id, source: 'schematic' }));
        grp.addEventListener('pointerleave', () => this.link?.hover(null));
        grp.addEventListener('click', () => this.link?.select(m.kind === 'in' || m.kind === 'out' ? { net: m.name, source: 'schematic' } : { cell: n.id, source: 'schematic' }));
        const title = el('title', {}, grp);
        title.textContent = m.kind === 'in' || m.kind === 'out' ? `${m.kind === 'in' ? 'input' : 'output'} ${m.name}` : `${m.type}${m.src?.[0] ? ` · line ${m.src[0].line}` : ''}`;
      }
      this.cellEls.set(n.id, { grp, m });
    }
  }

  #symbol(g, m, w, h) {
    const S = (d, extra = {}) => el('path', { d, class: 'sym', ...extra }, g);
    const T = (x, y, s, cls = 'lbl', anchor = 'middle') => { const t = el('text', { x, y, class: cls, 'text-anchor': anchor }, g); t.textContent = s; return t; };
    const bubble = (cx) => el('circle', { cx, cy: h / 2, r: 3, class: 'sym' }, g);
    switch (m.kind) {
      case 'in': S(`M0 4H${w - 8}L${w} 10L${w - 8} 16H0Z`, { class: 'pin in' }); T(6, 14, m.name, 'pname', 'start'); break;
      case 'out': S(`M8 4H${w}V16H8L0 10Z`, { class: 'pin out' }); T(12, 14, m.name, 'pname', 'start'); break;
      case 'const': T(w - 4, 12, m.label, 'const', 'end'); break;
      case 'and': case 'nand': { const gw = m.kind === 'nand' ? w - 6 : w; S(`M0 0H${gw - h / 2}A${h / 2} ${h / 2} 0 0 1 ${gw - h / 2} ${h}H0Z`); if (m.kind === 'nand') bubble(w - 3); break; }
      case 'or': case 'nor': case 'xor': case 'xnor': {
        const gw = /n/.test(m.kind[0]) || m.kind === 'xnor' ? w - 6 : w;
        S(`M0 0Q${gw * 0.3} ${h / 2} 0 ${h}Q${gw * 0.72} ${h} ${gw} ${h / 2}Q${gw * 0.72} 0 0 0Z`);
        if (m.kind === 'xor' || m.kind === 'xnor') S(`M-5 0Q${gw * 0.3 - 5} ${h / 2} -5 ${h}`, { fill: 'none' });
        if (gw !== w) bubble(w - 3);
        break;
      }
      case 'not': case 'buf': S(`M0 0L${w - 7} ${h / 2}L0 ${h}Z`); if (m.kind === 'not') bubble(w - 3); break;
      case 'mux': S(`M0 0L${w} 8V${h - 8}L0 ${h}Z`); T(5, 4 + h / 3, '0', 'tiny', 'start'); T(5, 4 + (2 * h) / 3, '1', 'tiny', 'start'); break;
      case 'op': S(`M4 0H${w - 4}Q${w} 0 ${w} 4V${h - 4}Q${w} ${h} ${w - 4} ${h}H4Q0 ${h} 0 ${h - 4}V4Q0 0 4 0Z`); T(w / 2, h / 2 + 5, OPS[m.type] ?? '?', 'opsym'); break;
      case 'ff': case 'latch': {
        S(`M0 0H${w}V${h}H0Z`);
        for (const p of m.ins) {
          const y = m.portY[p];
          if (p === 'CLK' || p === 'C') S(`M0 ${y - 5}L7 ${y}L0 ${y + 5}`, { fill: 'none' });
          else T(5, y + 4, p.replace(/^(ARST|SRST|R)$/, 'rst').replace(/^(EN|E)$/, 'en'), 'tiny', 'start');
        }
        T(w - 5, 18, 'Q', 'tiny', 'end');
        T(w / 2, h + 12, m.kind === 'latch' ? 'latch' : (ffLabel(m.type) || 'flip-flop'), 'cap');
        break;
      }
      default: S(`M0 0H${w}V${h}H0Z`); T(w / 2, h / 2 + 4, m.type.replace(/^\$/, ''), 'lbl');
    }
  }

  /** Colour every wire by its value in a snapshot (Uint8Array, 2 = X). Pulse the ones that changed since prev. */
  showValues(snap, prev) {
    if (!this.wireEls) return;
    const animate = prev && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const { grp, path, pulse, m } of this.wireEls.values()) {
      if (!snap || !m.bits.length) { grp.dataset.v = ''; continue; }
      const vals = m.bits.map((b) => snap[b]);
      const v = vals.includes(2) ? 'x' : m.width === 1 ? String(vals[0]) : 'bus';
      grp.dataset.v = v;
      if (animate && m.bits.some((b) => prev[b] !== snap[b])) {
        pulse.classList.remove('go'); void pulse.getBoundingClientRect(); pulse.classList.add('go');
      }
    }
    for (const { grp, m } of this.cellEls.values()) {
      if ((m.kind === 'in' || m.kind === 'out') && snap) {
        const vals = m.bits.filter((b) => typeof b === 'number').map((b) => snap[b]);
        grp.dataset.v = vals.includes(2) ? 'x' : m.width === 1 ? String(vals[0]) : 'bus';
      }
    }
  }

  #paintSelection() {
    if (!this.wireEls || !this.link) return;
    const sel = this.link.selected, hov = this.link.hovered;
    const anySel = !sel.empty;
    const hit = (r, m) => m.bits.some((b) => r.bits.has(b));
    for (const { grp, m } of this.wireEls.values()) {
      const on = hit(sel, m), hv = hit(hov, m);
      grp.classList.toggle('on', on || hv);
      grp.classList.toggle('dim', anySel && !on && !hv);
    }
    for (const [id, { grp, m }] of this.cellEls) {
      const on = sel.cells.has(id) || ((m.kind === 'in' || m.kind === 'out') && sel.nets.has(m.name));
      const hv = hov.cells.has(id) || ((m.kind === 'in' || m.kind === 'out') && hov.nets.has(m.name));
      grp.classList.toggle('on', on || hv);
      grp.classList.toggle('dim', anySel && !on && !hv && m.kind !== 'const');
    }
  }
}
