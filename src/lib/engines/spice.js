// Run an ngspice netlist in a worker. The engine loads on the first call.
// Returns { type: 'real' | 'complex', names, data: { 'v(out)': number[] | [re, im][] } }.
let worker = null;
let seq = 0;
const pending = new Map();

function get() {
  if (worker) return worker;
  worker = new Worker(new URL('./spice.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    const p = pending.get(data.id);
    if (!p) return;
    pending.delete(data.id);
    data.ok ? p.resolve(data.result) : p.reject(new Error(data.error));
  };
  return worker;
}

export function runSpice(netlist) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    get().postMessage({ id, netlist });
  });
}
