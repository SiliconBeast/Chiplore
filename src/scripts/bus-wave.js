// Signals against clocks: a row per signal, a column per clock. Click a clock to pick it.
// A table on purpose: it reads well without the lines, and scrolls on a phone with the names kept.

/**
 * @param {HTMLElement} box
 * @param {{ rows: { name: string, key: string, side?: 'out'|'back', word?: boolean }[], log: object[], at?: number, wrong?: (key: string, clock: number) => boolean, pick?: (clock: number) => void }} o
 *   side: who drives it. out: the one who asks (blue). back: the one who answers (green).
 */
export function drawWave(box, { rows, log, at = -1, wrong = () => false, pick }) {
  const cell = (r, c) => {
    const v = log[c][r.key], before = c ? log[c - 1][r.key] : r.word ? null : 0;
    const bad = wrong(r.key, c) ? ' is-bad' : '', now = c === at ? ' is-now' : '';
    if (r.word) return `<td class="${now}${bad}"><span>${v === null || v === undefined ? '' : v === before && c ? '″' : v}</span></td>`;
    const y = (b) => (b ? 7 : 25), d = v === null ? 'M0 7L40 25M0 25L40 7' : `M0 ${y(before)}V${y(v)}H40`;
    return `<td class="${now}${bad}"><svg viewBox="0 0 40 32" preserveAspectRatio="none" role="img" aria-label="${v ?? 'unknown'}"><path d="${d}" /></svg></td>`;
  };
  const left = box.scrollLeft, had = document.activeElement?.closest?.('[data-c]')?.dataset.c;
  box.classList.add('bw');
  box.innerHTML = `<table><thead><tr><th>clock</th>${log.map((l, c) => `<td class="${l.moves ? 'moves' : ''}"><button type="button" data-c="${c}" aria-pressed="${c === at}">${c + 1}</button></td>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr class="${r.side ?? ''}"><th>${r.name}</th>${log.map((_, c) => cell(r, c)).join('')}</tr>`).join('')}</tbody></table>`;
  box.scrollLeft = left;
  if (pick) box.querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', () => pick(+b.dataset.c)));
  if (had !== undefined && box.contains(document.activeElement) === false) box.querySelector(`[data-c="${had}"]`)?.focus({ preventScroll: true });
}
