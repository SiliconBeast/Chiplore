// Runs the daily bug page: loads the day's circuit, keeps the code and the waves pointing at each other,
// takes the tries, and shows the result. The rules are in src/lib/daily/game.js. docs/daily-bug.md
import { START, ORDER } from '../data/daily.js';
import { LETTER, TRIES, dateOf, isOver, shareText, slotOf, stage, stats, untilNext } from '../lib/daily/game.js';
import { unpackTrace } from '../lib/daily/trace.js';
import { wrongAt } from '../lib/gym/trace.js';
import { mount3d } from '../lib/figures3d/mount.js';
import { WaveView, formatValue } from '../sim/ui/waves.js';
import { highlight } from './highlight.js';
import { addTry, game, games, today } from './daily-store.js';
import { drawReel, lookOf } from '../lib/daily/reel.js';

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const pad = (m) => el('span', { className: `pad ${m ?? ''}` });
/** Text with `code` in backticks, as nodes. */
const rich = (s) => s.split('`').map((t, i) => (i % 2 ? el('code', { textContent: t }) : t));
const LEVEL = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const SAID = { c: 'fine', p: 'passing it on', n: 'close', f: 'found it', x: 'a fix that didn’t work', w: 'fixed' };
const WRENCH = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 6.5a4 4 0 0 1 5-3.9l-2.6 2.6 1.9 1.9 2.6-2.6a4 4 0 0 1-5.4 4.9L8.5 17a2.1 2.1 0 0 1-3-3l6-6"/></svg>';

/** The least a WaveView needs to share a selection with the code. */
class Tie {
  constructor() { this.on = (kind, fn) => (this.fns[kind] ??= []).push(fn); this.fns = {}; this.selected = this.hovered = { nets: new Set(), empty: true }; }
  tell(kind, v) { for (const f of this.fns[kind] ?? []) f(v); }
  select(what) { const nets = new Set(what?.nets ?? (what?.net ? [what.net] : [])); this.selected = { nets, empty: !nets.size, source: what?.source }; this.tell('select', this.selected); }
  hover(what) { this.hovered = { nets: new Set(what?.net ? [what.net] : []), empty: !what }; this.tell('hover', this.hovered); }
  setTime(t) { this.tell('time', t); }
}

