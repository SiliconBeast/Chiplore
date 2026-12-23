// Payoffs for the CPU capstone.
//   alu      stage 1: two numbers, and all ten answers at once
//   regs     stage 2: a register file you clock by hand
//   imm      stage 3: an instruction's bits, wired to where your block puts them
//   next     stage 4: two values, and which branches would go
//   control  stage 5: the datapath, lit by your control signals
//   cpu      stage 6: whole programs, a clock at a time
// And for the pipeline that follows it:
//   conveyor stage 1: four of the learner's registers in a row, with hold and flush
//   bare     stage 2: programs on five stages with nothing looking out for hazards
//   forward  stage 3: one operand, three places it could come from
//   hazard   stage 4: two instructions, and what the learner's block does about them
//   pipe     stage 5: programs again, five at once
// And for the cache after that:
//   tags     stage 1: look an address up, or fill its line
//   refill   stage 2: one miss, clock by clock
//   cache    stage 3: the loads and stores of a program, on their cache alone
//   wait     stage 4: programs on a CPU that keeps getting stopped
//   cached   stage 5: programs on the CPU and the cache together
// And for the chip around the CPU:
//   queue    stage 1: push letters in, take them out, on the learner's queue
//   bridge   stage 2: one transfer, signal by signal, with a device as slow as you like
//   timer    stage 3: set an alarm and let the clocks go by
//   csr      stage 4: an interrupt and the way back, by hand
//   trap     stage 5: programs on the CPU, with the devices played by the model
//   soc      stage 6: programs on the whole chip
// And to run C on it:
//   loadb    stage 1: a word, an address, and the learner's picker
//   storeb   stage 2: a register, four lanes, and who writes
//   cause    stage 3: the timer, an ecall or an ebreak, and what mcause says
//   rv32i    stage 4: compiled C programs, and the official tests
import '../../styles/cpu.css';
import { Live } from '../../lib/capstone/live.js';
import { ALU_NAMES, CSR_NAMES, controls, step, u32 } from '../../lib/riscv/isa.js';
import { assemble } from '../../lib/riscv/asm.js';
import { hex, show } from '../../lib/riscv/narrate.js';
import { mountCpuBench } from '../cpu-bench.js';
import { mountBits } from '../cpu-bits.js';
import { mountDatapath } from '../cpu-datapath.js';
import { mountPipeBench } from '../pipe-bench.js';
import { mountCacheBench } from '../cache-bench.js';
import { mountSocBench } from '../soc-bench.js';
import { mountCBench } from '../c-bench.js';
import { mountLanes } from '../byte-lanes.js';
import { drawWave } from '../bus-wave.js';
import { runOfficial, runSocDesign, runTrapDesign } from '../../lib/riscv/soc.js';
import { officialTests } from '../../lib/riscv/compiled.js';
import { runStalled } from '../../lib/riscv/cached-design.js';
import { runModel } from '../../lib/riscv/computer.js';
import { runPipe } from '../../lib/riscv/pipeline.js';
import { programs } from '../../lib/riscv/programs.js';
import { Simulator } from '../../sim/index.js';
import { bench, note, num } from './util.js';

/** 12, -1, 0xff to 32 bits, or null. */
function parse(s) {
  s = s.trim().replace('−', '-');
  if (!/^(-?\d+|0x[\da-f]+)$/i.test(s)) return null;
  const n = Number(s);
  return n < -(2 ** 31) || n >= 2 ** 32 ? null : u32(n);
}
/** Wire up text inputs named data-in="a"; calls paint(values) whenever they all parse. */
function inputs(box, paint) {
  const els = [...box.querySelectorAll('[data-in]')];
  const go = () => {
    const vals = {};
    for (const e of els) { const v = parse(e.value); e.setAttribute('aria-invalid', String(v === null)); if (v === null) return; vals[e.dataset.in] = v; }
    paint(vals);
  };
  els.forEach((e) => e.addEventListener('input', go));
  return go;
}
const field = (name, label, v) => `<label>${label}<input type="text" data-in="${name}" value="${v}" spellcheck="false" autocomplete="off" inputmode="text" /></label>`;
const bothOf = (r, clock, outputs) => [r.traces.user.sim, r.traces.ref.sim].map((sim) => new Live(sim, { clock, outputs }));

function alu(box, r) {
  const ops = [0, 8, 1, 2, 3, 4, 5, 13, 6, 7];
  let sel = 0;
  box.innerHTML = `
    <p class="quiet pay-lead">Type two numbers. Your ALU works out every row at the same time, and <span class="mono">op</span> only picks which one gets out. Click a row to pick it.</p>
    <div class="cpu-in">${field('a', 'a', '-20')}${field('b', 'b', '3')}</div>
    <table class="cpu-t"><thead><tr><th>op</th><th></th><th>yours</th><th>in hex</th></tr></thead><tbody data-rows></tbody></table>
    <p class="mon-note" data-note role="status"></p>`;
  const [mine, ours] = bothOf(r, null, ['y']);
  const paint = ({ a, b }) => {
    let wrong = 0;
    box.querySelector('[data-rows]').innerHTML = ops.map((op, i) => {
      const y = num(mine.eval({ op, a, b }).y), w = num(ours.eval({ op, a, b }).y);
      if (y !== w) wrong++;
      return `<tr class="${i === sel ? 'is-on' : ''}"><td>${op.toString(2).padStart(4, '0')}</td><td><button type="button" data-i="${i}" aria-pressed="${i === sel}">${ALU_NAMES[op]}</button></td><td class="${y !== w ? 'wrong' : ''}">${show(y)}${y !== w ? `, should be ${show(w)}` : ''}</td><td>${hex(y)}</td></tr>`;
    }).join('');
    const y = num(mine.eval({ op: ops[sel], a, b }).y);
    note(box.querySelector('[data-note]'), wrong ? `${wrong} of the ten ${wrong === 1 ? 'is' : 'are'} wrong for these two numbers.` : `With op ${ops[sel].toString(2).padStart(4, '0')}, y is ${show(y)}. The other nine answers are thrown away.`, wrong ? 'bad' : 'good');
  };
  const go = inputs(box, paint);
  box.querySelector('[data-rows]').addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (!b) return; sel = +b.dataset.i; go(); box.querySelector(`[data-i="${sel}"]`).focus(); });
  go();
}

