// The same five wires joined to the same module, by name and by position. Swap two in the list.
import { runVerilog } from '../../lib/vlog/index.js';
import { COLOUR, onSeg, seg } from './kit.js';

const PORTS = ['a', 'b', 'cin', 'sum', 'cout'], WIRES = ['x', 'y', 'c0', 's', 'c1'], RIGHT = [0, 1, 2, 3, 4];
const DUT = 'module full_adder(input wire a, b, cin, output wire sum, cout); assign {cout, sum} = a + b + cin; endmodule';

/** Build it and read every wire: x = 1, y = 1, c0 = 0, so s should be 0 and c1 should be 1. */
export function hook(order, named) {
  const list = named ? order.map((w) => `.${PORTS[w]}(${WIRES[w]})`).join(', ') : order.map((w) => WIRES[w]).join(', ');
  const r = runVerilog(`${DUT} module t; wire x = 1, y = 1, c0 = 0, s, c1; full_adder fa (${list}); initial #1 $display("%b%b%b%b%b", x, y, c0, s, c1); endmodule`);
  return { list, values: [...r.log[0].text] };
}

export function mountHookup(box) {
  let order = [...RIGHT], named = false, picked = null;
  box.innerHTML = `
    ${seg('Connect', [['pos', 'by position'], ['name', 'by name']], 'pos')}
    <div class="vf-call"><span class="mono">full_adder fa (</span><span data-list role="group" aria-label="The connections, in order"></span><span class="mono">);</span></div>
    <div class="xp-fig"><svg viewBox="0 0 640 250" role="img"></svg></div>
    <p class="xp-say" data-say aria-live="polite"></p>`;
  const $ = (s) => box.querySelector(s), svg = $('svg'), y = (i) => 40 + i * 44;
  svg.innerHTML = `<rect x="400" y="12" width="170" height="226" class="wire"/><text x="515" y="130" text-anchor="middle" class="lbl">full_adder</text>
    ${PORTS.map((p, i) => `<text x="412" y="${y(i) + 4}" class="lbl">${p}</text><text x="576" y="${y(i) + 4}">${i < 3 ? 'input' : 'output'}</text>`).join('')}
    ${WIRES.map((w, i) => `<path class="vf-h" data-w="${i}"/><text x="40" y="${y(i) + 4}" class="lbl">${w}</text><text class="vf-mid" x="84" y="${y(i) + 6}" data-v="${i}"></text>`).join('')}`;

  function paint() {
    const { values } = hook(order, named), wrong = [];
    WIRES.forEach((w, i) => {
      const at = named ? i : order.indexOf(i), p = svg.querySelector(`[data-w="${i}"]`), c = COLOUR[values[i]];
      p.style.d = `path("M110 ${y(i)}C240 ${y(i)} 270 ${y(at)} 400 ${y(at)}")`;
      p.setAttribute('d', `M110 ${y(i)}C240 ${y(i)} 270 ${y(at)} 400 ${y(at)}`);
      p.style.stroke = c;
      const v = svg.querySelector(`[data-v="${i}"]`); v.textContent = values[i]; v.style.fill = c;
      if (at !== i) wrong.push(`${w} goes to ${PORTS[at]}`);
    });
    $('[data-list]').innerHTML = order.map((w, i) => `<button type="button" class="vf-chip" data-i="${i}" aria-pressed="${picked === i}">${named ? `.${PORTS[w]}(${WIRES[w]})` : WIRES[w]}</button>`).join('');
    $('[data-list]').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      const i = +b.dataset.i;
      if (picked === null) picked = i; else { [order[i], order[picked]] = [order[picked], order[i]]; picked = null; }
      paint();
      $(`[data-list] [data-i="${i}"]`).focus({ preventScroll: true });
    }));
    const ok = values[3] === '0' && values[4] === '1' && !/[xz]/.test(values.join('')), moved = order.some((w, i) => w !== i);
    const say = $('[data-say]'), got = `s = ${values[3]} and c1 = ${values[4]}`;
    say.textContent = picked !== null ? 'Now press the one to swap it with.'
      : named ? `${moved ? 'The list is in a different order and nothing moved: ' : ''}each wire goes to the port it names. ${got}, and 1 + 1 is 10 in binary.`.replace(/^e/, 'E')
      : !moved ? `The first name in the list goes to the first port, the second to the second. ${got}, and 1 + 1 is 10 in binary. Press two of them to swap them.`
      : `${wrong.join(', ')}. The code still builds, with no error. ${ok ? `It gives ${got}, so this mix-up happens to be harmless.` : `It gives ${got}${/x/.test(values.join('')) ? ', and x where two things drive one wire' : ''}. It should be s = 0 and c1 = 1.`}`;
    say.className = `xp-say ${picked !== null ? '' : ok ? (moved && !named ? 'warn' : 'good') : 'bad'}`;
    svg.setAttribute('aria-label', `Five wires joined to the ports of full_adder. ${wrong.length ? wrong.join(', ') : 'Every wire goes to the right port'}. ${got}.`);
  }
  onSeg(box.querySelector('.vf-row'), (v) => { named = v === 'name'; picked = null; paint(); });
  paint();
}
