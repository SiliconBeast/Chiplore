// A C program on unit 5's CPU: the line of C, the instructions the compiler made of it, the
// registers, and the stack. The programs come out of a real compiler (src/lib/riscv/compiled.js).
// With `run` it runs the learner's design first and stops where it goes wrong. Without it (the
// lessons) it shows the model.
import { abiNames, decodeCsr, disasm, ABI, storeBytes } from '../lib/riscv/isa.js';
import { firstSocDifference, runSoc } from '../lib/riscv/soc.js';
import { STACK, compiler, cPrograms, cProgram, funcAt } from '../lib/riscv/compiled.js';
import { hex, show } from '../lib/riscv/narrate.js';
import { lastStep, whatWentWrong } from './soc-bench.js';
import { esc } from './payoffs/util.js';

// Addresses are easier to follow in hex, and nothing else in these programs is that large.
const value = (n) => (n >= 0x1000 && n <= STACK ? hex(n) : show(n));
const en = (n) => n.toLocaleString('en');
const text = (word, pc) => abiNames(disasm(word, pc, true));
const LEVELS = [[0, '-O0, as written'], [2, '-O2, tidied up']];
const letter = (n) => (n === 10 ? 'a new line' : n === 13 ? 'a return' : n === 32 ? 'a space' : `'${String.fromCharCode(n)}'`);

/**
 * @param {HTMLElement} root
 * @param {{ run?: (prog: any, clocks: number) => any, program?: string, level?: number, only?: boolean }} [o]
 *   run: the learner's design on a program, as { retired, ram, out, led }. only: no program menu.
 */