function regs(box, r) {
  let port = 'rs1';
  const at = { rs1: 5, rs2: 0 };
  box.innerHTML = `
    <p class="quiet pay-lead">Write a number, then click registers to read them. Try writing x0.</p>
    <div class="cpu-in">${field('rd', 'write to x', '5')}${field('wdata', 'the number', '1234')}<button type="button" class="btn sm go" data-clk>Clock edge</button></div>
    <div class="cpu-in"><span class="caps">Clicking sets</span><button type="button" class="btn sm mono" data-port="rs1" aria-pressed="true"></button><button type="button" class="btn sm mono" data-port="rs2" aria-pressed="false"></button></div>
    <div class="cpu-pickregs" data-regs role="group" aria-label="The registers"></div>
    <p class="mon-note" data-note role="status"></p>`;
  const both = bothOf(r, 'clk', ['r1', 'r2']);
  let said = '';
  // Reading is plain logic, so looking at a register costs no clock.
  const read = (l, rs1, rs2) => { const o = l.eval({ clk: 0, we: 0, rs1, rs2 }); return [num(o.r1), num(o.r2)]; };
  const paint = () => {
    let wrong = 0;
    box.querySelector('[data-regs]').innerHTML = Array.from({ length: 32 }, (_, i) => {
      const y = read(both[0], i, i), w = read(both[1], i, i);
      if (w[0] !== null && (y[0] !== w[0] || y[1] !== w[1])) wrong++;
      return `<button type="button" data-x="${i}" aria-pressed="${at.rs1 === i || at.rs2 === i}"><span>x${i}</span>${y[0] === null ? '·' : show(y[0])}</button>`;
    }).join('');
    const [a, b] = read(both[0], at.rs1, at.rs2);
    box.querySelectorAll('[data-port]').forEach((el) => {
      const p = el.dataset.port;
      el.textContent = `${p} = ${at[p]}, ${p === 'rs1' ? 'r1' : 'r2'} = ${show(p === 'rs1' ? a : b)}`;
      el.setAttribute('aria-pressed', String(p === port));
    });
    note(box.querySelector('[data-note]'), wrong ? `${wrong} register${wrong === 1 ? ' reads' : 's read'} back the wrong value.` : said || 'Values from the last check are still in there.', wrong ? 'bad' : said ? 'good' : 'plain');
  };
  let write = null;
  const go = inputs(box, (v) => { write = v; });
  box.querySelector('[data-clk]').addEventListener('click', () => {
    go();
    if (!write) return;
    const rd = write.rd & 31;
    both.forEach((l) => l.cycle({ we: 1, rd, wdata: write.wdata, rs1: at.rs1, rs2: at.rs2 }));
    both.forEach((l) => l.eval({ clk: 0, we: 0 }));
    said = rd ? `The edge put ${show(write.wdata)} in x${rd}.` : 'You wrote to x0, and it still reads 0.';
    paint();
  });
  box.querySelectorAll('[data-port]').forEach((b) => b.addEventListener('click', () => { port = b.dataset.port; paint(); }));
  box.querySelector('[data-regs]').addEventListener('click', (e) => { const b = e.target.closest('[data-x]'); if (!b) return; at[port] = +b.dataset.x; paint(); box.querySelector(`[data-x="${b.dataset.x}"]`).focus(); });
  paint();
}

function next(box, r) {
  const rows = [['beq', 0, '='], ['bne', 1, '≠'], ['blt', 4, '<'], ['bge', 5, '≥'], ['bltu', 6, '<', ', unsigned'], ['bgeu', 7, '≥', ', unsigned']];
  box.innerHTML = `
    <p class="quiet pay-lead">Two register values, and what each instruction would do with them. Which rows change when you make one of them negative?</p>
    <div class="cpu-in">${field('r1', 'r1', '-1')}${field('r2', 'r2', '1')}${field('pc', 'pc', '0x40')}${field('imm', 'imm', '-16')}</div>
    <table class="cpu-t"><thead><tr><th></th><th>asks</th><th>goes?</th><th>your next pc</th></tr></thead><tbody data-rows></tbody></table>
    <p class="mon-note" data-note role="status"></p>`;
  const [mine, ours] = bothOf(r, null, ['next', 'plus4']);
  inputs(box, (v) => {
    let wrong = 0;
    const off = { branch: 0, jal: 0, jalr: 0, funct3: 0 };
    const list = [...rows.map(([n, funct3, q, how = '']) => [n, `r1 ${q} r2${how}`, { ...off, branch: 1, funct3 }]), ['jal', 'nothing', { ...off, jal: 1 }], ['jalr', 'nothing', { ...off, jalr: 1 }]];
    box.querySelector('[data-rows]').innerHTML = list.map(([n, q, c]) => {
      const y = num(mine.eval({ ...v, ...c }).next), w = num(ours.eval({ ...v, ...c }).next);
      if (y !== w) wrong++;
      return `<tr class="${w !== u32(v.pc + 4) ? 'is-on' : ''}"><td>${n}</td><td>${q}</td><td>${n.startsWith('jal') ? 'always' : w !== u32(v.pc + 4) ? 'yes' : 'no'}</td><td class="${y !== w ? 'wrong' : ''}">${hex(y)}${y !== w ? `, should be ${hex(w)}` : ''}</td></tr>`;
    }).join('');
    note(box.querySelector('[data-note]'), wrong ? `${wrong} row${wrong === 1 ? ' goes' : 's go'} to the wrong place.` : 'Every row goes to the right place. The branches come in pairs, and exactly one of each pair goes.', wrong ? 'bad' : 'good');
  })();
}

const SAMPLES = ['add x3, x1, x2', 'addi x3, x1, -1', 'lw x3, 8(x1)', 'sw x2, 8(x1)', 'beq x1, x2, 16', 'jal x1, 32', 'jalr x0, 0(x1)', 'lui x3, 0x12345', 'auipc x3, 0x1'];
function control(box, r) {
  box.innerHTML = `
    <p class="quiet pay-lead">The rest of the CPU, waiting to be told what to do. Pick an instruction and your signals decide which wires light up.</p>
    <div class="cpu-in"><label>Instruction <select data-pick>${SAMPLES.map((s) => `<option>${s}</option>`).join('')}</select></label></div>
    <div class="cpu"><div class="cpu-fig" data-fig></div></div>
    <table class="cpu-t"><tbody data-rows></tbody></table>
    <p class="mon-note" data-note role="status"></p>`;
  box.querySelector('select').parentElement.parentElement.classList.add('cpu');
  const [mine] = bothOf(r, null, undefined);
  const dp = mountDatapath(box.querySelector('[data-fig]'));
  const regs = Array.from({ length: 32 }, () => 0);
  regs[1] = 0x204; regs[2] = 7;
  const paint = (animate) => {
    const text = box.querySelector('[data-pick]').value, [w] = assemble(text).words;
    const s = step(0x40, w, regs, () => 42), want = controls(w);
    const out = mine.eval({ instr: w }), got = Object.fromEntries(Object.keys(want).map((k) => [k, num(out[k])]));
    const bad = Object.keys(want).filter((k) => got[k] !== want[k] && !(k === 'wb' && !want.reg_we));
    // Values are only right when the signals are, so draw the numbers for the right ones and the wires for yours.
    dp.draw(s, { c: got, animate });
    box.querySelector('[data-rows]').innerHTML = Object.keys(want).map((k) => `<tr class="${got[k] ? 'is-on' : ''}"><td>${k}</td><td class="${bad.includes(k) ? 'wrong' : ''}">${got[k] ?? 'x'}${k === 'alu_op' && ALU_NAMES[got[k]] ? ` (${ALU_NAMES[got[k]]})` : ''}${bad.includes(k) ? `, should be ${want[k]}` : ''}</td></tr>`).join('');
    note(box.querySelector('[data-note]'), bad.length ? `For ${text}, ${bad.join(', ')} ${bad.length === 1 ? 'is' : 'are'} wrong.` : `Right for ${text}. The grey wires still carry something. Nobody is listening to them.`, bad.length ? 'bad' : 'good');
  };
  box.querySelector('[data-pick]').addEventListener('change', () => paint(true));
  paint(false);
  return dp;
}

