// Step through a run. Every block in the program gets a numbered token that sits on the line it's
// about to run, and parks where it's waiting. src/lib/vlog/steps.js writes the script.
import { spell, toSteps } from '../lib/vlog/steps.js';
import { highlight } from './highlight.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const LINE = 22, still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function mountSteps(box) {
  box.innerHTML = `
    <div class="vst-ctl">
      <button type="button" class="btn sm" data-back aria-label="One step back">Back</button>
      <button type="button" class="btn sm" data-next aria-label="One step on">Next</button>
      <button type="button" class="btn sm" data-play>Play</button>
      <input type="range" min="0" value="0" aria-label="Step" data-at />
      <span class="n" data-n></span>
    </div>
    <p class="vst-say" data-say aria-live="polite"></p>
    <div class="vst-ruler" data-ruler></div>
    <div class="vst-body">
      <div class="vst-code" data-code tabindex="0" role="region" aria-label="The code, with a marker for each block"></div>
      <div class="vst-side">
        <p class="caps">Blocks</p><ul data-blocks></ul>
        <p class="caps">Values</p><ul data-values></ul>
        <p class="caps" data-out-t hidden>Printed</p><pre class="vst-out" data-out hidden></pre>
      </div>
    </div>`;
  const $ = (s) => box.querySelector(s), range = $('[data-at]'), codeEl = $('[data-code]');
  let steps = [], at = 0, o = null, r = null, timer = null, toks = [];

  const pause = () => { clearInterval(timer); timer = null; $('[data-play]').textContent = 'Play'; };
  function play() {
    if (timer) return pause();
    if (at >= steps.length - 1) go(0);
    $('[data-play]').textContent = 'Pause';
    timer = setInterval(() => { if (at >= steps.length - 1) pause(); else go(at + 1); }, 1300);
  }

  function go(i) {
    at = Math.max(0, Math.min(steps.length - 1, i));
    const s = steps[at];
    if (!s) return;
    range.value = at;
    $('[data-n]').textContent = `${at + 1} of ${steps.length}`;
    $('[data-say]').textContent = s.say;
    $('[data-say]').className = `vst-say ${s.tone ?? s.kind}`;
    $('[data-back]').disabled = at === 0;
    $('[data-next]').disabled = at === steps.length - 1;

    // Tokens. Two on one line sit side by side.
    const used = {};
    s.blocks.forEach((b, p) => {
      const k = (used[b.line] = (used[b.line] ?? -1) + 1);
      toks[p].className = `vst-tok ${b.state}`;
      toks[p].style.transform = `translate(${k * 13}px, ${(b.line - 1) * LINE}px)`;
    });
    const line = s.line ?? null;
    codeEl.querySelectorAll('.ln').forEach((l, n) => l.classList.toggle('on', s.kind === 'run' && n + 1 === line));
    if (line) {
      const y = (line - 1) * LINE, h = codeEl.clientHeight;
      if (y < codeEl.scrollTop + LINE || y > codeEl.scrollTop + h - 3 * LINE) codeEl.scrollTo({ top: Math.max(0, y - h / 2), behavior: still() ? 'auto' : 'smooth' });
    }
    $('[data-blocks]').innerHTML = s.blocks.map((b, p) => `<li class="${b.state}"><b>${p + 1}</b><span>${esc(b.note)}</span></li>`).join('');
    $('[data-values]').innerHTML = o.signals.map((g, i) => `<li><span class="k">${esc(o.labels[g.name] ?? g.short)}</span><span class="v${/x/.test(s.values[i]) ? ' x' : ''}${s.changed.has(i) ? ' hot' : ''}">${esc(spell(s.values[i]))}</span></li>`).join('');
    const said = r.log.slice(0, s.printed).map((l) => l.text);
    $('[data-out]').hidden = $('[data-out-t]').hidden = !said.length;
    $('[data-out]').textContent = said.slice(-6).join('\n');
    ruler(s);
  }

  /** Time as a line: where we are, and a flag wherever a sleeping block will wake. */
  function ruler(s) {
    const W = Math.max(200, $('[data-ruler]').clientWidth), end = Math.max(1, r.time), x = (t) => 8 + (Math.min(t, end) / end) * (W - 16);
    const wakes = {};
    s.blocks.forEach((b, p) => { if (b.until !== undefined && b.state === 'delay') (wakes[b.until] ??= []).push(p + 1); });
    const flags = Object.entries(wakes).filter(([t]) => +t <= end).map(([t, ps]) => `<g transform="translate(${x(+t)} 0)"><path d="M0 28V12" stroke="#F2B35A"/><text y="9" text-anchor="${+t > end * 0.9 ? 'end' : +t < end * 0.05 ? 'start' : 'middle'}" fill="#F2B35A">${ps.join(', ')} wakes</text></g>`).join('');
    const ticks = [...new Set(o.times)].map((t) => `<path d="M${x(t)} 24V32" stroke="#3A4A5E"/>`).join('');
    const el = $('[data-ruler]');
    if (!el.firstChild) el.innerHTML = '<svg aria-hidden="true"><g class="base"></g><g class="now"><circle cy="28" r="5" fill="#3FBF86"/><text y="46" fill="#A9B2C1"></text></g></svg>';
    el.querySelector('.base').innerHTML = `<path d="M8 28H${W - 8}" stroke="#3A4A5E"/>${ticks}${flags}`;
    const now = el.querySelector('.now'), txt = now.querySelector('text');
    now.style.transform = `translateX(${x(s.t)}px)`;
    txt.textContent = o.time(s.t);
    txt.setAttribute('text-anchor', s.t > end * 0.9 ? 'end' : s.t < end * 0.1 ? 'start' : 'middle');
  }

  $('[data-back]').addEventListener('click', () => { pause(); go(at - 1); });
  $('[data-next]').addEventListener('click', () => { pause(); go(at + 1); });
  $('[data-play]').addEventListener('click', play);
  range.addEventListener('input', () => { pause(); go(+range.value); });
  new ResizeObserver(() => { if (steps[at]) ruler(steps[at]); }).observe($('[data-ruler]'));

  return {
    pause,
    set(run, opts) {
      pause();
      r = run; o = opts;
      steps = toSteps(run, { time: opts.time, signals: opts.signals });
      o.times = steps.map((s) => s.t);
      range.max = Math.max(0, steps.length - 1);
      const lines = highlight(opts.code.trimEnd()).trimEnd().split('\n');
      codeEl.innerHTML = lines.map((l, i) => `<span class="ln" data-n="${i + 1}">${l || ' '}</span>`).join('');
      toks = run.blocks.map((b, p) => { const t = document.createElement('span'); t.className = 'vst-tok'; t.textContent = p + 1; t.title = `Block ${p + 1}, the ${b.kind} on line ${b.line}`; codeEl.append(t); return t; });
      codeEl.scrollTop = 0;
      go(0);
    },
  };
}
