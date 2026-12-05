// Adapter: lets the cocotb kernel drive Chiplore's real Verilog simulator
// (src/sim/, see docs/sim-runtime.md) instead of a hand-written model.
//
//   const r = await elaborate({ files: { 'counter.v': code }, top: 'counter' });
//   const backend = fromNetlist(() => new Simulator(r.netlist));
//
// The simulator takes a factory, not an instance, so every cocotb test gets a
// fresh design (flops back to X), just as each test starts a fresh sim in cocotb.
//
// Timing contract with the kernel (src/lib/coco/py/cocotb/_kernel.py):
//   commit() puts the new input values on the nets but does NOT settle, so
//   coroutines woken by RisingEdge(dut.clk) still read the pre-edge register
//   values. update() then settles: flops fire, logic propagates, and we report
//   every non-input signal that changed.

const DIR = { input: 'in', output: 'out', internal: 'reg' };

export function fromNetlist(makeSim) {
  let sim = makeSim();
  const sigs = sim.signals().map((s) => ({ name: s.name, width: s.width, dir: DIR[s.direction] ?? 'reg' }));
  const width = Object.fromEntries(sigs.map((s) => [s.name, s.width]));
  const inputs = new Set(sigs.filter((s) => s.dir === 'in').map((s) => s.name));
  const watched = sigs.filter((s) => s.dir !== 'in').map((s) => s.name);
  let pending = new Map();

  const read = (name) => sim.getInt(name); // number, or null when any bit is X
  const toPy = (v) => (v === null ? undefined : v);

  return {
    signals: () => sigs,
    reset() {
      sim = makeSim();
      pending = new Map();
      sim.settle();
    },
    set(name, v) {
      if (!(name in width)) throw new Error(`no signal ${name}`);
      pending.set(name, v === undefined || v === null ? null : v);
    },
    commit() {
      const changes = [];
      for (const [name, v] of pending) {
        const old = read(name);
        sim.set(name, v === null ? 'x'.repeat(width[name]) : v);
        // Non-input writes are deposits; they show up in update()'s diff.
        if (inputs.has(name) && old !== v) changes.push([name, toPy(old), toPy(v)]);
      }
      pending = new Map();
      return changes;
    },
    update() {
      const before = watched.map(read);
      sim.settle();
      const out = [];
      watched.forEach((name, i) => {
        const now = read(name);
        if (now !== before[i]) out.push([name, toPy(before[i]), toPy(now)]);
      });
      return out;
    },
    get: (name) => toPy(read(name)),
  };
}
