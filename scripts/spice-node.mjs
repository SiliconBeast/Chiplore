// Run an ngspice netlist in Node with the same engine and output shape as
// src/lib/engines/spice.worker.js: { time: number[], 'v(x)': number[], ... }.
import { Simulation } from 'eecircuit-engine';

let sim = null;
export async function runSpiceNode(netlist) {
  if (!sim) { sim = new Simulation(); await sim.start(); }
  sim.setNetList(netlist);
  const r = await sim.runSim();
  const data = {};
  for (const d of r.data) data[d.name] = d.values;
  return data;
}
