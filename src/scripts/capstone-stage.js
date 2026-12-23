// The capstone stage page: the problem bank's workbench (editor, checks, waves,
// messages) plus two things a capstone needs: your parts from earlier stages are
// compiled in with your code, and a payoff view (monitor, serial bench, scope)
// shows what your design actually does.
import { mountEditor } from './editor.js';
import { loadDraft, saveDraft, clearDraft } from './practice-store.js';
import { hasPassed, markPassed, passed, libraryFor, partsChoice, setPartsChoice } from './capstone-store.js';
import { judge } from '../lib/judge/index.js';
import { record } from './progress.js';
import { sendCapstone } from './capstone-board.js';
import { showValue } from '../lib/judge/compare.js';
import { disasm } from '../lib/riscv/isa.js';
import { waveRow, clockRow, mismatchRow, WAVE_DEFS } from '../lib/judge/waves.js';

const ICON = {
  pass: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#3FBF86" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Passed"><path d="M4 12.5l5 5L20 6.5"/></svg>',
  fail: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#F0697F" stroke-width="2" stroke-linecap="round" role="img" aria-label="Failed"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  warn: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#F2B35A" stroke-width="2" stroke-linecap="round" role="img" aria-label="Warning"><path d="M12 5v9M12 18.5v.5"/></svg>',
  info: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#8A94A6" stroke-width="2" stroke-linecap="round" role="img" aria-label="Note"><path d="M12 10v9M12 5v.5"/></svg>',
};
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const PAYOFFS = { raster: () => import('./payoffs/raster.js'), serial: () => import('./payoffs/serial.js'), scope: () => import('./payoffs/scope.js'),
  analyzer: () => import('./payoffs/analyzer.js'), synth: () => import('./payoffs/synth.js'), fifo: () => import('./payoffs/fifo.js'),
  motor: () => import('./payoffs/motor.js'), packet: () => import('./payoffs/packet.js'), life: () => import('./payoffs/life.js'), cpu: () => import('./payoffs/cpu.js') };

