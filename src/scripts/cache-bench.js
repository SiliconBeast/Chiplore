// The cache bench: a program, one load or store at a time. Which line it looks in, whether it
// hits, what gets pushed out, and the clocks it all adds up to.
// With `sim` it runs the learner's design first (their cache alone, or their whole CPU) and stops
// at the first access that goes wrong. Without it (the lessons) it shows the model.
import { disasm } from '../lib/riscv/isa.js';
import { runCached } from '../lib/riscv/cache.js';
import { checkCache, firstCachedDifference, runCachedDesign } from '../lib/riscv/cached-design.js';
import { cachePrograms, pipePrograms } from '../lib/riscv/programs.js';
import { hex, show } from '../lib/riscv/narrate.js';
import { still } from '../lib/explorables/kit.js';
import { mountShell, startRam } from './cpu-shell.js';

const PROGRAMS = [pipePrograms.find((p) => p.id === 'list'), ...cachePrograms];
const many = (n, one, more = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : more}`;

/**
 * @param {HTMLElement} root
 * @param {{ sim?: () => any, unit?: boolean, program?: string, ways?: boolean, policy?: boolean }} [o]
 *   unit: `sim` is a cache on its own. ways, policy: show a switch for it.
 */
export function mountCacheBench(root, { sim, unit = false, program = 'list', ways = false, policy = false } = {}) {
  const opt = { ways: 1, policy: 'through' };
  let prog, r, none, ends = '', diff = null, stopAt = 0;
  const shell = mountShell(root, {
    programs: PROGRAMS, program, compile, paint, unit: 'access',
    extra: `${ways ? '<label class="cpu-pick"><span class="caps">Ways</span> <select data-ways><option value="1">one</option><option value="2">two</option></select></label>' : ''}${policy ? '<label class="cpu-pick"><span class="caps">Stores</span> <select data-policy><option value="through">write-through</option><option value="back">write-back</option></select></label>' : ''}`,
  });
  root.classList.add('cachebench');
  shell.$('[data-fig]').innerHTML = '<p class="cb-addr mono" data-addr></p><table class="cpu-t cb-lines"><thead data-head></thead><tbody data-lines></tbody></table><p class="pv-tally mono" data-tally></p>';
  shell.$('[data-ways]')?.addEventListener('change', (e) => { opt.ways = Number(e.target.value); shell.rerun(); });
  shell.$('[data-policy]')?.addEventListener('change', (e) => { opt.policy = e.target.value; shell.rerun(); });

  async function compile(next, msg) {
    prog = next; ends = msg;
    r = runCached(prog, { cache: opt });
    none = runCached(prog, { cache: null }).clocks;
    diff = null; stopAt = Math.max(0, r.accesses.length - 1);
    if (sim && unit) { diff = checkCache(sim(), prog, r.accesses); if (diff) stopAt = diff.at; } else if (sim) {
      diff = firstCachedDifference(r, runCachedDesign(sim(), prog, r.clocks));
      if (diff) { const when = r.retired[diff.at].clock; stopAt = Math.max(0, r.accesses.findLastIndex((a) => a.clock <= when)); }
    }
    return { last: stopAt, mem: false, con: r.out.length > 0 };
  }

  function wrong(a) {
    if (unit) {
      if (diff.port === 'wait') return diff.got === null ? 'It goes wrong here: your cache never lets go of stall.' : `It goes wrong here: your cache made the CPU wait ${many(diff.got, 'clock')}, and it should be ${diff.want}.`;
      return `It goes wrong here: rdata was ${diff.got === null ? 'unknown (x)' : show(diff.got)}, and it should be ${show(diff.want)}.`;
    }
    const m = r.retired[diff.at], text = disasm(prog.words[m.pc >>> 2] ?? 0, m.pc), near = a ? 'It goes wrong around here. ' : '';
    if (diff.port === 'clock') return `${near}The ${text} at ${hex(m.pc)} should finish on clock ${diff.want + 1}, and ${diff.got === null ? 'it never did' : `yours finished on clock ${diff.got + 1}`}.`;
    if (diff.port === 'pc') return `${near}The next instruction to finish should be the ${text} at ${hex(m.pc)}. Yours finished ${diff.got === null ? 'an unknown one' : `the one at ${hex(diff.got)}`}.`;
    if (diff.port === 'ram') return `Everything finished, but memory at ${hex(diff.addr)} holds ${diff.got === null ? 'x' : show(diff.got)}. It should be ${show(diff.want)}.`;
    return `${near}The ${text} at ${hex(m.pc)} should write ${show(m.value ?? 0)} to x${m.rd ?? 0}. Yours wrote ${d(diff)}.`;
  }
  const d = (x) => (x.got === null ? 'nothing it should' : x.port === 'rd' ? `to x${x.got}` : show(x.got));

  function tell(a) {
    const what = `${a.we ? 'Store' : 'Load'} ${a.we ? `${show(a.value)} to` : 'from'} ${hex(a.addr)}. `, where = `line ${a.index}`;
    if (a.we && opt.policy === 'through') return `${what}${a.hit ? `${hex(a.base)} is in ${where}, so the copy changes too.` : 'That line isn’t here, so the cache stays as it is.'} It goes to memory either way, and the CPU waits ${a.wait} clocks.`;
    if (a.hit) return `${what}Hit in ${where}${a.we ? '. It’s only changed here for now, and memory doesn’t know yet' : ', in the same clock'}.`;
    const out = a.evict === null ? '' : a.saved ? ` The changed line from ${hex(a.evict)} has to be saved first.` : ` It pushes out the line from ${hex(a.evict)}.`;
    return `${what}Miss. Four words come in from ${hex(a.base)} to ${where}.${out} ${a.wait} clocks of waiting.`;
  }

  function paint(at, last, animate) {
    const a = r.accesses[at], seen = r.accesses.slice(0, at + 1), over = at === last && !diff;
    const ram = startRam(prog);
    for (const s of seen) if (s.we) ram.set(s.addr, s.value);
    if (!a) {
      shell.$('[data-addr]').textContent = ''; shell.$('[data-lines]').innerHTML = ''; shell.$('[data-head]').innerHTML = ''; shell.$('[data-tally]').textContent = '';
    } else {
      const bits = (v, n) => v.toString(2).padStart(n, '0'), ib = Math.log2(8 / opt.ways);
      shell.$('[data-addr]').innerHTML = `<span>${a.we ? 'store' : 'load'} <b>${hex(a.addr)}</b></span><span>tag <b>${bits(a.tag, 9 - ib)}</b></span><span class="i">line <b>${bits(a.index, ib)}</b></span><span class="w">word <b>${bits(a.word, 2)}</b></span>`;
      shell.$('[data-head]').innerHTML = '<tr><th>line</th><th>holds</th><th>00</th><th>01</th><th>10</th><th>11</th></tr>';
      shell.$('[data-lines]').innerHTML = a.after.flatMap((set, i) => set.map((l, w) => {
        const here = i === a.index && w === a.way, base = l.valid ? (l.tag * a.after.length + i) * 16 : 0;
        const words = [0, 1, 2, 3].map((k) => {
          const hot = here && k === a.word;
          return `<td class="${here && a.filled ? 'is-in' : ''}${hot ? ' is-hot' : ''}">${l.valid ? show(ram.get(base + 4 * k) ?? 0) : '·'}</td>`;
        }).join('');
        return `<tr class="${i === a.index ? 'is-on' : ''}${here && a.filled ? ' is-new' : ''}"><td>${bits(i, ib)}${opt.ways > 1 ? ` ${'ab'[w]}` : ''}</td><td>${l.valid ? hex(base) : 'empty'}${l.dirty ? ' <i>changed</i>' : ''}</td>${words}</tr>`;
      })).join('');
      if (animate && !still()) shell.$('.is-new')?.querySelectorAll('.is-in').forEach((td, k) => td.animate([{ opacity: 0, transform: 'translateX(12px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: 90 * k, fill: 'backwards', easing: 'cubic-bezier(.2,.8,.2,1)' }));
      const hits = seen.filter((s) => s.hit).length, waited = seen.reduce((n, s) => n + s.wait, 0);
      shell.$('[data-tally]').textContent = [`${hits} of ${seen.length} hit`, `${many(waited, 'clock')} waiting`, `${many(seen.reduce((n, s) => n + s.traffic, 0), 'word')} moved`].join('   ');
    }
    if (diff && at === last) shell.say(`${wrong(a)}${a ? ` (${tell(a)})` : ''}`, 'bad');
    else {
      // With write-back the program can end before memory has heard about it.
      const ending = a?.after.flat().some((l) => l.dirty) ? 'The changed lines are still only in the cache.' : ends;
      const total = over ? ` ${ending ? `${ending} ` : ''}${r.clocks.toLocaleString('en')} clocks in all. Without a cache it’s ${none.toLocaleString('en')}, and with a memory as fast as the CPU ${r.ideal.toLocaleString('en')}.` : '';
      shell.say(a ? tell(a) + total : `This program never touches data memory, so the cache has nothing to do. ${r.clocks} clocks.`, over ? 'good' : '');
    }
    shell.mark(a ? a.pc >>> 2 : -1);
    const regs = new Array(32).fill(null), used = new Set(), upTo = over ? Infinity : a ? a.clock : Infinity;
    for (const x of r.retired) if (x.rd) { used.add(x.rd); if (x.clock < upTo) regs[x.rd] = x.value; }
    shell.regs(regs, used, a && !a.we && a.rd && !over ? { at: a.rd, to: a.value } : null);
    shell.con(over || !r.out ? r.out : '');
  }
  return { ready: shell.start(), stop: shell.stop };
}
