// How many gates an operator builds. The counts come from Yosys (scripts/vlog-gates.mjs).
import gates from '../../data/operator-gates.json';
import { esc, onSeg, seg } from './kit.js';

const SAY = {
  '~a': 'One inverter for each bit.', 'a & b': 'One gate for each bit, and no bit cares about its neighbours.', 'a ^ b': 'One gate for each bit.',
  '&a': 'Every bit goes into one answer, so the gates form a tree.', 'a && b': 'Two trees, one to ask whether each side is zero, and one gate to join them.',
  'a == b': 'Compare each pair of bits, then a tree to check that they all agree.', 'a < b': 'It works like a subtraction: the lower bits can decide it when the higher ones are equal.',
  's ? a : b': 'One two-way switch for each bit, all worked by s.', 'a << 3': 'Nothing at all. The distance is fixed, so it\'s only wires.', 'a << b': 'The distance can change, so it needs a row of switches for each bit of b that matters.',
  '-a': 'Flip every bit and add 1.', 'a + b': 'A carry has to be able to get from the bottom bit to the top one.', 'a * b': 'A column of additions, one for each bit of b.',
  'a / b': 'Long division, one row of subtraction for each bit, and each row waits for the one before.', '{a, b}': 'Nothing. It says which wire goes where.',
};

export function mountCost(box) {
  let op = 'a + b', w = '8';
  box.innerHTML = `
    <div class="vf-try ops" role="group" aria-label="Operator">${Object.keys(gates).map((k) => `<button type="button" class="vf-chip" data-op="${esc(k)}" aria-pressed="${k === op}">${esc(k)}</button>`).join('')}</div>
    ${seg('Bits', ['4', '8', '16', '32'].map((x) => [x, x]), w)}
    <div class="xp-stats"><div class="xp-stat"><span class="xp-k">gates</span><span class="xp-v" data-g></span></div><div class="xp-stat"><span class="xp-k">one after another</span><span class="xp-v" data-d></span></div></div>
    <canvas class="vf-dots" data-dots role="img"></canvas>
    <p class="xp-say good" data-say aria-live="polite"></p>`;
  const $ = (s) => box.querySelector(s), cv = $('canvas');

  function paint() {
    const [n, deep] = gates[op][w], W = cv.clientWidth || 600, big = Math.max(4, Math.min(12, Math.floor(Math.sqrt((W * 130) / Math.max(n, 1))))), cols = Math.floor(W / big), H = Math.max(24, Math.ceil(n / cols) * big), r = devicePixelRatio || 1;
    cv.width = W * r; cv.height = H * r; cv.style.height = `${H}px`;
    const c = cv.getContext('2d');
    c.scale(r, r); c.fillStyle = '#62D6A2';
    for (let i = 0; i < n; i++) c.fillRect((i % cols) * big, Math.floor(i / cols) * big, big - Math.max(1, big / 4), big - Math.max(1, big / 4));
    $('[data-g]').textContent = n.toLocaleString('en');
    $('[data-d]').textContent = deep.toLocaleString('en');
    const adders = n / gates['a + b'][w][0];
    $('[data-say]').textContent = `${SAY[op]}${adders >= 2 ? ` It takes as many gates as ${Math.round(adders)} adders of the same width.` : ''}`;
    cv.setAttribute('aria-label', `${n} gates for ${op} on ${w}-bit numbers.`);
  }
  box.querySelectorAll('[data-op]').forEach((b) => b.addEventListener('click', () => {
    op = b.dataset.op;
    box.querySelectorAll('[data-op]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    paint();
  }));
  onSeg($('.vf-row'), (v) => { w = v; paint(); });
  new ResizeObserver(paint).observe($('.xp-stats'));
  paint();
}
