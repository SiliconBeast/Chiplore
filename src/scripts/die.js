// Draws a placement (src/fpga/floorplan.js) on a map of the chip, and says what is in the tile you point at.
//   const die = mountDie(root); die.show(plan); die.select(17, 1);
import { DIES, summary } from '../fpga/floorplan.js';
import { el, still, tween, MS, lerp, clamp } from '../lib/explorables/kit.js';

const T = 20; // one tile, in drawing units
const box = (x, y, w, h) => `M${x} ${y}h${w}v${h}h${-w}z`;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const count = (n, one) => `${n.toLocaleString('en')} ${one}${n === 1 ? '' : 's'}`;

export function mountDie(root) {
  const $ = (s) => root.querySelector(s), svg = $('[data-map]');
  let plan, die, whole, view, at = null, slow = false, close = false, stop = () => {}, stopPath = () => {};

  // Row 0 is at the bottom of an iCE40 and at the top of the Gowin.
  const Y = (y) => (die.up ? die.h - 1 - y : y) * T;
  const X = (x) => x * T;
  const mid = ([x, y]) => [X(x) + T / 2, Y(y) + T / 2];
  /** A memory block of an iCE40 is two tiles tall, and nextpnr names it after the lower one. */
  const tall = (b) => (die.id === 'ice40' && b.kind === 'ram' ? 2 : 1);
  /** Cell z of 8 inside a tile: a thin bar, 0 at the bottom. */
  const bar = (x, y, z) => box(X(x) + 2.5, Y(y) + T - 3.7 - z * 2.1, T - 5, 1.5);

  function show(next) {
    plan = next; die = DIES[plan.die];
    root.dataset.chip = die.id;
    whole = [-2, -2, die.w * T + 4, die.h * T + 4];
    svg.replaceChildren();
    const all = { tile: '', slot: '', strip: '' };
    for (let x = 0; x < die.w; x++) for (let y = 0; y < die.h; y++) {
      const kind = die.kind(x, y);
      if (kind === 'logic') { all.tile += box(X(x) + 1, Y(y) + 1, T - 2, T - 2); }
      else if (kind !== 'none') all.strip += box(X(x) + 4, Y(y) + 4, T - 8, T - 8);
    }
    el('path', { d: all.strip, class: 'strip', 'stroke-opacity': 0.55 }, svg);
    el('path', { d: all.tile, class: 'tile' }, svg);
    // Empty slots only in tiles that have something in them: 5,280 grey lines would hide the design.
    const tiles = new Set(plan.cells.map((c) => `${c.x},${c.y}`)), taken = new Set(plan.cells.map((c) => `${c.x},${c.y},${c.z}`));
    let slots = '';
    for (const t of tiles) for (let z = 0; z < 8; z++) if (!taken.has(`${t},${z}`)) slots += bar(...t.split(',').map(Number), z);
    el('path', { d: slots, class: 'slot' }, svg);
    if (plan.nets.length) el('path', { d: plan.nets.flatMap((n) => n.segs).map((s) => `M${mid(s.slice(0, 2)).join(' ')}L${mid(s.slice(2)).join(' ')}`).join(''), class: 'net' }, svg);
    for (const own of [false, true]) el('path', { d: plan.cells.filter((c) => c.own === own).map((c) => bar(c.x, c.y, c.z)).join(''), class: `cell${own ? '' : ' theirs'}` }, svg);
    el('path', { d: plan.blocks.map((b) => box(X(b.x) + 3, Y(b.y + tall(b) - 1) + 3, T - 6, T * tall(b) - 6)).join(''), class: 'block' }, svg);
    el('path', { d: plan.pins.map((p) => box(X(p.x) + 6, Y(p.y) + 6, T - 12, T - 12)).join(''), class: 'pin' }, svg);
    el('g', { 'data-path': '' }, svg);
    el('path', { d: '', class: 'cursor' }, svg);
    el('rect', { x: 0, y: 0, width: die.w * T, height: die.h * T, class: 'hit' }, svg);

    const s = summary(plan);
    svg.setAttribute('aria-label', `The ${die.name} from above, ${die.w} tiles by ${die.h}. ${count(s.used, 'logic cell')} in use, in ${count(s.tiles, 'tile')}${s.rams ? `, and ${count(s.rams, 'memory block')}` : ''}. Arrow keys move from tile to tile.`);
    const keys = [['var(--accent)', plan.cells.some((c) => !c.own && c.name) ? 'your logic' : 'logic']];
    if (plan.cells.some((c) => !c.own && c.name)) keys.push(['var(--text3)', 'the board wrapper']);
    if (plan.blocks.length) keys.push(['var(--blue)', 'block memory']);
    if (plan.pins.length) keys.push(['var(--text)', 'pins in use']);
    $('[data-key]').innerHTML = keys.map(([c, t]) => `<span style="--c: ${c}">${t}</span>`).join('');
    $('[data-slow]').hidden = !plan.path?.steps.length;
    // Start on the busiest tile.
    const busy = new Map();
    for (const c of plan.cells) busy.set(`${c.x},${c.y}`, (busy.get(`${c.x},${c.y}`) ?? 0) + 1);
    const [first] = [...busy].sort((a, b) => b[1] - a[1])[0] ?? ['1,1'];
    slow = false;
    zoom(false, true);
    drawPath();
    select(...first.split(',').map(Number));
  }

  function setView(v) { view = v; svg.setAttribute('viewBox', v.map((n) => n.toFixed(1)).join(' ')); }
  /** Close in on everything in use, or back out to the whole chip. The picture keeps its shape. */
  function zoom(on, now = false) {
    close = on;
    let to = whole;
    const spots = [...plan.cells, ...plan.blocks, ...plan.pins.filter((p) => plan.cells.some((c) => Math.abs(c.x - p.x) + Math.abs(c.y - p.y) < 6))];
    if (on && spots.length) {
      const xs = spots.map((c) => X(c.x)), ys = spots.map((c) => Y(c.y)), ratio = whole[2] / whole[3];
      let w = Math.max(...xs) - Math.min(...xs) + T * 3, h = Math.max(...ys) - Math.min(...ys) + T * 3;
      if (w / h < ratio) w = h * ratio; else h = w / ratio;
      w = Math.min(w, whole[2]); h = Math.min(h, whole[3]);
      const cx = (Math.max(...xs) + Math.min(...xs) + T) / 2, cy = (Math.max(...ys) + Math.min(...ys) + T) / 2;
      to = [clamp(cx - w / 2, whole[0], whole[0] + whole[2] - w), clamp(cy - h / 2, whole[1], whole[1] + whole[3] - h), w, h];
    }
    const b = $('[data-zoom]');
    b.hidden = !spots.length;
    b.setAttribute('aria-pressed', String(on));
    b.textContent = on ? 'Whole chip' : 'Zoom in on it';
    stop();
    if (now || still()) { setView(to); return; }
    const from = view;
    stop = tween(MS.slow, (k) => setView(from.map((a, i) => lerp(a, to[i], k))));
  }

  function drawPath() {
    const g = svg.querySelector('[data-path]'), b = $('[data-slow]');
    stopPath();
    g.replaceChildren();
    b.setAttribute('aria-pressed', String(slow));
    if (!slow) return;
    const spots = [];
    for (const s of plan.path.steps) if (!spots.length || spots.at(-1)[0] !== s.x || spots.at(-1)[1] !== s.y) spots.push([s.x, s.y]);
    const line = el('path', { d: spots.map((p, i) => `${i ? 'L' : 'M'}${mid(p).join(' ')}`).join(''), class: 'slow' }, g);
    for (const p of [spots[0], spots.at(-1)]) { const [cx, cy] = mid(p); el('circle', { cx, cy, r: 3.4, class: 'slowdot' }, g); }
    const { ns, logic, routing, mhz, half } = plan.path, long = line.getTotalLength();
    note(`<b>${ns.toFixed(1)} ns from one flip-flop to the next.</b> ${logic.toFixed(1)} ns of that is logic and ${routing.toFixed(1)} ns is wire. ${half ? 'It starts on one edge of the clock and ends on the other, so it only gets half a tick. That means' : 'No path is slower, so'} the clock can't go past ${mhz.toFixed(mhz < 100 ? 1 : 0)} MHz.`);
    if (long && !still()) {
      line.setAttribute('stroke-dasharray', String(long));
      stopPath = tween(MS.signal, (k) => line.setAttribute('stroke-dashoffset', String(long * (1 - k))));
    }
  }

  let said = '';
  const note = (html) => { if (html !== said) $('[data-note]').innerHTML = said = html; };
  const WHAT = {
    ram: 'A block of memory, BITS bits. A design with a list or a table in it can use one of these and leave the logic cells free.',
    dsp: 'A multiplier, ready made. Building one out of lookup tables takes hundreds of cells.',
    io: 'The edge of the chip. These drive and read the metal legs.',
    other: 'Special parts: oscillators, bus controllers and big memories.',
  };
  function select(x, y) {
    at = [clamp(x, 0, die.w - 1), clamp(y, 0, die.h - 1)];
    [x, y] = at;
    svg.querySelector('.cursor').setAttribute('d', box(X(x), Y(y), T, T));
    const kind = die.kind(x, y), cells = plan.cells.filter((c) => c.x === x && c.y === y), list = $('[data-cells]');
    const title = { logic: 'logic tile', ram: 'memory', dsp: 'multiplier', io: 'pins', other: 'special', none: 'corner' }[kind];
    $('[data-at]').textContent = `Column ${x}, row ${y} · ${title}${kind === 'logic' ? ` · ${cells.length} of 8 cells used` : ''}`;
    list.innerHTML = kind !== 'logic' ? '' : [7, 6, 5, 4, 3, 2, 1, 0].map((z) => {
      const c = cells.find((k) => k.z === z), on = (v) => (v ? ' class="on"' : '');
      const what = !c ? 'free' : c.name ? (c.made ? `part of ${c.name}` : c.name) : c.carry ? 'starts a carry chain' : 'passes a wire through';
      return `<li class="${c ? '' : 'free'}"><span${on(c?.lut)}>LUT</span><span${on(c?.carry)}>+</span><span${on(c?.ff)}>FF</span><b title="${esc(what)}">${esc(what)}</b></li>`;
    }).join('');
    if (slow) return;
    const block = plan.blocks.find((b) => b.x === x && y >= b.y && y < b.y + tall(b)), pins = plan.pins.filter((p) => p.x === x && p.y === y);
    if (kind === 'logic') {
      const s = summary(plan);
      note(cells.length ? `The whole design takes ${count(s.used, 'cell')} of ${s.total.toLocaleString('en')}: ${s.percent < 1 ? 'less than 1' : Math.round(s.percent)}% of the chip${s.rams ? `, and ${count(s.rams, 'memory block')}` : ''}.` : `Nothing here. Eight lookup tables and ${die.id === 'gowin' ? 'six' : 'eight'} flip-flops, waiting for a design.`);
    } else if (block) note(`This one is in use. It holds <b>${esc(block.name ?? 'a memory')}</b>.`);
    else if (pins.length) note(`In use for <b>${pins.map((p) => esc(p.name)).join('</b> and <b>')}</b>.`);
    else note((WHAT[kind === 'other' && die.id === 'gowin' ? 'dsp' : kind] ?? '').replace('BITS', die.id === 'gowin' ? '18,432' : '4,096'));
  }

  const tileAt = (e) => {
    const r = svg.getBoundingClientRect(), x = view[0] + ((e.clientX - r.left) / r.width) * view[2], y = view[1] + ((e.clientY - r.top) / r.height) * view[3], row = Math.floor(y / T);
    return [Math.floor(x / T), die.up ? die.h - 1 - row : row];
  };
  const go = (x, y) => { if (at && (at[0] !== x || at[1] !== y)) select(x, y); };
  svg.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') go(...tileAt(e)); });
  svg.addEventListener('click', (e) => go(...tileAt(e)));
  svg.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, die.up ? 1 : -1], ArrowDown: [0, die.up ? -1 : 1] }[e.key];
    if (!d) return;
    e.preventDefault();
    go(at[0] + d[0], at[1] + d[1]);
    // Keep the cursor in the picture when it's zoomed in, and read the tile out.
    const [x, y] = [X(at[0]), Y(at[1])], [vx, vy, w, h] = view, to = [clamp(vx, x + T - w, x), clamp(vy, y + T - h, y)];
    if (to[0] !== vx || to[1] !== vy) { stop(); setView([...to, w, h]); }
    const names = [...$('[data-cells]').querySelectorAll('li:not(.free) b')].map((b) => b.textContent);
    $('[data-read]').textContent = `${$('[data-at]').textContent}${names.length ? `: ${names.join(', ')}` : ''}`;
  });
  $('[data-zoom]').addEventListener('click', () => zoom(!close));
  $('[data-slow]').addEventListener('click', () => { slow = !slow; drawPath(); if (!slow) select(...at); });
  return { show, select, zoom };
}
