// The five-stage pipeline of unit 2, as a model: which instruction is in which stage on every
// clock, what got forwarded, held or thrown away, and what the ports of the learner's CPU
// should say. tests/riscv/pipeline.test.js holds it to the reference Verilog, clock by clock.
import { OP, decode, controls, alu, branches, u32 } from './isa.js';
import { Memory } from './computer.js';

export const STAGES = ['F', 'D', 'X', 'M', 'W'];
export const STAGE_NAMES = { F: 'Fetch', D: 'Decode', X: 'Execute', M: 'Memory', W: 'Write back' };
export const PIPE_OUTS = ['done', 'done_pc'];

/** Which registers an instruction really reads. */
export const reads = (d) => {
  const two = [OP.REG, OP.STORE, OP.BRANCH].includes(d.op);
  return [two || [OP.IMM, OP.LOAD, OP.JALR].includes(d.op) ? d.rs1 : 0, two ? d.rs2 : 0];
};

/**
 * @param {{ words: number[], data: number[] }} prog
 * @param {{ mode?: 'forward'|'wait'|'none', max?: number }} [o]
 *   forward: the finished CPU. wait: no forwarding, so it holds until the value is written.
 *   none: stage 2 of the build, which looks out for nothing and gets programs wrong.
 * @returns clocks: one entry per clock. insts: every instruction fetched, with the clock it was in each stage.
 */
export function runPipe(prog, { mode = 'forward', max = 4000 } = {}) {
  const mem = new Memory(prog), regs = new Array(32).fill(0), clocks = [], insts = [];
  const safe = mode !== 'none';
  let pc = 0, D = null, X = null, M = null, W = null, done = false;
  while (clocks.length < max && !done) {
    const n = clocks.length;
    const c = { pc, F: null, D: D?.id ?? null, X: X?.id ?? null, M: M?.id ?? null, W: W?.id ?? null, fwd: [], hold: null, jump: null, killed: [], out: mem.out.length };
    // Memory
    if (M) {
      if (M.c.mem_valid && !M.c.mem_we) M.w = mem.load(M.y);
      else M.w = M.y;
      if (M.c.mem_we) mem.store(M.y, M.bv);
    }
    // Execute
    let to = null;
    if (X) {
      const pick = (rs, v, side) => {
        if (mode !== 'forward' || !rs) return v;
        const src = M?.c.reg_we && M.d.rd === rs ? [M, 'M', M.y] : W?.c.reg_we && W.d.rd === rs ? [W, 'W', W.w] : null;
        if (!src) return v;
        if (reads(X.d)[side]) c.fwd.push({ from: src[0].id, stage: src[1], rs, value: src[2] });
        return src[2];
      };
      const a = pick(X.d.rs1, X.a, 0), b = pick(X.d.rs2, X.b, 1);
      X.av = a; X.bv = b;
      const y = alu(X.c.alu_op, X.c.a_pc ? X.pc : a, X.c.b_imm ? X.d.imm : b);
      X.y = X.c.wb === 2 ? u32(X.pc + 4) : X.c.wb === 3 ? X.d.imm : y;
      const taken = X.c.jal || X.c.jalr || (X.c.branch && branches(X.d.f3, a, b));
      X.next = X.c.jalr ? u32((a + X.d.imm) & ~1) : taken ? u32(X.pc + X.d.imm) : u32(X.pc + 4);
      if (taken) { to = X.next; c.jump = to; }
    }
    // Decode
    let hold = false;
    if (D) {
      const need = reads(D.d);
      const busy = (s) => s && s.c.reg_we && s.d.rd && need.includes(s.d.rd);
      const cause = mode === 'forward' ? (busy(X) && X.c.wb === 1 ? X : null) : mode === 'wait' ? (busy(X) ? X : busy(M) ? M : null) : null;
      if (cause && to === null) { hold = true; c.hold = { id: D.id, for: cause.id, rs: cause.d.rd }; }
      const read = (rs) => (safe && W?.c.reg_we && W.d.rd === rs && rs ? W.w : regs[rs]);
      D.a = read(D.d.rs1); D.b = read(D.d.rs2);
      // With nobody looking out for it, Decode can read a register before the write lands.
      if (!safe) need.forEach((rs, k) => { const p = rs && [[X, 'X'], [M, 'M'], [W, 'W']].find(([i]) => busy(i) && i.d.rd === rs); if (p && !(k && need[0] === rs)) (c.stale ??= []).push({ from: p[0].id, stage: p[1], rs, got: regs[rs] }); });
      if (safe && !hold) need.forEach((rs) => { if (rs && W?.c.reg_we && W.d.rd === rs) c.fwd.push({ from: W.id, stage: 'W', to: 'D', rs, value: W.w }); });
    }
    // Fetch. An instruction that is held in Decode holds the one behind it here.
    const word = mem.fetch(pc);
    let F = insts.at(-1);
    if (!F || !F.waiting) { F = { id: insts.length, pc, word, d: decode(word), c: controls(word), at: {} }; insts.push(F); }
    c.F = F.id;
    for (const [s, i] of [['F', F], ['D', D], ['X', X], ['M', M], ['W', W]]) if (i) (i.at[s] ??= []).push(n);
    c.ports = {
      pc, mem_valid: M?.c.mem_valid ?? 0, mem_we: M?.c.mem_we ?? 0, mem_addr: M?.y, mem_wdata: M?.bv,
      done: W ? 1 : 0, done_pc: W?.pc, rd_we: W?.c.reg_we ?? 0, rd: W?.d.rd, rd_data: W?.w,
    };
    clocks.push(c);
    // The edge
    if (W?.c.reg_we && W.d.rd) regs[W.d.rd] = W.w;
    if (W && W.next === W.pc) done = true;      // a jump to itself has finished
    F.waiting = hold;
    const kill = to !== null && safe;
    if (kill) for (const i of [D, F]) if (i) { i.killed = n; c.killed.push(i.id); }
    W = M; M = X;
    X = hold || kill ? null : D;
    if (!hold) D = kill ? null : F;
    pc = to ?? (hold ? pc : u32(pc + 4));
  }
  const finished = insts.filter((i) => i.at.W);
  return { clocks, insts, regs, ram: mem.ram, out: mem.out, done, count: finished.length };
}

/** The first clock where a design's ports differ from the model's, or null. */
export function firstPipeDifference(model, design) {
  for (let i = 0; i < model.clocks.length; i++) {
    const p = model.clocks[i].ports, d = design.log[i];
    if (!d) return null;
    const check = ['pc', 'mem_valid', 'mem_we', 'done', 'rd_we'];
    if (p.mem_valid) check.push('mem_addr');
    if (p.mem_we) check.push('mem_wdata');
    if (p.done) check.push('done_pc');
    if (p.rd_we) check.push('rd', 'rd_data');
    for (const port of check) if (d[port] !== u32(p[port])) return { at: i, port, want: u32(p[port]), got: d[port] };
  }
  return null;
}
