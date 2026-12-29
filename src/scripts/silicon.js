// The layout viewer (/silicon/view/). Opens an example, a file, or (once you say so) a chip-layout branch on GitHub.
// Everything in a chip.json came from somebody's design, so its words only ever go on the page as text.
import { createMap } from '../lib/silicon/map.js';
import { KINDS } from '../lib/silicon/cells.js';
import { a, along, declared, driver, isOut, netTitle, pathLegs, pathStops, readChip, round, tally, transistors, verdict } from '../lib/silicon/chip.js';
import { can3d, mount3d } from '../lib/figures3d/mount.js';

const BASE = import.meta.env.BASE_URL.replace(/\/?$/, '/');
const GREEN = '#62D6A2', BLUE = '#9DB8FF', AMBER = '#F2B35A';
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const um = (nm) => (nm / 1000).toLocaleString('en', { maximumFractionDigits: nm < 10000 ? 1 : 0 });
const MARK = {
  true: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#3FBF86" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Passed"><path d="M4 12.5l5.5 5.5L20 6.5"/></svg>',
  false: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#F0697F" stroke-width="2.4" stroke-linecap="round" role="img" aria-label="Failed"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  null: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#8A94A6" stroke-width="2.4" stroke-linecap="round" role="img" aria-label="Not checked"><path d="M6 12h12"/></svg>',
};

