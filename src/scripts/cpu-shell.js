// What the two CPU benches share: the program menu and editor, the clock controls, the listing,
// and the tables of registers, memory and console. cpu-bench.js (one instruction a clock) and
// pipe-bench.js (five at once) each put their own figure and words in the middle.
import { assemble, AsmError, MAP } from '../lib/riscv/asm.js';
import { ABI } from '../lib/riscv/isa.js';
import { hex, show } from '../lib/riscv/narrate.js';
import { esc } from './payoffs/util.js';
import { mountEditor } from './editor.js';

const cell = (name, title, v, next) => `<div class="${next !== undefined ? 'is-new' : v == null ? 'is-x' : ''}" title="${title}"><span>${name}</span><b>${v == null ? '·' : show(v)}${next !== undefined ? ` <i>→ ${show(next)}</i>` : ''}</b></div>`;

/**
 * @param {HTMLElement} root
 * @param {{
 *   programs: { id: string, title: string, src: string, ends?: string }[], program: string, extra?: string, unit?: string,
 *   compile: (prog: any, ends: string) => Promise<{ last: number, mem?: boolean, con?: boolean }>,
 *   paint: (at: number, last: number, animate: boolean) => void, stop?: () => void }} o
 *   unit: what one step is called.
 *   traps: allow unit 4's csr instructions in the editor.
 *   extra: markup between the menu and the clock controls. compile: run the program, say how many clocks.
 */
