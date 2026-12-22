// Payoffs for the packet sniffer capstone.
//   crc      stage 1: your CRC of anything you type, and what one flipped bit does to it
//   frame    stage 2: a frame laid out bit by bit; click any bit to damage it
//   decoder  stage 3: text sent as frames over a noisy line, printed as your sniffer finds them
import { Live } from '../../lib/capstone/live.js';
import { bitsOf, frameBits, lineFor } from '../../lib/capstone/packet.js';
import { bench, esc, hex, note, num, still } from './util.js';

const ch = (n) => (n == null ? '·' : n >= 32 && n < 127 ? String.fromCharCode(n) : '·');
const bytesOf = (s) => [...s].map((c) => c.charCodeAt(0) & 255);

export function mount(box, { P }) {
  const show = P.payoff.show;
  let raf = 0;

  function crc(r) {
    box.innerHTML = `
      <form class="ser-form" data-set><label class="caps" for="pk-t">Data</label><input id="pk-t" class="mono" maxlength="16" value="123456789" autocomplete="off" spellcheck="false"></form>
      <div class="ser-slider"><label class="caps" for="pk-b">Flip bit <span data-val></span></label><input id="pk-b" type="range" min="-1" max="71" value="-1"></div>
      <div class="ser-rows" data-out></div>
      <p class="mon-note" data-note role="status"></p>`;
    const $ = (s) => box.querySelector(s);
    const run = (sim, bits) => {
      const live = new Live(sim, { clock: P.clock, outputs: ['crc'] });
      live.cycle({ clr: 1, en: 0, din: 0 });
      for (const din of bits) live.cycle({ clr: 0, en: 1, din });
      return num(live.cycle({ clr: 0, en: 0, din: 0 }).crc);
    };
    const paint = () => {
      const bits = bytesOf($('#pk-t').value).flatMap(bitsOf);
      const sl = $('#pk-b');
      sl.max = Math.max(0, bits.length - 1);
      const at = Math.min(+sl.value, bits.length - 1);
      const hurt = bits.map((b, i) => (i === at ? b ^ 1 : b));
      const mine = run(r.traces.user.sim, bits), ours = run(r.traces.ref.sim, bits);
      const mine2 = run(r.traces.user.sim, hurt), ours2 = run(r.traces.ref.sim, hurt);
      $('[data-val]').textContent = at < 0 ? 'none' : at;
      const line = (b) => { let s = ''; b.forEach((v, i) => { if (i && i % 8 === 0) s += ' '; s += i === at ? `<span class="ser-bad">${v}</span>` : v; }); return s; };
      $('[data-out]').innerHTML = `<p class="ser-row"><span class="caps">bits in</span><span class="mono small">${line(at < 0 ? bits : hurt)}</span></p>
        <p class="ser-row"><span class="caps">your CRC</span><span class="mono">0x${hex(mine)}</span></p>
        ${at < 0 ? '' : `<p class="ser-row"><span class="caps">after the flip</span><span class="mono">0x${hex(mine2)}</span></p>`}`;
      const same = mine === ours && mine2 === ours2;
      note($('[data-note]'), !same ? `It should be 0x${hex(ours)}${at < 0 ? '' : `, and 0x${hex(ours2)} after the flip`}.`
        : at < 0 ? 'Slide to damage one bit of the data and see whether the CRC notices.'
        : `One bit out of ${bits.length} changed and the CRC went from 0x${hex(mine)} to 0x${hex(mine2)}. A single flipped bit always changes it.`, same ? 'good' : 'bad');
    };
    $('#pk-t').addEventListener('input', paint);
    $('#pk-b').addEventListener('input', paint);
    $('[data-set]').addEventListener('submit', (e) => e.preventDefault());
    paint();
  }

  function frame(r) {
    const PARTS = [['preamble', 0, 16], ['start', 16, 24], ['data', 24, 40], ['check', 40, 48]];
    const flips = new Set();
    box.innerHTML = `
      <form class="ser-form" data-set><span class="pair"><label class="caps" for="pk-t">Two characters</label><input id="pk-t" class="mono narrow" maxlength="2" value="Hi" autocomplete="off" spellcheck="false"></span><button type="button" class="btn sm" data-mend>Undo the damage</button></form>
      <div class="frame-bits" data-bits></div>
      <div class="ser-rows" data-out></div>
      <p class="mon-note" data-note role="status"></p>`;
    const $ = (s) => box.querySelector(s);
    const run = (sim, bits) => {
      const live = new Live(sim, { clock: P.clock, outputs: ['sfd', 'good', 'bad'] });
      live.reset('rst', 2, 1, { din: 0 });
      const n = { sfd: 0, good: 0, bad: 0 };
      for (const din of [...bits, ...new Array(30).fill(0)]) { const o = live.cycle({ din }); for (const k of Object.keys(n)) if (o[k] === '1') n[k]++; }
      return n;
    };
    const paint = (focus) => {
      const t = bytesOf($('#pk-t').value.padEnd(2, ' '));
      const bits = frameBits(t[0], t[1]).map((b, i) => (flips.has(i) ? b ^ 1 : b));
      $('[data-bits]').innerHTML = PARTS.map(([name, a, b]) => `<div><p class="caps">${name}</p><div class="bitrow">${bits.slice(a, b).map((v, i) => `<button type="button" class="mono${flips.has(a + i) ? ' is-hurt' : ''}" data-bit="${a + i}" aria-label="${name} bit ${i}: ${v}${flips.has(a + i) ? ', flipped' : ''}">${v}</button>`).join('')}</div></div>`).join('');
      if (focus != null) box.querySelector(`[data-bit="${focus}"]`)?.focus();
      const mine = run(r.traces.user.sim, bits), ours = run(r.traces.ref.sim, bits);
      const say = (n) => (n.good ? 'good' : n.bad ? 'bad' : 'nothing');
      $('[data-out]').innerHTML = `<p class="ser-row"><span class="caps">Your sniffer</span><span class="mono" style="color: ${mine.good ? 'var(--link)' : mine.bad ? 'var(--red)' : 'var(--text2)'}">${say(mine)}</span></p>`;
      const same = ['sfd', 'good', 'bad'].every((k) => mine[k] === ours[k]);
      note($('[data-note]'), !same ? `It should say ${say(ours)}.`
        : ours.good ? (flips.size ? 'Still good. Either the damage missed the part that matters, or the flips cancelled out, which takes some doing.' : 'A clean frame. Click any bit to damage it.')
        : ours.bad ? 'Caught. The CRC of the data and its check byte together didn’t come out as 0.'
        : 'It never saw the start byte, so as far as the sniffer knows there was no frame at all.', same ? 'good' : 'bad');
    };
    $('[data-bits]').addEventListener('click', (e) => {
      const b = e.target.closest('[data-bit]');
      if (!b) return;
      const i = +b.dataset.bit;
      if (!flips.delete(i)) flips.add(i);
      paint(i);
    });
    $('[data-mend]').addEventListener('click', () => { flips.clear(); paint(); });
    $('#pk-t').addEventListener('input', () => paint());
    $('[data-set]').addEventListener('submit', (e) => e.preventDefault());
    paint();
  }

  function decoder(r) {
    let seed = 1;
    box.innerHTML = `
      <form class="ser-form" data-set><label class="caps" for="pk-t">Send</label><input id="pk-t" class="mono" maxlength="40" value="Hello from the wire." autocomplete="off" spellcheck="false"><button class="btn sm go">Send</button></form>
      <div class="ser-slider"><label class="caps" for="pk-n">Noise <span data-val></span></label><input id="pk-n" type="range" min="0" max="40" value="4"></div>
      <div class="wire" aria-hidden="true"><span data-wire></span></div>
      <ol class="frames" data-out aria-label="Frames your sniffer found"></ol>
      <p class="mon-note" data-note role="status"></p>`;
    const $ = (s) => box.querySelector(s);
    const run = (sim, line) => {
      const live = new Live(sim, { clock: P.clock, outputs: ['valid', 'ok', 'data', 'good_count', 'bad_count'] });
      live.reset('rst', 2, 1, { din: 0 });
      const got = [];
      let o;
      [...line, ...new Array(30).fill(0)].forEach((din, at) => { o = live.cycle({ din }); if (o.valid === '1') got.push({ at, ok: o.ok === '1', data: num(o.data) }); });
      return { got, good: num(o.good_count), bad: num(o.bad_count) };
    };
    const label = () => { $('[data-val]').textContent = `${(+$('#pk-n').value / 10).toFixed(1)}% of bits flipped`; };
    const go = () => {
      cancelAnimationFrame(raf);
      const text = $('#pk-t').value || 'Hi';
      const { line, flips, frames } = lineFor(text, { noise: +$('#pk-n').value / 1000, seed: seed++ });
      const mine = run(r.traces.user.sim, line), ours = run(r.traces.ref.sim, line);
      const list = $('[data-out]');
      list.innerHTML = '';
      const add = (f) => {
        const hi = f.data == null ? null : f.data >> 8, lo = f.data == null ? null : f.data & 255;
        const li = document.createElement('li');
        li.className = f.ok ? '' : 'is-bad';
        li.innerHTML = `<span class="mono">${hex(hi)} ${hex(lo)}</span><span class="mono chars">${esc(ch(hi) + ch(lo))}</span><span class="caps">${f.ok ? 'good' : 'damaged'}</span>`;
        list.appendChild(li);
      };
      const finish = () => {
        const same = JSON.stringify(mine) === JSON.stringify(ours);
        const missed = frames - ours.got.length;
        note($('[data-note]'), !same ? 'Your sniffer reports different frames from ours on the same line. Compare the bytes with what was sent.'
          : `${frames} frame${frames === 1 ? '' : 's'} sent, ${flips} bit${flips === 1 ? '' : 's'} flipped on the way. ${mine.good} good, ${mine.bad} damaged${missed > 0 ? `, and ${missed} never seen because the start byte itself was hit` : ''}.`, same ? 'good' : 'bad');
      };
      const wire = $('[data-wire]');
      wire.textContent = '';
      if (still()) { mine.got.forEach(add); return finish(); }
      note($('[data-note]'), 'Sending…');
      let k = 0;
      const t0 = performance.now(), ms = Math.min(6000, line.length * 7), total = line.length + 30;
      const tick = (t) => {
        if (!box.isConnected) return;
        const at = Math.min(1, (t - t0) / ms) * total;
        wire.textContent = line.slice(Math.max(0, Math.floor(at) - 96), Math.floor(at)).join('');
        while (k < mine.got.length && mine.got[k].at <= at) add(mine.got[k++]);
        if (at < total) raf = requestAnimationFrame(tick); else finish();
      };
      raf = requestAnimationFrame(tick);
    };
    $('[data-set]').addEventListener('submit', (e) => { e.preventDefault(); go(); });
    $('#pk-n').addEventListener('input', label);
    label();
    go();
  }

  return bench(box, {
    before: 'Run the checks, then put something on the wire.',
    stop: () => cancelAnimationFrame(raf),
    draw: (r) => (show === 'crc' ? crc(r) : show === 'frame' ? frame(r) : decoder(r)),
  });
}
