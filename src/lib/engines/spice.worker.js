// ngspice compiled to WebAssembly (eecircuit-engine, MIT; ngspice is BSD-licensed).
// Lives in a worker so a 20 MB engine never freezes the page.
import { Simulation } from 'eecircuit-engine';

let sim = null;
let ready = null;

self.onmessage = async ({ data: { id, netlist } }) => {
  try {
    if (!ready) { sim = new Simulation(); ready = sim.start(); }
    await ready;
    sim.setNetList(netlist);
    const r = await sim.runSim();
    const data = {};
    for (const d of r.data) data[d.name] = r.dataType === 'complex' ? d.values.map((c) => [c.real, c.img]) : d.values;
    self.postMessage({ id, ok: true, result: { type: r.dataType, names: r.variableNames, data } });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err?.message ?? err) });
  }
};
