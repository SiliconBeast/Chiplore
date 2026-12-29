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
