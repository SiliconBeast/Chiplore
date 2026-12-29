// From Verilog plus rules to something a solver can work on.
//
//   const b = await build({ design, rules, top });
//   b.props    // [{ id, kind: 'assert' | 'assume' | 'cover', name, text, file, line }]
//
// The rules are pasted in just before the module's endmodule, so they can see every signal
// inside it, which is where people who do this for a living put them (`ifdef FORMAL`).
//
// Yosys turns each rule into a $check cell. We rewrite those as plain $assert, $assume and
// $cover cells that look at the values just before the clock edge. One step of the solver is
// then exactly one clock, and "broken at clock 5" means clock 5.
import { runYosys } from '../../sim/yosys.js';
import { topModule, parseSrc } from '../../sim/netlist.js';

export const DESIGN = 'design.v', RULES = 'rules.sv';
const FF = /^\$(a|al|s|sr)?dffe?$|^\$dffsre?$|^\$adffe$|^\$aldffe$/;
const LATCH = /latch/;

/** The module nobody else uses: the one the rules are about. */
export function findTop(design) {
  const bare = blank(design), names = [...bare.matchAll(/\bmodule\s+(\w+)/g)].map((m) => m[1]);
  return names.filter((n) => !new RegExp(`\\b${n}\\s*(?:#\\s*\\([^;]*?\\)\\s*)?\\w+\\s*\\(`).test(bare.replace(new RegExp(`\\bmodule\\s+${n}\\b`), 'module _'))).at(-1) ?? names.at(-1);
}

/** Put the rules inside module `top`. Line numbers of both files survive. */
export function withRules(design, top = findTop(design), file = RULES) {
  const bare = blank(design);
  const start = bare.search(new RegExp(`\\bmodule\\s+${top ?? '\\w+'}\\b`));
  const at = start < 0 ? -1 : bare.indexOf('endmodule', start);
  if (at < 0) return design;
  const line = design.slice(0, at).split('\n').length;
  return `${design.slice(0, at)}\n\`include "${file}"\n\`line ${line} "${DESIGN}" 0\n${design.slice(at)}`;
}

/** Comments and strings turned into spaces, so a search can't land in one. Same length, same lines. */
export const blank = (code) => code.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:[^"\\\n]|\\.)*"/g, (m) => m.replace(/[^\n]/g, ' '));

/** The piece of source a Yosys src attribute points at, on one line. */
export function sourceText(src, files) {
  const s = parseSrc(src).find((x) => files[x.file]);
  if (!s) return '';
  const lines = files[s.file].split('\n').slice(s.line - 1, s.endLine);
  if (!lines.length) return '';
  if (s.endCol) lines[lines.length - 1] = lines[lines.length - 1].slice(0, s.endCol - 1);
  lines[0] = lines[0].slice(s.col - 1);
  return lines.map((l) => l.replace(/\/\/.*$/, '').trim()).join(' ').trim();
}

/**
 * Compile a design with its rules.
 * @returns {Promise<{ ok: boolean, diagnostics: object[], log: string, trouble?: { title, detail } } & Partial<ReturnType<typeof lower>>>}
 */
export async function build({ design, rules = '', top = findTop(design) }) {
  const files = { [DESIGN]: withRules(design, top), [RULES]: rules || '\n' };
  const res = await runYosys({ files, script: `read_verilog -formal -sv ${DESIGN}; hierarchy -check ${top ? `-top ${top}` : '-auto-top'}; proc; flatten; memory; opt_clean; check; write_json out.json` });
  if (!res.ok || !res.files['out.json']) return { ok: false, diagnostics: res.diagnostics, log: res.log };
  return { ok: true, diagnostics: res.diagnostics, log: res.log, ...lower(JSON.parse(res.files['out.json']), { [DESIGN]: design, [RULES]: rules }) };
}

/**
 * Get a netlist ready for the solver. Returns the module with its rules taken out and listed beside it:
 *   files    the source, for quoting it back
 *   mod      the cells, ports and names, with an alias net for every input (zi_0…) and register (zq_0…)
 *   props    the rules, each with the bits that say "it applies now" (en) and "it holds" (a)
 *   inputs   what the solver may choose on every clock: the real inputs, and anything the design leaves open
 *   regs     the state. `name` is null for registers the rules brought with them ($past)
 *   clock    the clock input's name, or null for a design without flip-flops
 *   trouble  a reason this design can't be proven here, in words
 */
