// Runs the Mandelbrot program on the model of unit 5's CPU, off the page's own thread. It takes
// about eight million clocks. Sends the characters as they come out, then what it all cost.
import { runSoc } from '../lib/riscv/soc.js';
import { cProgram, funcAt } from '../lib/riscv/compiled.js';

onmessage = ({ data: level }) => {
  const b = cProgram('mandel').builds[level], tally = new Array(b.words.length + 4).fill(0);
  let text = '';
  const r = runSoc(b, { full: true, log: false, max: 5e7, tally, onOut: (t, clock) => { text += t; if (t.includes('\n')) { postMessage({ text, clock }); text = ''; } } });
  const spent = {};
  tally.forEach((n, i) => { const f = funcAt(b, 4 * i); spent[f] = (spent[f] ?? 0) + n; });
  postMessage({ text, done: true, clock: r.clocks, multiply: spent.__mulsi3, calls: tally[b.funcs.find(([, n]) => n === '__mulsi3')[0] >>> 2] });
};