export function mountShell(root, { programs, program, extra = '', unit = 'clock', traps = false, compile, paint, stop = () => {} }) {
  root.classList.add('cpu');
  root.innerHTML = `
    <div class="cpu-top">
      <label class="cpu-pick"><span class="caps">Program</span>
        <select data-program>${programs.map((p) => `<option value="${p.id}">${esc(p.title)}</option>`).join('')}<option value="own">Your own</option></select></label>
      <button type="button" class="btn sm" data-edit aria-expanded="false">Edit it</button>${extra}
    </div>
    <div class="cpu-edit" data-editor-box hidden>
      <div class="editor" data-editor><textarea spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Assembly program"></textarea></div>
      <div class="cpu-ctl"><button type="button" class="btn sm go" data-load>Load it</button><span class="cpu-err" data-err role="alert"></span></div>
    </div>
    <div class="cpu-ctl">
      <button type="button" class="btn sm" data-back>Back</button>
      <button type="button" class="btn sm go" data-step>Step</button>
      <button type="button" class="btn sm" data-play>Play</button>
      <input type="range" data-at min="0" max="0" value="0" aria-label="${unit[0].toUpperCase()}${unit.slice(1)}" />
      <span class="mono cpu-clock" data-clock></span>
    </div>
    <div class="cpu-fig" data-fig></div>
    <p class="cpu-say" data-say aria-live="polite"></p>
    <div class="cpu-cols">
      <div class="cpu-code"><p class="caps">Program</p><ol data-code></ol></div>
      <div class="cpu-state">
        <p class="caps">Registers</p><div class="cpu-regs" data-regs></div>
        <div data-mem-box><p class="caps">Data memory</p><div class="cpu-regs" data-mem></div></div>
        <div data-con-box><p class="caps">Console</p><p class="cpu-con mono" data-con></p></div>
      </div>
    </div>`;
  const $ = (s) => root.querySelector(s);
  let last = 0, at = 0, timer = 0, now = null;
  const own = () => { $('[data-program]').value = 'own'; return load(ed.value); };
  const ed = mountEditor($('[data-editor]'), { lang: 'asm', onRun: own });

  function render(animate) {
    $('[data-at]').value = String(at);
    $('[data-clock]').textContent = `${unit} ${at + 1} of ${last + 1}`;
    $('[data-back]').disabled = at === 0;
    $('[data-step]').disabled = at === last;
    $('[data-play]').disabled = last === 0;
    paint(at, last, animate);
  }
  async function load(src, ends = '') {
    pause();
    let prog;
    try { prog = assemble(src, { traps }); if (!prog.words.length) throw new AsmError('There are no instructions in it.', 1); } catch (e) {
      if (!(e instanceof AsmError)) throw e;
      $('[data-err]').textContent = `Line ${e.line}: ${e.message}`;
      ed.markLine(e.line, e.message);
      return;
    }
    $('[data-err]').textContent = '';
    ed.clearMarks();
    now = { prog, ends };
    const lines = src.split('\n');
    $('[data-code]').innerHTML = prog.words.map((w, i) => {
      const first = prog.lines[i] !== prog.lines[i - 1];
      const label = Object.entries(prog.labels).filter(([, a]) => a === 4 * i).map(([n]) => n).join(' ');
      const text = lines[prog.lines[i] - 1].replace(/#.*$|\/\/.*$/, '').replace(/^\s*([\w.]+:\s*)*/, '').trim();
      return `<li data-i="${i}"><span class="cpu-a">${(4 * i).toString(16).padStart(3, '0')}</span><span class="cpu-l">${esc(label)}</span><span>${first ? esc(text) : '<span class="quiet">second half</span>'}</span></li>`;
    }).join('');
    await rerun();
  }
  /** Run the loaded program again, from the first clock. */
  async function rerun() {
    pause();
    const r = await compile(now.prog, now.ends);
    last = r.last; at = 0;
    $('[data-at]').max = String(last);
    $('[data-mem-box]').hidden = !r.mem;
    $('[data-con-box]').hidden = !r.con;
    render(false);
  }

  const pause = () => { clearTimeout(timer); timer = 0; $('[data-play]').textContent = 'Play'; };
  const move = (n, animate) => { const to = Math.max(0, Math.min(last, n)); if (to === at) return; at = to; render(animate); };
  $('[data-step]').addEventListener('click', () => { pause(); move(at + 1, true); });
  $('[data-back]').addEventListener('click', () => { pause(); move(at - 1, false); });
  $('[data-at]').addEventListener('input', (e) => { pause(); move(+e.target.value, false); });
  $('[data-play]').addEventListener('click', () => {
    if (timer) return pause();
    if (at === last) { at = 0; render(true); }
    $('[data-play]').textContent = 'Pause';
    // Slow enough to watch at first, then it picks up speed.
    let n = 0;
    const tick = () => {
      if (!root.isConnected || at >= last) return pause();
      const slow = n++ < 4;
      move(at + 1, slow);
      timer = setTimeout(tick, slow ? 1500 : 320);
    };
    timer = setTimeout(tick, 300);
  });
  const pick = (id) => { const p = programs.find((q) => q.id === id); $('[data-program]').value = id; ed.value = p.src; return load(p.src, p.ends); };
  const edit = (open) => { $('[data-editor-box]').hidden = !open; $('[data-edit]').setAttribute('aria-expanded', String(open)); $('[data-edit]').textContent = open ? 'Close the editor' : 'Edit it'; };
  $('[data-program]').addEventListener('change', (e) => { if (e.target.value === 'own') { edit(true); ed.focus(); } else { edit(false); pick(e.target.value); } });
  $('[data-edit]').addEventListener('click', () => edit($('[data-editor-box]').hidden));
  $('[data-load]').addEventListener('click', own);

  return {
    $, rerun,
    start: () => pick(program),
    stop: () => { pause(); stop(); },
    /** The one-line account under the figure. tone: '', 'good' or 'bad'. */
    say(text, tone = '') { $('[data-say]').textContent = text; $('[data-say]').className = `cpu-say${tone ? ` ${tone}` : ''}`; },
    /** Mark the current line of the listing, and keep it in view without moving the page. */
    mark(i) {
      root.querySelectorAll('[data-i]').forEach((li) => {
        const here = +li.dataset.i === i;
        li.classList.toggle('is-now', here);
        li.toggleAttribute('aria-current', here);
        if (here) { const box = li.parentElement; if (li.offsetTop < box.scrollTop || li.offsetTop + li.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = li.offsetTop - box.clientHeight / 2; }
      });
    },
    /** Registers: only the ones the program touches, so there's something to look at rather than 32 rows of dots. */
    regs(regs, used, change = null) {
      $('[data-regs]').innerHTML = [...Array(32).keys()].filter((i) => i && used.has(i))
        .map((i) => cell(`x${i}`, `x${i}, also called ${ABI[i]}`, regs[i], change?.at === i ? change.to : undefined)).join('') || '<div class="is-x"><span>none used</span></div>';
    },
    mem(ram, addrs, change = null) {
      $('[data-mem]').innerHTML = [...addrs].sort((a, b) => a - b).slice(0, 32)
        .map((a) => cell(hex(a), `Address ${hex(a)}`, ram.get(a) ?? 0, change?.at === a ? change.to : undefined)).join('');
    },
    con(text) { $('[data-con]').textContent = text || ' '; },
  };
}

/** Address of the first data word, and the words a program starts with, as a Map. */
export const startRam = (prog) => new Map(prog.data.map((v, i) => [MAP.DATA + 4 * i, v]));
