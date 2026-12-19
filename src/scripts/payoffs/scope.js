// Scope payoffs for the audio capstone:
//   transfer   stage 1: your round_sat swept over its input, full range and zoomed in
//   (default)  stages 2-4: the noisy tone against your output, and a speaker for both
//   synth      stage 4 also: Yosys synthesizes your fir8 and fir_serial and counts cells
import { Live } from '../../lib/capstone/live.js';
import { int8, tracePath, scopeGrid, roughness, play, stop, noisyTone } from '../../lib/capstone/scope.js';
import { eventsOf } from '../../lib/judge/compare.js';

import { FIR8_LOADABLE as LOADABLE } from '../../lib/capstone/designs.js';

const W = 600, H = 180;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

function svg(paths, { lo = -128, hi = 127, label }) {
  return `<svg class="scope" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${scopeGrid({ width: W, height: H, lo, hi })}${paths.map((p) => `<path d="${p.d}" fill="none" stroke="${p.color}" stroke-width="${p.width ?? 1.6}"${p.dash ? ' stroke-dasharray="4 3"' : ''}/>`).join('')}</svg>`;
}
const key = (items) => `<p class="scope-key">${items.map(([c, t, dash]) => `<span><i style="border-color:${c}${dash ? ';border-top-style:dashed' : ''}"></i>${esc(t)}</span>`).join('')}</p>`;

