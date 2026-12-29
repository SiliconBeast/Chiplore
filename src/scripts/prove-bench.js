// The proof bench: runs what's in the editors through src/lib/formal/check.js and shows the
// answer as rows, waves, a map of the states or a drawing of the state machine.
import { mountEditor } from './editor.js';
import { mountSplit } from './workbench.js';
import { loadDraft, saveDraft, clearDraft } from './practice-store.js';
import { attempt, prover, matcher, reader } from '../lib/formal/check.js';
import { mapStates, walk } from '../lib/formal/map.js';
import { place } from '../lib/formal/explore.js';
import { sbyFile } from '../lib/formal/sby.js';
import { MapView, MOST } from '../lib/formal/ui/map.js';
import { MachineView } from '../lib/formal/ui/machine.js';
import { WaveView } from '../sim/ui/waves.js';
import { stopYosys, onYosysProgress } from '../sim/yosys.js';
import { explain } from '../lib/judge/explain.js';

const PATIENCE = 20; // seconds, once Yosys is loaded
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const svg = (body, color, label) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${label}">${body}</svg>`;
const ICON = {
  ok: svg('<path d="M4 12.5l5 5L20 6.5"/>', '#3FBF86', 'Yes'),
  bad: svg('<path d="M6 6l12 12M18 6L6 18"/>', '#F0697F', 'No'),
  open: svg('<path d="M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 18v.01"/>', '#F2B35A', 'Not proven'),
  given: svg('<path d="M5 12h14"/>', '#8A94A6', 'Taken as given'),
};
const clocks = (n) => `${n} clock${n === 1 ? '' : 's'}`;

