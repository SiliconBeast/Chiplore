// The bench of unit 4: a program on the little chip, one instruction or interrupt at a time.
// Who is running (the main program or the handler), when the CPU stands still, what the timer is
// waiting for, and the letters on their way out.
// With `run` it runs the learner's design first and stops where it goes wrong. Without it (the
// lesson) it shows the model.
import { CSR_NAMES, decodeCsr, disasm } from '../lib/riscv/isa.js';
import { firstSocDifference, ROOM, runSoc } from '../lib/riscv/soc.js';
import { socPrograms } from '../lib/riscv/programs.js';
import { hex, show } from '../lib/riscv/narrate.js';
import { mountShell } from './cpu-shell.js';

const LANES = [['main', 'Main program'], ['handler', 'Handler'], ['still', 'Standing still'], ['ask', 'Timer asking'], ['line', 'Serial line']];
const letter = (n) => (n === 32 ? 'a space' : n > 32 && n < 127 ? `'${String.fromCharCode(n)}'` : `character ${n}`);
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const en = (n) => n.toLocaleString('en');

/** Runs of true in a list of booleans, as [from, to). */
export function spans(list) {
  const out = [];
  list.forEach((v, i) => { if (!v) return; if (out.at(-1)?.[1] === i) out.at(-1)[1] = i + 1; else out.push([i, i + 1]); });
  return out;
}

/** Whose instruction was the last to leave Execute, clock by clock. */
export function owners(r) {
  const who = new Array(r.clocks).fill(false);
  r.steps.forEach((s, i) => { if (s.handler) who.fill(true, s.clock, Math.min(r.clocks, r.steps[i + 1]?.clock ?? r.clocks)); });
  return who;
}

/** Where a design parted from the model, in words. here: the instruction that's on show. names: turn x10 into a0? */
export function whatWentWrong(diff, r, prog, here, { full = false, names = (t) => t } = {}) {
  if (diff.port === 'out') return `Everything finished, but the serial line sent "${diff.got}". It should be "${diff.want}".`;
  if (diff.port === 'led') return `Everything finished, but the LEDs show ${diff.got ?? 'x'}. They should show ${diff.want}.`;
  if (diff.port === 'ram') return `Everything finished, but memory at ${hex(diff.addr)} holds ${diff.got === null ? 'x' : show(diff.got)}. It should be ${show(diff.want)}.`;
  const at = r.retired[diff.at], text = names(disasm(prog.words[at.pc >>> 2] ?? 0x13, at.pc, full)), where = here?.pc === at.pc ? 'It goes wrong here' : 'It goes wrong around here';
  if (diff.port === 'clock') return `${where}: the ${text} at ${hex(at.pc)} should finish on clock ${diff.want + 1}, and ${diff.got === null ? 'it never did' : `yours finished on clock ${diff.got + 1}`}.`;
  if (diff.port === 'pc') return `${where}: the next instruction to finish should be the ${text} at ${hex(at.pc)}. Yours finished ${diff.got === null ? 'an unknown one' : `the one at ${hex(diff.got)}`}.`;
  if (diff.port === 'rd') return `${where}: the ${text} at ${hex(at.pc)} should write ${diff.want === null ? 'no register' : names(`x${diff.want}`)}, and yours writes ${diff.got === null ? 'none' : names(`x${diff.got}`)}.`;
  return `${where}: the ${text} at ${hex(at.pc)} gives ${diff.got === null ? 'x' : show(diff.got)}, and it should be ${show(diff.want)}.`;
}
/** The step to stop at: the one that goes wrong, or the last. */
export function lastStep(diff, r) {
  if (!diff || ['ram', 'out', 'led'].includes(diff.port)) return r.steps.length - 1;
  // The nth instruction to finish is the nth step that isn't a trap.
  let n = -1;
  const at = r.steps.findIndex((s) => s.kind === 'inst' && ++n === diff.at);
  return at >= 0 ? at : r.steps.length - 1;
}