export function lower(netlist, files = {}) {
  const { name: top, mod } = topModule(netlist);
  let bit = 1;
  const each = (bits) => { for (const b of bits) if (typeof b === 'number' && b > bit) bit = b; };
  for (const n of Object.values(mod.netnames)) each(n.bits);
  for (const c of Object.values(mod.cells)) Object.values(c.connections).forEach(each);

  const cells = {}, props = [], clocks = new Map(), driven = new Set();
  let first = null, trouble = null;
  const out = (c, p) => (c.port_directions?.[p] ?? (p === 'Y' || p === 'Q' ? 'output' : 'input')) === 'output';
  const onClock = (b, pol, src) => { const k = `${b}`; clocks.set(k, { ...(clocks.get(k) ?? { bit: b, pol: new Set(), src }) }); clocks.get(k).pol.add(pol); };

  for (const [name, c] of Object.entries(mod.cells)) {
    if (/^\$(scopeinfo|print)$/.test(c.type)) continue;
    if (c.type === '$check') {
      const P = c.parameters, trg = c.connections.TRG;
      const kind = { assert: 'assert', assume: 'assume', cover: 'cover' }[P.FLAVOR];
      if (!kind) { trouble ??= { title: 'That kind of rule needs a bigger tool', detail: 'This page understands assert, assume and cover.' }; continue; }
      const start = !trg.length && /1$/.test(P.TRG_ENABLE); // an initial block: true of the first clock only
      if (start) first ??= ++bit;
      for (const b of trg) onClock(b, /1$/.test(P.TRG_POLARITY) ? 1 : 0, c.attributes.src);
      const at = parseSrc(c.attributes.src).find((s) => files[s.file]) ?? {};
      props.push({ id: 0, kind, start, name: /^\$/.test(name) ? null : name.split('.').pop(), file: at.file ?? null, line: at.line ?? 0, col: at.col ?? 0, text: sourceText(c.attributes.src, files), a: c.connections.A[0], en: start ? first : c.connections.EN[0] });
      continue;
    }
    if (LATCH.test(c.type)) trouble ??= { title: 'There\'s a latch in here', detail: 'Proofs on this page go one clock at a time, and a latch doesn\'t wait for a clock. Give every branch of the combinational block a value.', src: c.attributes?.src };
    if (/^\$mem/.test(c.type)) trouble ??= { title: 'There\'s a memory in here that didn\'t turn into registers', detail: 'Make it smaller. A few entries prove the same things as a thousand.', src: c.attributes?.src };
    if (FF.test(c.type) && c.connections.CLK) onClock(c.connections.CLK[0], /1$/.test(c.parameters.CLK_POLARITY) ? 1 : 0, c.attributes?.src);
    cells[name] = structuredClone(c);
    for (const [p, bits] of Object.entries(c.connections)) if (out(c, p)) bits.forEach((b) => driven.add(b));
  }

  props.sort((p, q) => (p.file === q.file ? p.line - q.line || p.col - q.col : p.file === RULES ? 1 : -1)).forEach((p, i) => { p.id = i; });

  const ports = Object.entries(mod.ports).filter(([, p]) => p.direction === 'input');
  let clock = null;
  if (clocks.size > 1) trouble ??= { title: 'There are two clocks in here', detail: 'Proofs on this page step one clock at a time, so everything has to run on the same one.', src: [...clocks.values()][1].src };
  if (clocks.size === 1) {
    const [{ bit: b, pol, src }] = [...clocks.values()];
    clock = ports.find(([, p]) => p.bits.length === 1 && p.bits[0] === b)?.[0] ?? null;
    if (!clock) trouble ??= { title: 'The clock isn\'t an input', detail: 'Something in the design makes its own clock. Use one clock for everything and an enable to slow things down.', src };
    else if (pol.size > 1) trouble ??= { title: 'Both clock edges are in use', detail: 'Part of the design works on posedge and part on negedge. Proofs on this page need everything on one edge.', src };
  }
  for (const [, p] of ports) p.bits.forEach((b) => driven.add(b));

  // Whatever nothing drives, and every x in the code, can be anything: the solver picks, and picks the worst.
  const free = [];
  const open = new Set();
  for (const c of Object.values(cells)) for (const [p, bits] of Object.entries(c.connections)) if (!out(c, p)) {
    c.connections[p] = bits.map((b) => {
      if (b === 'x' || b === 'z') { free.push(++bit); return bit; }
      if (typeof b === 'number' && !driven.has(b) && b !== first) open.add(b);
      return b;
    });
  }
  for (const p of props) for (const b of [p.a, p.en]) if (typeof b === 'number' && !driven.has(b) && b !== first) open.add(b);
  free.push(...open);

  const netnames = { ...mod.netnames };
  const alias = (n, bits) => { netnames[n] = { hide_name: 0, bits, attributes: { keep: '1' } }; return n; };
  const inputs = ports.filter(([n]) => n !== clock).map(([name, p], i) => ({ name, bits: p.bits, alias: alias(`zi_${i}`, p.bits) }));
  if (free.length) inputs.push({ name: null, bits: free, alias: alias(`zi_${inputs.length}`, free) });
  const nameOf = new Map(), checkEn = new Set(props.map((p) => p.en));
  for (const [n, nn] of Object.entries(mod.netnames)) if (!nn.hide_name && !(n.endsWith('_EN') && nn.bits.length === 1 && checkEn.has(nn.bits[0]))) nameOf.set(nn.bits.join(), nameOf.get(nn.bits.join()) ?? n);
  const regs = Object.values(cells).filter((c) => FF.test(c.type)).map((c, i) => {
    const bits = c.connections.Q, src = parseSrc(c.attributes?.src)[0];
    const init = initOf(mod, bits);
    return { name: nameOf.get(bits.join()) ?? partName(mod, bits), bits, init, ofRules: src?.file === RULES, alias: alias(`zq_${i}`, bits) };
  });
  for (const r of regs) if (r.ofRules && !Object.hasOwn(mod.netnames, r.name ?? '')) r.name = null;

  // The rules' own two bits get names as well, so they can be found again once this is gates (explore.js).
  for (const p of props) { alias(`zp_${p.id}_a`, [p.a]); alias(`zp_${p.id}_en`, [p.en]); }
  if (first) alias('z_first_y', [first]);

  return { top, files, mod: { ...mod, cells, netnames, ports: { ...mod.ports, ...(free.length ? { zfree: { direction: 'input', bits: free } } : {}) } }, props, inputs, regs, clock, first, nextBit: bit + 1, trouble };
}

