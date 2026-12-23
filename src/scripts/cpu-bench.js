// The CPU bench: a program, the datapath, registers and memory, one clock at a time.
// It runs the whole program on a real netlist first (yours on the capstone page, ours in
// the lessons), checks every clock against the model, then lets you walk through the result.
import { assemble, AsmError, MAP } from '../lib/riscv/asm.js';
import { runModel, runDesign, firstDifference } from '../lib/riscv/computer.js';
import { programs } from '../lib/riscv/programs.js';
import { ABI } from '../lib/riscv/isa.js';
import { blame, hex, narrate, show } from '../lib/riscv/narrate.js';
import { mountDatapath } from './cpu-datapath.js';
import { esc } from './payoffs/util.js';

const MAX = 2000;
// Which wire to paint red for a wrong port. The rest are said in words.
const WIRE = { rd_data: 'wb-regs', mem_addr: 'alu-mem', mem_wdata: 'r2-mem', pc: 'pc-imem' };

/**
 * @param {HTMLElement} root
 * @param {{ sim: () => Promise<any> | any, program?: string }} o
 *   sim: gives a Simulator of a design with the course's cpu ports.
 */
export function mountCpuBench(root, { sim, program = programs[0].id }) {
  root.classList.add('cpu');
  root.innerHTML = `
    <div class="cpu-top">
      <label class="cpu-pick"><span class="caps">Program</span>
        <select data-program>${programs.map((p) => `<option value="${p.id}">${esc(p.title)}</option>`).join('')}<option value="own">Your own</option></select></label>
      <button type="button" class="btn sm" data-edit aria-expanded="false">Edit it</button>
    </div>
    <div class="cpu-edit" data-editor-box hidden>
      <textarea class="mono" data-src spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Assembly program"></textarea>
      <div class="cpu-ctl"><button type="button" class="btn sm go" data-load>Load it</button><span class="cpu-err" data-err role="alert"></span></div>
    </div>
    <div class="cpu-ctl">
      <button type="button" class="btn sm" data-back>Back</button>
      <button type="button" class="btn sm go" data-step>Step</button>
      <button type="button" class="btn sm" data-play>Play</button>
      <input type="range" data-at min="0" max="0" value="0" aria-label="Clock" />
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
  const dp = mountDatapath($('[data-fig]'));
  let prog, run, diff, last = 0, at = 0, timer = 0, ends = '';

  async function load(src, msg = '') {
    pause();
    let next;
    try { next = assemble(src); if (!next.words.length) throw new AsmError('There are no instructions in it.', 1); } catch (e) {
      if (!(e instanceof AsmError)) throw e;
      $('[data-err]').textContent = `Line ${e.line}: ${e.message}`;
      return;
    }
    $('[data-err]').textContent = '';
    prog = next; ends = msg;
    run = runModel(prog, MAX);
    diff = firstDifference(run, runDesign(await sim(), prog, run.log.length));
    last = diff ? diff.at : run.log.length - 1;
    at = 0;
    $('[data-at]').max = String(last);
    const lines = src.split('\n');
    $('[data-code]').innerHTML = prog.words.map((w, i) => {
      const first = prog.lines[i] !== prog.lines[i - 1];
      const label = Object.entries(prog.labels).filter(([, a]) => a === 4 * i).map(([n]) => n).join(' ');
      const text = lines[prog.lines[i] - 1].replace(/#.*$|\/\/.*$/, '').replace(/^\s*([\w.]+:\s*)*/, '').trim();
      return `<li data-i="${i}"><span class="cpu-a">${(4 * i).toString(16).padStart(3, '0')}</span><span class="cpu-l">${esc(label)}</span><span>${first ? esc(text) : '<span class="quiet">second half</span>'}</span></li>`;
    }).join('');
    const usesMem = prog.data.length > 0 || run.log.some((s) => s.c.mem_valid && s.y !== MAP.CONSOLE);
    $('[data-mem-box]').hidden = !usesMem;
    $('[data-con-box]').hidden = !run.log.some((s) => s.c.mem_we && s.y === MAP.CONSOLE);
    paint(false);
  }

  /** Registers, memory and console as they are during clock n, before its edge. */
  function stateAt(n) {
    const regs = new Array(32).fill(null), ram = new Map(prog.data.map((v, i) => [MAP.DATA + 4 * i, v]));
    regs[0] = 0;
    let out = '';
    for (const s of run.log.slice(0, n)) {
      if (s.c.reg_we && s.d.rd) regs[s.d.rd] = s.wb;
      if (s.c.mem_we) { if (s.y === MAP.CONSOLE) out += String.fromCharCode(s.b & 255); else ram.set(s.y, s.b); }
    }
    return { regs, ram, out };
  }

  function paint(animate) {
    const s = run.log[at], bad = diff && diff.at === at;
    const wrong = bad && WIRE[diff.port] ? { [WIRE[diff.port]]: diff.port === 'pc' || diff.port === 'mem_addr' ? hex(diff.got) : show(diff.got) } : {};
    dp.draw(s, { animate, wrong });
    $('[data-at]').value = String(at);
    $('[data-clock]').textContent = `clock ${at + 1} of ${last + 1}`;
    $('[data-back]').disabled = at === 0;
    $('[data-step]').disabled = at === last;
    $('[data-play]').disabled = last === 0;
    const say = $('[data-say]');
    const note = at < last ? '' : bad ? '' : run.done ? ` ${ends}` : run.log.length >= MAX ? ` That’s ${MAX.toLocaleString('en')} clocks, so I stopped it there.` : ' And that was the last instruction: there’s no jump to itself at the end, so a real CPU would carry on into whatever comes next.';
    say.textContent = bad ? `${blame(diff, s)} (${narrate(s)})` : narrate(s) + note;
    say.className = `cpu-say${bad ? ' bad' : at === last ? ' good' : ''}`;
    root.querySelectorAll('[data-i]').forEach((li) => {
      const here = +li.dataset.i === s.pc >>> 2;
      li.classList.toggle('is-now', here);
      li.toggleAttribute('aria-current', here);
      // Keep the current line in view inside the list, without moving the page.
      if (here) { const box = li.parentElement; if (li.offsetTop < box.scrollTop || li.offsetTop + li.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = li.offsetTop - box.clientHeight / 2; }
    });
    const { regs, ram, out } = stateAt(at);
    const cell = (name, title, v, next) => `<div class="${next !== undefined ? 'is-new' : v == null ? 'is-x' : ''}" title="${title}"><span>${name}</span><b>${v == null ? '·' : show(v)}${next !== undefined ? ` <i>→ ${show(next)}</i>` : ''}</b></div>`;
    // Only registers the program touches, so there's something to look at rather than 32 rows of dots.
    const used = new Set(run.log.flatMap((q) => [...(q.c.reg_we ? [q.d.rd] : [])]));
    $('[data-regs]').innerHTML = [...Array(32).keys()].filter((i) => i && used.has(i))
      .map((i) => cell(`x${i}`, `x${i}, also called ${ABI[i]}`, regs[i], !bad && s.c.reg_we && s.d.rd === i ? s.wb : undefined)).join('') || '<div class="is-x"><span>none used</span></div>';
    const all = new Set([...ram.keys(), ...run.log.filter((q) => q.c.mem_valid && q.y !== MAP.CONSOLE).map((q) => q.y)]);
    $('[data-mem]').innerHTML = [...all].sort((a, b) => a - b).slice(0, 32)
      .map((a) => cell(hex(a), `Address ${hex(a)}`, ram.get(a) ?? 0, !bad && s.c.mem_we && s.y === a ? s.b : undefined)).join('');
    $('[data-con]').textContent = out + (s.c.mem_we && s.y === MAP.CONSOLE ? String.fromCharCode(s.b & 255) : '') || ' ';
  }

  const pause = () => { clearTimeout(timer); timer = 0; $('[data-play]').textContent = 'Play'; };
  const move = (n, animate) => { const to = Math.max(0, Math.min(last, n)); if (to === at) return; at = to; paint(animate); };
  $('[data-step]').addEventListener('click', () => { pause(); move(at + 1, true); });
  $('[data-back]').addEventListener('click', () => { pause(); move(at - 1, false); });
  $('[data-at]').addEventListener('input', (e) => { pause(); move(+e.target.value, false); });
  $('[data-play]').addEventListener('click', () => {
    if (timer) return pause();
    if (at === last) { at = 0; paint(true); }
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
  const pick = (id) => { const p = programs.find((q) => q.id === id); $('[data-program]').value = id; $('[data-src]').value = p.src; return load(p.src, p.ends); };
  const edit = (open) => { $('[data-editor-box]').hidden = !open; $('[data-edit]').setAttribute('aria-expanded', String(open)); $('[data-edit]').textContent = open ? 'Close the editor' : 'Edit it'; };
  $('[data-program]').addEventListener('change', (e) => { if (e.target.value === 'own') { edit(true); $('[data-src]').focus(); } else { edit(false); pick(e.target.value); } });
  $('[data-edit]').addEventListener('click', () => edit($('[data-editor-box]').hidden));
  $('[data-load]').addEventListener('click', () => { $('[data-program]').value = 'own'; load($('[data-src]').value); });

  const ready = pick(program);
  return { ready, stop: () => { pause(); dp.stop(); } };
}
