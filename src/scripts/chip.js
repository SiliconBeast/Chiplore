// The "Your chip" page: reads what's been passed in this browser (or in a shared link), keeps the drawing, the list and
// the words in step, and makes the poster. docs/your-chip.md
import { mount3d } from '../lib/figures3d/mount.js';
import { paintDie } from '../lib/chip/paint.js';
import { cleanName, decode, encode } from '../lib/chip/share.js';
import { count, nextBlock, tally } from '../lib/chip/tally.js';
import { chipName, markSeen, placedIds, seenIds, setChipName } from './chip-store.js';

const FIRST = 'combinational/two-way-switch';
const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

export function start(root, sheet) {
  const $ = (s) => root.querySelector(s), base = root.dataset.base;
  const plan = JSON.parse($('[data-plan]').textContent), ids = plan.flatMap((r) => r.blocks.map((b) => b.id)), all = new Set(ids);
  const shared = decode(location.hash, ids);
  let name = shared ? shared.name : chipName(), full = false, picked = null, solid = null;
  const earned = () => shared?.placed ?? new Set([...placedIds()].filter((id) => all.has(id)));
  let mine = earned();
  const shown = () => (full ? all : mine);
  const link = (block) => el('a', { href: base + block.href, textContent: block.title });

  /* ---------- words ---------- */
  function say() {
    const p = $('[data-say]'), r = plan.find((o) => o.id === picked), on = shown(), sums = tally(plan, on);
    if (r) {
      const n = count(r, on), next = nextBlock(r, mine), head = el('strong', { textContent: r.title });
      if (full || shared) p.replaceChildren(head, `. ${full ? r.blocks.length : `${n} of ${r.blocks.length}`} blocks: ${r.blocks.filter((b) => on.has(b.id)).map((b) => b.title).join(', ') || 'none placed yet'}.`);
      else if (next) p.replaceChildren(head, `. ${n ? `${n} of ${r.blocks.length} placed` : 'Empty so far'}. Next to build: `, link(next), '.');
      else p.replaceChildren(head, `. All ${n} placed, and wired to the pins.`);
    } else if (full) p.replaceChildren('This is the whole thing: every region built and wired. ', shared ? '' : 'Yours is one click away again.');
    else if (shared) p.replaceChildren('This chip came from a link. Every block is a design they passed on Chiplore.');
    else if (!on.size) {
      const first = plan.flatMap((o) => o.blocks).find((b) => b.id === FIRST);
      p.replaceChildren('Bare silicon, with the floorplan marked out. ', el('a', { href: base + first.href, textContent: 'Build a two-way switch' }), ' and it becomes your first block. It’s four gates.');
    } else if (sums.blocks === sums.of) p.replaceChildren('Every region is built and wired. That’s a full chip, and all of it is yours.');
    else {
      // The region closest to finished is the most satisfying one to point at.
      const near = plan.filter((o) => count(o, on) < o.blocks.length).sort((a, b) => count(b, on) / b.blocks.length - count(a, on) / a.blocks.length)[0], left = near.blocks.length - count(near, on);
      p.replaceChildren(el('strong', { textContent: near.title }), ` is ${left} block${left === 1 ? '' : 's'} from being wired up. Next: `, link(nextBlock(near, on)), '.');
    }
  }
  function flat() { const cv = $('[data-flat]'); if (cv.offsetParent !== null || !cv.width) paintDie(cv, { plan, placed: shown(), name, picked, px: 1200 }); }
  function show(fresh) {
    const on = shown(), sums = tally(plan, on);
    $('[data-blocks]').textContent = String(sums.blocks);
    $('[data-of]').textContent = `of ${sums.of} blocks`;
    $('[data-gates]').textContent = sums.gates ? `about ${sums.gates.toLocaleString('en')} gates` : 'no gates yet';
    for (const r of plan) {
      const b = root.querySelector(`[data-region="${r.id}"]`), n = count(r, on);
      b.querySelector('[data-n]').textContent = `${n}/${r.blocks.length}`;
      b.classList.toggle('some', n > 0 && n < r.blocks.length); b.classList.toggle('all', n === r.blocks.length);
      b.setAttribute('aria-pressed', String(picked === r.id));
    }
    say(); flat();
    solid?.set(on, fresh);
  }
  function pick(id) {
    picked = picked === id ? null : id;
    root.querySelectorAll('[data-region]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.region === picked)));
    say(); flat(); solid?.pick(picked);
  }

  /* ---------- controls ---------- */
  root.querySelectorAll('[data-region]').forEach((b) => b.addEventListener('click', () => pick(b.dataset.region)));
  $('[data-full]').addEventListener('click', (e) => {
    full = !full;
    e.currentTarget.setAttribute('aria-pressed', String(full));
    e.currentTarget.textContent = full ? (shared ? 'Back to this chip' : 'Back to yours') : 'Show it finished';
    show(full ? new Set(ids.filter((id) => !mine.has(id))) : undefined);
  });
  const field = $('[data-name]'), note = $('[data-note]');
  field.value = name;
  field.addEventListener('input', () => { name = cleanName(field.value); setChipName(name); flat(); solid?.sign(name); });
  $('[data-link]').addEventListener('click', async () => {
    const url = `${location.origin}${location.pathname}${encode({ name, placed: mine })}`;
    try { await navigator.clipboard.writeText(url); note.textContent = 'Copied. Whoever opens it sees your chip in 3D.'; } catch { note.replaceChildren('Your browser blocked the copy. ', el('a', { href: url, textContent: 'Here’s the link' }), '.'); }
  });
  // A shared link opened in a tab that already has this page only changes the part after the #.
  addEventListener('hashchange', () => { if (location.hash.includes('chip=') || shared) location.reload(); });
  root.querySelector('[data-own]').addEventListener('click', (e) => { e.preventDefault(); history.pushState(null, '', location.pathname + location.search); location.reload(); });

  /* ---------- the poster ---------- */
  let file = null, src = '';
  $('[data-mine]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const b = $('[data-poster]'); b.disabled = true;
    try {
      const { poster } = await import('../lib/chip/poster.js');
      if (full) $('[data-full]').click(); // the poster is of what you built
      solid?.settle();
      let chip = solid?.shoot(1500, 1320);
      if (!chip) { chip = document.createElement('canvas'); paintDie(chip, { plan, placed: mine, name, px: 1400 }); }
      const cv = await poster({ chip, name: name.trim(), sums: tally(plan, mine), address: root.dataset.address });
      const blob = await new Promise((ok) => cv.toBlob(ok, 'image/png'));
      URL.revokeObjectURL(src); src = URL.createObjectURL(blob);
      file = new File([blob], 'my-chip.png', { type: 'image/png' });
      const img = sheet.querySelector('[data-shot]'); img.src = src; img.alt = `A poster of ${name.trim() ? `${name.trim()}’s` : 'your'} chip, ${tally(plan, mine).blocks} blocks placed`;
      sheet.querySelector('[data-save]').href = src;
      sheet.querySelector('[data-share]').hidden = !navigator.canShare?.({ files: [file] });
      sheet.showModal();
    } finally { b.disabled = false; }
  });
  sheet.querySelector('[data-share]').addEventListener('click', () => { navigator.share({ files: [file], title: 'My chip' }).catch(() => { /* they changed their mind */ }); });
  sheet.querySelector('[data-close]').addEventListener('click', () => sheet.close());
  sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });

  /* ---------- go ---------- */
  if (shared) {
    $('[data-title]').textContent = shared.name ? `${shared.name}’s chip` : 'Somebody’s chip';
    $('[data-lead]').textContent = 'Each block is a circuit they wrote in Verilog, checked against a set of tests before it went on.';
    $('[data-mine]').hidden = true; $('[data-theirs]').hidden = false;
  }
  show();
  document.fonts.ready.then(flat);
  const seen = seenIds(), fresh = shared ? new Set() : new Set([...mine].filter((id) => !seen.has(id)));
  if (!shared) markSeen(mine);
  mount3d($('[data-s3]'), () => import('../lib/chip/chip3d.js').then(({ build }) => ({ build: (stage) => build(stage, plan) })), {
    onReady(model) { solid = model; model.onPick = (id) => { if (id !== picked) pick(id ?? picked); }; model.sign(name); model.set(shown(), full ? undefined : fresh); if (picked) model.pick(picked); },
  }).then((m) => { solid = m; root.dataset.ready = m ? '3d' : 'flat'; flat(); });
  // Passing something in another tab adds it here.
  addEventListener('storage', () => { if (shared) return; const now = earned(), more = new Set([...now].filter((id) => !mine.has(id))); if (more.size || now.size !== mine.size) { mine = now; markSeen(mine); if (!full) show(more); } });
}