export function start(root) {
  const $ = (s) => root.querySelector(s), base = root.dataset.base;
  const tie = new Tie(), waves = new WaveView($('[data-waves]'), tie);
  let day = 0, now = today(), P = null, good = null, run = null, pick = null, solid = null, asked = 0;

  /* ---------- which day ---------- */
  const wanted = () => { const d = Number(new URLSearchParams(location.search).get('day')); return Number.isInteger(d) && d >= 1 && d <= now ? d : now; };
  async function open(d, { push = false } = {}) {
    day = d; pick = null; P = null;
    const mine = ++asked, slot = slotOf(d, ORDER.length);
    if (push) { const url = new URL(location.href); if (d === now) url.searchParams.delete('day'); else url.searchParams.set('day', d); history.pushState(null, '', url); }
    paintDay();
    try {
      const res = await fetch(`${base}/daily/bugs/${slot}.json`);
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      if (mine !== asked) return; // they've moved on to another day
      P = data; $('[data-trouble]').hidden = true; $('[data-game]').hidden = false;
      setUp();
    } catch (err) {
      if (mine !== asked) return;
      console.warn('daily bug:', err);
      $('[data-game]').hidden = true; $('[data-trouble]').hidden = false;
      $('[data-trouble]').textContent = 'This one didn’t load. Check your connection and reload the page.';
    }
  }
  function paintDay() {
    $('[data-day]').textContent = `#${day}`;
    $('[data-date]').textContent = day === now ? 'today' : dateOf(START, day).toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' });
    $('[data-go="-1"]').disabled = day <= 1; $('[data-go="1"]').disabled = day >= now;
    paintReel();
  }
  const looks = () => { const all = games(); return (d) => lookOf(d, now, all[d]); };
  function paintReel() { drawReel($('[data-flat]'), { day, look: looks() }); solid?.show(day, looks()); }

  /* ---------- a fresh board ---------- */
  function setUp() {
    good = unpackTrace(P.options.find((o) => o.right).run, P.about);
    $('[data-level]').textContent = LEVEL[P.level]; $('[data-name]').textContent = P.name;
    $('[data-report]').textContent = `“${P.report}”`;
    $('[data-spec]').replaceChildren(...P.spec.map((s) => el('li', {}, ...rich(s))));
    const can = new Map(P.lines.map((l) => [l.n, l]));
    $('[data-lines]').replaceChildren(...P.code.split('\n').map((text, i) => {
      const n = i + 1, row = el(can.has(n) ? 'button' : 'div', { className: 'ln' });
      const code = el('span'); code.innerHTML = highlight(text).trimEnd() || ' '; // our own code, escaped by highlight()
      row.append(el('span', { className: 'mk' }), el('span', { className: 'no', textContent: String(n) }), code);
      if (can.has(n)) { row.type = 'button'; row.dataset.n = n; row.addEventListener('click', () => choose({ line: n })); }
      return row;
    }));
    $('[data-fixes]').replaceChildren(...P.options.map((o, i) => {
      const b = el('button', { type: 'button' }, el('span', { className: 'mk' }));
      const code = el('span'); code.innerHTML = highlight(o.line).trimEnd(); b.append(code);
      b.addEventListener('click', () => choose({ fix: i }));
      return b;
    }));
    tie.select(null);
    const g = game(day), last = g.tries.at(-1);
    show(!isOver(g.marks) && last?.startsWith('F') ? Number(last.slice(1)) : isOver(g.marks) ? P.options.findIndex((o) => o.right) : null, true);
    paint();
  }

  /* ---------- waves ---------- */
  /** Show the broken design's run, or the run of one of the fixes. */
  function show(fix, animate = false) {
    const from = fix == null ? P.run : P.options[fix].run;
    run = unpackTrace(from, P.about);
    const exp = (o) => `${o} (expected)`, bad = new Set(), marks = [];
    run.steps.forEach((s, i) => {
      const off = P.outs.filter((o) => wrongAt(run, good, o, i, P.dontcare));
      if (!off.length) return;
      off.forEach((o) => bad.add(o));
      const t1 = run.steps[i + 1]?.t ?? s.t + run.period / 2, prev = marks.at(-1);
      if (prev?.t1 === s.t) prev.t1 = t1; else marks.push({ t0: s.t, t1 });
    });
    const twins = P.watch.filter((n) => bad.has(n));
    const about = (n) => run.signals.find((s) => s.name === n);
    const trace = { ...run,
      signals: [...run.signals, ...twins.map((n) => ({ ...about(n), name: exp(n) }))],
      steps: run.steps.map((s, i) => ({ t: s.t, values: { ...s.values, ...Object.fromEntries(twins.map((n) => [exp(n), good.steps[i].values[n]])) } })),
    };
    waves.setTrace(trace, {
      order: P.watch.flatMap((n) => (bad.has(n) ? [n, exp(n)] : [n])), marks, animate,
      colors: Object.fromEntries(twins.flatMap((n) => [[n, '#F0697F'], [exp(n), '#62D6A2']])),
      radix: { ...P.radix, ...Object.fromEntries(twins.map((n) => [exp(n), P.radix[n]])) },
      labels: Object.fromEntries(twins.map((n) => [exp(n), 'expected'])),
      ...frame(marks[0]?.t0 ?? 0),
    });
    for (const [n, b] of waves.nameEls) b.title = `${n}: show the lines that set it`;
    $('[data-wave-title]').textContent = fix == null ? 'What it does' : P.options[fix].right ? 'What it does now' : 'What it does with that fix';
  }
  // On a narrow screen only part of the run fits, so start where it first goes wrong.
  const total = () => P.about.cycles * P.about.period;
  const span = () => ($('[data-waves]').clientWidth < 520 ? Math.min(total(), 13 * P.about.period) : total());
  function frame(t) {
    const w = span(), to = Math.min(total(), Math.max(w, Math.ceil(t / P.about.period) * P.about.period + 40));
    $('[data-pan-row]').hidden = w === total();
    return { from: to - w, to };
  }
  root.querySelectorAll('[data-pan]').forEach((b) => b.addEventListener('click', () => {
    const w = span(), from = Math.max(0, Math.min(total() - w, waves.start + Number(b.dataset.pan) * 60));
    waves.setWindow(from, from + w);
  }));
  let wide = null;
  new ResizeObserver(() => { if (!P) return; const w = span(); if (w !== wide) { wide = w; waves.setWindow(...Object.values(frame(waves.view?.marks?.[0]?.t0 ?? 0))); } }).observe($('[data-waves]'));

  // Pointing at a wave lights the lines that set it, and pointing at a line lights its waves.
  tie.on('select', ({ nets, source }) => {
    const names = [...nets].map((n) => n.replace(' (expected)', ''));
    root.querySelectorAll('button.ln').forEach((b) => b.classList.toggle('lit', source === 'waves' && P.lines.find((l) => l.n === Number(b.dataset.n)).signals.some((s) => names.includes(s))));
  });

  /* ---------- playing ---------- */
  function choose(what) {
    const at = stage(game(day).marks);
    if (what.line != null) {
      const line = P.lines.find((l) => l.n === what.line);
      tie.select({ nets: line.signals.filter((s) => P.watch.includes(s)), source: 'code' });
      if (at !== 'find' || game(day).tries.includes(`L${what.line}`)) return;
    } else if (at !== 'fix') return;
    pick = what;
    paintPick();
  }
  function paintPick() {
    const at = stage(game(day).marks), go = $('[data-commit]');
    root.querySelectorAll('button.ln').forEach((b) => b.setAttribute('aria-pressed', String(pick?.line === Number(b.dataset.n))));
    $('[data-fixes]').querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(pick?.fix === i)));
    go.disabled = !pick;
    go.textContent = at === 'fix' ? (pick ? 'Try this fix' : 'Pick a fix') : pick ? `Line ${pick.line} is broken` : 'Pick a line';
  }
  $('[data-commit]').addEventListener('click', () => {
    if (!pick) return;
    let what, mark;
    if (pick.line != null) { what = `L${pick.line}`; mark = LETTER[P.lines.find((l) => l.n === pick.line).verdict]; } else { what = `F${pick.fix}`; mark = P.options[pick.fix].right ? 'w' : 'x'; }
    const fix = pick.fix;
    pick = null;
    const g = addTry(day, what, mark), at = stage(g.marks);
    if (fix != null || isOver(g.marks)) tie.select(null); // the whole picture again
    if (fix != null) show(fix, true); else if (at === 'lost') show(P.options.findIndex((o) => o.right), true);
    paint();
    if (at === 'fix' && mark === 'f') $('[data-fixes]').querySelector('button').focus({ preventScroll: true });
    if (isOver(g.marks)) {
      paintReel(); solid?.celebrate(day, at === 'won');
      const h = $('[data-end-title]'); h.focus({ preventScroll: true });
      $('[data-end]').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' });
    }
  });

  /* ---------- words ---------- */
  function explain(what, mark) {
    if (what[0] === 'L') {
      const l = P.lines.find((x) => x.n === Number(what.slice(1))), head = el('b', { textContent: `Line ${l?.n}. ` });
      if (!l) return [head];
      const some = l.signals.slice(0, 2).map((s) => `\`${s}\``).join(' and ');
      if (mark === 'c') return [head, ...rich(l.signals.length > 2 ? 'Everything it decides is right for the whole run.' : `${some} ${l.signals.length > 1 ? 'are' : 'is'} right for the whole run.`), ' This line is fine.'];
      if (mark === 'p') return [head, ...rich(`\`${l.signal}\` does go wrong, first at ${l.t} ns. It’s only passing on a mistake from somewhere before it.`)];
      if (mark === 'n') return [head, ...rich(`Close. \`${l.signal}\` is where the trouble starts, at ${l.t} ns. It’s another line that has to do with \`${l.signal}\`.`)];
      return [head, game(day).marks.length === TRIES && what === game(day).tries.at(-1) ? 'That’s the broken one, but it took your last try.' : 'That’s the broken one. Now, what should it say?'];
    }
    const o = P.options[Number(what.slice(1))];
    if (o.right) return [el('b', { textContent: 'Fixed. ' }), 'Every output is right for the whole run.'];
    const { width } = P.about.signals.find((s) => s.name === o.fail.port) ?? { width: 1 }, say = (v) => formatValue(v, width, P.radix[o.fail.port]);
    return [el('b', { textContent: 'Not that. ' }), ...rich(`With \`${o.line}\`, \`${o.fail.port}\` is ${say(o.fail.got)} at ${o.fail.t} ns and should be ${say(o.fail.want)}. The waves show the rest.`)];
  }
  function paint() {
    const g = game(day), at = stage(g.marks), over = isOver(g.marks), known = g.marks.includes('f') || over;
    root.querySelectorAll('button.ln').forEach((b) => {
      const n = Number(b.dataset.n), i = g.tries.indexOf(`L${n}`), hit = known && n === P.answer;
      b.querySelector('.mk').replaceChildren(...(i >= 0 ? [pad(g.marks[i])] : []));
      b.classList.toggle('tried', i >= 0 && !hit); b.classList.toggle('answer', hit);
      b.disabled = at !== 'find' || i >= 0;
    });
    const box = $('[data-fixes]'); box.hidden = at !== 'fix';
    box.querySelectorAll('button').forEach((b, k) => {
      const i = g.tries.indexOf(`F${k}`);
      b.querySelector('.mk').replaceChildren(...(i >= 0 ? [pad(g.marks[i])] : []));
      b.disabled = i >= 0;
    });
    $('[data-bar]').hidden = $('[data-hint]').hidden = over;
    const left = TRIES - g.marks.length, tries = $('[data-tries]');
    tries.replaceChildren(...[...Array(TRIES)].map((_, i) => pad(g.marks[i])));
    tries.setAttribute('aria-label', `${left} of ${TRIES} tries left`);
    $('[data-log]').replaceChildren(...g.tries.map((t, i) => el('li', {}, pad(g.marks[i]), el('span', {}, ...explain(t, g.marks[i])))).reverse());
    paintPick();
    $('[data-end]').hidden = !over;
    if (over) finish(g, at);
  }
  function finish(g, at) {
    const right = P.options.find((o) => o.right);
    $('[data-end-title]').textContent = at === 'won' ? (g.marks.length === 2 ? 'Fixed in two. It doesn’t get better than that.' : `Fixed in ${['three', 'four', 'five', 'six'][g.marks.length - 3]}`) : 'This one got away';
    $('[data-diff]').replaceChildren(el('span', { className: 'was', textContent: P.code.split('\n')[P.answer - 1].trim() }), el('span', { className: 'now', textContent: right.line }));
    $('[data-why]').replaceChildren(...rich(P.why));
    Object.assign($('[data-learn]'), { textContent: P.learn.title, href: base + P.learn.href });
    const row = $('[data-row]');
    row.replaceChildren(...[...g.marks].flatMap((m, i) => { const out = [pad(m)]; if (m === 'f' && i < g.marks.length - 1) { const w = el('span'); w.innerHTML = WRENCH; out.push(w); } return out; }));
    row.setAttribute('aria-label', [...g.marks].map((m) => SAID[m]).join(', '));
    $('[data-note]').textContent = 'Only the squares and the link. It gives nothing away.';
    const s = stats(games(), now);
    $('[data-nums]').replaceChildren(...[['played', s.played], ['fixed', s.won], ['day streak', s.streak], ['best streak', s.best]].map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: String(v) }))));
    const most = Math.max(1, ...Object.values(s.spread));
    $('[data-spread]').replaceChildren(...Object.entries(s.spread).map(([k, n]) => {
      const bar = el('i'); bar.style.width = `${(n / most) * 80}%`;
      return el('li', { className: at === 'won' && Number(k) === g.marks.length ? 'now' : '' }, k, el('span', { className: 'barr' }, bar, String(n)));
    }));
    $('[data-today]').hidden = day === now; $('[data-next-row]').hidden = day !== now;
    tick();
  }

  /* ---------- sharing ---------- */
  $('[data-share-it]').addEventListener('click', async () => {
    const text = shareText(day, game(day).marks, root.dataset.share + (day === now ? '' : `?day=${day}`)), note = $('[data-note]');
    // On a phone, the share sheet. On a computer, the clipboard is what people expect.
    if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(text); note.textContent = 'Copied. Paste it wherever your friends are.'; } catch { note.replaceChildren('Your browser blocked the copy, so here it is: ', el('span', { textContent: text, style: 'white-space: pre-line; color: var(--text)' })); }
  });

  /* ---------- the clock ---------- */
  function tick() {
    if (today() !== now) { const was = now; now = today(); if (day === was && !game(was).tries.length) open(now); else paintDay(); if (P && isOver(game(day).marks)) finish(game(day), stage(game(day).marks)); return; }
    const s = Math.floor(untilNext() / 1000), two = (n) => String(n).padStart(2, '0');
    $('[data-next]').textContent = `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
  }
  setInterval(() => { if (!document.hidden) tick(); }, 1000);
  root.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => open(day + Number(b.dataset.go), { push: true })));
  $('[data-today]').addEventListener('click', () => { open(now, { push: true }); scrollTo({ top: 0 }); });
  addEventListener('popstate', () => open(wanted()));
  addEventListener('storage', () => { paintReel(); if (P) paint(); });

  /* ---------- go ---------- */
  open(wanted());
  new ResizeObserver(() => paintReel()).observe($('[data-flat]'));
  mount3d($('[data-s3]'), () => import('../lib/daily/reel3d.js'), {
    onReady(m) { solid = m; m.onPick = (d) => { if (d !== day && d >= 1 && d <= now) open(d, { push: true }); }; m.show(day, looks()); },
  }).then((m) => { solid = m; root.dataset.ready = m ? '3d' : 'flat'; });
}