const initOf = (mod, bits) => {
  for (const n of Object.values(mod.netnames)) if (n.attributes?.init && n.bits.join() === bits.join()) return n.attributes.init;
  return null;
};

/** A register Yosys split up, by the wire it's part of: q[3:2]. */
function partName(mod, bits) {
  for (const [n, nn] of Object.entries(mod.netnames)) {
    if (nn.hide_name) continue;
    const at = nn.bits.indexOf(bits[0]);
    if (at >= 0 && bits.every((b, i) => nn.bits[at + i] === b)) return `${n}[${bits.length > 1 ? `${at + bits.length - 1}:` : ''}${at}]`;
  }
  return null;
}

/**
 * The module as Yosys JSON, with only the rules this run is about.
 * @param {ReturnType<typeof lower>} b
 * @param {{ assert?: object[], assume?: object[], never?: object[] }} pick
 *   assert: to be proven. assume: taken as given. never: cover rules, turned into "this can't happen".
 *   walk: for the explorer, which keeps track of the first clock by itself.
 */
export function toJSON(b, { assert = [], assume = [], never = [], walk = false } = {}) {
  const cells = { ...b.mod.cells };
  let bit = b.nextBit;
  const rule = (type, name, a, en) => { cells[name] = { hide_name: 0, type, parameters: {}, attributes: {}, port_directions: { A: 'input', EN: 'input' }, connections: { A: [a], EN: [en] } }; };
  for (const p of assert) rule('$assert', `z_assert_${p.id}`, p.a, p.en);
  for (const p of assume) rule('$assume', `z_assume_${p.id}`, p.a, p.en);
  for (const p of never) {
    const y = bit++;
    cells[`z_not_${p.id}`] = { hide_name: 0, type: '$_NOT_', parameters: {}, attributes: {}, port_directions: { A: 'input', Y: 'output' }, connections: { A: [p.a], Y: [y] } };
    rule('$assert', `z_never_${p.id}`, y, p.en);
  }
  // "The first clock" is a flip-flop that starts at 1, so that it's part of the state. With Yosys' own
  // $initstate it isn't, and then -tempinduct proves things that are false: it only looks at runs that
  // never repeat a state, and a run may well come back to whatever the registers woke up with.
  let netnames = b.mod.netnames;
  if (b.first && b.clock && !walk) {
    const like = Object.values(cells).find((c) => c.parameters?.CLK_POLARITY !== undefined);
    cells.z_first = { hide_name: 0, type: '$dff', parameters: { WIDTH: '1', CLK_POLARITY: like?.parameters.CLK_POLARITY ?? '1' }, attributes: {}, port_directions: { CLK: 'input', D: 'input', Q: 'output' }, connections: { CLK: [b.mod.ports[b.clock].bits[0]], D: ['0'], Q: [b.first] } };
    netnames = { ...netnames, z_first_y: { ...netnames.z_first_y, attributes: { ...netnames.z_first_y.attributes, init: '1' } } };
  } else if (b.first) cells.z_first = { hide_name: 0, type: '$initstate', parameters: {}, attributes: {}, port_directions: { Y: 'output' }, connections: { Y: [b.first] } };
  return JSON.stringify({ creator: 'Chiplore', modules: { [b.top]: { attributes: b.mod.attributes, parameter_default_values: {}, ports: b.mod.ports, cells, netnames } } });
}
