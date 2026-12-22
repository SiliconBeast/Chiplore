// Payoffs for the synth capstone. Every sound is your design, one clock per sample at 8 kHz.
//   tone   stage 1: a pitch slider over your oscillator's saw and square
//   note   stage 2: hold a key for as long as you like and see the envelope shape the wave
//   tune   stage 3: the whole tune rendered, drawn and played, one lamp per note
import { Live } from '../../lib/capstone/live.js';
import { tracePath, play, stop as silence } from '../../lib/capstone/scope.js';
import { RATE, pitchName, renderTune, notesOf } from '../../lib/capstone/synth.js';
import { bench, bitPath, esc, note, num, still, YOURS, OURS, INPUT, WRONG } from './util.js';

const W = 640;

export function mount(box, { P }) {
  const show = P.payoff.show;
  let run = 0;   // bumped to cancel a render or a playback that's no longer wanted
  const stop = () => { run++; silence(); };

  function tone(r) {
    box.innerHTML = `
      <div class="ser-slider"><label class="caps" for="sy-step">step <span data-val></span></label><input id="sy-step" type="range" min="1" max="255" value="134"></div>
      <div data-out></div>
      <p class="mon-note" data-note role="status"></p>
      <div class="listen"><span class="caps">Listen</span><button type="button" class="btn sm" data-play="saw">Saw</button><button type="button" class="btn sm" data-play="square">Square</button><button type="button" class="btn sm" data-play="">Stop</button></div>`;
    const $ = (s) => box.querySelector(s);
    const sample = (sim, step, n) => {
      const live = new Live(sim, { clock: P.clock, outputs: ['saw', 'square'] });
      live.reset('rst', 2, 1, { step });
      return Array.from({ length: n }, () => live.cycle({ step }));
    };
    const paint = () => {
      const step = +$('#sy-step').value, N = 128;
      const mine = sample(r.traces.user.sim, step, N), ours = sample(r.traces.ref.sim, step, N);
      const same = mine.every((o, i) => o.saw === ours[i].saw && o.square === ours[i].square);
      const hz = (step * RATE) / 4096;
      $('[data-val]').textContent = step;
      $('[data-out]').innerHTML = `<svg class="pay-svg scope" viewBox="0 0 ${W} 190" role="img" aria-label="Your saw and square waves, ${N} samples">
        ${same ? '' : `<path d="${tracePath(ours.map((o) => num(o.saw)), { width: W, height: 120, lo: 0, hi: 255 })}" fill="none" stroke="${OURS}" stroke-dasharray="5 4" transform="translate(0 6)"/>`}
        <path d="${tracePath(mine.map((o) => num(o.saw)), { width: W, height: 120, lo: 0, hi: 255 })}" fill="none" stroke="${same ? YOURS : WRONG}" stroke-width="2" transform="translate(0 6)"/>
        <path d="${bitPath(mine.map((o) => o.square), { dx: W / N, hi: 146, lo: 178 })}" fill="none" stroke="${INPUT}" stroke-width="2"/></svg>
        <p class="scope-key"><span><i style="border-color:${same ? YOURS : WRONG}"></i>your saw</span><span><i style="border-color:${INPUT}"></i>your square</span>${same ? '' : `<span><i style="border-color:${OURS};border-top-style:dashed"></i>expected saw</span>`}</p>`;
      note($('[data-note]'), same ? `${hz.toFixed(1)} Hz at 8,000 samples a second. The nearest note is ${pitchName(hz)}. One step up is ${(RATE / 4096).toFixed(2)} Hz higher.` : `This should be ${hz.toFixed(1)} Hz. Yours goes round at a different speed.`, same ? 'good' : 'bad');
    };
    $('#sy-step').addEventListener('input', paint);
    box.querySelectorAll('[data-play]').forEach((b) => b.addEventListener('click', () => {
      stop();
      if (!b.dataset.play) return;
      const out = sample(r.traces.user.sim, +$('#sy-step').value, RATE);
      play(out.map((o) => (b.dataset.play === 'saw' ? (num(o.saw) ?? 128) - 128 : o.square === '1' ? 90 : -90)), RATE).catch((err) => note($('[data-note]'), err.message, 'bad'));
    }));
    paint();
  }

  function envelope(r) {
    box.innerHTML = `
      <div class="ser-slider"><label class="caps" for="sy-hold">Key held for <span data-val></span></label><input id="sy-hold" type="range" min="4" max="300" value="120"></div>
      <div data-out></div>
      <p class="mon-note" data-note role="status"></p>
      <div class="listen"><span class="caps">Listen</span><button type="button" class="btn sm" data-play="raw">Switched on and off</button><button type="button" class="btn sm" data-play="env">With your envelope</button><button type="button" class="btn sm" data-play="">Stop</button></div>`;
    const $ = (s) => box.querySelector(s);
    const press = (sim, gates, step) => {
      const live = new Live(sim, { clock: P.clock, outputs: ['level', 'out'] });
      live.reset('rst', 2, 1, { step, gate: 0 });
      return gates.map((gate) => { const o = live.cycle({ step, gate }); return { level: num(o.level), out: num(o.out) }; });
    };
    const paint = () => {
      const hold = +$('#sy-hold').value, N = 600;
      const gates = Array.from({ length: N }, (_, i) => (i < hold ? 1 : 0));
      const mine = press(r.traces.user.sim, gates, 134), ours = press(r.traces.ref.sim, gates, 134);
      const same = mine.every((o, i) => o.level === ours[i].level && o.out === ours[i].out);
      const path = (list, k) => tracePath(list.map((o) => o[k]), { width: W, height: 150, lo: 0, hi: 255 });
      $('[data-val]').textContent = `${hold} samples`;
      $('[data-out]').innerHTML = `<svg class="pay-svg scope" viewBox="0 0 ${W} 176" role="img" aria-label="Your envelope and the shaped wave">
        <rect x="0" y="160" width="${(hold / N) * W}" height="10" fill="${INPUT}"/>
        <path d="${path(mine, 'out')}" fill="none" stroke="${same ? YOURS : WRONG}" stroke-width="1" opacity=".55"/>
        ${same ? '' : `<path d="${path(ours, 'level')}" fill="none" stroke="${OURS}" stroke-width="2" stroke-dasharray="5 4"/>`}
        <path d="${path(mine, 'level')}" fill="none" stroke="${same ? YOURS : WRONG}" stroke-width="2"/></svg>
        <p class="scope-key"><span><i style="border-color:${same ? YOURS : WRONG}"></i>your level, with out underneath</span><span><i style="border-color:${INPUT}"></i>key down</span>${same ? '' : `<span><i style="border-color:${OURS};border-top-style:dashed"></i>expected level</span>`}</p>`;
      const peak = Math.max(...ours.map((o) => o.level));
      note($('[data-note]'), same ? (peak < 255 ? `Let go early and it only gets to ${peak} before it starts to fade.` : 'Up to full in 64 samples, holds, then fades over 255.') : 'Your level parts from the expected one. A sudden drop from top to bottom means it wrapped.', same ? 'good' : 'bad');
    };
    $('#sy-hold').addEventListener('input', paint);
    box.querySelectorAll('[data-play]').forEach((b) => b.addEventListener('click', () => {
      stop();
      if (!b.dataset.play) return;
      // Four short notes. "Switched" is the bare saw cut off by the key, so you can hear the clicks.
      const gates = Array.from({ length: RATE }, (_, i) => (i % 2000 < 1200 ? 1 : 0));
      let phase = 0;
      const out = b.dataset.play === 'env'
        ? press(r.traces.user.sim, gates, 134).map((o) => (o.out ?? 0) - (o.level ?? 0) / 2)
        : gates.map((g) => { phase = (phase + 134) % 4096; return g ? (phase >> 4) - 128 : 0; });
      play(out, RATE).catch((err) => note($('[data-note]'), err.message, 'bad'));
    }));
    paint();
  }

  function tune(r) {
    box.innerHTML = `
      <div class="ser-slider"><label class="caps" for="sy-len">Note length <span data-val></span></label><input id="sy-len" type="range" min="800" max="4000" step="100" value="2000"></div>
      <div data-out></div>
      <div class="listen"><button type="button" class="btn sm go" data-play>Play your tune</button><button type="button" class="btn sm" data-stop>Stop</button><span class="caps quiet" data-status role="status"></span></div>
      <p class="mon-note" data-note></p>`;
    const $ = (s) => box.querySelector(s);
    const len = () => +$('#sy-len').value;
    const label = () => { $('[data-val]').textContent = `${Math.round((1000 * len()) / RATE)} ms`; };
    const draw = (notes, at = -1) => {
      const dx = W / 16;
      const Y = (hz) => 120 - Math.max(0, Math.min(1, (hz - 200) / 260)) * 96;
      $('[data-out]').innerHTML = `<div class="pay-scroll"><svg class="pay-svg scope" viewBox="0 0 ${W} 150" role="img" aria-label="Your tune: ${esc(notes.map((n) => (n.hz ? pitchName(n.hz) : 'rest')).join(' '))}">${notes.map((n, i) => {
        const on = i === at, x = i * dx;
        return `${on ? `<rect x="${x}" y="0" width="${dx}" height="150" fill="#16251F"/>` : ''}${n.hz ? `<rect x="${x + 3}" y="${Y(n.hz)}" width="${(dx - 6) * n.held}" height="8" fill="${on ? '#E7EAF0' : YOURS}"/>` : ''}<text x="${x + dx / 2}" y="142" text-anchor="middle" fill="${on ? '#E7EAF0' : OURS}">${n.hz ? pitchName(n.hz) : '·'}</text>`;
      }).join('')}</svg></div>`;
    };
    let cache = null;
    async function render() {
      const n = len();
      if (cache?.len === n) return cache;
      const me = ++run;
      const live = new Live(r.traces.user.sim, { clock: P.clock, outputs: ['pos', 'gate', 'level', 'out'] });
      const samples = await renderTune(live, n, async (k) => {
        if (me !== run || !box.isConnected) return false;
        $('[data-status]').textContent = `RENDERING ${Math.round(100 * k)}%`;
        await new Promise((res) => setTimeout(res));
        return true;
      });
      if (!samples) return null;
      $('[data-status]').textContent = '';
      cache = { len: n, samples, notes: notesOf(samples, n) };
      draw(cache.notes);
      return cache;
    }
    $('#sy-len').addEventListener('input', () => { stop(); label(); });
    $('#sy-len').addEventListener('change', render);
    $('[data-stop]').addEventListener('click', () => { stop(); $('[data-status]').textContent = ''; if (cache) draw(cache.notes); });
    $('[data-play]').addEventListener('click', async () => {
      silence();
      const c = await render();
      if (!c) return;
      const me = ++run, t0 = performance.now();
      $('[data-status]').textContent = 'PLAYING';
      const follow = () => {
        if (me !== run || !box.isConnected) return;
        const at = Math.floor(((performance.now() - t0) / 1000) * (RATE / c.len));
        if (at < 16) { draw(c.notes, at); requestAnimationFrame(follow); }
      };
      if (!still()) requestAnimationFrame(follow);
      try {
        await play(c.samples.map((s) => s.out - s.level / 2), RATE);
        if (me === run) { run++; draw(c.notes); $('[data-status]').textContent = ''; }
      } catch (err) { run++; $('[data-status]').textContent = String(err.message ?? err).toUpperCase(); }
    });
    label();
    note($('[data-note]'), r.status === 'pass'
      ? 'Every sample comes out of your Verilog. Change the numbers in note() for a different tune: the checks will object, and this button will still play it.'
      : 'This plays whatever your design does right now, bugs included. If repeated notes run together, look at the gate.', r.status === 'pass' ? 'good' : 'plain');
    draw(Array.from({ length: 16 }, () => ({ hz: 0, held: 0 })));
    render();
  }

  return bench(box, {
    before: 'Run the checks, then listen to what your design makes.',
    stop,
    draw: (r) => (show === 'tone' ? tone(r) : show === 'note' ? envelope(r) : tune(r)),
  });
}