export function mountCBench(root, { run, program = 'total', level = 2, only = false } = {}) {
  const menu = cPrograms.filter((p) => p.id !== 'mandel');      // eight million steps are too many to step through
  root.classList.add('cpu', 'cbench');
  root.innerHTML = `
    <div class="cpu-top">
      <label class="cpu-pick"${only ? ' hidden' : ''}><span class="caps">Program</span><select data-program>${menu.map((p) => `<option value="${p.id}">${p.title}</option>`).join('')}</select></label>
      <label class="cpu-pick"><span class="caps">Compiler</span><select data-level>${LEVELS.map(([n, t]) => `<option value="${n}">${t}</option>`).join('')}</select></label>
    </div>
    <div class="cpu-ctl">
      <button type="button" class="btn sm" data-back>Back</button>
      <button type="button" class="btn sm go" data-step>Step</button>
      <button type="button" class="btn sm" data-next>Next line of C</button>
      <button type="button" class="btn sm" data-play>Play</button>
      <input type="range" data-at min="0" max="0" value="0" aria-label="Instruction" />
      <span class="mono cpu-clock" data-clock></span>
    </div>
    <p class="cpu-say" data-say aria-live="polite"></p>
    <div class="cpu-cols">
      <div class="cpu-code cb-c"><p class="caps">What we wrote</p><ol data-c></ol></div>
      <div class="cpu-code cb-asm"><p class="caps">What the compiler made of it</p><ol data-asm></ol></div>
    </div>
    <div class="cpu-cols">
      <div class="cpu-state"><p class="caps">Registers</p><div class="cpu-regs" data-regs></div>
        <div data-var-box><p class="caps">Global variables</p><div class="cpu-regs" data-vars></div></div>
        <div data-con-box><p class="caps">Console</p><p class="cpu-con mono" data-con></p></div></div>
      <div class="cpu-state"><p class="caps">Stack, <span data-depth></span></p><div class="cb-stack mono" data-stack></div></div>
    </div>`;
  const $ = (s) => root.querySelector(s);
  let p, b, r, diff = null, last = 0, at = 0, timer = 0;

  const lineAt = (pc) => b.lines[pc >>> 2] ?? 0;
  /** Everything the first `n` steps left behind. The programs are short, so starting over is quick. */
  function after(n) {
    const regs = new Array(32).fill(0), mem = new Map(b.data.map((v, i) => [b.ram.at + 4 * i, v])), who = new Map();
    let line = 0;
    for (const s of r.steps.slice(0, n)) {
      line = lineAt(s.pc) || line;
      if (s.rd) regs[s.rd] = s.value;
      if (s.store && !(s.store.addr & 0x1000 && s.store.addr < 0x2000)) {
        const a = s.store.addr & ~3, { wdata, wstrb } = storeBytes(s.store.value, s.store.addr, s.store.size), old = mem.get(a) ?? 0;
        const mask = [0, 1, 2, 3].reduce((m, k) => (wstrb >> k & 1 ? m | (0xff << (8 * k)) : m), 0);
        mem.set(a, ((old & ~mask) | (wdata & mask)) >>> 0);
        who.set(a, `${funcAt(b, s.pc)}: ${ABI[(s.word >>> 20) & 31]}`);
      }
    }
    return { regs, mem, who, line };
  }

  function tell(s, next) {
    if (s.kind === 'trap') return `ecall. The program asks for help, so it stops here and the CPU goes to handler. mepc keeps ${hex(s.csr.mepc)}, where the ecall is, and mcause is ${s.csr.mcause}.`;
    const t = text(s.word, s.pc), op = s.word & 127, link = (s.word >>> 7) & 31, sys = decodeCsr(s.word);
    if (sys?.name === 'mret') return `mret. The handler is done, and the program carries on at ${hex(next?.pc)}.`;
    if (op === 0x6f || op === 0x67) {
      if (next && next.pc === s.pc) return `${t}. A jump to itself, and that’s where it ends.`;
      if (link === 1) return `${t}. Calls ${funcAt(b, next?.pc ?? 0)}. ra remembers where to come back to: ${hex(s.value)}.`;
      if (op === 0x67) return `${t}. Goes back to ${funcAt(b, next?.pc ?? 0)}, at the address in ra.`;
      const f = b.funcs.find(([a]) => a === next?.pc);
      return f && f[1] !== funcAt(b, s.pc) ? `${t}. Jumps to ${f[1]} and leaves ra alone, so ${f[1]} will go straight back to whoever called ${funcAt(b, s.pc)}.` : `${t}. Goes to ${hex(next?.pc)}.`;
    }
    if (s.store) {
      const a = s.store.addr, v = s.store.value, reg = ABI[(s.word >>> 20) & 31];
      if (a < 0x2000) return `${t}. ${a === 0x1000 ? `${letter(v & 255)} goes to the serial port` : `${show(v)} goes to the device at ${hex(a)}`}.`;
      const thing = b.vars.find(([x, n]) => a >= x && a < x + n)?.[2];
      return `${t}. ${thing ? (s.store.size === 0 ? `${letter(v & 255)} goes into ${thing}` : `${show(v)} goes into ${thing}`) : `${reg} goes onto the stack, at ${hex(a)}`}.`;
    }
    if (s.load !== null) return `${t}. ${s.rd ? ABI[s.rd] : 'Nothing'} is ${value(s.value)} now, from ${hex(s.load)}.`;
    if (op === 0x63) return `${t}. ${next?.pc === s.pc + 4 ? 'It doesn’t jump.' : `It jumps to ${hex(next?.pc)}.`}`;
    if (s.rd === 2) return `${t}. ${s.word >>> 31 ? `The stack grows by ${-(s.word >> 20)} bytes, room for ${funcAt(b, s.pc)}’s things.` : op === 0x13 && (s.word >> 20) > 0 ? `${s.word >>> 20} bytes of stack go back.` : `The stack will start at ${hex(s.value)}.`}`;
    return `${t}.${s.rd ? ` ${ABI[s.rd]} is ${value(s.value)}.` : ''}`;
  }

  function mark(box, sel, hot, soft) {
    let first = null;
    $(box).querySelectorAll(sel).forEach((li) => { const h = hot(li), s = soft?.(li); li.classList.toggle('is-now', !!h); li.classList.toggle('is-line', !!s && !h); li.toggleAttribute('aria-current', !!h); if (h || (s && !first)) first = h ? li : first ?? li; });
    if (first) { const el = $(box); if (first.offsetTop < el.scrollTop || first.offsetTop + first.offsetHeight > el.scrollTop + el.clientHeight) el.scrollTop = first.offsetTop - el.clientHeight / 2; }
  }
  /** Which instructions a line of C turned into. */
  const lookAt = (line) => mark('[data-asm]', 'li[data-pc]', () => false, (li) => +li.dataset.line === line);

  function paint() {
    const s = r.steps[at], next = r.steps[at + 1], wrong = diff && at === last, now = after(at + 1), over = at === last && !diff;
    $('[data-at]').value = String(at);
    $('[data-clock]').textContent = `clock ${en(over ? r.clocks : s.clock + 1)}`;
    $('[data-back]').disabled = at === 0;
    $('[data-step]').disabled = $('[data-next]').disabled = at === last;
    const line = lineAt(s.pc);
    mark('[data-c]', 'li', (li) => line && +li.dataset.n === line, (li) => !line && +li.dataset.n === now.line);
    mark('[data-asm]', 'li[data-pc]', (li) => +li.dataset.pc === s.pc, (li) => line && +li.dataset.line === line);
    const say = $('[data-say]');
    say.className = `cpu-say${wrong ? ' bad' : over ? ' good' : ''}`;
    say.textContent = wrong ? whatWentWrong(diff, r, b, s, { full: true, names: abiNames }) : `${tell(s, next)}${over ? ` ${p.ends} ${en(r.clocks)} clocks and ${en(r.steps.length)} instructions in all.` : ''}`;
    const used = new Set([1, 2, ...r.steps.map((x) => x.rd).filter(Boolean)]);
    $('[data-regs]').innerHTML = [...used].sort((x, y) => x - y).map((i) => `<div class="${s.rd === i ? 'is-new' : ''}" title="x${i}"><span>${ABI[i]}</span><b>${s.rd === i ? `<i>${i === 1 ? hex(now.regs[i]) : value(now.regs[i])}</i>` : i === 1 ? hex(now.regs[i]) : value(now.regs[i])}</b></div>`).join('');
    $('[data-vars]').innerHTML = b.vars.map(([a, size, name]) => {
      const bytes = Array.from({ length: size }, (_, i) => ((now.mem.get((a + i) & ~3) ?? 0) >>> (8 * ((a + i) & 3))) & 255);
      const list = p.id === 'total' ? Array.from({ length: size / 4 }, (_, i) => show(now.mem.get(a + 4 * i))).join(', ') : `"${esc(String.fromCharCode(...bytes.filter((x) => x > 31)))}"`;
      return `<div class="wide" title="${hex(a)}, ${size} bytes"><span>${esc(name)}</span><b>${list}</b></div>`;
    }).join('');
    const sp = now.regs[2] || STACK, words = [];
    for (let a = sp; a < STACK; a += 4) words.push(a);
    $('[data-depth]').textContent = words.length ? `${4 * words.length} bytes deep` : 'empty';
    const saved = s.store?.addr >= sp ? s.store.addr & ~3 : -1;
    $('[data-stack]').innerHTML = words.map((a) => `<div class="${a === saved ? 'is-new' : ''}${now.who.has(a) ? '' : ' is-x'}"><span>${hex(a)}${a === sp ? ' <em>sp</em>' : ''}</span><b>${now.who.has(a) ? (now.who.get(a).endsWith(': ra') ? hex(now.mem.get(a)) : value(now.mem.get(a))) : '·'}</b><span>${now.who.get(a) ?? 'not used'}</span></div>`).join('') || '<p>nothing on it</p>';
    $('[data-con]').textContent = (over ? r.out : s.dev.out) || ' ';
  }

  function load() {
    pause();
    p = cProgram($('[data-program]').value); b = p.builds[$('[data-level]').value];
    r = runSoc(b, { full: true });
    diff = run ? firstSocDifference(r, run(b, r.clocks)) : null;
    last = lastStep(diff, r); at = 0;
    const has = new Set(b.lines);
    $('[data-c]').innerHTML = p.source.trimEnd().split('\n').map((l, i) => `<li data-n="${i + 1}">${has.has(i + 1) ? `<button type="button" title="Which instructions is this?">${esc(l) || ' '}</button>` : `<span>${esc(l) || ' '}</span>`}</li>`).join('');
    $('[data-asm]').innerHTML = b.words.map((w, i) => { const f = b.funcs.find(([a]) => a === 4 * i); return `${f ? `<li class="cb-f">${esc(f[1])}</li>` : ''}<li data-pc="${4 * i}" data-line="${b.lines[i]}"><span class="cpu-a">${(4 * i).toString(16).padStart(3, '0')}</span><span>${esc(text(w, 4 * i))}</span></li>`; }).join('');
    $('[data-at]').max = String(last);
    $('[data-var-box]').hidden = !b.vars.length;
    $('[data-con-box]').hidden = !r.out;
    paint();
  }
  const pause = () => { clearTimeout(timer); timer = 0; $('[data-play]').textContent = 'Play'; };
  const move = (n) => { const to = Math.max(0, Math.min(last, n)); if (to !== at) { at = to; paint(); } };
  $('[data-step]').addEventListener('click', () => { pause(); move(at + 1); });
  $('[data-back]').addEventListener('click', () => { pause(); move(at - 1); });
  $('[data-next]').addEventListener('click', () => { pause(); const from = lineAt(r.steps[at].pc); let n = at + 1; while (n < last && (lineAt(r.steps[n].pc) === from || !lineAt(r.steps[n].pc))) n++; move(n); });
  $('[data-at]').addEventListener('input', (e) => { pause(); move(+e.target.value); });
  $('[data-play]').addEventListener('click', () => {
    if (timer) return pause();
    if (at === last) { at = 0; paint(); }
    $('[data-play]').textContent = 'Pause';
    const tick = () => { if (!root.isConnected || at >= last) return pause(); move(at + 1); timer = setTimeout(tick, last > 200 ? 120 : 420); };
    timer = setTimeout(tick, 300);
  });
  $('[data-c]').addEventListener('click', (e) => { const li = e.target.closest('button')?.parentElement; if (li) { pause(); lookAt(+li.dataset.n); $('[data-say]').className = 'cpu-say'; const n = b.lines.filter((l) => l === +li.dataset.n).length; $('[data-say]').textContent = `Line ${li.dataset.n} became ${n} instruction${n === 1 ? '' : 's'}. They’re marked on the other side.`; } });
  for (const s of ['[data-program]', '[data-level]']) $(s).addEventListener('change', load);
  $('[data-program]').value = program; $('[data-level]').value = String(level);
  $('.cb-asm .caps').title = compiler;
  load();
  return { stop: pause };
}
