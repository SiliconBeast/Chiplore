// Bench: an editor, a Run button and linked views (waves, schematic, log).
// The markup lives in src/components/sim/Verilog.astro; this wires it up.
//
// The first render uses a netlist compiled at build time, so a lesson shows
// real waves and a real schematic before anything downloads. Yosys itself is
// fetched only when the learner edits the code (or presses Run).
//
// Each run dispatches `sim:result` on the root element with
// { ok, code, netlist, trace, diagnostics } so a lesson can add its own words.

import { elaborate, simulate, onYosysProgress, preloadYosys, cellCounts, SimError } from '../index.js';
import { Link } from './link.js';
import { WaveView } from './waves.js';
import { SchematicView } from './schematic.js';
import { mountEditor } from '../../scripts/editor.js';

const MB = (n) => (n / 1e6).toFixed(0);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const CHECK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#3FBF86" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5"></path></svg>';

// Surfer (full waveform viewer) is optional: the deploy workflow fetches it into
// /engines/surfer/. Check once per page whether it's there.
const BASE = (import.meta.env?.BASE_URL ?? '/').replace(/\/?$/, '/');
let surferAvailable = null;
function hasSurfer() {
  surferAvailable ??= fetch(`${BASE}engines/surfer/index.html`, { method: 'HEAD' }).then((r) => r.ok).catch(() => false);
  return surferAvailable;
}