export function mountProve(root) {
  const $ = (s) => root.querySelector(s), $$ = (s) => [...root.querySelectorAll(s)];
  const P = JSON.parse($('[data-pv-json]').textContent);
  const { mode } = P, btn = $('[data-run]'), verb = btn.textContent;
  let start = P.files.map((f) => f.code);
  const draftId = (f) => (P.files.filter((x) => !x.locked).length > 1 ? `${P.id}/${f.name}` : P.id);

  // ---- tabs
  const tabs = (attr, pane) => (id) => {
    $$(`[data-${attr}]`).forEach((b) => b.setAttribute('aria-selected', String(b.getAttribute(`data-${attr}`) === id)));
    $$(`[data-${pane}]`).forEach((p) => { p.hidden = p.getAttribute(`data-${pane}`) !== id; });
  };
  const showFile = tabs('file-tab', 'file-pane'), showPane = tabs('tab', 'pane');
  const openTab = (id) => { showPane(id); $('[data-status]').classList.toggle('away', id !== 'rules' && !!P.problem && !!last && !('stale' in root.dataset)); if (id === 'map') drawMap(); if (id === 'waves') waves?.draw(); };
  $$('[data-file-tab]').forEach((b) => b.addEventListener('click', () => showFile(b.dataset.fileTab)));
  $$('[data-tab]').forEach((b) => b.addEventListener('click', () => openTab(b.dataset.tab)));

  // ---- editors
  const editors = P.files.map((f, i) => (f.locked ? null : mountEditor($(`[data-editor="${f.name}"]`), {
    lang: 'sv', value: P.id ? loadDraft(draftId(f)) : null,
    onChange: (v) => { if (P.id) saveDraft(draftId(f), v); stale(); },
    onRun: () => go(),
  })));
  const split = P.lesson ? { reveal() {} } : mountSplit(root, $('.pv-out'), 54);
  const code = (i) => (editors[i] ? editors[i].value : P.files[i].code);
  $('[data-reset]').addEventListener('click', () => {
    P.files.forEach((f, i) => { if (editors[i]) { editors[i].reset(start[i]); if (P.id) clearDraft(draftId(f)); } });
    clear(); status('');
  });
  $('[data-pv-example]')?.addEventListener('change', (e) => {
    start = P.examples[+e.target.value].files;
    editors.forEach((ed, i) => { if (ed) { ed.value = start[i]; if (P.id) saveDraft(draftId(P.files[i]), start[i]); } });
    clear(); status(`Press ${verb}.`);
  });

  // ---- what's on screen
  const status = (t) => { const el = $('[data-status]'); el.textContent = t; el.hidden = !t; };
  const trouble = (html) => { const el = $('[data-trouble]'); el.hidden = !html; el.innerHTML = html; };
  let last = null, run = null, map = null, waves = null, machine = null, chart = null;
  function clear() {
    last = run = map = null;
    trouble('');
    for (const s of ['[data-goals]', '[data-rows]', '[data-end]', '[data-which]', '[data-map-say]']) if ($(s)) $(s).innerHTML = '';
    if ($('[data-waves]')) { $('[data-waves]').innerHTML = ''; waves = null; $('[data-which]').textContent = 'Nothing to show yet. A rule that breaks, or a cover that\'s reached, brings its own waves.'; }
    if ($('[data-map]')) { chart?.stop?.(); $('[data-map]').innerHTML = ''; chart = null; $('[data-map-say]').textContent = 'The map comes with the first answer.'; }
    if ($('[data-machine]')) { $('[data-machine]').innerHTML = ''; $('[data-machine]').className = ''; }
    editors.forEach((e) => e?.clearMarks());
    delete root.dataset.stale;
  }
  function stale() { if (last) { root.dataset.stale = ''; status(`The code has changed since this answer. Press ${verb} again.`); } }

  // ---- running
  let busy = false;
  let loaded = false, timer = 0;
  onYosysProgress((s) => {
    if (busy && !s.loaded && s.total) status(`Fetching Yosys: ${Math.round((100 * s.done) / s.total)}% of ${Math.round(s.total / 1e6)} MB. Only the first time.`);
    if (s.loaded && !loaded) { loaded = true; if (busy) { status('Working on it…'); patience(); } }
  });
  const patience = () => { clearTimeout(timer); timer = setTimeout(() => { gaveUp = true; stopYosys(); }, PATIENCE * 1000); };
  let gaveUp = false;

  async function go() {
    if (busy) { stopYosys(); return; }
    busy = true; gaveUp = false;
    clear();
    btn.textContent = 'Stop';
    status(loaded ? 'Working on it…' : 'Fetching Yosys. Only the first time.');
    if (loaded) patience();
    if ($('[data-pane="rules"]')) openTab('rules');
    try {
      const at = (n) => code(P.files.findIndex((f) => f.name === n));
      const opts = { onStep: () => {}, mapper: walkIn };
      const r = P.problem ? await attempt(P.problem, code(P.files.findIndex((f) => !f.locked)), opts)
        : mode === 'match' ? await matcher({ left: at('left.v'), right: at('right.v') }, opts)
          : mode === 'fsm' ? await reader({ design: at('design.v') }, opts) : await prover({ design: at('design.v'), rules: at('rules.sv') }, opts);
      show(r);
      root.dispatchEvent(new CustomEvent('prove:done', { bubbles: true, detail: { ok: r.ok, pass: !!r.pass } }));
      if (r.pass) root.dispatchEvent(new CustomEvent('prove:solved', { bubbles: true, detail: { skills: P.skills } }));
    } catch (err) {
      status('');
      if (err.code === 'stopped') trouble(gaveUp ? `<b>Stopped after ${PATIENCE} seconds.</b> There are too many states to get through. Make the registers narrower: a rule that holds for a queue of 4 rarely fails for a queue of 1,024.` : 'Stopped.');
      else trouble(`<b>That didn't work.</b> ${esc(err.message)}`);
    } finally {
      clearTimeout(timer);
      busy = false;
      btn.textContent = verb;
      split.reveal();
    }
  }
  const walkIn = (b, g, o) => walk(b, g, o);
  btn.addEventListener('click', go);
  root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.defaultPrevented) { e.preventDefault(); go(); } });

  // ---- the answer
  function show(r) {
    status('');
    if (!r.ok) {
      const list = r.diagnostics.filter((d) => d.severity === 'error');
      const notes = P.files.map((f, i) => {
        const mine = r.diagnostics.filter((d) => (P.files.some((x) => x.name === d.file) ? d.file : P.files[0].name) === f.name);
        return mine.map((d) => (d.title ? d : explain([d], code(i))[0])).filter(Boolean);
      });
      editors.forEach((e, i) => e?.setNotes(notes[i]));
      const hit = notes.findIndex((n) => n.some((x) => x.severity === 'error'));
      if (hit >= 0) showFile(P.files[hit].name);
      const e = notes[hit]?.find((x) => x.severity === 'error');
      trouble(`<b>${esc(e?.title ?? 'It doesn\'t compile')}.</b> ${esc(e?.detail ?? list[0]?.message ?? '')}${e?.line ? ` <span class="mono quiet">${P.files[hit].name}, line ${e.line}</span>` : ''}`);
      return;
    }
    last = r;
    if (r.trouble) { last = null; trouble(`<b>${esc(r.trouble.title)}.</b> ${esc(r.trouble.detail)}`); return; }
    if (P.problem) goals(r);
    if (mode === 'fsm') { machine = new MachineView($('[data-machine]')); machine.set(r.b); return; }
    rows(r);
    const best = r.results.find((x) => x.verdict === 'broken') ?? r.results.find((x) => x.verdict === 'open' && x.run) ?? r.results.find((x) => x.run);
    if (best) pick(best);
    else $('[data-which]').textContent = 'Nothing broke, so there\'s nothing to show. A proof has no waves: it\'s about every run at once.';
  }

  function goals(r) {
    $('[data-goals]').innerHTML = r.goals.map((g) => `<li class="${g.ok ? 'ok' : 'no'}">${g.ok ? ICON.ok : ICON.bad}<span>${esc(g.title)}${g.detail ? `<span class="sub">${esc(g.detail).replace(/`([^`]+)`/g, '<code>$1</code>')}</span>` : ''}</span></li>`).join('');
    const left = r.goals.filter((g) => !g.ok).length;
    status(r.pass ? 'Solved. What happened is on the page now.' : `${r.goals.length - left} of ${r.goals.length} done.`);
    $('[data-status]').classList.toggle('ok', r.pass);
  }

  const say = {
    proved: (x) => (x.idle ? ['open', 'Proven, and it says nothing: its <code>if</code> is never true.'] : ['ok', mode === 'match' ? `Always the same${last.b.clock ? ', on every clock of every run' : ', for every input'}.` : `Always true${last.b.clock ? ', on every clock of every run' : ', for every input'}.`]),
    broken: (x) => ['bad', mode === 'match' ? (last.b.clock ? `Different at clock ${x.at}.` : 'Different for the inputs in the waves.') : last.b.clock ? `Broken at clock ${x.at}. There's no shorter way.` : 'Broken by the inputs in the waves.'],
    open: (x) => ['open', x.prop.kind === 'cover' ? `Not in the first ${clocks(x.depth)}. It might still happen later.` : `Holds for the first ${clocks(x.depth)}, and isn't proven after that. The waves show where the proof gets stuck.`],
    reached: (x) => ['ok', last.b.clock ? `Happens, at clock ${x.at} at the earliest.` : 'Can happen.'],
    never: () => ['open', 'Can never happen. That\'s proven.'],
  };
  function rows(r) {
    const given = r.b.props.filter((p) => p.kind === 'assume' && !p.start);
    const all = [...r.results.map((x, i) => ({ i, p: x.prop, icon: say[x.verdict](x), run: x.run })), ...(mode === 'match' ? [] : given.map((p) => ({ p, icon: ['given', 'Taken as given.'] })))];
    $('[data-rows]').innerHTML = all.map((x) => {
      const text = x.p.text.replace(/^\w+\s*:\s*/, '').replace(/;$/, '');
      return `<li>${ICON[x.icon[0]]}<span class="pv-rule"><span class="mono">${x.p.name ? `<b>${esc(x.p.name)}</b> ` : ''}<span class="quiet">${esc(text)}</span></span><span class="sub">${x.icon[1]}</span></span>${x.run ? `<button type="button" class="linkish" data-look="${x.i}" aria-label="Waves for ${esc(x.p.name ?? text)}">Waves</button>` : ''}</li>`;
    }).join('');
    $$('[data-look]').forEach((b) => b.addEventListener('click', () => { pick(r.results[+b.dataset.look]); openTab('waves'); }));
    $('[data-end]').innerHTML = `<span class="quiet">${(r.ms / 1000).toFixed(1)} s</span>${mode === 'prove' && !P.lesson ? ' · <button type="button" class="linkish" data-sby>Save it as a SymbiYosys file</button>' : ''}`;
    $('[data-sby]')?.addEventListener('click', () => {
      const text = sbyFile({ design: code(0), rules: code(1), top: r.b.top });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
      a.download = `${r.b.top}.sby`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  }

  /** Put one run in the waves, and on the map. */
  function pick(x) {
    run = x;
    const t = x.run, clk = !!last.b.clock, n = t.cycles.length;
    const words = new Set(`${x.prop.text}`.match(/[A-Za-z_][\w.]*/g) ?? []);
    const regs = new Set(last.b.regs.map((r) => r.name));
    const rank = (s) => (s.name === t.clock ? 0 : words.has(s.name) || s.name.endsWith(`.${x.prop.output}`) ? 1 : s.direction === 'input' ? 2 : regs.has(s.name) ? 3 : s.direction === 'output' ? 4 : 5);
    const quietName = (s) => /_EN$/.test(s.name) || s.width > 32;
    const order = t.signals.filter((s) => !quietName(s)).map((s, i) => [rank(s), i, s.name]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 14).map((s) => s[2]);
    $('[data-which]').innerHTML = x.verdict === 'open'
      ? 'This isn\'t a run from reset. It starts in a state the proof can\'t rule out, and three clocks later the rule breaks. If the design can never be in that first state, say so with a rule.'
      : x.verdict === 'reached' ? `<b class="mono">${esc(x.prop.name ?? 'cover')}</b> happens at the end of this run.`
        : `The red mark is where ${mode === 'match' ? `<b class="mono">left.${esc(x.prop.output)}</b> and <b class="mono">right.${esc(x.prop.output)}</b> differ` : `<b class="mono">${esc(x.prop.name ?? 'the rule')}</b> breaks`}.`;
    const box = $('[data-waves]');
    if (!waves) { box.innerHTML = ''; waves = new WaveView(box); }
    const end = (n - 1) * t.period;
    waves.setTrace(t, {
      order, clocks: clk, animate: true, cursor: end,
      to: clk ? end + t.period / 2 + 1 : undefined,
      marks: x.verdict === 'reached' ? [] : [{ t0: end, t1: end + (clk ? t.period / 2 : t.period) }],
      radix: Object.fromEntries(t.signals.map((s) => [s.name, s.width > 1 && s.width <= 32 ? 'dec' : 'bin'])),
      colors: { [mode === 'match' ? `right.${x.prop.output}` : '']: x.verdict === 'broken' ? '#F0697F' : '#62D6A2' },
    });
    map = null;
    if (!$('[data-pane="map"]').hidden) drawMap();
  }

  async function drawMap() {
    if (!last || map) return;
    const mine = last, note = $('[data-map-say]');
    const none = (t) => { chart?.stop?.(); note.innerHTML = t; $('[data-map]').innerHTML = ''; chart = null; };
    if (!mine.b.clock) return none('This design has no registers, so it has no states to draw.');
    map = 'busy';
    try {
      const m = mine.map ?? (note.textContent = 'Walking through every state…', mine.map = await mapStates(mine.b));
      if (last !== mine) return;
      map = m;
      if (!m.ok || m.visibleBits > MOST) return none(m.why === 'no state' ? 'The rules don\'t look at any register, so there\'s nothing to draw.' : `Too big to draw. The rules depend on ${m.stateBits ?? 'too many'} bits of state, which makes ${m.stateBits ? `${(2 ** m.stateBits).toLocaleString('en')} states` : 'a lot of states'}. The map stops at ${(2 ** MOST).toLocaleString('en')}. The proof doesn't mind.`);
      const path = run?.run ? run.run.cycles.map((c) => place(m, c.values)).filter((s) => s !== null) : [];
      note.innerHTML = `One dot for every state it could be in.${run?.verdict === 'open' && path.length && m.reached[path[0]] < 0 ? ' The proof gets stuck because it starts from a dot the design never gets to.' : ''}`;
      if (!chart) chart = new MapView($('[data-map]'));
      chart.set(m, { path, midway: !!run?.run?.midway });
      chart.play();
    } catch (err) { if (last === mine) none(esc(err.message)); }
  }

  return { go, openTab };
}
