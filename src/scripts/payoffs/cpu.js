// Payoffs for the CPU capstone.
//   alu      stage 1: two numbers, and all ten answers at once
//   regs     stage 2: a register file you clock by hand
//   imm      stage 3: an instruction's bits, wired to where your block puts them
//   next     stage 4: two values, and which branches would go
//   control  stage 5: the datapath, lit by your control signals
//   cpu      stage 6: whole programs, a clock at a time
import '../../styles/cpu.css';
import { Live } from '../../lib/capstone/live.js';
import { ALU_NAMES, controls, step, u32 } from '../../lib/riscv/isa.js';
import { assemble } from '../../lib/riscv/asm.js';
import { hex, show } from '../../lib/riscv/narrate.js';
import { mountCpuBench } from '../cpu-bench.js';
import { mountBits } from '../cpu-bits.js';
import { mountDatapath } from '../cpu-datapath.js';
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

export function mount(box, { P }) {
  const kind = P.payoff.show;
  let running = null;
  return bench(box, {
    before: kind === 'cpu' ? 'Run the checks, then run a program.' : 'Run the checks, then try your own numbers.',
    stop: () => { running?.stop?.(); running = null; },
    draw: (r) => {
      if (kind === 'alu') return alu(box, r);
      if (kind === 'regs') return regs(box, r);
      if (kind === 'next') return next(box, r);
      if (kind === 'control') { running = control(box, r); return; }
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
