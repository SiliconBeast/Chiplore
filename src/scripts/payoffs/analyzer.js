// Payoffs for the logic analyzer capstone.
//   trigger   stage 1: draw your own probe samples and see which cycle your trigger fires on
//   capture   stage 2: a busy little bus, your capture buffer, and the 16 samples it kept
//   skip      stage 3: the same bus with a glitch on the fifth request, and a skip setting to find it
import { Live } from '../../lib/capstone/live.js';
import { busSamples, runCapture } from '../../lib/capstone/analyzer.js';
import { bench, bitPath, esc, note, num, still, YOURS, OURS, INPUT, WRONG } from './util.js';

const NAMES = ['req', 'ack', 'data', 'strobe'];

export function mount(box, { P }) {
  const show = P.payoff.show;
  let raf = 0;

  function trigger(r) {
    const N = 24;
    let samples = [0, 0, 3, 5, 5, 5, 0, 1, 5, 5, 0, 0, 13, 5, 0, 0, 5, 5, 0, 0, 0, 5, 0, 0];
    box.innerHTML = `
      <p class="quiet pay-lead">Click a wave to flip that wire for one cycle, or type the samples as hex digits. The trigger is armed on cycle 0.</p>
      <form class="ser-form" data-set>
        <label class="caps" for="la-s">Samples</label><input id="la-s" class="mono" maxlength="${N}" autocomplete="off" spellcheck="false">
        <span class="pair"><label class="caps" for="la-m">Mask</label><input id="la-m" class="mono narrow" maxlength="4" value="1111" autocomplete="off" spellcheck="false"></span>
        <span class="pair"><label class="caps" for="la-v">Value</label><input id="la-v" class="mono narrow" maxlength="4" value="0101" autocomplete="off" spellcheck="false"></span>
      </form>
      <div class="pay-scroll" data-out></div>
      <p class="mon-note" data-note role="status"></p>`;
    const $ = (s) => box.querySelector(s);
    const bits4 = (s) => parseInt(s.replace(/[^01]/g, '') || '0', 2) & 15;
    const fire = (sim, mask, value) => {
      const live = new Live(sim, { clock: P.clock, outputs: ['trig', 'triggered'] });
      live.reset('rst', 2, 1, { arm: 0, probe: 0, mask, value });
      return [...samples, 0].map((probe, i) => live.cycle({ arm: i === 0 ? 1 : 0, probe, mask, value }).trig);
    };
    const paint = () => {
      const mask = bits4($('#la-m').value), value = bits4($('#la-v').value);
      const mine = fire(r.traces.user.sim, mask, value), ours = fire(r.traces.ref.sim, mask, value);
      const W = 640, L = 64, dx = (W - L) / (N + 1), row = 30;
      let s = '';
      samples.forEach((v, i) => { if (((v ^ value) & mask) === 0) s += `<rect x="${L + i * dx}" y="4" width="${dx}" height="${4 * row}" fill="#16251F"/>`; });
      for (let b = 3; b >= 0; b--) {
        const y = 4 + (3 - b) * row;
        s += `<text x="0" y="${y + 20}" fill="${(mask >> b) & 1 ? INPUT : OURS}">probe[${b}]</text><path d="${bitPath(samples.map((v) => (v >> b) & 1), { x: L, dx, hi: y + 6, lo: y + 24 })}" fill="none" stroke="${INPUT}" stroke-width="2" opacity="${(mask >> b) & 1 ? 1 : 0.4}"/>`;
        samples.forEach((_, i) => { s += `<rect class="hit" data-flip="${i},${b}" x="${L + i * dx}" y="${y}" width="${dx}" height="${row}" fill="transparent"/>`; });
      }
      const same = mine.every((v, i) => v === ours[i]);
      [['trig', mine, same ? YOURS : WRONG, ''], ['expected', ours, OURS, ' stroke-dasharray="5 4"']].forEach(([label, v, c, dash], k) => {
        const y = 4 + (4 + k) * row + 8;
        s += `<text x="0" y="${y + 20}" fill="${c}">${label}</text><path d="${bitPath(v, { x: L, dx, hi: y + 6, lo: y + 24 })}" fill="none" stroke="${c}" stroke-width="2"${dash}/>`;
      });
      $('[data-out]').innerHTML = `<svg class="pay-svg" viewBox="0 0 ${W} ${6 * row + 16}" role="img" aria-label="Your probe samples and the cycle your trigger fires on">${s}</svg>`;
      const at = ours.indexOf('1');
      note($('[data-note]'), same
        ? at < 0 ? 'Never fires: the wires don’t start matching after the arm. Shaded cycles match the pattern.' : `Fires on cycle ${at}, one cycle after the match starts on cycle ${at - 1}. Shaded cycles match the pattern.`
        : `Yours pulses ${mine.filter((v) => v === '1').length} time${mine.filter((v) => v === '1').length === 1 ? '' : 's'}; it should be ${at < 0 ? 'none' : `once, on cycle ${at}`}. Shaded cycles match the pattern.`, same ? 'good' : 'bad');
      box.querySelectorAll('[data-flip]').forEach((el) => el.addEventListener('click', () => {
        const [i, b] = el.dataset.flip.split(',').map(Number);
        samples[i] ^= 1 << b;
        sync(); paint();
      }));
    };
    const sync = () => { $('#la-s').value = samples.map((v) => v.toString(16)).join(''); };
    $('#la-s').addEventListener('input', (e) => {
      const d = [...e.target.value].filter((c) => /[0-9a-f]/i.test(c)).map((c) => parseInt(c, 16));
      samples = Array.from({ length: N }, (_, i) => d[i] ?? 0);
      paint();
    });
    $('#la-m').addEventListener('input', paint);
    $('#la-v').addEventListener('input', paint);
    $('[data-set]').addEventListener('submit', (e) => e.preventDefault());
    sync(); paint();
  }

  function capture(r) {
    const withSkip = show === 'skip';
    const bus = busSamples({ glitch: withSkip });
    box.innerHTML = `
      <p class="quiet pay-lead">${withSkip
        ? 'These four wires run past your analyzer. One of the requests has a glitch in it, and you can only keep 16 samples. Change skip and arm again until you catch it.'
        : 'These four wires run past your analyzer. Pick a wire to trigger on, arm it, and see which 16 samples it keeps.'}</p>
      <form class="ser-form" data-set>
        <label class="caps" for="la-ch">Rising edge of</label>
        <select id="la-ch">${NAMES.map((n, i) => `<option value="${i}">${n}</option>`).join('')}</select>
        ${withSkip ? '<span class="pair"><label class="caps" for="la-skip">Skip</label><input id="la-skip" class="mono narrow" type="number" min="0" max="15" value="0"></span>' : ''}
        <button class="btn sm go" data-arm>Arm</button>
      </form>
      <p class="caps pay-cap">On the wires, ${bus.length} samples</p>
      <div class="pay-scroll" data-strip></div>
      <p class="caps pay-cap">What your analyzer kept</p>
      <div class="pay-scroll" data-kept></div>
      <p class="mon-note" data-note role="status"></p>`;
    const $ = (s) => box.querySelector(s);
    const W = 640, L = 56, row = 16;
    const dx = (W - L) / bus.length;

    function strip(upto, win) {
      let s = win ? `<rect x="${L + win[0] * dx}" y="0" width="${(win[1] - win[0]) * dx}" height="${4 * row + 8}" fill="#16251F" stroke="${YOURS}"/>` : '';
      NAMES.forEach((n, b) => {
        const y = 4 + b * row;
        s += `<text x="0" y="${y + 12}" fill="${OURS}">${n}</text><path d="${bitPath(bus.map((v) => (v >> b) & 1), { x: L, dx, hi: y + 2, lo: y + 12 })}" fill="none" stroke="${INPUT}" stroke-width="1.2"/>`;
      });
      if (upto != null) s += `<line x1="${L + upto * dx}" x2="${L + upto * dx}" y1="0" y2="${4 * row + 8}" stroke="#E7EAF0"/>`;
      $('[data-strip]').innerHTML = `<svg class="pay-svg" viewBox="0 0 ${W} ${4 * row + 8}" role="img" aria-label="Four wires over ${bus.length} cycles${win ? `, with the captured part marked, cycles ${win[0]} to ${win[1] - 1}` : ''}">${s}</svg>`;
    }

    function kept(mine, ours) {
      if (!mine) { $('[data-kept]').innerHTML = '<p class="quiet" style="font-size: 14px">Nothing yet.</p>'; return; }
      const d = (W - L) / 16, h = 30;
      let s = `<rect x="${L + 8 * d}" y="0" width="${d}" height="${4 * h + 4}" fill="#16251F"/><text x="${L + 8.5 * d}" y="${4 * h + 20}" text-anchor="middle" fill="${YOURS}">trigger</text>`;
      for (let i = 0; i < 16; i += 4) if (i !== 8) s += `<text x="${L + (i + 0.5) * d}" y="${4 * h + 20}" text-anchor="middle" fill="${OURS}">${i}</text>`;
      NAMES.forEach((n, b) => {
        const y = 2 + b * h, get = (list) => list.map((v) => (v == null ? 'x' : (v >> b) & 1));
        const ok = get(mine).every((v, i) => v === get(ours)[i]);
        s += `<text x="0" y="${y + 20}" fill="${OURS}">${n}</text>`;
        if (!ok) s += `<path d="${bitPath(get(ours), { x: L, dx: d, hi: y + 5, lo: y + 25 })}" fill="none" stroke="${OURS}" stroke-width="2" stroke-dasharray="5 4"/>`;
        s += `<path d="${bitPath(get(mine), { x: L, dx: d, hi: y + 5, lo: y + 25 })}" fill="none" stroke="${ok ? YOURS : WRONG}" stroke-width="2"/>`;
      });
      $('[data-kept]').innerHTML = `<svg class="pay-svg" viewBox="0 0 ${W} ${4 * h + 26}" role="img" aria-label="The 16 captured samples">${s}</svg>`;
    }

    function arm() {
      cancelAnimationFrame(raf);
      const ch = +$('#la-ch').value;
      const skip = withSkip ? Math.max(0, Math.min(15, +$('#la-skip').value || 0)) : undefined;
      const go = (sim) => runCapture(new Live(sim, { clock: P.clock, outputs: ['done', 'rdata'] }), bus, { mask: 1 << ch, value: 1 << ch, skip });
      const mine = go(r.traces.user.sim), ours = go(r.traces.ref.sim);
      const finish = () => {
        strip(null, mine.done ? [mine.done - 16, mine.done] : null);
        kept(mine.done ? mine.samples : null, ours.samples ?? []);
        const same = mine.done === ours.done && (!mine.done || mine.samples.every((v, i) => v === ours.samples[i]));
        const el = $('[data-note]');
        if (!same) note(el, mine.done ? 'Dashed grey is what should have been kept. If the trigger isn’t in the middle, count the samples taken after it.' : 'Your capture never finished. Does done ever go to 1?', 'bad');
        else if (!mine.done) note(el, `There aren’t enough ${NAMES[ch]} edges on the wires for that, so it’s still waiting.`);
        else if (withSkip && ch === 0 && bus.glitchAt >= mine.done - 16 && bus.glitchAt < mine.done) note(el, 'Got it. req drops for a single cycle and comes back. That’s the glitch, with 8 samples of lead-up to explain it.', 'good');
        else note(el, `Eight samples from before the edge, the edge itself, and seven after.${withSkip ? ' This one looks clean.' : ''}`, 'good');
      };
      $('[data-note]').textContent = '';
      if (still()) return finish();
      kept(null);
      const end = mine.done || bus.length, t0 = performance.now(), ms = 300 + end * 9;
      const tick = (t) => {
        if (!box.isConnected) return;
        const k = Math.min(1, (t - t0) / ms);
        strip(Math.round(k * end));
        if (k < 1) raf = requestAnimationFrame(tick); else finish();
      };
      raf = requestAnimationFrame(tick);
    }
    $('[data-set]').addEventListener('submit', (e) => { e.preventDefault(); arm(); });
    strip(null); kept(null);
    arm();
  }

  return bench(box, {
    before: 'Run the checks, then point your analyzer at some wires.',
    stop: () => cancelAnimationFrame(raf),
    draw: (r) => (show === 'trigger' ? trigger(r) : capture(r)),
  });
}
