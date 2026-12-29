// "Are these two the same?" as a rule to prove.
//
//   const b = await pair({ left, right });   // two modules with the same ports
//   const r = await prove(b);                // one rule per output: left and right agree
//
// Both designs go side by side in a wrapper that feeds them the same inputs. Then there's one
// assertion per output, and everything else (the proof, the counterexample, the map) is the
// machinery that proves any other rule. Industry calls the wrapper a miter.
import { runYosys } from '../../sim/yosys.js';
import { topModule } from '../../sim/netlist.js';
import { lower } from './netlist.js';

export const LEFT = 'left.v', RIGHT = 'right.v', PAIR = 'pair.sv';
export const RESET = /^(i_)?(rst|reset|arst|srst|nrst|nreset)(_?n)?(_?i)?$/i;
export const CLOCK = /^(i_)?(clk|clock|aclk)(_?i)?$/i;
const lowActive = (n) => /n(_?i)?$/i.test(n) || /^n/i.test(n);

const side = async (file, code) => {
  const res = await runYosys({ files: { [file]: code }, script: `read_verilog -sv ${file}; hierarchy -check -auto-top; proc; flatten; memory; opt_clean; check; write_json out.json` });
  if (!res.ok || !res.files['out.json']) return { ok: false, diagnostics: res.diagnostics, log: res.log };
  const netlist = JSON.parse(res.files['out.json']);
  const { name, mod } = topModule(netlist);
  const ports = Object.entries(mod.ports).map(([n, p]) => ({ name: n, dir: p.direction, width: p.bits.length }));
  return { ok: true, name, mod, ports, log: res.log };
};

const bits = (n) => `${n} bit${n === 1 ? '' : 's'}`;

/** Why these two can't be wired up side by side, or null. */
function mismatch(l, r) {
  for (const [a, b, here, there] of [[l, r, 'left', 'right'], [r, l, 'right', 'left']]) for (const p of a.ports) {
    const q = b.ports.find((x) => x.name === p.name);
    if (p.dir === 'inout') return { title: `${p.name} goes both ways`, detail: 'inout ports can\'t be compared here. Split it into an input and an output.' };
    if (!q) return { title: `Only the ${here} one has a port called ${p.name}`, detail: `To be the same circuit they need the same ports. Give the ${there} one ${p.dir === 'input' ? 'an input' : 'an output'} called ${p.name}, ${bits(p.width)} wide.` };
    if (q.dir !== p.dir) return { title: `${p.name} is an ${p.dir} on the ${here} and an ${q.dir} on the ${there}`, detail: 'The ports have to match, name for name.' };
    if (q.width !== p.width) return { title: `${p.name} is ${bits(p.width)} on the ${here} and ${bits(q.width)} on the ${there}`, detail: 'The ports have to match in width too.' };
  }
  if (!l.ports.some((p) => p.dir === 'output')) return { title: 'There\'s nothing to compare', detail: 'Neither module has an output.' };
  return null;
}

const FF = /dff/;
/**
 * @returns {Promise<{ ok: boolean, diagnostics: object[], trouble?: object, sides?: object[] } & object>}
 *   The same shape as build(), so prove(), replay() and explore() take it as it is.
 *   Signals of the two designs are called left.… and right.…
 */
export async function pair({ left, right }) {
  const [l, r] = [await side(LEFT, left), await side(RIGHT, right)];
  if (!l.ok || !r.ok) return { ok: false, diagnostics: [...l.diagnostics ?? [], ...r.diagnostics ?? []], log: l.ok ? r.log : l.log };
  const sides = [l, r].map(({ name, ports, mod }) => ({ name, ports, regs: Object.values(mod.cells).filter((c) => FF.test(c.type)).length }));
  const stop = (trouble) => ({ ok: true, diagnostics: [], log: l.log + r.log, sides, trouble, props: [], inputs: [], regs: [], clock: null });
  const wrong = mismatch(l, r);
  if (wrong) return stop(wrong);

  const ins = l.ports.filter((p) => p.dir === 'input'), outs = l.ports.filter((p) => p.dir === 'output');
  const seq = sides.some((s) => s.regs);
  const clk = seq ? ins.find((p) => p.width === 1 && CLOCK.test(p.name)) : null;
  const rst = seq ? ins.find((p) => p.width === 1 && RESET.test(p.name)) : null;
  if (seq && !clk) return stop({ title: 'Which input is the clock?', detail: 'These designs have registers, so they need a clock. Call it clk.' });
  if (seq && !rst) return stop({ title: 'They need a reset', detail: 'Registers wake up with anything in them, so two copies of the very same design would disagree until a reset. Give both an input called rst.' });

  const w = (p) => (p.width > 1 ? `[${p.width - 1}:0] ` : '');
  const inReset = rst && `${lowActive(rst.name) ? '!' : ''}${rst.name}`;
  const src = [
    `module pair (${ins.map((p) => `input ${w(p)}${p.name}`).join(', ')});`,
    ...outs.map((p, i) => `  wire ${w(p)}zl_${i}, zr_${i};`),
    ...[['left', 'zl'], ['right', 'zr']].map(([s, z]) => `  z_${s} ${s} (${[...ins.map((p) => `.${p.name}(${p.name})`), ...outs.map((p, i) => `.${p.name}(${z}_${i})`)].join(', ')});`),
    rst ? `  initial assume (${inReset});` : '',
    ...outs.map((p, i) => `  ${seq ? `always @(posedge ${clk.name}) if (!(${inReset}))` : 'always @*'} same_${i}: assert (zl_${i} == zr_${i});`),
    'endmodule', ''].join('\n');
  // The two modules go in under names that can't clash, already compiled, whatever they were called.
  const mods = Object.fromEntries([['z_left', l], ['z_right', r]].map(([n, s]) => [n, { ...s.mod, attributes: { ...s.mod.attributes, top: '0' } }]));
  const res = await runYosys({ files: { 'sides.json': JSON.stringify({ creator: 'Chiplore', modules: mods }), [PAIR]: src }, script: `read_json sides.json; read_verilog -formal -sv ${PAIR}; hierarchy -check -top pair; proc; flatten; opt_clean; write_json out.json` });
  if (!res.ok) return { ok: false, diagnostics: res.diagnostics, log: res.log };
  const b = lower(JSON.parse(res.files['out.json']), { [LEFT]: left, [RIGHT]: right });
  for (const p of b.props) {
    const o = /^same_(\d+)$/.exec(p.name ?? '');
    if (o) { p.output = outs[o[1]].name; p.name = p.output; p.text = `left.${p.output} == right.${p.output}`; }
  }
  return { ok: true, diagnostics: [], log: l.log + r.log, ...b, sides, outputs: outs.map((p) => p.name), reset: rst?.name ?? null };
}