/** Another copy of the same design, with its own state. */
const another = (sim) => new Simulator({ modules: { [sim.top]: sim.module } }, { top: sim.top });

function conveyor(box, r) {
  const N = 4, regs = Array.from({ length: N }, () => new Live(another(r.traces.user.sim), { outputs: ['q'] }));
  box.innerHTML = `
    <p class="quiet pay-lead">Four of your registers in a row, like the walls of a pipeline. A new number goes in on every clock. Hold the first two, or empty one, and see what the others do.</p>
    <table class="cpu-t"><thead><tr><th></th>${regs.map((_, i) => `<th>wall ${i + 1}</th>`).join('')}</tr></thead><tbody>
      <tr><td>holds</td><td data-q></td><td data-q></td><td data-q></td><td data-q></td></tr></tbody></table>
    <div class="cpu-in">
      <label><input type="checkbox" data-hold /> hold walls 1 and 2, empty wall 3</label>
      <label><input type="checkbox" data-flush /> empty walls 1 and 2</label>
      <button type="button" class="btn sm go" data-clk>Clock edge</button></div>
    <p class="mon-note" data-note role="status"></p>`;
  let next = 1;
  const at = (s) => box.querySelector(s);
  regs.forEach((l) => l.cycle({ rst: 1, hold: 0, flush: 0, d: 0 }));
  const look = () => regs.map((l) => num(l.eval({ clk: 0, rst: 0 }).q));
  const paint = () => { const q = look(); box.querySelectorAll('[data-q]').forEach((td, i) => { td.textContent = q[i] === null ? 'x' : q[i] === 0 ? 'empty' : String(q[i]); }); return q; };
  at('[data-clk]').addEventListener('click', () => {
    const hold = at('[data-hold]').checked, flush = at('[data-flush]').checked, was = look();
    const want = was.map((_, i) => ((flush && i < 2) || (hold && i === 2) ? 0 : hold && i < 2 ? was[i] : i ? was[i - 1] : next));
    regs.forEach((l, i) => l.cycle({ rst: 0, hold: hold && i < 2 ? 1 : 0, flush: (flush && i < 2) || (hold && i === 2) ? 1 : 0, d: i ? was[i - 1] ?? 0 : next }));
    const fed = next;
    if (!hold || flush) next++;
    const q = paint(), bad = q.findIndex((v, i) => v !== want[i]);
    note(at('[data-note]'), bad >= 0 ? `Wall ${bad + 1} should be ${want[bad] || 'empty'} now.`
      : flush ? `Walls 1 and 2 are empty. ${fed} was thrown away on its way in.` : hold ? `Walls 1 and 2 didn’t move, so ${fed} is still waiting to get in. The numbers past them carried on and left a gap.` : `${fed} went in, and everything moved along one.`, bad >= 0 ? 'bad' : 'good');
  });
  paint();
  note(at('[data-note]'), 'All empty, just after a reset.');
}

function forward(box, r) {
  box.innerHTML = `
    <p class="quiet pay-lead">An instruction in Execute wants a register. Say what the two ahead of it are writing, and see which value your block picks.</p>
    <div class="cpu-in">${field('rs', 'wants x', '5')}${field('m_rd', 'Memory writes x', '5')}${field('w_rd', 'Write back writes x', '5')}</div>
    <table class="cpu-t"><thead><tr><th>where</th><th>register</th><th>value</th><th></th></tr></thead><tbody data-rows></tbody></table>
    <p class="mon-note" data-note role="status"></p>`;
  const [mine, ours] = bothOf(r, null, ['out', 'from']);
  inputs(box, (v) => {
    const rs = v.rs & 31, m = v.m_rd & 31, w = v.w_rd & 31, vals = [rs ? 100 : 0, 300, 200];
    const set = { rs, value: vals[0], m_we: 1, m_rd: m, m_value: 300, w_we: 1, w_rd: w, w_value: 200 };
    const y = mine.eval(set), g = ours.eval(set), from = num(y.from), right = num(g.from), ok = y.out === g.out && y.from === g.from;
    const rows = [[1, 'Memory, one ahead', m], [2, 'Write back, two ahead', w], [0, 'the register file', rs]];
    box.querySelector('[data-rows]').innerHTML = rows.map(([k, name, x]) => `<tr class="${from === k ? 'is-on' : ''}"><td>${name}</td><td>x${x}</td><td>${vals[k]}</td><td>${from === k ? 'picked' : ''}</td></tr>`).join('');
    const why = right === 1 ? (w === rs ? 'Both have an x' + rs + '. The one in Memory comes later in the program, so it’s the newer one.' : `x${rs} is one instruction old and not written yet, so it comes from Memory.`)
      : right === 2 ? `x${rs} is two instructions old, so it’s in Write back.` : rs === 0 ? 'x0 is always 0, whatever anyone writes to it.' : `Nobody ahead is writing x${rs}, so the register file had it right.`;
    note(box.querySelector('[data-note]'), ok ? `out is ${show(num(y.out))}. ${why}` : `out is ${show(num(y.out))}, and it should be ${show(num(g.out))}. ${why}`, ok ? 'good' : 'bad');
  })();
}

const PAIRS = [['lw x5, 0(x1)', 'add x6, x5, x5'], ['lw x5, 0(x1)', 'add x6, x7, x8'], ['lw x5, 0(x1)', 'lui x6, 0x28'], ['lw x5, 0(x1)', 'sw x5, 4(x1)'],
  ['add x5, x1, x2', 'add x6, x5, x5'], ['lw x0, 0(x1)', 'add x6, x0, x1'], ['jal x0, 64', 'add x6, x5, x5'], ['beq x0, x0, 64', 'sw x5, 4(x1)']];
