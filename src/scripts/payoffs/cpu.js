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
import '../../styles/cpu.css';
import { Live } from '../../lib/capstone/live.js';
import { ALU_NAMES, controls, step, u32 } from '../../lib/riscv/isa.js';
import { assemble } from '../../lib/riscv/asm.js';
import { hex, show } from '../../lib/riscv/narrate.js';
import { mountCpuBench } from '../cpu-bench.js';
import { mountBits } from '../cpu-bits.js';
import { mountDatapath } from '../cpu-datapath.js';
import { mountPipeBench } from '../pipe-bench.js';
import { mountCacheBench } from '../cache-bench.js';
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

export function mount(box, { P }) {
  const kind = P.payoff.show;
  let running = null;
  return bench(box, {
    before: ['cpu', 'bare', 'pipe', 'cache', 'cached'].includes(kind) ? 'Run the checks, then run a program.' : 'Run the checks, then try your own numbers.',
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
