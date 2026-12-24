// Draws the small gate circuits of the drills: switches on the left, gates (or empty sockets) in the middle, lamps on the right.
// Wires are coloured by what's on them. Shapes and their logic come from src/lib/drills/gates.js.
import { el } from '../lib/explorables/kit.js';
import { GATES, SHAPES, solve } from '../lib/drills/gates.js';

const W = 84, H = 60; // a gate
const LAYOUT = {
  one: {
    w: 440, h: 200, in: { a: 60, b: 140 }, at: { s1: [226, 100] }, lamps: { x: 392, y: 100 },
    wires: { a: 'M84 60H130V85H184', b: 'M84 140H130V115H184', s1: 'M268 100H378' }, dots: {},
  },
  chain: {
    w: 520, h: 250, in: { a: 46, b: 116, c: 206 }, at: { s1: [208, 81], s2: [362, 142] }, lamps: { x: 474, y: 142 },
    wires: { a: 'M84 46H124V66H166', b: 'M84 116H124V96H166', c: 'M84 206H284V157H320', s1: 'M250 81H284V127H320', s2: 'M404 142H460' }, dots: {},
  },
  pair: {
    w: 440, h: 270, in: { a: 65, b: 205 }, at: { s1: [258, 80], s2: [258, 190] }, lamps: { x: 392, twos: 190, ones: 80 },
    wires: { a: 'M84 65H216M120 65V175H216', b: 'M84 205H216M160 205V95H216', s1: 'M300 80H378', s2: 'M300 190H378' }, dots: { a: [120, 65], b: [160, 205] },
  },
};

/** One gate symbol as paths inside a w × h box: input pins on the left at 1/4 and 3/4, output in the middle of the right side. */
export function gateSymbol(kind, w = W, h = H) {
  const bubble = kind === 'nand' || kind === 'nor', g = bubble ? w - 11 : w, base = kind.replace(/^n(?=and|or)/, '');
  const body = base === 'and'
    ? `M0 0H${g - h / 2}A${h / 2} ${h / 2} 0 0 1 ${g - h / 2} ${h}H0Z`
    : `M0 0Q${g * 0.2} ${h / 2} 0 ${h}Q${g * 0.68} ${h} ${g} ${h / 2}Q${g * 0.68} 0 0 0Z`;
  return { body, tail: base === 'xor' ? `M-8 0Q${g * 0.2 - 8} ${h / 2} -8 ${h}` : '', bubble: bubble ? { cx: w - 5.5, cy: h / 2, r: 5 } : null };
}
export function drawSymbol(parent, kind, attrs, w, h) {
  const s = gateSymbol(kind, w, h);
  // The pins of an OR stop short of its curved back, so the wire is drawn on to meet it.
  if (s.tail || kind === 'or' || kind === 'nor') for (const y of [h / 4, (3 * h) / 4]) el('path', { ...attrs, d: `M0 ${y}h${w * 0.07}` }, parent);
  el('path', { ...attrs, d: s.body, fill: 'var(--bg)' }, parent);
  if (s.tail) el('path', { ...attrs, d: s.tail, fill: 'none' }, parent);
  if (s.bubble) el('circle', { ...attrs, ...s.bubble, fill: 'var(--bg)' }, parent);
}

const tint = (v) => (v == null ? 'var(--line3)' : v ? 'var(--link)' : 'var(--text3)');

/**
 * @param {SVGSVGElement} svg
 * @param {string} shapeId  a key of SHAPES
 * @param {{ fill: Record<string,string>, inputs: Record<string,number>, picked?: string, onInput?: Function, onSocket?: Function }} s
 *   Without onSocket the gates are part of the drawing. Without onInput the switches are left out and wires stay grey.
 */