function hazard(box, r) {
  box.innerHTML = `
    <p class="quiet pay-lead">Two instructions in a row, one in Execute and one right behind it in Decode. What does your block do on the next edge?</p>
    <div class="cpu"><div class="cpu-in"><label>Execute, then Decode <select data-pick>${PAIRS.map(([a, b], i) => `<option value="${i}">${a}  then  ${b}</option>`).join('')}</select></label></div></div>
    <table class="cpu-t"><thead><tr><th>signal</th><th>yours</th><th>what it does</th></tr></thead><tbody data-rows></tbody></table>
    <p class="mon-note" data-note role="status"></p>`;
  const [mine, ours] = bothOf(r, null, ['hold', 'flush_d', 'flush_x']);
  const DOES = { hold: ['Fetch and Decode move on', 'Fetch and Decode stay as they are'], flush_d: ['the next instruction comes into Decode', 'what was just fetched is thrown away'], flush_x: ['Decode’s instruction goes into Execute', 'an empty slot goes into Execute'] };
  const paint = () => {
    const [a, b] = PAIRS[+box.querySelector('[data-pick]').value], [aw] = assemble(a).words, [bw] = assemble(b).words, c = controls(aw);
    const set = { d_instr: bw, x_load: c.wb === 1 ? 1 : 0, x_rd: (aw >>> 7) & 31, x_jump: c.jal || c.jalr || c.branch };
    const y = mine.eval(set), g = ours.eval(set), bad = Object.keys(DOES).filter((k) => y[k] !== g[k]);
    box.querySelector('[data-rows]').innerHTML = Object.keys(DOES).map((k) => `<tr class="${y[k] === '1' ? 'is-on' : ''}"><td>${k}</td><td class="${bad.includes(k) ? 'wrong' : ''}">${y[k]}${bad.includes(k) ? `, should be ${g[k]}` : ''}</td><td>${DOES[k][y[k] === '1' ? 1 : 0]}</td></tr>`).join('');
    note(box.querySelector('[data-note]'), bad.length ? `${bad.join(', ')} ${bad.length === 1 ? 'is' : 'are'} wrong for this pair.` : g.hold === '1' ? 'One clock of waiting. After it, forwarding can do the rest.' : g.flush_d === '1' ? 'Two instructions thrown away: this one, and the one being fetched.' : 'No reason to wait, so it doesn’t.', bad.length ? 'bad' : 'good');
  };
  box.querySelector('[data-pick]').addEventListener('change', paint);
  paint();
}

function tags(box, r) {
  box.innerHTML = `
    <p class="quiet pay-lead">Type an address and look it up, or fill its line. The table is what your block should be remembering.</p>
    <div class="cpu-in">${field('addr', 'address', '0x204')}<button type="button" class="btn sm" data-look>Look</button><button type="button" class="btn sm go" data-fill>Fill it</button></div>
    <table class="cpu-t"><thead><tr><th>line</th><th>filled from</th><th>also wanted by</th></tr></thead><tbody data-rows></tbody></table>
    <p class="mon-note" data-note role="status"></p>`;
  const both = bothOf(r, 'clk', ['hit']), input = box.querySelector('input'), held = Array(8).fill(null);
  both.forEach((l) => { l.cycle({ rst: 1, fill: 0, addr: 0 }); l.cycle({ rst: 1 }); });
  const go = (fill) => {
    const a = Number(input.value.trim());
    if (!input.value.trim() || !Number.isInteger(a) || a < 0 || a > 0xffffffff) { input.setAttribute('aria-invalid', 'true'); return note(box.querySelector('[data-note]'), 'Type an address like 0x204.', 'bad'); }
    input.removeAttribute('aria-invalid');
    const line = (a >>> 4) & 7, base = (a & ~15) >>> 0;
    const [y, w] = both.map((l) => l.eval({ clk: 0, rst: 0, fill: 0, addr: a }).hit);
    if (fill) { both.forEach((l) => l.cycle({ rst: 0, fill: 1, addr: a })); held[line] = base; }
    box.querySelector('[data-rows]').innerHTML = held.map((h, i) => `<tr class="${i === line ? 'is-on' : ''}"><td>${i.toString(2).padStart(3, '0')}</td><td>${h === null ? 'empty' : hex(h)}</td><td>${[0x200, 0x280, 0x300, 0x380].map((q) => q + 16 * i).filter((q) => q !== h).slice(0, 3).map((q) => hex(q)).join(', ')}</td></tr>`).join('');
    if (y !== w) return note(box.querySelector('[data-note]'), `hit is ${y}, and it should be ${w}.`, 'bad');
    note(box.querySelector('[data-note]'), `${hex(a)} looks in line ${line}: ${w === '1' ? 'hit' : 'miss'}.${fill ? ` After the clock edge that line holds the four words from ${hex(base)}.` : ''}`, 'good');
  };
  box.querySelector('[data-look]').addEventListener('click', () => go(false));
  box.querySelector('[data-fill]').addEventListener('click', () => go(true));
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(false); });
  go(false);
}

function refill(box, r) {
  box.innerHTML = `
    <p class="quiet pay-lead">One miss from start to finish. Each row is a clock. Pick how long the memory thinks before its first word.</p>
    <div class="cpu-in"><label>First word after <select data-lat>${[2, 4, 8].map((n) => `<option value="${n}">${n} clocks</option>`).join('')}</select></label><label><input type="checkbox" data-gap /> it pauses between words</label></div>
    <table class="cpu-t"><thead><tr><th>clock</th><th>start</th><th>mem_ack</th><th>busy</th><th>take</th><th>word</th><th>last</th></tr></thead><tbody data-rows></tbody></table>
    <p class="mon-note" data-note role="status"></p>`;
  const outs = ['busy', 'take', 'word', 'last'];
  const paint = () => {
    const lat = +box.querySelector('[data-lat]').value, gap = box.querySelector('[data-gap]').checked ? 2 : 1;
    const both = bothOf(r, 'clk', outs), rows = [];
    both.forEach((l) => { l.cycle({ rst: 1, start: 0, mem_ack: 0 }); l.cycle({ rst: 1 }); });
    let bad = 0, taken = 0, over = false;
    for (let c = 0; c < lat + 4 * gap + 1; c++) {
      const beat = c - lat, ack = beat >= 0 && beat % gap === 0 && beat / gap < 4 ? 1 : 0;
      const [y, w] = both.map((l) => l.cycle({ rst: 0, start: over ? 0 : 1, mem_ack: ack }));
      const wrong = outs.map((n) => y[n] !== w[n] && !(n === 'word' && w.busy === '0'));
      bad += wrong.filter(Boolean).length;
      rows.push(`<tr class="${w.take === '1' ? 'is-on' : ''}"><td>${c + 1}</td><td>${over ? 0 : 1}</td><td>${ack}</td>${outs.map((n, i) => { const v = (o) => (n === 'word' ? o.busy === '1' ? num(o[n]) ?? 'x' : '·' : o[n]); return `<td class="${wrong[i] ? 'wrong' : ''}">${v(y)}${wrong[i] ? `, should be ${v(w)}` : ''}</td>`; }).join('')}</tr>`);
      if (w.take === '1') taken++;
      if (w.last === '1') over = true;
    }
    box.querySelector('[data-rows]').innerHTML = rows.join('');
    note(box.querySelector('[data-note]'), bad ? `${bad} of these ${bad === 1 ? 'is' : 'are'} wrong.` : `Four words taken, and the CPU can look again on clock ${rows.length}.`, bad ? 'bad' : 'good');
  };
  for (const s of ['[data-lat]', '[data-gap]']) box.querySelector(s).addEventListener('change', paint);
  paint();
}

