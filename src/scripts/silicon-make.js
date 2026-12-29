// The guide page (/silicon/): plays the six steps, and packs somebody's Verilog into the folder the recipe wants.
import { readChip } from '../lib/silicon/chip.js';
import { links, project, zip } from '../lib/silicon/project.js';
import { createStages } from '../lib/silicon/stages.js';
import { takeDesign } from '../fpga/handoff.js';

const BASE = import.meta.env.BASE_URL.replace(/\/?$/, '/'), KEY = 'chiplore:github';
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

export function start(root) {
  const $ = (s) => root.querySelector(s), $$ = (s) => [...root.querySelectorAll(s)];
  const { files: starter, yaml, workflow } = JSON.parse(root.dataset.start);

  /* ---------- the six steps ---------- */
  const fig = $('[data-fig]'), canvas = $('[data-stage-canvas]'), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const LONG = [1500, 1700, 2400, 2000, 3400, 1500];
  let stages = null, at = 5, raf = 0, wait = 0, began = 0, onward = false;
  const mark = () => { $$('[data-stage]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.stage === at))); $$('[data-cap]').forEach((c) => { c.hidden = +c.dataset.cap !== at; }); };
  function tick(now) {
    began ||= now;
    const t = (now - began) / LONG[at];
    stages.draw(at, Math.min(1, t));
    // Rest on each picture long enough to read what it says.
    if (t < 1) raf = requestAnimationFrame(tick);
    else { raf = 0; if (onward && at < 5) wait = setTimeout(() => go(at + 1, true), 3200); }
  }
  function go(step, on = false) {
    cancelAnimationFrame(raf); clearTimeout(wait); at = step; onward = on; began = 0; mark();
    if (!stages) return;
    if (still) stages.draw(at, 1); else raf = requestAnimationFrame(tick);
  }
  $$('[data-stage]').forEach((b) => b.addEventListener('click', () => go(+b.dataset.stage)));
  $('[data-play]').hidden = still;
  $('[data-play]').addEventListener('click', () => go(0, true));
  const near = new IntersectionObserver(async ([e]) => {
    if (!e.isIntersecting) return;
    near.disconnect();
    try {
      const chip = readChip(await (await fetch(`${BASE}silicon/breathe.json`)).json());
      stages = createStages(canvas, chip);
      const c = stages.counts;
      $('[data-counts]').textContent = `${c.made} cells from your Verilog, ${c.clock + c.repair} more added on the way, and ${c.wires} wires`;
      new ResizeObserver(() => { stages.resize(); if (!raf) stages.draw(at, 1); }).observe(canvas);
      stages.draw(at, 1);
      fig.dataset.ready = '';
    } catch { canvas.hidden = true; } // the words still tell it
  }, { rootMargin: '400px' });
  near.observe(fig);

  /* ---------- 1: the design ---------- */
  const given = takeDesign();
  let made = null;
  function use({ files, top, title, note }) {
    const p = project(files, { top, starterYaml: yaml });
    $('[data-bad]').hidden = !p.problem; $('[data-bad]').textContent = p.problem ?? '';
    if (p.problem) return;
    made = p;
    $$('[data-in]').forEach((x) => { x.hidden = (x.dataset.in === 'starter') !== (files === starter); });
    $('[data-which]').replaceChildren(el('b', { textContent: title }), `. ${note ?? ''} The chip is the module `, el('span', { className: 'mono', textContent: p.top }), p.clock ? ', clocked by ' : ', and it has no clock.', ...(p.clock ? [el('span', { className: 'mono', textContent: p.clock }), '.'] : []), p.tests ? '' : ' It has no testbench yet, so nothing will check that the finished gates still do the right thing.');
    $('[data-tree]').replaceChildren(...Object.entries(p.files).map(([n, c]) => el('li', {}, el('span', { textContent: n }), el('span', { textContent: `${c.trimEnd().split('\n').length} lines` }))));
  }
  const first = () => use({ files: starter, top: 'breathe', title: 'A breathing LED', note: 'A good first run: small, tested, and it works.' });
  const yours = () => use({ files: given.files, top: given.top, title: given.title, note: 'Brought over from the page you came from.' });
  if (given?.files) { const b = $('[data-use="yours"]'); b.hidden = false; b.textContent = `Use ${given.title}`; b.addEventListener('click', yours); }
  $('[data-use="starter"]').addEventListener('click', first);
  $('[data-files]').addEventListener('change', async (e) => {
    const list = [...e.target.files], files = {};
    for (const f of list) files[f.name] = await f.text();
    e.target.value = '';
    if (list.length) use({ files, title: list.length === 1 ? list[0].name : `${list.length} files` });
  });
  $('[data-zip]').addEventListener('click', () => {
    const url = URL.createObjectURL(zip(Object.fromEntries(Object.entries(made.files).map(([n, c]) => [`${made.top}/${n}`, c]))));
    el('a', { href: url, download: `${made.top}.zip` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  });
  first();
  if (given?.files && location.hash === '#yours') { yours(); $('#do').scrollIntoView(); }

  /* ---------- 2 to 5: the links ---------- */
  const owner = $('[data-owner]'), repo = $('[data-repo]');
  try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}'); owner.value = s.owner ?? ''; repo.value = s.repo || 'my-chip'; } catch { /* private mode */ }
  const words = Object.fromEntries($$('[data-link]').map((x) => [x.dataset.link, x.textContent]));
  function relink() {
    const l = links(owner.value.trim(), repo.value.trim());
    for (const x of $$('[data-link]')) { const to = l[x.dataset.link]; if (to) x.href = to; else x.removeAttribute('href'); x.textContent = to ? words[x.dataset.link] : `${words[x.dataset.link]} (type your username in step 2 first)`; }
    try { localStorage.setItem(KEY, JSON.stringify({ owner: owner.value.trim(), repo: repo.value.trim() })); } catch { /* fine */ }
  }
  for (const i of [owner, repo]) i.addEventListener('input', relink);
  relink();
  $('[data-copy]').addEventListener('click', async (e) => { try { await navigator.clipboard.writeText(workflow); e.target.textContent = 'Copied'; } catch { e.target.textContent = 'Select the text and copy it by hand'; } });
}
