// The single-cycle datapath as a drawing. Give it one clock (what step() in
// src/lib/riscv/isa.js returns) and it lights the wires that instruction uses, with a dot
// running along each one in the order the values really settle: fetch, read, ALU, memory, write.
import { el, tween, still } from '../lib/explorables/kit.js';
import { ALU_NAMES, OP } from '../lib/riscv/isa.js';
import { hex, show } from '../lib/riscv/narrate.js';

const reads2 = (d) => [OP.REG, OP.STORE, OP.BRANCH].includes(d.op);
const reads1 = (d) => ![OP.LUI, OP.AUIPC, OP.JAL].includes(d.op) && !!d.name;

// id, path, step in the clock's order, and when it matters. `c` is the control signals.
const WIRES = [
  ['pc-imem', 'M78 172H110', 0, () => true],
  ['pc-next', 'M94 172V50H250', 1, () => true],
  ['instr-ctl', 'M162 216V262', 1, () => true],
  ['instr-regs', 'M214 160H262', 1, (c, d) => reads1(d) || c.reg_we],
  ['instr-imm', 'M214 186H236V284H262', 1, (c, d) => !!d.fmt && d.fmt !== 'R'],
  ['pc-a', 'M94 172V104H480V138H490', 2, (c) => c.a_pc],
  ['r1-a', 'M370 158H490', 2, (c, d) => !c.a_pc && usesAlu(c)],
  ['r2-b', 'M370 196H490', 2, (c) => !c.b_imm && usesAlu(c)],
  ['imm-b', 'M370 284H404V216H490', 2, (c) => c.b_imm],
  ['r1-next', 'M384 158V52H380', 2, (c) => c.branch || c.jalr],
  ['r2-next', 'M394 196V42H380', 2, (c) => c.branch],
  ['imm-next', 'M370 284H404V32H380', 2, (c) => c.branch || c.jal || c.jalr],
  ['a-alu', 'M504 148H530', 3, (c) => usesAlu(c)],
  ['b-alu', 'M504 206H530', 3, (c) => usesAlu(c)],
  ['alu-mem', 'M586 177H650', 4, (c) => c.mem_valid],
  ['r2-mem', 'M370 196H424V244H634V206H650', 4, (c) => c.mem_we],
  ['alu-wb', 'M586 177H602V112H760V152H776', 4, (c) => c.reg_we && c.wb === 0],
  ['plus4-wb', 'M380 22H768V138H776', 4, (c) => c.reg_we && c.wb === 2],
  ['imm-wb', 'M370 284H756V212H776', 4, (c) => c.reg_we && c.wb === 3],
  ['mem-wb', 'M740 180H776', 5, (c) => c.reg_we && c.wb === 1],
  ['wb-regs', 'M790 180H808V336H246V208H262', 6, (c) => c.reg_we],
  ['next-pc', 'M250 26H8V172H16', 6, () => true],
].map(([id, d, at, on]) => ({ id, d, at, on }));
const usesAlu = (c) => c.mem_valid || (c.reg_we && c.wb === 0);
const LAST = 6;

const BOXES = [
  ['next', 250, 14, 130, 46, 'next_pc'], ['pc', 16, 146, 62, 52, 'pc'], ['imem', 110, 128, 104, 88, 'program'],
  ['ctl', 110, 262, 104, 44, 'control'], ['regs', 262, 128, 108, 96, 'regfile'], ['imm', 262, 262, 108, 44, 'immediate'],
  ['mem', 650, 128, 90, 104, 'data memory'],
];