const STOPS = [['never', () => false], ['one clock in four', (i) => i % 4 === 3], ['every other clock', (i) => i % 2 === 1], ['nine clocks in ten', (i) => i % 10 !== 9]];
function wait(box, r) {
  box.innerHTML = `
    <p class="quiet pay-lead">The same program on your CPU four times, stopped more and more often. It should take longer and end the same.</p>
    <div class="cpu"><div class="cpu-in"><label>Program <select data-pick>${programs.map((p) => `<option value="${p.id}">${p.title}</option>`).join('')}</select></label></div></div>
    <table class="cpu-t"><thead><tr><th>stopped</th><th>clocks</th><th>of those, standing still</th><th>ends</th></tr></thead><tbody data-rows></tbody></table>
    <p class="mon-note" data-note role="status"></p>`;
  const paint = () => {
    const prog = assemble(programs.find((p) => p.id === box.querySelector('[data-pick]').value).src), want = runModel(prog), base = runPipe(prog).clocks.length;
    let bad = 0;
    box.querySelector('[data-rows]').innerHTML = STOPS.map(([name, f]) => {
      const y = runStalled(another(r.traces.user.sim), prog, f), off = want.regs.findIndex((v, i) => v !== y.regs[i]);
      const ends = !y.done ? 'never' : off > 0 ? `wrong: x${off} is ${show(y.regs[off])}, not ${show(want.regs[off])}` : y.out !== want.out || y.ram.some((v, i) => v !== want.ram[i]) ? 'wrong in memory' : y.clocks - y.waited !== base ? `right, but ${y.clocks - y.waited} clocks of moving, not ${base}` : 'right';
      if (ends !== 'right') bad++;
      return `<tr><td>${name}</td><td>${y.clocks.toLocaleString('en')}</td><td>${y.waited.toLocaleString('en')}</td><td class="${ends === 'right' ? '' : 'wrong'}">${ends}</td></tr>`;
    }).join('');
    note(box.querySelector('[data-note]'), bad ? 'Something moves while it should be standing still, or stands still when it shouldn’t.' : `Take away the standing still and it’s ${base} clocks every time.`, bad ? 'bad' : 'good');
  };
  box.querySelector('[data-pick]').addEventListener('change', paint);
  paint();
}

function queue(box, r) {
  box.innerHTML = `
    <p class="quiet pay-lead">Push letters in from the left, and take them out on the right. Each button is one clock.</p>
    <div class="cpu-in"><button type="button" class="btn sm go" data-in>Push</button><button type="button" class="btn sm" data-out>Take</button><button type="button" class="btn sm" data-both>Both at once</button></div>
    <table class="cpu-t"><thead><tr><th>port</th><th>yours</th></tr></thead><tbody data-rows></tbody></table>
    <p class="mono" data-got></p><p class="mon-note" data-note role="status"></p>`;
  const outs = ['in_ready', 'out_valid', 'out_data'], both = bothOf(r, 'clk', outs);
  let next = 0, got = '', held = '';
  both.forEach((l) => { l.cycle({ rst: 1, in_valid: 0, in_data: 0, out_ready: 0 }); l.cycle({ rst: 1 }); });
  const char = (s) => { const n = num(s); return n === null ? 'x' : String.fromCharCode(n); };
  const go = (push, take, first) => {
    const letter = 65 + (next % 26), now = { rst: 0, in_valid: push, in_data: letter, out_ready: take };
    let told = 'Empty, and ready for the first letter.';
    if (!first) {
      const [, w] = both.map((l) => l.cycle(now)), went = push && w.in_ready === '1', left = take && w.out_valid === '1';
      told = [push && (went ? `${String.fromCharCode(letter)} went in.` : `${String.fromCharCode(letter)} has to wait: there’s no room.`), take && (left ? `${held[0]} came out.` : 'There was nothing to take.')].filter(Boolean).join(' ');
      if (left) { got += held[0]; held = held.slice(1); }
      if (went) { held += String.fromCharCode(letter); next++; }
    }
    const [y, w] = both.map((l) => l.eval({ rst: 0, in_valid: 0, out_ready: 0 }));
    const bad = outs.filter((o) => y[o] !== w[o] && !(o === 'out_data' && w.out_valid === '0'));
    const v = (o, x) => (o === 'out_data' ? (w.out_valid === '0' ? '·' : char(x[o])) : x[o]);
    box.querySelector('[data-rows]').innerHTML = outs.map((o) => `<tr><td>${o}</td><td class="${bad.includes(o) ? 'wrong' : ''}">${v(o, y)}${bad.includes(o) ? `, should be ${v(o, w)}` : ''}</td></tr>`).join('') + `<tr><td>waiting inside</td><td>${held.split('').join(' ') || 'nobody'}</td></tr><tr><td>came out</td><td>${got || 'nothing yet'}</td></tr>`;
    note(box.querySelector('[data-note]'), bad.length ? `${told} But ${bad.join(' and ')} ${bad.length === 1 ? 'is' : 'are'} wrong now.` : told, bad.length ? 'bad' : 'good');
  };
  box.querySelector('[data-in]').addEventListener('click', () => go(1, 0));
  box.querySelector('[data-out]').addEventListener('click', () => go(0, 1));
  box.querySelector('[data-both]').addEventListener('click', () => go(1, 1));
  go(0, 0, true);
}

function bridge(box, r) {
  box.innerHTML = `
    <p class="quiet pay-lead">Your bridge does two transfers in a row. Click a clock to look at it.</p>
    <div class="cpu-in"><label>First <select data-what><option value="store">store 'H' to the serial port</option><option value="load">load from the timer</option></select></label><label>The device needs <select data-waits>${[0, 1, 3].map((n) => `<option value="${n}">${n ? `${n} more ${n === 1 ? 'clock' : 'clocks'}` : 'no extra clocks'}</option>`).join('')}</select></label></div>
    <div data-wave></div><p class="mon-note" data-note role="status"></p>`;
  const outs = ['psel', 'penable', 'pwrite', 'paddr', 'pwdata', 'stall', 'rdata'];
  const rows = [['psel', 'out'], ['penable', 'out'], ['pwrite', 'out'], ['paddr', 'out', 1], ['pwdata', 'out', 1], ['pready', 'back'], ['prdata', 'back', 1], ['stall', ''], ['rdata', '', 1]].map(([key, side, word]) => ({ name: key, key, side, word: !!word }));
  let at = 0;
  const paint = () => {
    const store = box.querySelector('[data-what]').value === 'store', waits = +box.querySelector('[data-waits]').value, both = bothOf(r, 'clk', outs);
    both.forEach((l) => { l.cycle({ rst: 1, valid: 0, we: 0, addr: 0, wdata: 0, pready: 0, prdata: 0 }); l.cycle({ rst: 1 }); });
    const log = [], bad = [];
    const first = store ? { valid: 1, we: 1, addr: 0x1000, wdata: 72 } : { valid: 1, we: 0, addr: 0x1010, wdata: 0 };
    for (const [t, w, answer] of [[first, waits, 412], [{ valid: 1, we: 1, addr: 0x1020, wdata: 5 }, 0, 0], [{ valid: 0, we: 0, addr: 0, wdata: 0 }, -1, 0]]) {
      for (let i = 0; i <= w + 1; i++) {
        const ends = w >= 0 && i === w + 1, i1 = { rst: 0, ...t, pready: ends ? 1 : 0, prdata: ends && !t.we ? answer : 0 };
        const [y, o] = both.map((l) => l.cycle(i1)), c = log.length, sel = o.psel === '1';
        const care = { psel: 1, stall: 1, penable: sel, pwrite: sel, paddr: sel, pwdata: sel && t.we, rdata: ends && !t.we };
        bad.push(outs.filter((n) => care[n] && y[n] !== o[n]));
        const word = (n, f) => (care[n] ? num(y[n]) === null ? 'x' : f(num(y[n])) : null), bit = (n) => (care[n] || n === 'penable' || n === 'pwrite' ? num(y[n]) : 0);
        log[c] = { psel: bit('psel'), penable: bit('penable'), pwrite: bit('pwrite'), stall: bit('stall'), paddr: word('paddr', hex), pwdata: word('pwdata', String), rdata: word('rdata', String), pready: i1.pready, prdata: ends && !t.we ? answer : null, moves: ends,
          say: !t.valid ? 'Nothing to do.' : i === 0 ? 'Setup: the address is out there, and nobody acts yet.' : ends ? 'Access, and the device is ready. The CPU moves on.' : 'Access, and the device needs longer. Nothing may change.' };
      }
    }
    at = Math.min(at, log.length - 1);
    drawWave(box.querySelector('[data-wave]'), { rows, log, at, wrong: (k, c) => bad[c].includes(k), pick: (c) => { at = c; paint(); } });
    const n = bad.flat().length;
    note(box.querySelector('[data-note]'), `Clock ${at + 1}. ${log[at].say}${n ? ` ${bad[at].length ? `Your ${bad[at].join(' and ')} ${bad[at].length === 1 ? 'is' : 'are'} wrong here.` : 'The red ones are wrong.'}` : ''}`, n ? 'bad' : 'good');
  };
  for (const s of ['[data-what]', '[data-waits]']) box.querySelector(s).addEventListener('change', () => { at = 0; paint(); });
  paint();
}