const count = (n, what) => `${n.toLocaleString('en')} ${what}${n === 1 ? '' : 's'}`;

/**
 * @param {HTMLElement} root
 * @param {{ run?: (prog: any, clocks: number) => any, program?: string }} [o]
 *   run: the learner's design on a program, as { retired, ram, out, led }.
 */
export function mountSocBench(root, { run, program = 'ticks' } = {}) {
  let prog, r, ends = '', diff = null;
  const shell = mountShell(root, { programs: socPrograms, program, compile, paint, unit: 'step', traps: true });
  root.classList.add('socbench');
  shell.$('[data-fig]').innerHTML = `
    <div class="sb-lanes" role="img" data-lanes></div>
    <p class="pv-tally mono" data-tally></p>
    <div class="sb-state">
      <table class="cpu-t"><thead><tr><th>trap register</th><th></th></tr></thead><tbody data-csrs></tbody></table>
      <table class="cpu-t"><thead><tr><th>device</th><th></th></tr></thead><tbody data-devs></tbody></table>
    </div>`;

  async function compile(next, msg) {
    prog = next; ends = msg;
    r = runSoc(prog);
    diff = run ? firstSocDifference(r, run(prog, r.clocks)) : null;
    const last = lastStep(diff, r);
    const who = owners(r), lists = { main: who.map((h) => !h), handler: who, still: r.waits, ask: r.irqs, line: r.sending };
    shell.$('[data-lanes]').innerHTML = LANES.map(([id, name]) => `<span>${name}</span><svg class="${id}" viewBox="0 0 ${r.clocks} 10" preserveAspectRatio="none" aria-hidden="true">${spans(lists[id]).map(([a, b]) => `<rect x="${a}" y="2" width="${b - a}" height="6" />`).join('')}</svg>`).join('') + '<i data-now></i>';
    shell.$('[data-lanes]').setAttribute('aria-label', `${en(r.clocks)} clocks. The handler ran ${r.steps.filter((s) => s.kind === 'trap').length} times, and the CPU stood still for ${en(r.waits.filter(Boolean).length)} clocks.`);
    return { last, mem: false, con: r.out.length > 0 };
  }

  function tell(s, i) {
    const d = s.dev;
    if (s.kind === 'trap') return `Interrupt. The clock is at ${en(d.count)} and the alarm was set for ${en(d.compare)}. The ${disasm(prog.words[s.pc >>> 2] ?? 0x13, s.pc)} at ${hex(s.pc)} is thrown out before it does anything, and mepc remembers it. Interrupts go off, and the CPU goes to ${hex(s.csr.mtvec)}.`;
    const text = disasm(s.word, s.pc), sys = decodeCsr(s.word);
    if (sys?.name === 'mret') return `mret. Back to ${hex(s.csr.mepc)}, and interrupts are ${s.csr.mie ? 'on' : 'off'}, as they were before.`;
    if (sys) return `${text}. ${CSR_NAMES[sys.csr] ?? 'That register'} ${s.rd ? `was ${hex(s.value)}, which goes to x${s.rd}` : 'changes, and nobody asked for the old value'}.`;
    const at = s.store?.addr ?? s.load;
    let still = 0;
    if (at & 0x1000) while (r.waits[s.clock + 1 + still]) still++;
    const waited = still ? ` The CPU stands still for ${still} ${still === 1 ? 'clock' : 'clocks'}.` : '';
    if (s.store && at & 0x1000) {
      const v = s.store.value, dev = at & 0x30;
      return `${text}. ${dev === 0 ? `${letter(v & 255)[0].toUpperCase()}${letter(v & 255).slice(1)} goes into the queue.` : dev === 0x20 ? `The LEDs show ${v & 31}.` : (at & 4) ? `The alarm is set for ${en(v)}.` : `The clock is set to ${en(v)}.`}${waited}`;
    }
    if (s.store) return `${text}. ${show(s.store.value)} goes to ${hex(at)}.`;
    if (s.load !== null) return `${text}. ${show(s.value)} comes from ${at & 0x1000 ? { 0: 'the serial port', 0x10: 'the timer', 0x20: 'the LEDs' }[at & 0x30] ?? 'nowhere' : hex(at)}.${waited}`;
    if (s.rd) return `${text}. x${s.rd} is ${show(s.value)}.`;
    const next = r.steps[i + 1];
    return `${text}.${next && next.kind === 'inst' ? (next.pc === s.pc + 4 ? ' It doesn’t jump.' : ` It goes to ${hex(next.pc)}.`) : ''}`;
  }

  function paint(at, last) {
    const s = r.steps[at], over = at === last && !diff, d = s.dev, c = s.csr, seen = r.steps.slice(0, at + 1);
    shell.$('[data-now]').style.setProperty('--at', String((s.clock + 0.5) / r.clocks));
    const end = over ? r.clocks : s.clock + 1;
    shell.$('[data-tally]').textContent = [`clock ${en(end)}`, count(seen.filter((x) => x.kind === 'trap').length, 'interrupt'), `${count(r.waits.slice(0, end).filter(Boolean).length, 'clock')} standing still`].join('   ');
    const rows = (list) => list.map(([k, v, on]) => `<tr class="${on ? 'is-on' : ''}"><td>${k}</td><td>${v}</td></tr>`).join('');
    const from = c.mepc >>> 2;
    shell.$('[data-csrs]').innerHTML = rows([
      ['mstatus', `interrupts ${c.mie ? 'on' : 'off'}, before that ${c.mpie ? 'on' : 'off'}`, s.kind === 'trap'],
      ['mie', c.mtie ? 'the timer may interrupt' : 'nobody may interrupt'],
      ['mtvec', hex(c.mtvec)],
      ['mepc', `${hex(c.mepc)}${c.mcause ? `, the ${esc(disasm(prog.words[from] ?? 0x13, c.mepc))}` : ''}`, s.kind === 'trap'],
      ['mcause', `${hex(c.mcause)}${c.mcause === 0x80000007 ? ', the timer' : ''}`, s.kind === 'trap'],
    ]);
    const away = d.compare - d.count;
    shell.$('[data-devs]').innerHTML = rows([
      ['count', en(d.count)],
      ['compare', d.compare === 0xffffffff ? 'never' : `${en(d.compare)}, ${away > 0 ? `in ${en(away)}` : '<b class="ask">asking</b>'}`],
      ['queue', `<span class="sb-q">${Array.from({ length: ROOM }, (_, i) => `<span>${i < d.queue.length ? esc(d.queue[i] === 32 ? '␣' : String.fromCharCode(d.queue[i])) : '·'}</span>`).join('')}</span>`],
      ['serial line', d.sending ? 'sending' : 'free'],
      ['LEDs', `<span class="sb-led" role="img" aria-label="${d.led}">${[4, 3, 2, 1, 0].map((b) => `<i class="${(d.led >> b) & 1 ? 'on' : ''}"></i>`).join('')}</span>`],
    ]);
    if (diff && at === last) shell.say(whatWentWrong(diff, r, prog, s), 'bad');
    else {
      const total = !over ? '' : r.done ? ` ${ends ? `${ends} ` : ''}${en(r.clocks)} clocks in all.` : ` After ${en(r.clocks)} clocks it’s still going, so we stopped it.`;
      shell.say(tell(s, at) + total, over && r.done ? 'good' : '');
    }
    shell.mark(s.pc >>> 2);
    const regs = new Array(32).fill(null), used = new Set(r.steps.map((x) => x.rd).filter(Boolean));
    for (const x of seen.slice(0, -1)) if (x.rd) regs[x.rd] = x.value;
    const change = s.rd ? { at: s.rd, to: s.value } : null;
    if (over && change) regs[s.rd] = s.value;
    shell.regs(regs, used, over ? null : change);
    shell.con(over ? r.out : d.out);
  }
  return { ready: shell.start(), stop: shell.stop };
}
