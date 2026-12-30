export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const COLOUR = { 0: '#6B778A', 1: '#62D6A2', x: '#F0697F', z: '#9DB8FF' };

/** A row of choices: one pressed at a time. */
export function seg(label, options, value) {
  return `<div class="vf-row"><span class="xp-k">${label}</span><div class="xp-seg" role="group" aria-label="${label}">${options.map(([v, t]) => `<button type="button" data-v="${v}" aria-pressed="${v === value}">${t}</button>`).join('')}</div></div>`;
}
export function onSeg(row, fn) {
  row.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    row.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    fn(b.dataset.v);
  }));
}

/** How wide to draw: the room there is, up to 640. Calls back when it changes, so nothing has to scroll on a phone. */
export const room = (box) => Math.max(260, Math.min(640, box.clientWidth || 640));
export function onRoom(box, fn) {
  let was = room(box);
  new ResizeObserver(() => { const w = room(box); if (w !== was) { was = w; fn(); } }).observe(box);
}

/** One row of waves as a path: a value per step, and v.y for each. */
export function wave(values, x, y, h) {
  let d = '';
  values.forEach((v, i) => { const Y = v === '1' ? y : v === '0' ? y + h : y + h / 2; d += `${i ? 'L' : 'M'}${x(i)} ${Y}L${x(i + 1)} ${Y}`; });
  return d;
}
