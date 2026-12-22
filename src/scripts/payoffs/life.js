// Payoffs for the Game of Life capstone. (Stage 4 uses the monitor in raster.js.)
//   cell    stage 1: a 3 x 3 patch you click; your rule decides the middle
//   row     stage 2: a whole board, stepped by running your row over it eight times
//   board   stage 3: the same board, but it lives in your flip-flops
import { Live } from '../../lib/capstone/live.js';
import { GLIDER, stepWithRow, readBoard, cellAt, population } from '../../lib/capstone/life.js';
import { bench, note } from './util.js';

export function mount(box, { P }) {
  const show = P.payoff.show;
  let timer = 0;

  function cell(r) {
    let cells = [1, 1, 1, 0, 0, 0, 0, 0, 0];      // reading order; 4 is the middle
    box.innerHTML = `
      <p class="quiet pay-lead">Click cells to turn them on and off. Your rule looks at the eight outside ones and decides what the middle one does next.</p>
      <div class="motor-row"><div class="cells three" data-grid role="group" aria-label="The cell and its eight neighbours"></div>
      <div class="motor-side"><p class="caps">The middle cell, next generation</p><div class="cells one"><span class="cell" data-next></span></div></div></div>
      <p class="mon-note" data-note role="status"></p>`;
    const $ = (s) => box.querySelector(s);
    const mine = new Live(r.traces.user.sim, { clock: null, outputs: ['next'] });
    const ours = new Live(r.traces.ref.sim, { clock: null, outputs: ['next'] });
    const paint = (focus) => {
      $('[data-grid]').innerHTML = cells.map((v, i) => `<button type="button" class="cell${v ? ' on' : ''}${i === 4 ? ' mid' : ''}" data-i="${i}" aria-pressed="${!!v}" aria-label="${i === 4 ? 'The middle cell' : `Neighbour ${i < 4 ? i + 1 : i}`}"></button>`).join('');
      if (focus != null) box.querySelector(`[data-i="${focus}"]`).focus();
      const around = cells.filter((_, i) => i !== 4);
      const inp = { alive: cells[4], n: around.join('') };
      const a = mine.eval(inp).next, b = ours.eval(inp).next;
      const k = around.reduce((x, y) => x + y, 0);
      $('[data-next]').className = `cell${a === '1' ? ' on' : ''}${a !== b ? ' wrong' : ''}`;
      const why = b === '1' ? (cells[4] ? 'it stays alive' : 'it’s born') : cells[4] ? (k < 2 ? 'it dies of loneliness' : 'it’s crowded out') : 'it stays dead';
      note($('[data-note]'), `${k} live neighbour${k === 1 ? '' : 's'}: ${why}.${a !== b ? ` Yours says ${a}.` : ''}`, a === b ? 'good' : 'bad');
    };
    $('[data-grid]').addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) { cells[+b.dataset.i] ^= 1; paint(+b.dataset.i); } });
    paint();
  }

  function board(r) {
    const stored = show === 'board';
    box.innerHTML = `
      <p class="quiet pay-lead">${stored ? 'Every cell here is a flip-flop in your design. Click to draw; each click writes a row.' : 'Click to draw. To step the board, the page runs your row eight times, once for each row.'} Things that leave on one side come back on the other.</p>
      <div class="motor-row"><div class="cells eight" data-grid role="group" aria-label="The board. Arrow keys move, space flips a cell."></div>
      <div class="motor-side">
        <div class="mon-ctl"><button type="button" class="btn sm go" data-play>Play</button><button type="button" class="btn sm" data-step>Step</button></div>
        <div class="mon-ctl"><button type="button" class="btn sm" data-glider>Glider</button><button type="button" class="btn sm" data-random>Random</button><button type="button" class="btn sm" data-clear>Clear</button></div>
        <p class="ser-row"><span class="caps">generation</span><span class="mono" data-gen></span></p>
        <p class="ser-row"><span class="caps">alive</span><span class="mono" data-pop></span></p></div></div>
      <p class="mon-note" data-note role="status"></p>`;
    const $ = (s) => box.querySelector(s);
    const lives = [r.traces.user.sim, r.traces.ref.sim].map((sim) => new Live(sim, stored ? { clock: P.clock, outputs: ['rdata'] } : { clock: null, outputs: ['next'] }));
    let gen = 0;
    let rows = lives.map(() => [...GLIDER]);     // [yours, ours]
    const idle = { rst: 0, we: 0, waddr: 0, wdata: 0, step: 0, raddr: 0 };
    const load = (list) => {
      gen = 0;
      rows = lives.map((l) => {
        if (!stored) return [...list];
        list.forEach((wdata, waddr) => l.cycle({ ...idle, we: 1, waddr, wdata }));
        return readBoard(l);
      });
    };
    const step = () => {
      gen++;
      rows = lives.map((l, k) => { if (!stored) return stepWithRow(l, rows[k]); l.cycle({ ...idle, step: 1 }); return readBoard(l); });
    };
    $('[data-grid]').innerHTML = Array.from({ length: 64 }, (_, i) => `<button type="button" class="cell" data-i="${i}" tabindex="${i ? -1 : 0}"></button>`).join('');
    const els = [...box.querySelectorAll('[data-i]')];
    const paint = () => {
      let wrong = 0;
      els.forEach((el, i) => {
        const y = i >> 3, x = i & 7, a = cellAt(rows[0], y, x), b = cellAt(rows[1], y, x);
        if (a !== b) wrong++;
        el.className = `cell${a ? ' on' : ''}${a !== b ? ' wrong' : ''}`;
        el.setAttribute('aria-pressed', String(!!a));
        el.setAttribute('aria-label', `Row ${y + 1}, column ${x + 1}`);
      });
      $('[data-gen]').textContent = gen;
      $('[data-pop]').textContent = population(rows[0]);
      note($('[data-note]'), wrong ? `${wrong} cell${wrong === 1 ? '' : 's'} differ from the right answer, outlined in red.` : gen ? 'Matches the right answer, cell for cell.' : 'Press Play, or draw something first.', wrong ? 'bad' : gen ? 'good' : 'plain');
    };
    const stop = () => { clearInterval(timer); timer = 0; $('[data-play]').textContent = 'Play'; };
    $('[data-grid]').addEventListener('click', (e) => {
      const b = e.target.closest('[data-i]');
      if (!b) return;
      const y = +b.dataset.i >> 3, x = +b.dataset.i & 7;
      const next = rows[0].map((v, k) => (k === y ? (v ?? 0) ^ (1 << (7 - x)) : v ?? 0));
      load(next); paint();
    });
    $('[data-grid]').addEventListener('keydown', (e) => {
      const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }[e.key];
      const at = els.indexOf(document.activeElement);
      if (!d || at < 0) return;
      e.preventDefault();
      const to = els[(at + d + 64) % 64];
      els[at].tabIndex = -1; to.tabIndex = 0; to.focus();
    });
    $('[data-play]').addEventListener('click', () => {
      if (timer) return stop();
      $('[data-play]').textContent = 'Pause';
      timer = setInterval(() => { if (!box.isConnected) return stop(); step(); paint(); }, 220);
    });
    $('[data-step]').addEventListener('click', () => { stop(); step(); paint(); });
    const fresh = (make) => () => { stop(); load(make()); paint(); };
    $('[data-glider]').addEventListener('click', fresh(() => GLIDER));
    $('[data-clear]').addEventListener('click', fresh(() => GLIDER.map(() => 0)));
    $('[data-random]').addEventListener('click', fresh(() => GLIDER.map(() => Math.floor(Math.random() * 256) & Math.floor(Math.random() * 256))));
    if (stored) for (const l of lives) l.reset('rst', 1, 1, { ...idle });
    load(GLIDER); paint();
  }

  return bench(box, {
    before: 'Run the checks, then bring your cells to life.',
    stop: () => { clearInterval(timer); timer = 0; },
    draw: (r) => (show === 'cell' ? cell(r) : board(r)),
  });
}
