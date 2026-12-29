// The Lab page: hands, keyboard, code and sharing around the circuit in src/lib/bench/. It never draws; it changes the
// board and tells the view what changed. docs/open-bench.md
import { Circuit, W, H, empty } from '../lib/bench/circuit.js';
import { NEW, SHELF } from '../lib/bench/boards.js';
import { HUE, HZ, PARTS, TRAY, chipProblem } from '../lib/bench/parts.js';
import { clean, pack, unpack } from '../lib/bench/share.js';
import { can3d } from '../lib/figures3d/mount.js';
import { sendToBoard, sendToLayout } from '../fpga/handoff.js';
import { onYosysProgress, preloadYosys } from '../sim/yosys.js';
import { explain } from '../lib/judge/explain.js';
import { mountEditor } from './editor.js';
import { verilogCheck } from './live-check.js';

const SAVED = 'chiplore:bench', BEFORE = 'chiplore:bench:before';
const copy = (x) => JSON.parse(JSON.stringify(x));
const el = (tag, o = {}, ...kids) => { const e = Object.assign(document.createElement(tag), o); e.append(...kids); return e; };
const attr = (e, o) => { for (const k in o) e.setAttribute(k, o[k]); return e; };

export async function start(root) {
  const $ = (s) => root.querySelector(s), board = $('[data-board]'), stage = $('[data-stage]');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, small = matchMedia('(max-width: 860px)');
  /** Verilog we have in compiled form: code -> { top, ports, netlist }. */
  const built = new Map(Object.entries(JSON.parse($('[data-built]').textContent)));
  const circuit = new Circuit((code) => built.get(code)?.netlist);
  let view, sel = null, chip = null, from = null, hover = null, note = '', undo = [], paused = false, mine = false, ready = false;
  let grab = null, tray = null, keys = null;
  const part = (id) => circuit.part(id);
  const say = (s) => { note = s; };
  const tell = (s) => { $('[data-tell]').textContent = s; };

  /* ---------- keeping it ---------- */
  function saved(key) { try { const s = JSON.parse(localStorage.getItem(key) || 'null'), b = clean(s?.board); if (!b?.p.length) return null; for (const p of b.p) if (p.t === 'verilog' && !built.has(p.code) && s.nets?.[p.code]) built.set(p.code, { top: p.top, ports: p.ports, netlist: s.nets[p.code] }); return b; } catch { return null; } }
  function save() {
    const nets = {};
    for (const p of circuit.board.p) if (p.t === 'verilog' && built.has(p.code)) nets[p.code] = built.get(p.code).netlist;
    try {
      if (!mine) { const old = localStorage.getItem(SAVED); if (old) localStorage.setItem(BEFORE, old); mine = true; }
      localStorage.setItem(SAVED, JSON.stringify({ board: circuit.board, nets }));
    } catch { /* private mode, or full: the board still works, it just won't be here tomorrow */ }
    shelf();
  }
  let saving = 0;
  /** Call before changing the board: remembers how it was, and saves how it ends up. */
  function keep() {
    undo.push(JSON.stringify([circuit.board, mine])); if (undo.length > 60) undo.shift();
    $('[data-undo]').disabled = false; later();
  }
  const later = () => { clearTimeout(saving); saving = setTimeout(save, 400); };
  addEventListener('pagehide', () => { if (saving) { clearTimeout(saving); save(); } });

  /* ---------- drawing ---------- */
  const margins = () => {
    if (small.matches) return { top: 2, bottom: 2 };
    const y = board.getBoundingClientRect().top;
    return { top: Math.max(...['.ob-head', '.ob-menu'].map((k) => $(k).getBoundingClientRect().bottom)) - y + 6, bottom: 50 };
  };
  function refresh(quick, fresh) { circuit.settle(); view.parts(fresh); view.wires(quick); circuit.settle(); ring(); view.touch(); }
  function ring() {
    const fits = (q) => q.side !== from.side && q.bits === from.bits;
    view.ring(keys ? [keys.list[keys.i]] : from ? circuit.pins().filter((q) => fits(q) || (q.key === from.key && q.side === from.side)) : hover ? [hover] : []);
  }
  async function mountView(flat) {
    const old = $('[data-canvas]'), canvas = old.cloneNode(); old.replaceWith(canvas); // a canvas that lost its GPU can't be drawn on again
    view?.dispose();
    const opts = { canvas, circuit, calm, onLost: () => mountView(true) };
    if (!flat && can3d()) {
      try { view = (await import('../lib/bench/view3d.js')).createView(opts); } catch (e) { console.warn('The 3D bench did not start, so this is the flat one.', e); return mountView(true); }
    } else view = (await import('../lib/bench/flat.js')).createView(opts);
    root.dataset.view = view.solid ? '3d' : 'flat';
    view.resize(margins());
    const shots = view.photos();
    for (const t of TRAY) {
      let b = $(`[data-part="${t}"]`);
      if (!b) { b = attr(el('button', { type: 'button' }, el('img', { alt: '', width: 85, height: 68, draggable: false }), PARTS[t].n), { 'data-part': t }); $('[data-tray]').append(b); }
      b.firstChild.src = shots[t];
    }
    if (ready) refresh(true);
  }

  /* ---------- sound ---------- */
  let audio = null, loud = false;
  const pitch = (n) => 196 * 2 ** ([0, 2, 4, 7, 9][n % 5] / 12 + Math.floor(n / 5)); // five notes to the octave, so nothing you wire up sounds wrong
  function sing(s) {
    if (!audio) return;
    if (!s.gain) { if (!loud) return; s.osc = audio.createOscillator(); s.osc.type = 'triangle'; s.gain = audio.createGain(); s.gain.gain.value = 0; s.osc.connect(s.gain).connect(audio.destination); s.osc.start(); }
    s.osc.frequency.setTargetAtTime(pitch(s.i.note || 0), audio.currentTime, 0.008);
    s.gain.gain.setTargetAtTime(loud && s.i.on && !(paused || document.hidden) ? 0.16 : 0, audio.currentTime, 0.02);
  }
  const hush = (s) => { if (s?.osc) { s.osc.stop(); s.osc.disconnect(); s.osc = s.gain = null; } };

  /* ---------- time ---------- */
  let last = 0, words = '';
  function frame(ms) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, Math.max(0, (ms - last) / 1000)); last = ms;
    circuit.tick(paused ? 0 : dt);
    for (const p of circuit.board.p) {
      if (p.t === 'speaker') sing(circuit.run(p));
      if (p.t === 'button') { const m = circuit.run(p).mem; if (m.down && (m.held += dt) >= 0.55 && m.up) m.down = false; }
    }
    const fault = circuit.board.p.map((p) => p.t === 'verilog' && circuit.run(p).fault).find(Boolean);
    const s = circuit.looping ? 'Something here feeds straight back into itself, so it never settles. A flip-flop in the loop will fix it.' : fault || note;
    if (s !== words) $('[data-say]').textContent = words = s;
    view.frame(ms, dt, grab?.moved ? grab.p.id : null);
  }

  /* ---------- changing the board ---------- */
  function load(b, { own = false, text = '' } = {}) {
    circuit.load(copy(b)).forEach(hush);
    for (const p of circuit.board.p) if (p.t === 'verilog' && built.has(p.code)) { const { top, ports } = built.get(p.code); p.top = top; p.ports = ports; }
    sel = from = keys = hover = null; view.hold(); mine = own; say(text);
    chip = circuit.board.p.find((p) => p.t === 'verilog')?.id ?? null;
    after();
    if (chip) edit(true);
    view.resize(margins()); view.fit(!ready);
  }
  /** Everything outside the board that depends on it. */
  function after() { refresh(true); $('[data-title]').textContent = circuit.board.title || 'Untitled'; shelf(); strip(); edit(); wake(); }
  function shelf() {
    root.querySelectorAll('[data-ex]').forEach((b) => { b.hidden = !mine && b.dataset.ex === circuit.board.ex; });
    $('[data-last]').hidden = !stored(mine ? BEFORE : SAVED);
  }
  const stored = (k) => { try { return !!localStorage.getItem(k); } catch { return false; } };
  function goBack() {
    const s = undo.pop(); if (!s) return;
    const [b, own] = JSON.parse(s), old = circuit.board;
    circuit.load(b, false).forEach(hush);
    if (!part(sel) && !circuit.board.w.includes(sel)) sel = null;
    if (!part(chip)) chip = circuit.board.p.find((p) => p.t === 'verilog')?.id ?? null;
    keys = from = null; view.hold(); $('[data-undo]').disabled = !undo.length; mine = own || (mine && b.ex === old.ex && b.title === old.title);
    say(SHELF[b.ex]?.say ?? ''); after(); if (mine) later(); tell('Undone.');
  }
  function pick(x) {
    sel = x; view.pick(x);
    if (part(x)?.t === 'verilog' && chip !== x) { chip = x; edit(); }
    strip();
  }
  function remove() {
    if (!sel) return;
    keep();
    const p = part(sel), b = circuit.board;
    if (p) {
      b.w = b.w.filter((s) => !s.split('>').some((k) => k.split('.')[0] === sel));
      hush(circuit.state.get(sel)); circuit.state.delete(sel); b.p = b.p.filter((q) => q !== p);
      if (chip === sel) chip = b.p.find((q) => q.t === 'verilog')?.id ?? null;
      tell(`${title(p)} removed.`);
    } else { b.w = b.w.filter((s) => s !== sel); tell('Wire removed.'); }
    sel = null; refresh(true); strip(); edit(); view.pick(null);
  }
  function add(t, at) {
    const p = { id: '', t, x: 0, y: 0 }; let n = 1; while (part(`p${n}`)) n++; p.id = `p${n}`;
    if (t === 'clock') p.hz = 2;
    if (t === 'dial' || t === 'switch') p.v = 0;
    if (t === 'verilog') Object.assign(p, { code: NEW, top: built.get(NEW).top, ports: copy(built.get(NEW).ports) });
    const [w, h] = circuit.def(p).size;
    p.x = Math.round(at ? at.x - w / 2 : (W - w) / 2); p.y = Math.round(at ? at.y - h / 2 : (H - h) / 2);
    if (!at && !circuit.settleIn(p)) { say('The board is full. Move or remove something first.'); return null; }
    keep(); circuit.board.p.push(p);
    if (!circuit.board.title || circuit.board.ex === 'blank') { circuit.board.title = circuit.board.title === SHELF.blank.title ? 'Untitled' : circuit.board.title || 'Untitled'; circuit.board.ex = ''; $('[data-title]').textContent = circuit.board.title; }
    say(''); refresh(false, p.id); pick(p.id);
    return p;
  }
  function join(a, b) {
    from = null; view.hold();
    if (a.side === b.side) say(a.side === 'out' ? 'Both of those pins send. Join one to a pin on a part’s left side.' : 'Both of those pins listen. Join one to a pin on a part’s right side.');
    else if (a.bits !== b.bits) say(`One of those carries ${a.bits} bit${a.bits > 1 ? 's' : ''} and the other ${b.bits}, so they don’t fit.`);
    else {
      const [o, i] = a.side === 'out' ? [a, b] : [b, a], w = circuit.board;
      keep(); w.w = w.w.filter((s) => s.split('>')[1] !== i.key); w.w.push(`${o.key}>${i.key}`); // an input listens to one thing
      say(''); tell(`Joined ${o.name} to ${i.name}.`); view.wires(); circuit.settle();
    }
    ring();
  }
  const title = (p) => `${circuit.def(p).n}${p.name ? ` ${p.name}` : ''}`;
  function describe(p) {
    const s = circuit.run(p), d = circuit.def(p), list = (l, v, verb) => (l ?? []).map(([n]) => `${n} ${verb} ${v[n] ?? 0}`).join(', ');
    const state = p.t === 'led' ? (s.i.a ? 'lit' : 'off') : p.t === 'digit' ? `showing ${(s.i.d || 0).toString(16)}` : p.t === 'switch' ? (p.v ? 'on' : 'off') : [list(d.in, s.i, 'is'), list(d.out, s.o, 'is')].filter(Boolean).join('; ');
    return `${title(p)}, ${state}.`;
  }

  /* ---------- the line under the board: what you can do to the part you picked ---------- */
  function strip() {
    const s = $('[data-strip]'), p = part(sel); s.replaceChildren(); s.hidden = !sel;
    if (!sel) return;
    const act = (textContent, onclick) => el('button', { type: 'button', textContent, onclick });
    if (!p) { const e = circuit.ends(sel); s.append(el('b', { textContent: 'Trace' }), el('span', { textContent: e ? `${title(part(e.from[0]))} ${e.from[1]} to ${title(part(e.to[0]))} ${e.to[1]}` : '' }), act('Remove', remove)); return; }
    s.append(el('b', { textContent: circuit.def(p).n }));
    if (p.t === 'led') for (const h in HUE) { const b = attr(act('', () => { keep(); p.hue = h; refresh(true); s.querySelectorAll('.hue').forEach((k) => k.setAttribute('aria-pressed', k === b)); }), { 'aria-label': h, 'aria-pressed': (p.hue ?? 'red') === h, title: h }); b.className = 'hue'; b.style.background = HUE[h]; s.append(b); }
    if (p.t === 'clock') {
      const out = attr(el('span', { className: 'num', textContent: `${p.hz} Hz` }), { role: 'status' }), go = (d) => () => { const hz = HZ[HZ.indexOf(p.hz) + d]; if (!hz) return; keep(); p.hz = hz; out.textContent = `${hz} Hz`; view.parts(); };
      s.append(act('Slower', go(-1)), out, act('Faster', go(1)));
    }
    if (p.t === 'dial') { const r = attr(el('input', { type: 'range', min: 0, max: 15, value: p.v || 0 }), { 'data-dial': '' }); let k = false; r.oninput = () => { if (!k) { keep(); k = true; } p.v = Number(r.value); view.touch(); }; s.append(el('label', {}, 'Value', r)); }
    if (p.t !== 'verilog') { const i = attr(el('input', { type: 'text', maxLength: 14, value: p.name ?? '', autocomplete: 'off', spellcheck: false }), { 'data-label': '' }); let k = false; i.oninput = () => { if (!k) { keep(); k = true; } p.name = i.value.toUpperCase(); view.silk(); later(); }; s.append(el('label', {}, 'Print on the board', i)); }
    else s.append(act('Put it on a real board', () => { save(); sendToBoard({ files: { [`${p.top}.v`]: p.code }, top: p.top, title: p.top, from: location.pathname, clock: 'hz10' }); }), act('Lay it out as a chip', () => { save(); sendToLayout({ files: { [`${p.top}.v`]: p.code }, top: p.top, title: p.top, from: location.pathname }); }));
    s.append(act('Remove', remove));
  }

  /* ---------- code ---------- */
  const status = (...kids) => { const s = $('[data-status]'); s.classList.remove('bad'); s.replaceChildren(...kids); };
  const drafts = new Map(); // part id -> text that isn't on its chip yet
  let busy = false, warm = false;
  const ed = mountEditor($('[data-editor]'), {
    value: NEW, onRun: () => run(), check: verilogCheck({ top: 'chip', file: 'chip.v', loose: true }),
    onChange: (code) => { const p = part(chip); if (!p) return; if (code === p.code) drafts.delete(chip); else drafts.set(chip, code); if (!busy) status(code === p.code ? '' : 'Edited. Run puts it on the chip.'); },
  });
  ed.onFocus(() => { if (!warm) { warm = true; preloadYosys(); } });
  onYosysProgress((s) => { warm = s.loaded; if (busy && !s.loaded && s.total) status(`Fetching the Verilog compiler, ${Math.round(s.done / 1e6)} of ${Math.round(s.total / 1e6)} MB. Once, then it’s saved.`); });
  let showing = null;
  function edit(force) {
    if (tray) return; // opening the panel would move the board under the part you're holding
    const p = part(chip);
    $('[data-code]').hidden = !p; root.classList.toggle('coding', !!p);
    if (!p) { showing = null; return; }
    $('[data-file]').textContent = `${p.top || 'chip'}.v`;
    const key = `${p.id}|${p.code}`;
    if (key === showing && !force) return;
    showing = key; if (force) drafts.clear();
    ed.value = drafts.get(p.id) ?? p.code; status(drafts.has(p.id) ? 'Edited. Run puts it on the chip.' : '');
  }
  /** Chips we only have the source for, on a board from a link: ask before a big download, build straight away if it's here. */
  function wake() {
    const cold = circuit.board.p.filter((p) => p.t === 'verilog' && !built.has(p.code));
    if (!cold.length) return;
    if (warm) { run(); return; }
    say('The chips on this board aren’t built yet. Press Run and they’ll start.');
    status('This Verilog came with the board. Run builds it here, in your browser.');
  }
  async function build(p, code) {
    if (!built.has(code)) {
      const { elaborate } = await import('../sim/index.js'), r = await elaborate({ files: { 'chip.v': code } });
      if (!r.ok) return explain(r.diagnostics, code).filter((n) => n.severity === 'error');
      const ports = r.ports.map(({ name, direction, width }) => ({ name, direction, width })), why = chipProblem(ports);
      if (why) return [{ severity: 'error', line: 1, title: why, detail: '' }];
      built.set(code, { top: r.top, ports, netlist: r.netlist });
    }
    if (part(p.id) !== p) return [];
    const { top, ports } = built.get(code), same = p.code === code;
    if (!same) keep();
    Object.assign(p, { code, top, ports: copy(ports) }); circuit.state.delete(p.id);
    const [w, h] = circuit.def(p).size; p.x = Math.min(p.x, W - w - 2); p.y = Math.min(p.y, H - h - 1); circuit.settleIn(p);
    return [];
  }
  async function run() {
    if (busy || !part(chip)) return;
    busy = true; const btn = $('[data-run]'); btn.disabled = true; status('Building…');
    try {
      const p = part(chip), code = ed.value, errors = await build(p, code);
      if (errors.length) { if (part(chip) === p) { ed.setNotes(errors); status(errors[0].line ? `Line ${errors[0].line}: ${errors[0].title}` : `${errors[0].title} ${errors[0].detail ?? ''}`); $('[data-status]').classList.add('bad'); } return; }
      ed.clearMarks(); drafts.delete(p.id); showing = `${p.id}|${p.code}`;
      for (const q of circuit.board.p.filter((k) => k.t === 'verilog' && !built.has(k.code))) await build(q, q.code);
      note = circuit.board.ex && SHELF[circuit.board.ex] ? SHELF[circuit.board.ex].say : '';
      refresh(true); strip(); $('[data-file]').textContent = `${p.top}.v`;
      status('On the chip and running.');
    } catch (e) { status(`The compiler didn’t load: ${e.message}`); $('[data-status]').classList.add('bad'); } finally { busy = false; btn.disabled = false; }
  }
  $('[data-run]').onclick = run;

  /* ---------- hands ---------- */
  const fingers = new Map(), gap = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); };
  function pinAt(e) { const q = view.at(e.clientX, e.clientY, 0.4), reach = e.pointerType === 'touch' ? 1.9 : 1.35; let best = null, bd = reach; for (const k of circuit.pins()) { const d = Math.hypot(k.x + 0.5 - q.x, k.y + 0.5 - q.y); if (d < bd) { bd = d; best = k; } } return best; }
  function partAt(e) { const q = view.at(e.clientX, e.clientY, 0.9); return circuit.board.p.findLast((p) => { const [w, h] = circuit.def(p).size; return q.x >= p.x && q.x <= p.x + w && q.y >= p.y && q.y <= p.y + h; }); }
  function wireAt(e) {
    const q = view.at(e.clientX, e.clientY), x = q.x - W / 2, y = q.y - H / 2; let best = null, bd = e.pointerType === 'touch' ? 1 : 0.7;
    for (const r of view.runs) for (let i = 1; i < r.pts.length; i++) {
      const [ax, ay] = r.pts[i - 1], [bx, by] = r.pts[i], dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(ax + t * dx - x, ay + t * dy - y);
      if (d < bd) { bd = d; best = r.wire; }
    }
    return best;
  }
  const middle = (e, p) => { const q = view.at(e.clientX, e.clientY, 0.9), [w, h] = circuit.def(p).size; return Math.hypot(q.x - p.x - w / 2, q.y - p.y - h / 2); };
  /** A press lasts long enough for a slow clock to notice it: frame() lets go. It counts in board time, which falls behind on a slow computer. */
  function press(p) { Object.assign(circuit.run(p).mem, { down: true, held: 0, up: false }); }
  function release(p) { circuit.run(p).mem.up = true; }
  const flip = (p) => { p.v = p.v ? 0 : 1; later(); };

  board.addEventListener('pointerdown', (e) => {
    fingers.set(e.pointerId, e); board.setPointerCapture(e.pointerId); keys = null;
    if (fingers.size === 2) { if (grab?.k === 'press') release(grab.p); grab = { k: 'pinch', gap: gap(), d: view.view.d }; from = null; view.hold(); ring(); return; }
    if (e.button === 2 || (e.button === 0 && e.altKey)) { grab = { k: 'turn', x: e.clientX, y: e.clientY, was: view.view }; return; }
    if (e.button) return;
    const k = pinAt(e), p = partAt(e);
    if (k && !(p && !from && Math.abs(view.at(e.clientX, e.clientY, 0.9).x - k.x - 0.5) > 1)) {
      if (from && !(from.key === k.key && from.side === k.side)) { join(from, k); return; }
      const was = !!from; from = k; grab = { k: 'wire', was, x: e.clientX, y: e.clientY }; ring(); return;
    }
    if (from) { from = null; view.hold(); ring(); }
    if (p) {
      pick(p.id);
      if (p.t === 'button' && middle(e, p) < 1.7) { press(p); grab = { k: 'press', p }; } else if (p.t === 'dial' && middle(e, p) < 2.3) grab = { k: 'dial', p, x: e.clientX, y: e.clientY, v: p.v || 0 };
      else grab = { k: 'part', p, q: view.at(e.clientX, e.clientY, 0.9), x: p.x, y: p.y };
      return;
    }
    const w = wireAt(e); pick(w);
    if (!w) grab = { k: 'pan', x: e.clientX, y: e.clientY, was: view.view };
  });
  board.addEventListener('pointermove', (e) => {
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, e);
    if (grab?.k === 'pinch') { if (fingers.size === 2) view.zoom(grab.d * grab.gap / gap()); return; }
    if (from && !keys) { const k = pinAt(e), q = view.at(e.clientX, e.clientY, 0.6); view.hold(from, k && k.side !== from.side && k.bits === from.bits ? k : { x: q.x - 0.5, y: q.y - 0.5 }); }
    if (!grab) {
      const k = from ? null : pinAt(e);
      if (!from && (k?.key + k?.side) !== (hover?.key + hover?.side)) { hover = k; ring(); }
      board.style.cursor = k || from ? 'crosshair' : partAt(e) || wireAt(e) ? 'pointer' : 'grab';
      return;
    }
    if (grab.k === 'part') {
      const q = view.at(e.clientX, e.clientY, 0.9);
      if (!grab.moved) { if (Math.hypot(q.x - grab.q.x, q.y - grab.q.y) < 0.6) return; keep(); grab.moved = true; }
      slide(grab.p, Math.round(grab.x + q.x - grab.q.x), Math.round(grab.y + q.y - grab.q.y));
    }
    if (grab.k === 'dial') { const v = Math.max(0, Math.min(15, grab.v + Math.round((grab.y - e.clientY + e.clientX - grab.x) / 9))); if (v !== grab.p.v) { grab.p.v = v; const r = $('[data-dial]'); if (r) r.value = v; view.touch(); later(); } }
    if (grab.k === 'pan') view.slide(e.clientX - grab.x, e.clientY - grab.y, grab.was);
    if (grab.k === 'turn') view.turn(e.clientX - grab.x, e.clientY - grab.y, grab.was);
  });
  function slide(p, x, y) {
    const [w, h] = circuit.def(p).size; x = Math.max(2, Math.min(W - w - 2, x)); y = Math.max(1, Math.min(H - h - 1, y));
    if (x === p.x && y === p.y) return;
    p.x = x; p.y = y; view.place(p); view.wires(true);
  }
  function land(p, x, y) { if (!circuit.settleIn(p)) { p.x = x; p.y = y; } refresh(true); later(); }
  function up(e) {
    fingers.delete(e.pointerId); const g = grab; if (!g) return;
    if (g.k === 'wire' && from) { const k = pinAt(e), far = Math.hypot(e.clientX - g.x, e.clientY - g.y) > 10; if (k && !(k.key === from.key && k.side === from.side)) join(from, k); else if (far || g.was) { from = null; view.hold(); ring(); } }
    if (g.k === 'press') release(g.p);
    if (g.k === 'part') { if (g.moved) land(g.p, g.x, g.y); else if (g.p.t === 'switch' && e.type === 'pointerup') flip(g.p); }
    grab = null; view.touch();
  }
  board.addEventListener('pointerup', up); board.addEventListener('pointercancel', up);
  board.addEventListener('contextmenu', (e) => e.preventDefault());
  // On a phone the page scrolls when you swipe bare board, and doesn't when your finger is on something.
  board.addEventListener('touchstart', (e) => { const t = e.touches[0], at = { clientX: t.clientX, clientY: t.clientY, pointerType: 'touch' }; if (e.touches.length > 1 || from || pinAt(at) || partAt(at)) e.preventDefault(); }, { passive: false });
  board.addEventListener('wheel', (e) => { if (small.matches && !e.ctrlKey) return; e.preventDefault(); view.zoom(view.view.d * Math.exp(e.deltaY * 0.001)); }, { passive: false });
  board.addEventListener('dblclick', (e) => { if (!partAt(e) && !pinAt(e)) view.fit(); });

  /* ---------- keyboard: the same things without a pointer ---------- */
  const DIR = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const heart = (p) => { const [w, h] = circuit.def(p).size; return [p.x + w / 2, p.y + h / 2]; };
  function wiring(list, first) {
    if (!list.length) { tell(first ? 'This part has no pins to wire.' : 'Nothing on the board fits that pin.'); keys = from = null; view.hold(); ring(); return; }
    keys = { list, i: 0, first }; point();
  }
  function point() { const q = keys.list[keys.i]; tell(`${q.name}, ${q.side === 'in' ? 'input' : 'output'} on ${title(part(q.id))}${q.bits > 1 ? `, ${q.bits} bits` : ''}. Enter to ${keys.first ? 'start here' : 'join'}.`); if (from) view.hold(from, q); ring(); }
  board.addEventListener('focus', () => { if (board.matches(':focus-visible') && !sel && circuit.board.p.length) { pick(circuit.board.p[0].id); tell(describe(circuit.board.p[0])); } });
  board.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const p = part(sel), d = DIR[e.key];
    if (keys) {
      if (d) { const n = keys.list.length; keys.i = (keys.i + (d[0] + d[1]) + n) % n; point(); } else if (e.key === 'Enter' || e.key === ' ') {
        const q = keys.list[keys.i];
        if (keys.first) { from = q; wiring(circuit.pins().filter((k) => k.side !== q.side && k.bits === q.bits && k.id !== q.id), false); } else { keys = null; join(from, q); }
      } else if (e.key === 'Escape') { keys = from = null; view.hold(); ring(); tell('Wire dropped.'); } else return;
      e.preventDefault(); return;
    }
    if (d && e.shiftKey && p) { const { x, y } = p; keep(); slide(p, x + d[0], y + d[1]); if (circuit.clash(p)) { p.x = x; p.y = y; undo.pop(); tell('Something is in the way.'); } refresh(true); } else if (d) {
      const [x, y] = p ? heart(p) : [0, 0];
      const next = circuit.board.p.filter((q) => q !== p).map((q) => { const [a, b] = heart(q), along = (a - x) * d[0] + (b - y) * d[1], across = Math.abs((a - x) * d[1]) + Math.abs((b - y) * d[0]); return { q, along, cost: along + across * 2 }; }).filter((k) => k.along > 0.5).sort((a, b) => a.cost - b.cost)[0];
      if (next) { pick(next.q.id); tell(describe(next.q)); }
    } else if ((e.key === 'Enter' || e.key === ' ') && p) {
      if (p.t === 'switch') { flip(p); circuit.settle(); tell(describe(p)); } else if (p.t === 'button') { if (!e.repeat) { press(p); board.addEventListener('keyup', () => release(p), { once: true }); } } else if (p.t === 'verilog') ed.focus(); else tell(describe(p));
    } else if (e.key.toLowerCase() === 'w' && p) wiring(circuit.pins().filter((q) => q.id === p.id), true);
    else if (e.key === 'Delete' || e.key === 'Backspace') remove();
    else if (e.key === 'Escape') { from = null; view.hold(); ring(); pick(null); } else return;
    e.preventDefault();
  });
  addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key === 'z' && !e.target.closest?.('input, textarea, .editor')) { e.preventDefault(); goBack(); } });

  /* ---------- the tray ---------- */
  let skip = false;
  $('[data-tray]').addEventListener('pointerdown', (e) => { const b = e.target.closest('[data-part]'); if (b && e.pointerType === 'mouse' && !e.button) { tray = { t: b.dataset.part, x: e.clientX, y: e.clientY }; e.preventDefault(); } });
  const over = (e) => { const r = board.getBoundingClientRect(); return e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom; };
  addEventListener('pointermove', (e) => {
    if (!tray) return;
    if (!tray.p && over(e) && Math.hypot(e.clientX - tray.x, e.clientY - tray.y) > 6) { tray.p = add(tray.t, view.at(e.clientX, e.clientY, 0.9)); if (tray.p) grab = { k: 'tray', p: tray.p, moved: true }; }
    if (tray.p) { const q = view.at(e.clientX, e.clientY, 0.9), [w, h] = circuit.def(tray.p).size; slide(tray.p, Math.round(q.x - w / 2), Math.round(q.y - h / 2)); }
  });
  const drop = (e) => {
    const t = tray; tray = null; if (!t?.p) return;
    grab = null; skip = true; setTimeout(() => { skip = false; });
    if (e.type === 'pointercancel' || !over(e) || !circuit.settleIn(t.p)) goBack(); else { refresh(true); edit(); later(); }
  };
  addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
  $('[data-tray]').addEventListener('click', (e) => { const b = e.target.closest('[data-part]'); if (b && !skip && add(b.dataset.part)) { edit(); tell(`${PARTS[b.dataset.part].n} is on the board.`); } });

  /* ---------- buttons ---------- */
  const other = (b, o) => { if (undo.length || circuit.board.p.length) undo.push(JSON.stringify([circuit.board, mine])); if (saving) { clearTimeout(saving); if (mine) save(); saving = 0; } load(b, o); $('[data-undo]').disabled = !undo.length; if (location.hash) history.replaceState(null, '', location.pathname + location.search); };
  const example = (id) => [{ ...SHELF[id], ex: id }, { text: SHELF[id].say }];
  root.querySelectorAll('[data-ex]').forEach((b) => { b.onclick = () => other(...example(b.dataset.ex)); });
  $('[data-last]').onclick = () => { const key = mine ? BEFORE : SAVED, b = saved(key); if (b) other(b, { own: key === SAVED, text: 'Your board, as you left it.' }); };
  $('[data-undo]').onclick = goBack;
  $('[data-sound]').onclick = (e) => { loud = !loud; if (loud) { audio ??= new AudioContext(); audio.resume(); } e.target.textContent = loud ? 'Sound on' : 'Sound off'; e.target.setAttribute('aria-pressed', loud); };
  $('[data-pause]').onclick = (e) => { paused = !paused; e.target.textContent = paused ? 'Carry on' : 'Pause'; e.target.setAttribute('aria-pressed', paused); $('[data-step]').hidden = !paused; };
  $('[data-step]').onclick = () => { const hz = Math.max(0, ...circuit.board.p.filter((p) => p.t === 'clock').map((p) => p.hz)); if (hz) circuit.tick(1 / hz); else say('Step moves the clocks on by one tick, and this board has none.'); };
  const share = $('[data-sharing]');
  $('[data-share]').onclick = (e) => { share.hidden = !share.hidden; e.currentTarget.setAttribute('aria-expanded', !share.hidden); $('[data-copied]').textContent = ''; $('[data-name]').value = circuit.board.title; if (!share.hidden) $('[data-name]').focus(); };
  $('[data-name]').oninput = (e) => { circuit.board.title = e.target.value; $('[data-title]').textContent = e.target.value || 'Untitled'; view.silk(); later(); };
  share.onkeydown = (e) => { if (e.key === 'Escape') { share.hidden = true; attr($('[data-share]'), { 'aria-expanded': false }).focus(); } };
  share.onsubmit = async (e) => {
    e.preventDefault();
    const url = `${location.origin}${location.pathname}${await pack(circuit.board)}`;
    $('[data-copied]').textContent = '';
    try { await navigator.clipboard.writeText(url); $('[data-copied]').textContent = drafts.size ? 'Copied, without the code you haven’t run' : 'Copied. The board is inside the link'; } catch { history.replaceState(null, '', url); $('[data-copied]').textContent = 'It’s in the address bar, ready to copy'; }
  };

  /* ---------- begin ---------- */
  const fit = () => root.style.setProperty('--top', `${document.querySelector('.site-header')?.offsetHeight ?? 65}px`);
  fit();
  await Promise.all([500, 600].map((w) => document.fonts.load(`${w} 40px "Geist Mono Variable"`, 'A'))).catch(() => {});
  circuit.load(empty());
  await mountView();
  async function open() {
    if (location.hash.startsWith('#board=')) {
      const b = await unpack(location.hash);
      if (b) return load(b, { text: 'This board came from a link. Change anything you like, it’s your copy.' });
      load(...example('traffic')); say('That link is damaged, so here’s the traffic light instead.'); return;
    }
    const b = saved(SAVED);
    if (b) load(b, { own: true, text: 'Your board, as you left it.' }); else load(...example('traffic'));
  }
  await open(); ready = true;
  addEventListener('hashchange', () => { if (location.hash.startsWith('#board=')) open(); });
  new ResizeObserver(() => { fit(); view.resize(margins()); }).observe(board);
  root.classList.add('ready');
  requestAnimationFrame(frame);
  root.bench = { circuit, get view() { return view; }, get built() { return built; } }; // for the browser tests
}