function timer(box, r) {
  box.innerHTML = `
    <p class="quiet pay-lead">Set the alarm and let some clocks go by.</p>
    <div class="cpu-in">${field('n', 'alarm at', '20')}<button type="button" class="btn sm go" data-set>Store it</button><button type="button" class="btn sm" data-run="1">1 clock</button><button type="button" class="btn sm" data-run="10">10 clocks</button></div>
    <table class="cpu-t"><thead><tr><th></th><th>yours</th></tr></thead><tbody data-rows></tbody></table>
    <p class="mon-note" data-note role="status"></p>`;
  const both = bothOf(r, 'clk', ['irq', 'prdata']), idle = { rst: 0, psel: 0, penable: 0, pwrite: 0, paddr: 0, pwdata: 0 };
  both.forEach((l) => { l.cycle({ ...idle, rst: 1 }); l.cycle({ rst: 1 }); });
  const paint = (told) => {
    // Peek at both registers the way the bus would, without a clock edge.
    const [y, w] = both.map((l) => { const at = (paddr) => l.eval({ ...idle, psel: 1, penable: 1, paddr }).prdata; const v = { count: at(0x1010), compare: at(0x1014) }; v.irq = l.eval(idle).irq; return v; });
    const f = (k, v) => (num(v) === null ? 'x' : k === 'compare' && num(v) === 0xffffffff ? 'never' : num(v).toLocaleString('en')), bad = Object.keys(w).filter((k) => y[k] !== w[k]);
    box.querySelector('[data-rows]').innerHTML = Object.keys(w).map((k) => `<tr class="${k === 'irq' && w.irq === '1' ? 'is-on' : ''}"><td>${k}</td><td class="${bad.includes(k) ? 'wrong' : ''}">${f(k, y[k])}${bad.includes(k) ? `, should be ${f(k, w[k])}` : ''}</td></tr>`).join('');
    note(box.querySelector('[data-note]'), bad.length ? `${told} ${bad.join(' and ')} ${bad.length === 1 ? 'is' : 'are'} wrong.` : `${told}${w.irq === '1' ? ' It’s time, and irq stays up until somebody moves the alarm.' : ''}`, bad.length ? 'bad' : 'good');
  };
  box.querySelectorAll('[data-run]').forEach((b) => b.addEventListener('click', () => { const n = +b.dataset.run; for (let i = 0; i < n; i++) both.forEach((l) => l.cycle(idle)); paint(`${n} ${n === 1 ? 'clock' : 'clocks'} later.`); }));
  box.querySelector('[data-set]').addEventListener('click', () => {
    const e = box.querySelector('input'), v = parse(e.value);
    e.setAttribute('aria-invalid', String(v === null));
    if (v === null) return note(box.querySelector('[data-note]'), 'Type a number, like 20.', 'bad');
    const t = { ...idle, psel: 1, pwrite: 1, paddr: 0x1014, pwdata: v };
    both.forEach((l) => { l.cycle(t); l.cycle({ ...t, penable: 1 }); });
    paint('Stored. The transfer took two clocks.');
  });
  paint('Just after a reset.');
}

function csr(box, r) {
  const ACTS = [['on', 'Turn interrupts on', { en: 1, op: 2, addr: 0x300, wdata: 8 }], ['off', 'Turn them off', { en: 1, op: 3, addr: 0x300, wdata: 8 }], ['trap', 'Take the interrupt', { trap: 1 }], ['mret', 'mret', { mret: 1 }]];
  box.innerHTML = `
    <p class="quiet pay-lead">The timer is allowed to interrupt, and the handler is at 0x40. Go there and back by hand. Each button is one clock.</p>
    <div class="cpu-in"><label><input type="checkbox" data-irq /> the timer is asking</label><label>running <select data-pc>${[0x14, 0x18, 0x1c, 0x44].map((a) => `<option value="${a}">${hex(a)}${a === 0x44 ? ', in the handler' : ''}</option>`).join('')}</select></label></div>
    <div class="cpu-in">${ACTS.map(([id, t]) => `<button type="button" class="btn sm" data-act="${id}">${t}</button>`).join('')}</div>
    <table class="cpu-t"><thead><tr><th>register</th><th>yours</th></tr></thead><tbody data-rows></tbody></table>
    <p class="mon-note" data-note role="status"></p>`;
  const both = bothOf(r, 'clk', ['want', 'rdata', 'mtvec', 'mepc']), idle = { rst: 0, en: 0, op: 1, addr: 0x300, wdata: 0, irq: 0, trap: 0, pc: 0, mret: 0 };
  both.forEach((l) => { l.cycle({ ...idle, rst: 1 }); l.cycle({ rst: 1 }); for (const [addr, wdata] of [[0x305, 0x40], [0x304, 0x80]]) l.cycle({ ...idle, en: 1, addr, wdata }); });
  const irq = () => (box.querySelector('[data-irq]').checked ? 1 : 0);
  const paint = (told = '') => {
    const [y, w] = both.map((l) => ({ ...Object.fromEntries([0x300, 0x305, 0x341, 0x342].map((addr) => [CSR_NAMES[addr], l.eval({ ...idle, irq: irq(), en: 1, op: 2, addr }).rdata])), want: l.eval({ ...idle, irq: irq() }).want }));
    const f = (k, v) => { const n = num(v); return n === null ? 'x' : k === 'want' ? String(n) : k === 'mstatus' ? `${hex(n)}: interrupts ${n & 8 ? 'on' : 'off'}, before that ${n & 128 ? 'on' : 'off'}` : hex(n); };
    const bad = Object.keys(w).filter((k) => y[k] !== w[k]);
    box.querySelector('[data-rows]').innerHTML = Object.keys(w).map((k) => `<tr class="${k === 'want' && w.want === '1' ? 'is-on' : ''}"><td>${k}</td><td class="${bad.includes(k) ? 'wrong' : ''}">${f(k, y[k])}${bad.includes(k) ? `, should be ${f(k, w[k])}` : ''}</td></tr>`).join('');
    box.querySelector('[data-act="trap"]').disabled = w.want !== '1';
    const now = w.want === '1' ? 'want is 1: the CPU will take it at the next instruction.' : irq() ? 'The timer is asking, and nobody listens.' : 'All quiet.';
    note(box.querySelector('[data-note]'), bad.length ? `${told} ${bad.join(' and ')} ${bad.length === 1 ? 'is' : 'are'} wrong.` : `${told} ${now}`.trim(), bad.length ? 'bad' : 'good');
  };
  box.querySelector('[data-irq]').addEventListener('change', () => paint());
  box.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => {
    const [id, , act] = ACTS.find(([i]) => i === b.dataset.act), pc = +box.querySelector('[data-pc]').value;
    both.forEach((l) => l.cycle({ ...idle, irq: irq(), pc, ...act }));
    paint({ on: 'Interrupts are on.', off: 'Interrupts are off.', trap: `The instruction at ${hex(pc)} waits, and the handler starts.`, mret: 'Back to where mepc says.' }[id]);
  }));
  paint();
}

