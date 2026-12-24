// A short list to pick one answer from, for the drills. Rows and hairlines, native radio buttons.
let made = 0;
/** @returns {{ picked(): number, mark(i: number, ok: boolean): void }} */
export function choices(box, options, onChange, label = 'Answers') {
  const name = `dr-${made++}`;
  box.className = 'dr-opts';
  box.setAttribute('role', 'radiogroup');
  box.setAttribute('aria-label', label);
  box.innerHTML = options.map((o, i) => `<label><input type="radio" name="${name}" value="${i}"><span>${o}</span></label>`).join('');
  const rows = [...box.querySelectorAll('label')];
  box.onchange = () => { rows.forEach((r) => (r.className = '')); onChange(); };
  return {
    picked: () => rows.findIndex((r) => r.firstChild.checked),
    mark: (i, ok) => { if (rows[i]) rows[i].className = ok ? 'right' : 'wrong'; },
  };
}