export function mount(box, { P, files }) {
  const show = P.payoff.show ?? 'filter';
  box.innerHTML = '<p class="quiet" style="margin: 18px 0 0; font-size: 14px">Run the checks and the scope shows your output against the input.</p>';

  function transfer(r) {
    const mine = new Live(r.traces.user.sim, { clock: null, outputs: ['y'] });
    const ours = new Live(r.traces.ref.sim, { clock: null, outputs: ['y'] });
    const sweep = (from, to, step) => {
      const a = [], b = [];
      for (let v = from; v <= to; v += step) {
        const acc = v < 0 ? v + 65536 : v;
        a.push(int8(mine.eval({ acc }).y)); b.push(int8(ours.eval({ acc }).y));
      }
      return [a, b];
    };
    const [fa, fb] = sweep(-32768, 32767, 256);
    const [za, zb] = sweep(-640, 640, 4);
    const bad = fa.some((v, i) => v !== fb[i]) || za.some((v, i) => v !== zb[i]);
    box.innerHTML = `
      <p class="caps" style="margin-top: 16px">Whole range: acc from -32768 to 32767</p>
      ${svg([{ d: tracePath(fb, { width: W, height: H }), color: '#3A4A5E', width: 3 }, { d: tracePath(fa, { width: W, height: H }), color: bad ? '#F0697F' : '#62D6A2' }], { label: 'y against acc, full range' })}
      <p class="caps" style="margin-top: 16px">Zoomed in: acc from -640 to 640, y from -5 to 5</p>
      ${svg([{ d: tracePath(zb, { width: W, height: H, lo: -5, hi: 5, step: true }), color: '#3A4A5E', width: 3 }, { d: tracePath(za, { width: W, height: H, lo: -5, hi: 5, step: true }), color: bad ? '#F0697F' : '#62D6A2' }], { lo: -5, hi: 5, label: 'y against acc, zoomed in' })}
      ${key([[bad ? '#F0697F' : '#62D6A2', 'your y'], ['#3A4A5E', 'expected']])}
      <p class="mon-note" style="color: ${bad ? 'var(--amber)' : 'var(--link)'}">${bad
        ? 'Where the lines part, your block disagrees. A staircase shifted half a step means truncation; a line that wraps from the top to the bottom means no saturation.'
        : 'Flat at both rails, and in the zoom each step is centred on a whole number, with the jump landing exactly halfway between. That’s round-to-nearest.'}</p>`;
  }

  function filter(r) {
    const every = P.payoff.every ?? 4;
    const ph = r.stimulus.phases.find((p) => /noisy tone/i.test(p.name)) ?? r.stimulus.phases[r.stimulus.phases.length - 1];
    const xin = [];
    for (let c = ph.start; c < ph.end; c++) if (r.stimulus.vectors[c].in_valid) xin.push(int8(r.traces.user.cycles[c].values.x));
    const ys = (t) => eventsOf(t, { on: 'out_valid', fields: ['y'] }, ph.start, ph.end + 16).map((e) => int8(e.values.y));
    const mine = ys(r.traces.user), ours = ys(r.traces.ref);
    const n = Math.min(96, xin.length);
    const cut = (a) => a.slice(0, n);
    const rough = (a) => roughness(a.slice(8, n));
    const hissIn = rough(xin), hissOut = rough(mine);
    box.innerHTML = `
      <p class="caps" style="margin-top: 16px">The noisy tone, ${n} samples</p>
      ${svg([
        { d: tracePath(cut(xin), { width: W, height: H }), color: '#3A4A5E', width: 1.2 },
        { d: tracePath(cut(ours), { width: W, height: H }), color: '#9DB8FF', dash: true, width: 1.4 },
        { d: tracePath(cut(mine), { width: W, height: H }), color: '#62D6A2', width: 2 },
      ], { label: 'Input samples and your filtered output' })}
      ${key([['#3A4A5E', 'input x'], ['#62D6A2', 'your y'], ['#9DB8FF', 'expected y', true]])}
      <p class="mon-note">${mine.length ? `Sample-to-sample jitter went from ${hissIn.toFixed(1)} to ${hissOut.toFixed(1)} steps. The tone is still there; the fuzz on top of it is what went.` : 'Your filter never pulsed out_valid during this check, so there is nothing to plot.'}</p>
      <div class="listen">
        <span class="caps">Listen</span>
        <button type="button" class="btn sm" data-play="in">Noisy input</button>
        <button type="button" class="btn sm" data-play="out">Your output</button>
        <button type="button" class="btn sm" data-play="stop">Stop</button>
        <span class="caps quiet" data-play-status></span>
      </div>
      ${P.payoff.synth ? '<div class="synth" data-synth><p class="caps" style="margin-top: 24px">What it costs</p><button type="button" class="btn sm go" data-synth-run>Synthesize both filters</button><div data-synth-out></div></div>' : ''}`;

    // One second at 8 kHz, run through your design in the background.
    const status = box.querySelector('[data-play-status]');
    const RATE = 8000, N = RATE;
    const input = noisyTone(N);
    let rendered = null;
    async function render() {
      if (rendered) return rendered;
      const live = new Live(r.traces.user.sim, { clock: P.clock, outputs: ['y', 'out_valid'] });
      live.reset('rst', 2, 1, { in_valid: 0, x: 0 });
      const out = [];
      let last = 0;
      for (let i = 0; i < N; i++) {
        for (let k = 0; k < every; k++) {
          const o = live.cycle({ in_valid: k === 0 ? 1 : 0, x: (input[i] + 256) & 255 });
          if (o.out_valid === '1') last = int8(o.y) ?? 0;
        }
        out.push(last);
        if (i % 500 === 0) { status.textContent = `RENDERING ${Math.round((100 * i) / N)}%`; await new Promise((res) => setTimeout(res)); }
      }
      status.textContent = '';
      rendered = out;
      return out;
    }
    box.querySelectorAll('[data-play]').forEach((b) => b.addEventListener('click', async () => {
      const what = b.dataset.play;
      if (what === 'stop') { stop(); status.textContent = ''; return; }
      try {
        const samples = what === 'in' ? input : await render();
        status.textContent = what === 'in' ? 'PLAYING THE INPUT' : 'PLAYING YOUR OUTPUT';
        await play(samples, RATE);
        status.textContent = '';
      } catch (err) { status.textContent = String(err.message ?? err).toUpperCase(); }
    }));

    const run = box.querySelector('[data-synth-run]');
    run?.addEventListener('click', async () => {
      const out = box.querySelector('[data-synth-out]');
      run.disabled = true;
      run.textContent = 'Synthesizing…';
      try {
        const sim = await import('../../sim/index.js');
        const rows = [];
        const all = { ...files(), 'fir8_loadable.v': LOADABLE };
        const jobs = [
          [P.payoff.synth[0], `your ${P.payoff.synth[0]}, fixed weights`],
          ['fir8_loadable', `${P.payoff.synth[0]} with loadable weights (ours)`],
          [P.payoff.synth[1], `your ${P.payoff.synth[1]}`],
        ];
        for (const [top, label] of jobs) {
          out.innerHTML = `<p class="caps quiet" style="margin-top: 12px">SYNTHESIZING ${esc(top).toUpperCase()}</p>`;
          const res = await sim.elaborate({ files: all, top, mode: 'synth' });
          if (!res.ok) { rows.push({ top, label, err: true }); continue; }
          const { counts, total } = sim.cellCounts(res.netlist, top);
          const ffs = Object.entries(counts).filter(([t]) => /DFF/.test(t)).reduce((a, [, n]) => a + n, 0);
          rows.push({ top, label, total, ffs, logic: total - ffs });
        }
        const max = Math.max(...rows.map((x) => x.total ?? 0), 1);
        out.innerHTML = `<table class="synth-t"><tbody>${rows.map((x) => x.err
          ? `<tr><td>${esc(x.label)}</td><td colspan="2" style="color: var(--red)">didn't synthesize</td></tr>`
          : `<tr><td>${esc(x.label)}</td><td class="mono">${x.total.toLocaleString('en')} cells</td><td class="bar"><span style="width:${((100 * x.total) / max).toFixed(1)}%"></span></td></tr><tr class="sub"><td></td><td colspan="2" class="quiet">${x.logic.toLocaleString('en')} logic gates, ${x.ffs} flip-flops</td></tr>`).join('')}</tbody></table>
          ${rows.every((x) => x.total) ? `<p class="mon-note">Fixed weights: ${rows[0].total.toLocaleString('en')} cells against ${rows[2].total.toLocaleString('en')} for one shared multiplier, close to a draw, because a constant multiply is only shifts and adds. Loadable weights: ${rows[1].total.toLocaleString('en')}, about ${Math.round(rows[1].total / rows[2].total)} times the shared version. The debrief on the left says why.</p>` : ''}`;
      } catch (err) {
        out.innerHTML = `<p class="mon-note" style="color: var(--red)">${esc(err.message ?? err)}</p>`;
      } finally {
        run.disabled = false;
        run.textContent = 'Synthesize again';
      }
    });
  }

  return {
    update(r) {
      stop();
      if (!r?.traces) { box.innerHTML = '<p class="quiet" style="margin: 18px 0 0; font-size: 14px">The scope needs a design that builds. Fix the messages first.</p>'; return; }
      if (show === 'transfer') transfer(r);
      else filter(r);
    },
  };
}
