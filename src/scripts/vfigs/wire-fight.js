// Two drivers and a resistor on one wire. combine() is the simulator's own rule for it.
import { bitOf, combine, rangeOf } from '../../lib/vlog/kernel.js';
import { COLOUR, onSeg, seg } from './kit.js';

const SAY = {
  z: 'Nobody drives the wire, so it reads z. A real wire like this would float, and drift to whatever is nearby.',
  fight: 'One driver pulls up and the other pulls down, just as hard. The simulator can\'t say who wins, so it reads x. In a real chip that\'s a short from supply to ground, and it gets hot.',
};

export function mountFight(box) {
  const four = [['0', '0'], ['1', '1'], ['x', 'x'], ['z', 'z']];
  const st = { a: '1', b: 'z', pull: 'none' };
  box.innerHTML = `
    ${seg('Driver A', four, st.a)}${seg('Driver B', four, st.b)}${seg('Resistor', [['none', 'none'], ['up', 'pull-up'], ['down', 'pull-down']], st.pull)}
    <div class="xp-fig"><svg viewBox="0 0 640 190" role="img">
      <g class="drv"><path d="M70 30 L118 55 L70 80 Z"/><path d="M118 55 H300"/><text x="24" y="60" data-a></text><text x="60" y="22">driver A</text></g>
      <g class="drv"><path d="M70 110 L118 135 L70 160 Z"/><path d="M118 135 H300"/><text x="24" y="140" data-b></text><text x="60" y="180">driver B</text></g>
      <g class="net"><path d="M300 55V135M300 95H500"/><circle cx="300" cy="95" r="4"/></g>
      <path class="hot" d="M118 55H300V135H118" data-hot />
      <g data-res><path class="wire" d="M420 95 v-14 l-8 -4 l16 -8 l-16 -8 l16 -8 l-8 -4 v-14" /><path class="wire" d="M408 35h24"/><text x="438" y="66" data-rt></text></g>
      <text class="vf-big" x="520" y="106" data-out></text><text x="520" y="132">the wire reads</text>
    </svg></div>
    <p class="xp-say" data-say aria-live="polite"></p>`;
  const $ = (s) => box.querySelector(s), rows = box.querySelectorAll('.vf-row');
  const drv = box.querySelectorAll('.drv'), net = $('.net'), res = $('[data-res]');

  function paint() {
    const A = rangeOf(st.a, 6, 6), B = rangeOf(st.b, 6, 6), P = st.pull === 'up' ? [5, 5] : st.pull === 'down' ? [-5, -5] : [0, 0];
    const v = bitOf([A, B, P].reduce(combine));
    [[drv[0], st.a], [drv[1], st.b], [net, v]].forEach(([g, x]) => { g.style.setProperty('--c', COLOUR[x]); g.classList.toggle('off', x === 'z'); });
    $('[data-a]').textContent = st.a; $('[data-b]').textContent = st.b;
    $('[data-out]').textContent = v; $('[data-out]').style.fill = COLOUR[v];
    res.style.display = st.pull === 'none' ? 'none' : '';
    res.setAttribute('transform', st.pull === 'down' ? 'translate(0 190) scale(1 -1)' : '');
    $('[data-rt]').textContent = st.pull === 'up' ? 'to 1' : 'to 0';
    $('[data-rt]').setAttribute('transform', st.pull === 'down' ? 'translate(0 128) scale(1 -1)' : '');
    const fight = [st.a, st.b].sort().join('') === '01';
    $('[data-hot]').classList.toggle('on', fight);
    $('[data-hot]').classList.toggle('back', st.b === '1');
    const on = [st.a, st.b].filter((x) => x !== 'z');
    const say = fight ? SAY.fight : !on.length ? (st.pull === 'none' ? SAY.z : `Both drivers have let go, so the resistor gets its way and the wire reads ${v}. This is how a shared line gets a resting value.`)
      : v === 'x' ? 'One of the drivers doesn\'t know its own value, so the wire doesn\'t either.'
      : on.length === 2 ? `Both drivers say ${v}. They agree, so there's no fight.` : `Only one driver is on, and it says ${v}.${st.pull === 'none' ? ' The other has let go.' : ' A driver is stronger than a resistor, so the resistor doesn\'t matter.'}`;
    $('[data-say]').textContent = say;
    $('[data-say]').className = `xp-say ${v === 'x' ? 'bad' : v === 'z' ? 'warn' : 'good'}`;
    $('svg').setAttribute('aria-label', `Driver A is ${st.a}, driver B is ${st.b}, resistor ${st.pull}. The wire reads ${v}.`);
  }
  onSeg(rows[0], (v) => { st.a = v; paint(); });
  onSeg(rows[1], (v) => { st.b = v; paint(); });
  onSeg(rows[2], (v) => { st.pull = v; paint(); });
  paint();
}