export function drawCircuit(svg, shapeId, { fill, inputs, picked, onInput, onSocket }) {
  const L = LAYOUT[shapeId], shape = SHAPES[shapeId], v = inputs ? solve(shape, fill, inputs) : {};
  const keep = svg.contains(document.activeElement) ? document.activeElement.dataset.id : null;
  svg.setAttribute('viewBox', `0 0 ${L.w} ${L.h}`);
  svg.style.maxWidth = `${L.w * 1.2}px`;
  svg.replaceChildren();
  for (const [net, d] of Object.entries(L.wires)) el('path', { d, fill: 'none', stroke: inputs ? tint(v[net]) : 'var(--text2)', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-dasharray': inputs && v[net] == null ? '3 5' : null }, svg);
  for (const [net, [cx, cy]] of Object.entries(L.dots)) el('circle', { cx, cy, r: 4, style: `fill: ${inputs ? tint(v[net]) : 'var(--text2)'}` }, svg);

  const button = (id, label, pressed, act) => {
    const g = el('g', { class: 'hot', role: 'button', tabindex: 0, 'aria-label': label, 'aria-pressed': String(pressed), 'data-id': id }, svg);
    g.addEventListener('click', act);
    g.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); act(); } });
    return g;
  };
  for (const [name, y] of Object.entries(L.in)) {
    el('text', { x: 14, y: y + 5, class: 'nm', style: 'fill: var(--blue)' }, svg).textContent = name;
    if (!onInput) { el('path', { d: `M34 ${y}H84`, stroke: 'var(--text2)', 'stroke-width': 2 }, svg); continue; }
    const on = inputs[name], g = button(`in-${name}`, `Switch ${name}: ${on}`, !!on, () => onInput(name));
    el('rect', { x: 34, y: y - 22, width: 56, height: 44, fill: 'transparent' }, g);
    el('rect', { x: 38, y: y - 12, width: 46, height: 24, rx: 5, fill: 'var(--bg)', stroke: on ? 'var(--accent)' : 'var(--line3)', 'stroke-width': 1.5, class: 'edge' }, g);
    el('rect', { x: on ? 62 : 42, y: y - 8, width: 18, height: 16, rx: 2, style: `fill: ${on ? 'var(--accent)' : 'var(--line3)'}` }, g);
  }
  for (const [id, [cx, cy]] of Object.entries(L.at)) {
    const kind = fill[id], here = picked === id;
    const g = onSocket ? button(id, `${kind ? `${GATES[kind].name} gate` : 'Empty socket'}${here ? ', selected' : ''}`, here, () => onSocket(id)) : el('g', {}, svg);
    if (onSocket) g.classList.add('socket');
    if (onSocket) el('rect', { x: cx - W / 2 - 14, y: cy - H / 2 - 12, width: W + 28, height: H + 24, rx: 8, fill: kind ? 'transparent' : 'var(--bg)', stroke: here ? 'var(--accent)' : kind ? 'transparent' : 'var(--line3)', 'stroke-width': 1.5, 'stroke-dasharray': here ? null : '4 5', class: 'edge' }, g);
    if (kind) {
      const s = el('g', { transform: `translate(${cx - W / 2} ${cy - H / 2})` }, g);
      drawSymbol(s, kind, { stroke: 'var(--text)', 'stroke-width': 1.8, 'stroke-linejoin': 'round' }, W, H);
      el('text', { x: cx - 6, y: cy + 5, 'text-anchor': 'middle', style: 'fill: var(--text2); font-size: 13px' }, g).textContent = GATES[kind].name;
    } else el('text', { x: cx, y: cy + 5, 'text-anchor': 'middle' }, g).textContent = here ? 'pick a gate' : 'empty';
  }
  const { x: lx, ...lamps } = L.lamps;
  for (const [lamp, y] of Object.entries(lamps)) {
    const on = inputs ? v[shape.out[lamp]] : null;
    if (on) el('circle', { cx: lx, cy: y, r: 21, style: 'fill: var(--accent); opacity: .18' }, svg);
    el('circle', { cx: lx, cy: y, r: 13, style: `fill: ${on ? 'var(--accent)' : 'var(--bg)'}`, stroke: on ? 'var(--accent)' : inputs ? tint(on) : 'var(--text2)', 'stroke-width': 2 }, svg);
    el('text', { x: lx, y: y + 38, 'text-anchor': 'middle', class: 'nm', style: 'fill: var(--link)' }, svg).textContent = lamp;
  }
  if (keep) svg.querySelector(`[data-id="${keep}"]`)?.focus();
}