export function mountBench(root, cfg, initialNetlist, hooks = {}) {
  const $ = (s) => root.querySelector(s);
  const link = new Link();
  const ed = mountEditor($('[data-editor]'));
  const status = $('[data-status]');
  const waves = new WaveView($('[data-waves]'), link);
  const schem = new SchematicView($('[data-schematic]'), link);
  const diags = $('[data-diags]');
  const logEl = $('[data-log]');
  const marks = document.createElement('div');
  marks.className = 'ed-marks';
  marks.setAttribute('aria-hidden', 'true');
  $('[data-editor] .ed').prepend(marks);
  const gutter = $('[data-gutter]');

  let current = null; // { netlist, trace }
  let schemDirty = true;
  let lastSnap = null;
  let busy = false;

  const setStatus = (html, cls = '') => { status.className = `status ${cls}`; status.innerHTML = html; };

  onYosysProgress((p) => {
    if (busy && !p.loaded && p.total) setStatus(`<span>Downloading the Yosys toolchain · ${MB(p.done)} / ${MB(p.total)} MB · once, then cached</span>`);
  });

  // ---- Code side of the link: bands behind lines, rules in the gutter ----
  const paintLines = () => {
    const lines = new Set([...link.selected.lines, ...link.hovered.lines]);
    marks.innerHTML = [...lines].map((l) => `<span style="top:${(l - 1) * 24}px"></span>`).join('');
    gutter.querySelectorAll('.lk').forEach((n) => n.classList.remove('lk'));
  };
  link.on('select', paintLines);
  link.on('hover', paintLines);
  const ta = $('[data-editor] textarea');
  let hoverLine = 0;
  ta.addEventListener('pointermove', (e) => {
    if (!current) return;
    const r = ta.getBoundingClientRect();
    const line = Math.floor((e.clientY - r.top) / 24) + 1;
    if (line === hoverLine) return;
    hoverLine = line;
    link.hover({ line, source: 'code' });
  });
  ta.addEventListener('pointerleave', () => { hoverLine = 0; link.hover(null); });
  ta.addEventListener('focus', () => preloadYosys(), { once: true });
  ta.addEventListener('input', () => {
    if (current) { current = null; root.dataset.stale = ''; setStatus('<span>Edited · press Run (or Ctrl+Enter)</span>'); }
  });
  ta.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); } });

  // ---- Time cursor drives the schematic colours ----
  link.on('time', (t) => {
    if (!current) return;
    const steps = current.trace.steps;
    let i = 0;
    for (let k = 0; k < steps.length; k++) if (steps[k].t <= t) i = k;
    const snap = current.trace.snapshots[i];
    schem.showValues(snap, lastSnap);
    lastSnap = snap;
  });

  // ---- Tabs ----
  const tabs = root.querySelectorAll('[data-tab]');
  const show = (id) => {
    tabs.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === id)));
    root.querySelectorAll('[data-pane]').forEach((p) => (p.hidden = p.dataset.pane !== id));
    if (id === 'schematic') drawSchematic();
    if (id === 'waves') waves.draw();
    if (id === 'surfer') openSurfer();
  };
  tabs.forEach((b) => b.addEventListener('click', () => show(b.dataset.tab)));

  // ---- Surfer: same-origin iframe, fed the run's VCD through a blob URL ----
  let surferFrame = null, surferReady = null, vcdURL = null, surferShown = null;
  hasSurfer().then((ok) => { const t = root.querySelector('[data-tab="surfer"]'); if (t && ok) t.hidden = false; });
  function openSurfer() {
    if (!current) return;
    const box = $('[data-surfer]');
    if (!surferFrame) {
      surferFrame = document.createElement('iframe');
      surferFrame.title = 'Surfer waveform viewer';
      surferReady = new Promise((resolve) => {
        const onMsg = (e) => { if (e.source === surferFrame.contentWindow && e.data?.command === 'surfer-loaded') { window.removeEventListener('message', onMsg); resolve(); } };
        window.addEventListener('message', onMsg);
        // Older builds don't send "loaded"; give the WASM a moment after the frame loads.
        surferFrame.addEventListener('load', () => setTimeout(resolve, 2500), { once: true });
      });
      surferFrame.src = `${BASE}engines/surfer/index.html`;
      box.appendChild(surferFrame);
    }
    if (surferShown === current) return;
    surferShown = current;
    if (vcdURL) URL.revokeObjectURL(vcdURL);
    vcdURL = URL.createObjectURL(new Blob([current.trace.toVCD()], { type: 'text/plain' }));
    const url = vcdURL;
    surferReady.then(() => surferFrame.contentWindow.postMessage({ command: 'LoadUrl', url }, location.origin));
  }

  async function drawSchematic() {
    if (!current || !schemDirty) return;
    schemDirty = false;
    try {
      await schem.setNetlist(current.netlist, { top: cfg.top });
      const t = link.t ?? cfg.cursor ?? 0;
      link.setTime(t);
    } catch (err) {
      $('[data-schematic]').innerHTML = `<p class="quiet">Couldn't draw this one: ${esc(err.message ?? err)}</p>`;
    }
  }

  function showDiagnostics(list) {
    list = hooks.diagnostics?.(list, ed.value) ?? list;
    diags.innerHTML = '';
    const errs = list.filter((d) => d.severity === 'error');
    const warns = list.filter((d) => d.severity === 'warning');
    for (const d of [...errs, ...warns]) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = `diag ${d.severity}`;
      row.innerHTML = `<span class="where">${d.line ? `line ${d.line}` : d.severity}</span><span class="msg"></span>`;
      row.querySelector('.msg').textContent = d.message;
      if (d.line) row.addEventListener('click', () => jumpTo(d.line));
      diags.appendChild(row);
    }
    // Red dots in the gutter for error lines, amber for warnings.
    const lines = ed.value.split('\n').length;
    gutter.innerHTML = Array.from({ length: lines }, (_, i) => {
      const n = i + 1;
      const e = errs.some((d) => d.line === n), w = !e && warns.some((d) => d.line === n);
      return e ? `<span class="g-err">●</span>` : w ? `<span class="g-warn">●</span>` : String(n);
    }).join('\n');
  }

  function jumpTo(line) {
    const lines = ed.value.split('\n');
    const pos = lines.slice(0, line - 1).reduce((a, l) => a + l.length + 1, 0);
    ta.focus();
    ta.setSelectionRange(pos, pos + (lines[line - 1]?.length ?? 0));
  }

  function render(netlist, code, diagnostics, animate) {
    let trace;
    try {
      trace = simulate(netlist, { top: cfg.top, ...cfg.sim });
    } catch (err) {
      const msg = err instanceof SimError ? err.message : `The simulator hit a problem: ${err.message ?? err}`;
      setStatus(`<span>${esc(msg)}</span>`, 'err');
      showDiagnostics([{ severity: 'error', message: msg }, ...diagnostics]);
      root.dispatchEvent(new CustomEvent('sim:result', { detail: { ok: false, code, diagnostics: [{ severity: 'error', message: msg }] } }));
      return;
    }
    current = { netlist, trace };
    delete root.dataset.stale;
    link.setNetlist(netlist, cfg.file);
    // A page can add rows (an "expected" line) or red mismatch brackets before drawing.
    const extra = hooks.decorate?.(trace, netlist) ?? {};
    waves.setTrace(extra.trace ?? trace, { order: extra.order ?? cfg.order, labels: { ...cfg.labels, ...extra.labels }, colors: { ...cfg.colors, ...extra.colors }, marks: extra.marks, from: extra.from, to: extra.to, radix: cfg.radix, pickRows: cfg.pickRows, animate, cursor: link.t ?? cfg.cursor ?? null });
    schemDirty = true;
    lastSnap = null;
    if (!$('[data-pane="schematic"]').hidden) drawSchematic();
    if (!$('[data-pane="surfer"]').hidden) openSurfer();
    const { total } = cellCounts(netlist, cfg.top);
    const warns = diagnostics.filter((d) => d.severity === 'warning').length;
    const end = trace.steps.at(-1)?.t ?? 0;
    setStatus(`${CHECK}<span>${total} cell${total === 1 ? '' : 's'} · ${end} ns · 0 errors${warns ? ` · ${warns} warning${warns === 1 ? '' : 's'}` : ''}</span>`);
    showDiagnostics(diagnostics);
    root.dispatchEvent(new CustomEvent('sim:result', { detail: { ok: true, code, netlist, trace, diagnostics } }));
  }

  async function run() {
    if (busy) return;
    busy = true;
    const btn = $('[data-run]');
    btn.disabled = true;
    setStatus('<span>Compiling with Yosys…</span>');
    const code = ed.value;
    try {
      const r = await elaborate({ files: { [cfg.file]: code }, top: cfg.top, mode: cfg.mode });
      logEl.textContent = `$ yosys ${cfg.file}\n${r.log.trim() || '(no messages)'}`;
      if (!r.ok) {
        current = null;
        const n = r.diagnostics.filter((d) => d.severity === 'error').length;
        setStatus(`<span>${n} error${n === 1 ? '' : 's'} · nothing ran</span>`, 'err');
        showDiagnostics(r.diagnostics);
        root.dispatchEvent(new CustomEvent('sim:result', { detail: { ok: false, code, diagnostics: r.diagnostics } }));
      } else {
        render(r.netlist, code, r.diagnostics, true);
      }
    } catch (err) {
      setStatus(`<span>Couldn't start Yosys: ${esc(err.message ?? err)}</span>`, 'err');
    } finally {
      busy = false;
      btn.disabled = false;
    }
  }

  $('[data-run]').addEventListener('click', run);
  $('[data-reset]')?.addEventListener('click', () => {
    ed.value = cfg.code;
    if (initialNetlist) render(initialNetlist, cfg.code, [], true);
  });
  $('[data-download]')?.addEventListener('click', () => {
    if (!current) return;
    const blob = new Blob([current.trace.toVCD()], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = cfg.file.replace(/\.s?v$/, '') + '.vcd';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && root.contains(document.activeElement)) link.select(null); });

  if (initialNetlist) render(initialNetlist, cfg.code, [], false);
  return { run, show, link, waves, schem, editor: ed, get current() { return current; } };
}
