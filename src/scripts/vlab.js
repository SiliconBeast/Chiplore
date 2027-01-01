// The Verilog lab's behaviour: editor, run, verdicts, console, waves, and the step-through.
import { mountEditor } from './editor.js';
import { lessonDraft } from './practice-store.js';
import { record } from './progress.js';
import { mountSteps } from './vlab-steps.js';
import { check, run } from '../lib/vlog/client.js';
import { WaveView } from '../sim/ui/waves.js';
import { timeIn } from '../lib/vlog/time.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const icon = (d, c) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const CHECK = icon('M4 12.5l5 5L20 6.5', '#3FBF86'), CROSS = icon('M6 6l12 12M18 6L6 18', '#F0697F');

/** The signals worth a row: the ones a lab names, or everything the testbench declared. */
export function onShow(r, show) {
  if (show) return show.map((n) => r.signals.find((s) => s.name === n)).filter(Boolean);
  const top = r.tops[0]?.name;
  return r.signals.filter((s) => s.scope === top && !s.real).slice(0, 14);
}

export function toTrace(r, signals) {
  const times = [...new Set([0, ...signals.flatMap((s) => s.at.map(([t]) => t))])].sort((a, b) => a - b);
  const at = signals.map(() => 0);
  const steps = times.map((t) => ({ t, values: Object.fromEntries(signals.map((s, i) => { while (s.at[at[i] + 1]?.[0] <= t) at[i]++; return [s.name, s.at[at[i]][1]]; })) }));
  // Something that changes on the very last tick still needs a sliver of time to be seen in.
  const end = Math.max(1, r.time) * (times.at(-1) >= r.time && times.length > 1 ? 1.06 : 1);
  return { signals: signals.map((s) => ({ name: s.name, width: s.width, direction: s.kind === 'net' ? 'output' : 'input' })), steps, period: end, cycles: [0] };
}

export function mountVlab(root) {
  const $ = (s) => root.querySelector(s), lab = root.dataset.vlab, cfg = JSON.parse(root.dataset.cfg);
  const draft = lessonDraft(`v-${lab}`, cfg.code);
  const btn = $('[data-run]'), diags = $('[data-diags]'), verdicts = $('[data-verdicts]'), status = $('[data-status]');
  let waves = null, steps = null, last = null, turn = 0;
  const fresh = { waves: false, steps: false };

  const notes = (out) => [
    ...(out.error ? [{ line: out.error.line, severity: 'error', title: out.error.message }] : []),
    ...(out.warnings ?? []).map((w) => ({ line: w.line, severity: 'warning', title: w.message })),
  ];
  const ed = mountEditor($('[data-editor]'), {
    lang: 'verilog', value: draft.value, onChange: draft.save, onRun: () => go(),
    check: async (code) => notes(await check(code)),
  });

  const tabs = [...root.querySelectorAll('[data-tab]')];
  let open = cfg.view;
  function show(name) {
    open = name;
    for (const t of tabs) t.setAttribute('aria-selected', String(t.dataset.tab === name));
    for (const p of root.querySelectorAll('[data-pane]')) p.hidden = p.dataset.pane !== name;
    if (name !== 'steps') steps?.pause();
    paint();
  }
  for (const t of tabs) t.addEventListener('click', () => show(t.dataset.tab));

  function paint(animate = false) {
    if (!last || open === 'console' || fresh[open]) return;
    fresh[open] = true;
    const signals = onShow(last, cfg.show), time = timeIn(last);
    const label = Object.fromEntries(signals.map((s) => [s.name, cfg.labels?.[s.name] ?? (s.scope === last.tops[0].name ? s.short : s.name.split('.').slice(1).join('.'))]));
    if (open === 'waves') {
      waves ??= new WaveView($('[data-waves]'), null);
      waves.setTrace(toTrace(last, signals), { labels: label, radix: cfg.radix, time, animate, colors: Object.fromEntries(signals.filter((s) => /^(clk|clock)$/i.test(s.short)).map((s) => [s.name, '#8A94A6'])) });
    } else {
      steps ??= mountSteps($('[data-steps]'));
      steps.set(last, { code: last.code, signals, time, labels: label });
    }
  }

  function render(out, code, asked) {
    out.code = code;
    diags.innerHTML = '';
    for (const n of notes(out)) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = `diag ${n.severity}`;
      b.innerHTML = `<span class="where">${n.line ? `line ${n.line}` : 'whole file'}</span><span class="msg">${esc(n.title)}</span>`;
      if (n.line) b.addEventListener('click', () => ed.goTo(n.line));
      diags.append(b);
    }
    ed.setNotes(notes(out).filter((n) => n.line));
    const lines = out.log.map((l) => (l.level === 'error' || l.level === 'fatal' ? `<span class="err">${esc(l.text)}</span>` : esc(l.text)));
    if (!lines.length) lines.push(`<span class="quiet">${out.ok ? 'Nothing was printed.' : 'It stopped before printing anything.'}</span>`);
    $('[data-log]').innerHTML = lines.join('\n');
    const time = timeIn(out);
    status.textContent = !out.ok ? 'stopped by a mistake' : out.stopped === 'finish' ? `$finish at ${time(out.time)}` : out.stopped === 'limit' ? `still going at ${time(out.time)}` : `ended by itself at ${time(out.time)}`;
    if (asked) {
      const checks = out.checks ?? [], pass = out.ok && checks.length > 0 && checks.every(([ok]) => ok);
      verdicts.innerHTML = out.ok ? `${checks.map(([ok, t]) => `<p>${ok ? CHECK : CROSS}<span>${esc(t)}</span></p>`).join('')}` : '';
      root.toggleAttribute('data-passed', pass);
      if (root.dataset.skill) record(root.dataset.skill, { kind: 'lab', ok: pass });
    }
    if (out.signals.length) { last = out; fresh.waves = fresh.steps = false; if (!out.ok && open !== 'console') show('console'); else paint(asked); } else if (asked) show('console');
  }

  async function go(asked = true) {
    const mine = ++turn, code = ed.value;
    btn.disabled = true;
    const slow = setTimeout(() => { status.textContent = 'running…'; }, 150);
    const out = await run(code, lab);
    clearTimeout(slow);
    btn.disabled = false;
    if (mine === turn) render(out, code, asked);
  }
  btn.addEventListener('click', () => go());
  $('[data-reset]').addEventListener('click', () => { ed.reset(cfg.code); draft.clear(); verdicts.innerHTML = ''; root.removeAttribute('data-passed'); go(false); });

  // Fill in the waves and the steps when the lab comes near the screen. That run isn't an attempt,
  // and it's skipped if somebody has pressed Run already.
  const near = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { near.disconnect(); if (!turn) go(false); } }, { rootMargin: '400px' });
  near.observe(root);
}