function cause(box, r) {
  const EXEC = [['add', 'an add', 0x14], ['ecall', 'an ecall', 0x18], ['ebreak', 'an ebreak', 0x1c], ['bubble', 'nothing, a bubble', 0]];
  const ACTS = [['go', 'Next clock', {}], ['on', 'Turn interrupts on', { en: 1, op: 2, addr: 0x300, wdata: 8 }], ['off', 'Turn them off', { en: 1, op: 3, addr: 0x300, wdata: 8 }], ['mret', 'mret', { mret: 1 }]];
  const WHY = { 0: 'nothing yet', 3: 'an ebreak', 11: 'an ecall', 0x80000007: 'the timer' };
  box.innerHTML = `
    <p class="quiet pay-lead">Put something in Execute, let the timer ask or not, and give it a clock. The handler is at 0x40.</p>
    <div class="cpu-in"><label>in Execute <select data-x>${EXEC.map(([id, t, pc]) => `<option value="${id}">${t}${pc ? `, at ${hex(pc)}` : ''}</option>`).join('')}</select></label><label><input type="checkbox" data-irq /> the timer is asking</label></div>
    <div class="cpu-in">${ACTS.map(([id, t]) => `<button type="button" class="btn sm${id === 'go' ? ' go' : ''}" data-act="${id}">${t}</button>`).join('')}</div>
    <table class="cpu-t"><thead><tr><th></th><th>yours</th></tr></thead><tbody data-rows></tbody></table>
    <p class="mon-note" data-note role="status"></p>`;
  const both = bothOf(r, 'clk', ['trap', 'rdata', 'mtvec', 'mepc']), idle = { rst: 0, en: 0, op: 1, addr: 0x300, wdata: 0, irq: 0, valid: 0, ecall: 0, ebreak: 0, pc: 0, mret: 0 };
  both.forEach((l) => { l.cycle({ ...idle, rst: 1 }); l.cycle({ rst: 1 }); for (const [addr, wdata] of [[0x305, 0x40], [0x304, 0x80]]) l.cycle({ ...idle, en: 1, addr, wdata }); });
  const inputsNow = () => { const [id, , pc] = EXEC.find(([i]) => i === box.querySelector('[data-x]').value); return { ...idle, irq: box.querySelector('[data-irq]').checked ? 1 : 0, valid: id === 'bubble' ? 0 : 1, ecall: id === 'ecall' ? 1 : 0, ebreak: id === 'ebreak' ? 1 : 0, pc }; };
  const paint = (told = '') => {
    const [y, w] = both.map((l) => ({ trap: l.eval(inputsNow()).trap, ...Object.fromEntries([0x342, 0x341, 0x300].map((addr) => [CSR_NAMES[addr], l.eval({ ...idle, en: 1, op: 2, addr }).rdata])) }));
    const f = (k, v) => { const n = num(v); return n === null ? 'x' : k === 'trap' ? `${n}${n ? ': go to the handler' : ''}` : k === 'mcause' ? `${hex(n)}: ${WHY[n] ?? 'no such reason'}` : k === 'mstatus' ? `${hex(n)}: interrupts ${n & 8 ? 'on' : 'off'}, before that ${n & 128 ? 'on' : 'off'}` : hex(n); };
    const bad = Object.keys(w).filter((k) => y[k] !== w[k]);
    box.querySelector('[data-rows]').innerHTML = Object.keys(w).map((k) => `<tr class="${k === 'trap' && w.trap === '1' ? 'is-on' : ''}"><td>${k}</td><td class="${bad.includes(k) ? 'wrong' : ''}">${f(k, y[k])}${bad.includes(k) ? `, should be ${f(k, w[k])}` : ''}</td></tr>`).join('');
    const now = w.trap === '1' ? 'On the next clock, the handler gets called.' : 'The next clock is an ordinary one.';
    note(box.querySelector('[data-note]'), bad.length ? `${told} ${bad.join(' and ')} ${bad.length === 1 ? 'is' : 'are'} wrong.`.trim() : `${told} ${now}`.trim(), bad.length ? 'bad' : 'good');
  };
  box.querySelectorAll('select, input').forEach((e) => e.addEventListener('change', () => paint()));
  box.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => {
    const [id, , act] = ACTS.find(([i]) => i === b.dataset.act), now = inputsNow(), went = both[1].eval(now).trap === '1' && id === 'go';
    both.forEach((l) => l.cycle(id === 'go' ? now : { ...idle, irq: now.irq, ...act }));
    if (went) box.querySelector('[data-x]').value = 'bubble';
    paint({ go: went ? `Off to the handler. mepc says ${hex(now.pc)}.` : 'Nothing special happened.', on: 'Interrupts are on.', off: 'Interrupts are off.', mret: 'Back to where mepc says.' }[id]);
  }));
  paint();
}