export function start(root) {
  const $ = (s) => root.querySelector(s), $$ = (s) => root.querySelectorAll(s);
  let chip = null, map = null, solid = null, mounting = null, playing = 0, focus = null, chosen = new Set();
  const stage = $('[data-s3]'), hiddenLayers = new Set();

  /* ---------- opening a chip ---------- */
  let turn = 0;
  function fail(text) { const b = $('[data-bad]'); b.textContent = text; b.hidden = !text; }
  function use(data) {
    const next = readChip(data); // throws, with words, if it isn't one
    fail('');
    flat(); playing++;
    chip = next; map?.destroy();
    // Fresh canvases, so the old map's listeners go with the old ones.
    for (const s of ['[data-base]', '[data-top]']) $(s).replaceWith($(s).cloneNode());
    map = createMap({ base: $('[data-base]'), top: $('[data-top]'), chip, onPick: pick, onView: scale });
    map.see($('[data-see][aria-pressed="true"]').dataset.see);
    for (const l of hiddenLayers) map.show(l, false);
    window.silicon = { chip, map }; // for the console, and the tests
    const [x0, y0, x1, y1] = chip.die, t = tally(chip), working = chip.cells.length - (t.filler?.count ?? 0);
    $('[data-name]').textContent = chip.name;
    $('[data-facts]').textContent = `${um(x1 - x0)} × ${um(y1 - y0)} µm · ${working.toLocaleString('en')} cells · ${transistors(chip).toLocaleString('en')} transistors · ${round((chip.facts.wire ?? 0) / 1000)} mm of wire`;
    const p = chip.path;
    $('[data-tour="path"]').hidden = !p;
    if (p) $('[data-path-what]').textContent = chip.facts.clock ? `${p.arrive.toFixed(2)} ns from the clock edge to the end. It decides how fast this chip can run` : `${(p.arrive - p.steps[0][2]).toFixed(2)} ns from an input to an output`;
    $('[data-tour="clock"]').hidden = !chip.nets.some((n) => n.use === 'clock');
    $('[data-regs]').replaceChildren(...chip.regs.map((r) => {
      const b = el('button', { type: 'button', className: 'row' }, el('b', { textContent: r.name }), el('span', { textContent: `${r.bits.length} bit${r.bits.length > 1 ? 's' : ''}` }));
      b.onclick = () => showReg(r, b);
      return el('li', {}, b);
    }));
    $('[data-regs-none]').hidden = chip.regs.length > 0;
    $('[data-checks]').replaceChildren(...verdict(chip).map((v) => {
      const li = el('li'); li.innerHTML = MARK[v.ok];
      li.append(el('span', {}, el('b', { textContent: v.ask }), el('span', { className: 'caps', textContent: v.name })), el('p', { textContent: v.say }));
      return li;
    }));
    nothing();
  }
  async function load(get, sorry) {
    const mine = ++turn;
    try { const data = await get(); if (mine === turn) use(data); } catch (e) { if (mine === turn) fail(e instanceof SyntaxError ? "That file isn't JSON. Look for chip.json in the finished run's download." : e.words ?? (e instanceof TypeError ? sorry : e.message)); }
  }
  const example = (id) => {
    $$('[data-example]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.example === id)));
    return load(async () => (await fetch(`${BASE}silicon/${id}.json`)).json(), 'The example did not load. Check your connection and try again.');
  };
  const own = () => $$('[data-example]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
  const file = (f) => { if (f) { own(); load(async () => JSON.parse(await f.text()), 'That file could not be read.'); } };
  $$('[data-example]').forEach((b) => b.addEventListener('click', () => example(b.dataset.example)));
  $('[data-file]').addEventListener('change', (e) => { file(e.target.files[0]); e.target.value = ''; });
  root.addEventListener('dragover', (e) => e.preventDefault());
  root.addEventListener('drop', (e) => { e.preventDefault(); file(e.dataTransfer.files[0]); });

  // A link from GitHub names a repository. The site never calls another one by itself, so ask first.
  const q = new URLSearchParams(location.search), repo = q.get('repo') ?? '', at = /^[0-9a-f]{40}$/.test(q.get('at') ?? '') ? q.get('at') : 'chip-layout';
  if (/^[\w-]{1,39}\/[\w.-]{1,100}$/.test(repo) && !/\/\.{1,2}$/.test(repo)) {
    const go = el('button', { type: 'button', className: 'btn sm go', textContent: 'Get it from GitHub' });
    go.onclick = async () => {
      go.disabled = true;
      own();
      await load(async () => {
        const r = await fetch(`https://raw.githubusercontent.com/${repo}/${at}/chip.json`, { credentials: 'omit', referrerPolicy: 'no-referrer' });
        if (!r.ok) throw Object.assign(new Error(), { words: `There is no finished layout at ${repo}. It appears once "Make my chip" has run there. For a private repository, download chip-layout from the run's page and open its chip.json here.` });
        return r.json();
      }, 'GitHub could not be reached. Check your connection and try again.');
      go.disabled = false;
      if ($('[data-bad]').hidden) $('[data-ask]').hidden = true;
    };
    $('[data-ask]').append(el('span', {}, 'This link opens the chip in ', el('b', { textContent: repo }), '.'), go);
    $('[data-ask]').hidden = false;
  }

  /* ---------- the map's surroundings ---------- */
  function scale({ k }) {
    const nice = [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000].find((n) => n * k > 56) ?? 1e6;
    const s = $('[data-scale]'); s.style.width = `${nice * k}px`; s.firstElementChild.textContent = nice < 1000 ? `${nice} nm` : `${nice / 1000} µm`;
  }
  const see = (mode) => {
    $$('[data-see]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.see === mode)));
    $$('[data-key]').forEach((k) => { k.hidden = k.dataset.key !== mode; });
    map?.see(mode);
  };
  $$('[data-see]').forEach((b) => b.addEventListener('click', () => { flat(); see(b.dataset.see); }));
  $$('[data-zoom]').forEach((b) => b.addEventListener('click', () => map?.zoom(+b.dataset.zoom)));
  $('[data-fit]').addEventListener('click', () => map?.fit());
  $$('[data-layer]').forEach((b) => b.addEventListener('click', () => {
    const on = b.getAttribute('aria-pressed') !== 'true', id = b.dataset.layer;
    b.setAttribute('aria-pressed', String(on));
    // The plugs under a layer have nothing to hold up once it's gone.
    const with_ = { met5: ['via4'], met4: ['via3'], met3: ['via2'], met2: ['via'], met1: ['mcon'], li1: ['licon'] }[id] ?? [];
    for (const l of [id, ...with_]) { hiddenLayers[on ? 'delete' : 'add'](l); map?.show(l, on); solid?.layer(l, on); }
  }));

  /* ---------- 3D ---------- */
  const button = $('[data-solid]');
  button.hidden = !can3d();
  function flat() { stage.classList.remove('live'); button.textContent = 'Stand this spot up in 3D'; }
  button.addEventListener('click', async () => {
    if (stage.classList.contains('live')) { flat(); return; }
    if (!chip) return;
    const { patch } = await import('../lib/silicon/solid.js');
    const spot = focus ?? [map.view.x, map.view.y], [cx0, cy0, cx1, cy1] = chip.core;
    const what = patch(chip, Math.min(cx1 - 4000, Math.max(cx0 + 4000, spot[0])), Math.min(cy1 - 3000, Math.max(cy0 + 3000, spot[1])));
    if (!what) return;
    button.disabled = true;
    mounting ??= mount3d(stage, () => import('../lib/silicon/solid.js'), { now: true, onReady: (m) => m.show(what, chosen) });
    const first = !solid;
    solid = await mounting;
    button.disabled = false;
    if (!solid) { button.hidden = true; return; }
    if (!first) solid.show(what, chosen);
    for (const l of hiddenLayers) solid.layer(l, false);
    see('layers');
    stage.classList.add('live');
    button.textContent = 'Back to the map';
  });

  /* ---------- picking and following ---------- */
  const panel = $('[data-picked]');
  function say(title, ...kids) { panel.replaceChildren(el('h2', { textContent: title }), ...kids.filter(Boolean)); }
  const p = (t) => el('p', { textContent: t });
  function press(b) { root.querySelectorAll('.side .row').forEach((r) => r.setAttribute('aria-pressed', String(r === b))); }
  function begin(b, nets = [], spot = null) { playing++; flat(); press(b); chosen = new Set(nets); focus = spot; }
  const middle = (b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  const around = (boxes) => boxes.reduce((r, b) => [Math.min(r[0], b[0]), Math.min(r[1], b[1]), Math.max(r[2], b[2]), Math.max(r[3], b[3])], [Infinity, Infinity, -Infinity, -Infinity]);
  const clear = () => { const b = el('button', { type: 'button', className: 'linkish', textContent: 'Clear' }); b.onclick = nothing; return b; };

  function nothing() {
    begin(null); map.light(null);
    say('Press anything on the map', p(`Each small block is a cell: a ready-made gate or flip-flop, ${um(2720)} µm tall, about a thirtieth of the width of a hair. Click the map, then scroll or pinch to go in.`));
  }
  function pick({ cell, wire }) {
    if (wire && wire.use !== 'power') showNet(wire); else if (cell) showCell(cell); else nothing();
  }
  const nameOf = (c) => (c.reg ? (c.reg.wide ? `${c.reg.name}[${c.reg.bit}]` : c.reg.name) : c.title);

  function showCell(c, move = false) {
    const nets = c.nets.filter((n) => n.net.use !== 'clock');
    begin(null, nets.map((n) => n.net), middle(c.box));
    map.light({ cells: [{ cell: c }], nets: nets.map(({ net, pin }) => ({ net, color: isOut(pin) ? GREEN : BLUE })) });
    if (move) map.goTo(c.box, { room: 9, closest: 0.05 });
    const list = c.nets.map(({ net, pin }) => {
      const b = el('button', { type: 'button' }, el('span', { textContent: netTitle(net) }), el('span', { className: 'mono', textContent: `${isOut(pin) ? 'out' : 'in'} ${pin}` }));
      b.onclick = () => showNet(net);
      return el('li', {}, b);
    });
    say(nameOf(c), c.reg && p(`This flip-flop holds ${c.reg.wide ? `bit ${c.reg.bit} of ${c.reg.name}` : c.reg.name}.`), p(c.what),
      p(`${um(c.master.w)} × ${um(c.master.h)} µm${c.kind === 'filler' ? '' : `, ${c.master.gates} transistors`}. The library calls it ${c.master.name}.`),
      list.length ? el('ul', {}, ...list) : null, clear());
  }
  function showNet(n) {
    const d = driver(n), others = n.pins.filter((q) => q !== d);
    begin(null, [n], middle(n.box));
    map.light({ cells: n.pins.slice(0, 200).map((q) => ({ cell: q.cell, color: q === d ? GREEN : BLUE })), nets: [{ net: n }] });
    map.goTo(around([n.box, ...n.pins.map((q) => q.cell.box)]), { room: 1.4 });
    const go = (q, t) => { const b = el('button', { type: 'button' }, el('span', { textContent: nameOf(q.cell) }), el('span', { className: 'mono', textContent: t })); b.onclick = () => showCell(q.cell); return el('li', {}, b); };
    const metals = [...new Set(n.boxes.map(([l]) => chip.layers[l]).filter((l) => l.startsWith('met')))].sort().map((l) => l.slice(3));
    say(netTitle(n), p(`${d ? `Driven by ${a(d.cell.title)}` : 'Comes in from outside the chip'}, and read in ${others.length} place${others.length === 1 ? '' : 's'}. ${metals.length ? `It runs on metal ${metals.join(' and ')}.` : 'It never leaves the lowest wiring layer.'}`),
      el('ul', {}, ...(d ? [go(d, 'drives it')] : []), ...others.slice(0, 60).map((q) => go(q, 'reads it'))), clear());
  }
  function showReg(r, b) {
    const nets = r.bits.map((x) => x.net);
    begin(b, nets, middle(r.bits[0].cell.box));
    map.light({ cells: r.bits.map((x) => ({ cell: x.cell, color: '#3FBF86', tag: r.bits.length > 1 ? String(x.bit) : '' })), nets: r.bits.length <= 32 ? nets.map((net) => ({ net, color: '#2C9A66' })) : [] });
    map.goTo(around(r.bits.map((x) => x.cell.box)), { room: 1.5 });
    const d = declared(chip, r.name), many = r.bits.length > 1;
    say(r.name, d && el('pre', { textContent: d.text }), d && el('p', { className: 'quiet', textContent: `${d.file}, line ${d.line}` }),
      p(many ? `${r.bits.length} bits, so ${r.bits.length} flip-flops, each marked with its bit number. Nobody lines them up in order: the tools put each one near the gates it talks to.` : 'One bit, so one flip-flop. The lit wire is its output.'),
      clear());
  }

  $('[data-tour="clock"]').addEventListener('click', (e) => {
    const nets = chip.nets.filter((n) => n.use === 'clock'), bufs = chip.cells.filter((c) => c.kind === 'clock'), flops = chip.cells.filter((c) => c.kind === 'flop');
    begin(e.currentTarget, nets);
    map.light({ nets: nets.map((net) => ({ net, color: KINDS.clock.color })), cells: [...flops.map((cell) => ({ cell, color: '#3FBF86' })), ...bufs.map((cell) => ({ cell, color: KINDS.clock.color }))] });
    map.fit();
    say('The clock', p(`One pin, ${bufs.length} buffer${bufs.length === 1 ? '' : 's'}, ${flops.length.toLocaleString('en')} flip-flops. A single wire that long would arrive late at the far end, so the tools grow a tree: each buffer feeds a few more, and every branch takes about as long as the others.`),
      p('Gold is the clock. Green is every flip-flop it reaches.'), clear());
  });
  $('[data-tour="power"]').addEventListener('click', (e) => {
    const of = (n) => chip.byName.get(n);
    begin(e.currentTarget, []);
    map.light({ nets: [['VGND', BLUE], ['VPWR', '#F0697F']].filter(([n]) => of(n)).map(([n, color]) => ({ net: of(n), color })) });
    map.fit();
    say('Power and ground', p('Red is 1.8 V, blue is ground. Wide straps high up carry the current across the chip. Stacks of vias drop it to a thin rail along each row, and rows share: every second row of cells is flipped, so two rows of the same kind of transistor sit back to back.'),
      p('If a strap is too thin, the voltage sags where the chip works hardest, and gates there slow down.'), clear());
  });

  $('[data-tour="path"]').addEventListener('click', (e) => {
    const stops = pathStops(chip), legs = pathLegs(stops);
    if (!legs.length) return;
    begin(e.currentTarget, stops.filter((s) => s.out && s.net).map((s) => s.net), stops[0].point);
    const mine = playing, first = legs[0].from, end = chip.path.arrive, period = chip.facts.period;
    // Slow enough to follow, the same speed all the way: a long stay in one cell is a slow cell.
    const pace = Math.min(12, Math.max(5, legs.length * 0.45)) / (end - first);
    const cells = [...new Map(stops.map((s) => [s.cell.id, s])).values()];
    const rows = cells.map((s) => { const last = stops.filter((t) => t.cell === s.cell).at(-1); return { cell: s.cell, at: last.at, li: el('li', {}, el('span', {}, el('span', { textContent: nameOf(s.cell) }), el('span', { className: 'mono', textContent: `${last.at.toFixed(2)} ns` }))) }; });
    const list = el('ol', {}, ...rows.map((r) => r.li));
    const again = el('button', { type: 'button', className: 'linkish', textContent: 'Play it again' }); const again_ = e.currentTarget; again.onclick = () => again_.click();
    map.light({ cells: rows.map((r) => ({ cell: r.cell, color: AMBER })), nets: [...chosen].map((net) => ({ net, color: AMBER })) });
    map.goTo(around(rows.map((r) => r.cell.box)), { room: 1.35 });
    say('The slowest path', p(chip.facts.clock ? `The clock ticks at 0. The signal needs ${end.toFixed(2)} ns to get to the end of this path, and it has to be there by ${(end + chip.path.slack).toFixed(2)} ns, a little before the next tick at ${round(period)} ns. ${chip.path.slack >= 0 ? `That leaves ${chip.path.slack.toFixed(2)} ns to spare.` : `It is ${(-chip.path.slack).toFixed(2)} ns late.`} These are the worst conditions: a hot chip, low voltage and slow transistors.` : `This chip has no clock. An input that changes needs ${(end - first).toFixed(2)} ns to show up at the output, on a hot chip with low voltage and slow transistors.`), list, again, clear());
    let at = -1;
    setTimeout(() => {
      if (mine !== playing) return;
      map.run((t) => {
        if (mine !== playing) return null;
        const now = first + t / pace, leg = legs.find((l) => now < l.to);
        const k = rows.findLastIndex((r) => r.at <= now) + 1;
        if (k !== at) { at = k; rows.forEach((r, i) => r.li.classList.toggle('now', i === k)); const li = rows[k]?.li; if (li) list.scrollTop = li.offsetTop - list.offsetTop - 60; }
        return leg ? along(leg.points, (now - leg.from) / (leg.to - leg.from || 1)) : null;
      }, () => rows.forEach((r) => r.li.classList.remove('now')));
    }, 750);
  });

  example('breathe');
}