/** @param {HTMLElement} host  gets one <svg>. */
export function mountDatapath(host) {
  const svg = el('svg', { viewBox: '0 0 820 350', class: 'dp', role: 'img' }, host);
  const label = el('title', {}, svg);
  const wires = {};
  for (const w of WIRES) el('path', { d: w.d, class: 'dp-w' }, svg);
  for (const w of WIRES) wires[w.id] = el('path', { d: w.d, class: 'dp-w dp-lit', visibility: 'hidden' }, svg);
  const text = (x, y, cls, anchor = 'start', str = '') => { const t = el('text', { x, y, class: cls, 'text-anchor': anchor }, svg); t.textContent = str; return t; };
  const v = {};
  for (const [id, x, y, w, h, name] of BOXES) {
    el('rect', { x, y, width: w, height: h, rx: 3, class: 'dp-box', 'data-box': id }, svg);
    text(x + 10, y + 18, 'dp-n', 'start', name);
    v[id] = text(x + 10, y + 37, 'dp-v');
  }
  for (const [x, y] of [[16, 198], [262, 224]]) el('path', { d: `M${x + 10} ${y}l6 -9l6 9`, class: 'dp-clk' }, svg);   // clocked parts get a clock mark
  const v2 = { imem: text(120, 184, 'dp-v'), regs1: text(272, 184, 'dp-v'), regs2: text(272, 202, 'dp-v'), mem: text(660, 184, 'dp-v') };
  el('path', { d: 'M530 128L586 154V200L530 226V190L542 177L530 164Z', class: 'dp-box' }, svg);
  v.alu = text(564, 181, 'dp-v', 'middle');
  for (const [x, y, h] of [[490, 128, 40], [490, 186, 40], [776, 126, 98]]) el('path', { d: `M${x} ${y}l14 7v${h - 14}l-14 7z`, class: 'dp-box' }, svg);
  // Values that ride on wires, next to them.
  const on = {
    'r1-a': text(446, 152, 'dp-on', 'middle'), 'r2-b': text(452, 190, 'dp-on', 'middle'), 'imm-b': text(452, 232, 'dp-on', 'middle'),
    'pc-a': text(440, 98, 'dp-on', 'middle'), 'alu-mem': text(626, 170, 'dp-on', 'middle'), 'alu-wb': text(690, 106, 'dp-on', 'middle'),
    'wb-regs': text(520, 330, 'dp-on', 'middle'), 'r2-mem': text(530, 258, 'dp-on', 'middle'), 'plus4-wb': text(590, 16, 'dp-on', 'middle'), 'imm-wb': text(580, 300, 'dp-on', 'middle'),
  };
  let stop = () => {};

  /**
   * @param {any} s      one clock, from step()
   * @param {{ c?: any, animate?: boolean, wrong?: Record<string, string> }} o
   *   c: use these control signals instead of the right ones. wrong: { wireId: text } drawn in red.
   */
  function draw(s, { c = s.c, animate = false, wrong = {} } = {}) {
    stop();
    const { d } = s;
    label.textContent = `The datapath running ${d.name ?? 'an unknown instruction'} at address ${hex(s.pc)}. Lit wires: ${WIRES.filter((w) => w.on(c, d)).map((w) => w.id.replace('-', ' to ')).join(', ')}.`;
    v.pc.textContent = hex(s.pc);
    v.imem.textContent = d.word.toString(16).padStart(8, '0');
    v2.imem.textContent = d.name ?? '?';
    v.regs.textContent = '';
    v2.regs1.textContent = reads1(d) ? `x${d.rs1} = ${show(s.a)}` : '';
    v2.regs2.textContent = reads2(d) ? `x${d.rs2} = ${show(s.b)}` : '';
    v.regs.textContent = c.reg_we ? `write x${d.rd}` : '';
    v.imm.textContent = d.fmt && d.fmt !== 'R' ? show(d.imm) : 'none';
    v.ctl.textContent = ['branch', 'jal', 'jalr'].find((k) => c[k]) ?? (c.mem_we ? 'store' : c.mem_valid ? 'load' : c.reg_we ? 'write back' : 'nothing on');
    v.alu.textContent = usesAlu(c) ? ALU_NAMES[c.alu_op] ?? '?' : '';
    v.mem.textContent = c.mem_valid ? (c.mem_we ? 'write' : 'read') : '';
    v2.mem.textContent = c.mem_valid ? show(c.mem_we ? s.b : s.rdata) : '';
    v.next.textContent = `${s.taken ? 'go to' : '+ 4 →'} ${hex(s.next)}`;
    const vals = { 'r1-a': s.a, 'r2-b': s.b, 'imm-b': s.imm, 'pc-a': s.pc, 'alu-mem': s.y, 'alu-wb': s.y, 'wb-regs': s.wb, 'r2-mem': s.b, 'plus4-wb': s.plus4, 'imm-wb': s.imm };
    const lit = WIRES.filter((w) => w.on(c, d) || wrong[w.id]);
    const light = (w) => {
      wires[w.id].setAttribute('visibility', 'visible');
      wires[w.id].classList.toggle('is-wrong', !!wrong[w.id]);
      if (on[w.id]) { on[w.id].textContent = wrong[w.id] ?? (['pc-a', 'alu-mem', 'plus4-wb'].includes(w.id) ? hex(vals[w.id]) : show(vals[w.id])); on[w.id].classList.toggle('is-wrong', !!wrong[w.id]); }
    };
    for (const w of WIRES) { wires[w.id].setAttribute('visibility', 'hidden'); if (on[w.id]) on[w.id].textContent = ''; }
    if (!animate || still()) { lit.forEach(light); return; }

    // One dot per wire, one step at a time: a wire can't carry a value before its source has one.
    let cancel = () => {}, dead = false;
    const dots = [];
    stop = () => { dead = true; cancel(); dots.forEach((x) => x.remove()); stop = () => {}; };
    const go = (at) => {
      if (dead) return;
      if (at > LAST) { stop = () => {}; return; }
      const now = lit.filter((w) => w.at === at);
      if (!now.length) return go(at + 1);
      const runs = now.map((w) => { const dot = el('circle', { r: 4.5, class: `dp-dot${wrong[w.id] ? ' is-wrong' : ''}` }, svg); dots.push(dot); return { w, dot, len: wires[w.id].getTotalLength() }; });
      cancel = tween(190, (k) => {
        for (const { w, dot, len } of runs) { const p = wires[w.id].getPointAtLength(len * k); dot.setAttribute('cx', p.x); dot.setAttribute('cy', p.y); }
      }, () => { for (const { w, dot } of runs) { dot.remove(); light(w); } go(at + 1); });
    };
    go(0);
  }
  return { draw, stop: () => stop() };
}