/** The official RISC-V tests on the learner's CPU, one after the other. Returns a function that stops them. */
function official(box, newSim) {
  let on = false;
  box.innerHTML = `
    <p class="caps" style="margin-top: 34px">The official tests</p>
    <p class="quiet pay-lead">40 programs from the people who look after RISC-V, one for almost every instruction. Each one checks itself.</p>
    <div class="cpu-ctl"><button type="button" class="btn sm" data-tests>Run the official tests</button></div>
    <div class="cpu-tests" data-list hidden></div><p class="mon-note" data-tests-note role="status"></p>`;
  const go = box.querySelector('[data-tests]'), list = box.querySelector('[data-list]'), told = box.querySelector('[data-tests-note]');
  go.addEventListener('click', async () => {
    on = true; go.disabled = true; note(told, 'Fetching them.');
    const { tests } = await officialTests();
    list.hidden = false;
    list.innerHTML = tests.map((t) => `<span data-t="${t.id}">${t.id}<b>·</b></span>`).join('');
    let ok = 0, clocks = 0; const bad = [];
    for (const [i, t] of tests.entries()) {
      note(told, `Running ${t.id}, ${i + 1} of ${tests.length}.`);
      await new Promise((f) => setTimeout(f, 0));
      if (!on || !box.isConnected) return;
      const v = runOfficial(newSim(), t), el = list.querySelector(`[data-t="${t.id}"]`);
      clocks += v.clocks;
      el.className = v.pass ? 'ok' : 'no';
      el.querySelector('b').textContent = v.pass ? 'pass' : v.failed ? `no. ${v.failed}` : 'lost';
      if (v.pass) ok++; else bad.push([t.id, v.failed]);
    }
    go.disabled = false; on = false;
    note(told, bad.length ? `${ok} of ${tests.length} pass. ${bad[0][1] ? `The first one that doesn’t is ${bad[0][0]}, at its check number ${bad[0][1]}.` : `${bad[0][0]} never got to its end.`}` : `All ${tests.length} pass, in ${clocks.toLocaleString('en')} clocks. Your CPU runs RV32I.`, bad.length ? 'bad' : 'good');
  });
  return () => { on = false; };
}

export function mount(box, { P }) {
  const kind = P.payoff.show;
  let running = null;
  return bench(box, {
    before: ['cpu', 'bare', 'pipe', 'cache', 'cached', 'trap', 'soc', 'rv32i'].includes(kind) ? 'Run the checks, then run a program.' : 'Run the checks, then try your own numbers.',
    stop: () => { running?.stop?.(); running = null; },
    draw: (r) => {
      if (kind === 'alu') return alu(box, r);
      if (kind === 'regs') return regs(box, r);
      if (kind === 'next') return next(box, r);
      if (kind === 'control') { running = control(box, r); return; }
      if (kind === 'conveyor') return conveyor(box, r);
      if (kind === 'forward') return forward(box, r);
      if (kind === 'hazard') return hazard(box, r);
      if (kind === 'tags') return tags(box, r);
      if (kind === 'refill') return refill(box, r);
      if (kind === 'wait') return wait(box, r);
      if (kind === 'queue') return queue(box, r);
      if (kind === 'bridge') return bridge(box, r);
      if (kind === 'timer') return timer(box, r);
      if (kind === 'csr') return csr(box, r);
      if (kind === 'cause') return cause(box, r);
      if (kind === 'loadb' || kind === 'storeb') {
        const isLoad = kind === 'loadb', l = new Live(r.traces.user.sim, { clock: null, outputs: isLoad ? ['value'] : ['wdata', 'wstrb'] });
        box.innerHTML = `<p class="quiet pay-lead">${isLoad ? 'Your picker, between a word of memory and a register. Try a byte with its top bit set, signed and unsigned.' : 'Your block, between a register and four byte lanes. The ones that are lit write.'}</p><div data-bench></div>`;
        return mountLanes(box.querySelector('[data-bench]'), isLoad
          ? { ops: ['lb', 'lbu', 'lh', 'lhu', 'lw'], own: true, load: (word, addr, funct3) => num(l.eval({ word, addr, funct3 }).value) }
          : { ops: ['sb', 'sh', 'sw'], own: true, store: (value, addr, size) => { const o = l.eval({ value, addr, size }); return { wdata: num(o.wdata), wstrb: num(o.wstrb) }; } });
      }
      if (kind === 'rv32i') {
        box.innerHTML = '<p class="quiet pay-lead">Your CPU, running programs a compiler made. Step through them, or click a line of C to see what became of it.</p><div data-bench></div><div data-official></div>';
        const fresh = () => another(r.traces.user.sim), c = mountCBench(box.querySelector('[data-bench]'), { run: (prog, clocks) => runTrapDesign(fresh(), prog, clocks, { full: true }), program: 'shout' });
        const quit = official(box.querySelector('[data-official]'), fresh);
        running = { stop: () => { c.stop(); quit(); } };
        return;
      }
      if (kind === 'trap' || kind === 'soc') {
        const fn = kind === 'trap' ? runTrapDesign : runSocDesign;
        box.innerHTML = `<p class="quiet pay-lead">${kind === 'trap' ? 'Your CPU, with our timer, serial port and LEDs around it.' : 'Your chip, with a program in it and a serial line on the outside.'} Each step is one instruction, or one interrupt.</p><div data-bench></div>`;
        running = mountSocBench(box.querySelector('[data-bench]'), { run: (prog, clocks) => fn(another(r.traces.user.sim), prog, clocks), program: kind === 'trap' ? 'ticks' : 'both' });
        return;
      }
      if (kind === 'cache' || kind === 'cached') {
        const unit = kind === 'cache';
        box.innerHTML = `<p class="quiet pay-lead">${unit ? 'Your cache, given the loads and stores of a program one after another.' : 'Your CPU and your cache, running programs. The memory takes 20 clocks to answer.'} Each step is one load or store.</p><div data-bench></div>`;
        running = mountCacheBench(box.querySelector('[data-bench]'), { sim: () => (unit ? another(r.traces.user.sim) : r.traces.user.sim), unit, program: unit ? 'list' : 'rows' });
        return;
      }
      if (kind === 'bare' || kind === 'pipe') {
        box.innerHTML = `<p class="quiet pay-lead">${kind === 'bare' ? 'Your five stages, running programs. Start with the one full of nops, then try the chain.' : 'Your pipelined CPU, running programs. Each clock adds a column.'} F fetch, D decode, E execute, M memory, W write back.</p><div data-bench></div>`;
        running = mountPipeBench(box.querySelector('[data-bench]'), { sim: () => r.traces.user.sim, mode: kind === 'bare' ? 'none' : 'forward', program: kind === 'pipe' ? 'list' : undefined });
        return;
      }
      if (kind === 'imm') {
        const l = new Live(r.traces.user.sim, { clock: null, outputs: ['imm'] });
        box.innerHTML = '<p class="quiet pay-lead">Type an instruction. The top row is what the memory holds, the bottom row is what your block makes of it.</p><div data-bits></div>';
        return mountBits(box.querySelector('[data-bits]'), { imm: (w) => l.eval({ instr: w }).imm });
      }
      box.innerHTML = '<p class="quiet pay-lead">Your CPU, running programs. It has 512 bytes of program, 512 bytes of data from address 0x200, and a console at 0x1000.</p><div data-bench></div>';
      running = mountCpuBench(box.querySelector('[data-bench]'), { sim: () => r.traces.user.sim });
    },
  });
}