export function mountWorkbench(root) {
  const $ = (s) => root.querySelector(s);
  const P = JSON.parse($('[data-problem-json]').textContent);
  const id = P.id;
  const draftId = P.slug;

  const ed = mountEditor($('[data-editor]'), (v) => saveDraft(draftId, v));
  const draft = loadDraft(draftId);
  if (draft) ed.value = draft;

  // ---- stage strip and parts
  const marks = () => {
    const done = passed();
    root.querySelectorAll('[data-stage-mark]').forEach((a) => a.classList.toggle('is-done', !!done[a.dataset.stageMark]));
  };
  marks();
  const parts = () => libraryFor(P.capstone, P.earlier);
  const showParts = () => {
    const { parts: list } = parts();
    for (const p of list) {
      const el = root.querySelector(`[data-whose="${CSS.escape(p.id)}"]`);
      if (!el) continue;
      el.textContent = p.whose === 'mine' ? 'yours' : 'ours';
      el.className = `whose ${p.whose}`;
    }
    root.querySelectorAll('[data-parts-choice]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.partsChoice === partsChoice(P.capstone))));
  };
  showParts();
  root.querySelectorAll('[data-parts-choice]').forEach((b) => b.addEventListener('click', () => { setPartsChoice(P.capstone, b.dataset.partsChoice); showParts(); }));

  // ---- tabs, hints, reference
  const showTab = (t) => {
    root.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === t)));
    root.querySelectorAll('[data-pane]').forEach((p) => (p.hidden = p.dataset.pane !== t));
    if (t === 'waves') drawWaves();
    if (t === 'payoff') showPayoff();
  };
  root.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
  const disclose = (btn, panel) => btn.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    btn.setAttribute('aria-expanded', String(!panel.hidden));
    btn.querySelector('span').textContent = panel.hidden ? 'Show' : 'Hide';
  });
  root.querySelectorAll('[data-hint-btn]').forEach((b) => disclose(b, $(`[data-hint="${b.dataset.hintBtn}"]`)));
  disclose($('[data-ref-btn]'), $('[data-ref]'));

  const showSolved = () => { $('[data-debrief]').hidden = false; $('[data-solved-tag]').hidden = false; };
  if (hasPassed(id)) showSolved();

  // The last stage's code as you passed it, with your earlier parts, wrapped for a real board.
  $('[data-send-board]')?.addEventListener('click', () => sendCapstone({ capstone: P.capstone, title: P.capTitle, board: P.board, stages: [...P.earlier, { id, top: P.top, solution: P.solution }] }));

  // ---- engine
  const engine = $('[data-engine]');
  let sim = null;
  async function loadSim() {
    if (sim) return sim;
    engine.textContent = 'VERILOG ENGINE · STARTING';
    sim = await import('../sim/index.js');
    sim.onYosysProgress((s) => {
      if (s.loaded) engine.textContent = 'VERILOG ENGINE · READY';
      else if (s.total) engine.textContent = `VERILOG ENGINE · DOWNLOADING ${Math.round((100 * s.done) / s.total)}% (FIRST RUN ONLY)`;
    });
    return sim;
  }
  root.querySelector('textarea').addEventListener('focus', () => loadSim().then((s) => s.preloadYosys?.()).catch(() => {}), { once: true });

  // ---- payoff
  let payoff = null, payoffDirty = false;
  async function showPayoff() {
    const box = $('[data-payoff]');
    // One mount, however often the tab is opened while it's still loading.
    payoff ??= PAYOFFS[P.payoff.kind]().then((mod) => mod.mount(box, { P, files: () => ({ [`${P.top}.v`]: lastCode, ...withLibrary() }) }));
    const bench = await payoff;
    if (payoffDirty && last) { payoffDirty = false; bench.update(last); }
  }
  const withLibrary = () => parts().files;

  // ---- running
  let last = null, lastCode = '';
  let focusCycle = null;
  const runBtn = $('[data-run]');

  async function run() {
    runBtn.disabled = true;
    runBtn.textContent = 'Running…';
    const list = $('[data-checks]');
    list.querySelectorAll('.dot').forEach((d) => d.classList.add('running'));
    $('[data-verdict]').textContent = '';
    try {
      const s = await loadSim();
      const code = ed.value;
      const r = await judge(P, code, s, { library: withLibrary() });
      last = r;
      lastCode = code;
      focusCycle = null;
      payoffDirty = true;
      renderChecks(r);
      renderNotes(r.notes);
      $('[data-log]').textContent = r.log?.trim() || '(no log)';
      if (r.status === 'pass') {
        const first = markPassed(id, code);
        for (const sk of P.skills ?? []) record(sk, { kind: P.last ? 'lab' : 'practice', ok: true });
        showSolved();
        marks();
        verdict(`All ${r.total} checks pass. ${first ? (P.last ? 'That finishes the build. The debrief is open on the left.' : 'Passed. Later stages will build on this code.') : 'Still passing.'}`, 'var(--link)');
        showTab(P.payoff ? 'payoff' : 'waves');
      } else {
        showTab(r.status === 'compile-error' || r.status === 'port-error' ? 'notes' : 'checks');
      }
      if (r.status === 'compile-error' || r.status === 'port-error') {
        const firstErr = r.notes.find((n) => n.severity === 'error');
        if (firstErr?.line) ed.markLine(firstErr.line);
      }
    } catch (err) {
      verdict(`Something broke on our side: ${err?.message ?? err}. The log tab may say more.`, 'var(--red)');
      $('[data-log]').textContent = String(err?.stack ?? err);
    } finally {
      runBtn.disabled = false;
      runBtn.textContent = 'Run checks';
      list.querySelectorAll('.running').forEach((d) => d.classList.remove('running'));
    }
  }

  function verdict(text, color) {
    const v = $('[data-verdict]');
    v.textContent = text;
    v.style.color = color;
  }

  function renderChecks(r) {
    const list = $('[data-checks]');
    const label = $('[data-checks-label]');
    if (!r.phases) {
      list.innerHTML = `<li>${ICON.fail}<span>Didn't get as far as the checks<span class="detail">Fix the ${r.status === 'port-error' ? 'ports' : 'errors'} in the Messages tab first.</span></span></li>`;
      label.textContent = 'Checks';
      verdict(r.status === 'port-error' ? 'Your module builds, but its ports don’t match the table.' : 'Your code doesn’t build yet.', 'var(--red)');
      return;
    }
    label.textContent = `Checks ${r.passed}/${r.total}`;
    list.innerHTML = '';
    for (const ph of r.phases) {
      const li = document.createElement('li');
      if (ph.pass) li.innerHTML = `${ICON.pass}<span>${esc(ph.name)}</span>`;
      else {
        const f = ph.fail;
        const what = f.message
          ? `cycle ${f.cycle} (${f.t} ns): ${esc(f.message)}`
          : `cycle ${f.cycle} (${f.t} ns): ${esc(f.port)} should be ${esc(showValue(f.want))}, yours is <b>${esc(showValue(f.got))}</b>`;
        // An input marked `as: riscv` is an instruction, and reads better as one.
        const asm = P.ports.filter((p) => p.as === 'riscv').map((p) => disasm(parseInt(r.traces.ref.cycles[f.cycle].values[p.name], 2), undefined, true)).join('');
        li.innerHTML = `${ICON.fail}<span style="flex: 1 1 auto">${esc(ph.name)}
          <span class="detail">${what}${asm ? `<br>instruction: ${esc(asm)}` : ''}<br>inputs: ${esc(f.inputs || 'none')}</span>
          ${ph.pattern ? `<span class="rule amber why-wrong" style="display:block">${esc(ph.pattern.text)}</span>` : ''}</span>
          <a href="#" data-cycle="${f.cycle}">Waves</a>`;
      }
      list.appendChild(li);
    }
    list.querySelectorAll('[data-cycle]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); focusCycle = +a.dataset.cycle; showTab('waves'); }));
    if (r.status !== 'pass') {
      const n = r.total - r.passed;
      verdict(`${n} of ${r.total} check${r.total === 1 ? '' : 's'} failing. The first failure is usually the one to fix. The ${(P.payoff ? $('[data-tab="payoff"]').textContent : 'waves').toLowerCase()} tab shows what your design does right now.`, 'var(--red)');
    }
  }

  function renderNotes(notes) {
    const ul = $('[data-notes]');
    const errs = notes.filter((n) => n.severity === 'error').length;
    const warns = notes.filter((n) => n.severity === 'warning').length;
    $('[data-notes-label]').textContent = notes.length ? `Messages ${errs ? errs + ' error' + (errs > 1 ? 's' : '') : warns ? warns + ' warning' + (warns > 1 ? 's' : '') : notes.length}` : 'Messages';
    if (!notes.length) { ul.innerHTML = '<li class="quiet">Nothing to report. Clean build.</li>'; return; }
    ul.innerHTML = notes.map((n) => `<li>${n.severity === 'error' ? ICON.fail : n.severity === 'warning' ? ICON.warn : ICON.info}<span>${esc(n.title)}${n.line ? `<a class="ln" href="#" data-line="${n.line}">line ${n.line}</a>` : ''}<span class="ndetail">${esc(n.detail ?? '')}</span>${n.raw && n.raw !== n.detail ? `<details><summary>What Yosys said</summary><pre>${esc(n.raw)}</pre></details>` : ''}</span></li>`).join('');
    ul.querySelectorAll('[data-line]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); goToLine(+a.dataset.line); }));
  }

  function goToLine(n) {
    const ta = root.querySelector('textarea');
    const lines = ta.value.split('\n');
    const pos = lines.slice(0, n - 1).reduce((a, l) => a + l.length + 1, 0);
    ta.focus();
    ta.setSelectionRange(pos, pos + (lines[n - 1]?.length ?? 0));
    ed.markLine(n);
  }

  // ---- waves: a window around the first failure (or the start)
  const match = (want, got) => {
    if (want == null) return true;
    if (got == null || got.length !== want.length) return false;
    for (let i = 0; i < want.length; i++) if (want[i] !== 'x' && want[i] !== got[i]) return false;
    return true;
  };
  function drawWaves() {
    const box = $('[data-waves]');
    if (!last?.traces) return;
    const { user, ref } = last.traces;
    const firstFail = last.phases.find((p) => !p.pass)?.fail?.cycle ?? null;
    const center = focusCycle ?? firstFail;
    const span = P.observe || (P.payoff?.kind === 'fifo' && P.payoff.show === 'bridge') ? 48 : 16;   // serial, filter and two-clock checks need a wider window
    const total = user.cycles.length;
    const c0 = center == null ? 0 : Math.max(0, Math.min(total - span, center - Math.round(span * 0.6)));
    const c1 = Math.min(total, c0 + span);
    const period = user.period ?? 10;
    const from = c0 * period, to = c1 * period;
    const width = Math.max(320, box.clientWidth - 110);
    const px = width / (to - from);
    const outs = P.ports.filter((p) => p.dir === 'out' && (!P.compare || P.compare.includes(p.name)));
    const ins = P.ports.filter((p) => p.dir === 'in' && p.name !== P.clock);
    const bad = [];
    for (let k = c0; k < c1; k++) {
      if (last.phases.some((ph) => !ph.pass && k >= ph.start && k < ph.end) && outs.some((o) => !match(ref.cycles[k]?.values[o.name], user.cycles[k]?.values[o.name]))) bad.push(k);
    }
    let html = `${WAVE_DEFS}<div class="wgrid"><span></span>${mismatchRow({ cycles: P.observe ? [] : bad, from, to, period, px })}`;
    if (P.clock) html += `<span class="sig">${esc(P.clock)}</span>${clockRow({ from, to, period, px })}`;
    for (const p of ins) html += `<span class="sig" style="color: var(--blue)">${esc(p.name)}</span>${waveRow({ steps: user.steps, name: p.name, width: p.width, from, to, color: '#9DB8FF', px })}`;
    for (const p of outs) {
      const wrong = bad.length > 0 && Array.from({ length: c1 - c0 }, (_, i) => c0 + i).some((k) => !match(ref.cycles[k]?.values[p.name], user.cycles[k]?.values[p.name]));
      html += `<span class="sig" style="color: ${wrong ? 'var(--red)' : 'var(--link)'}">yours: ${esc(p.name)}</span>${waveRow({ steps: user.steps, name: p.name, width: p.width, from, to, color: wrong ? '#F0697F' : '#62D6A2', px })}`;
      html += `<span class="sig">expected</span>${waveRow({ steps: ref.steps, name: p.name, width: p.width, from, to, color: '#62D6A2', dashed: true, px })}`;
    }
    html += `<span></span><div class="wave-axis"><span>cycle ${c0}</span><span>cycle ${c1}</span></div></div>`;
    const note = P.observe
      ? 'These checks compare what comes out, not the exact cycle, so a difference here can be fine. The Checks tab says what was missing or extra.'
      : bad.length ? 'Red brackets mark the cycles where your outputs and the expected ones disagree. Hatched means x: the value is unknown.' : 'Your outputs match the expected ones in this window.';
    html += `<p class="quiet wnote">${note} Multi-bit values are in hex above 4 bits.</p>`;
    box.innerHTML = html;
  }
  addEventListener('resize', () => { if (!$('[data-pane="waves"]').hidden) drawWaves(); });

  runBtn.addEventListener('click', run);
  root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); } });
  $('[data-reset]').addEventListener('click', () => { ed.value = P.starter; clearDraft(draftId); });
}
