// The state machine inside a design, as a drawing instead of code.
//
//   const m = await machines(code);
//   m.list[0]  // { reg, states: [{ value, name, reach }], arrows: [{ from, to, label, taken }], reset, how }
//
// Two sources, checked against each other. Yosys' fsm_extract reads the next-state logic and
// says which arrows the code draws and under what condition. The explorer (explore.js) walks
// the design from reset and says which of those arrows can ever be taken. A state the code
// draws and the explorer never reaches is worth knowing about, and so is one with no way out.
import { runYosys } from '../../sim/yosys.js';
import { build, blank, sourceText, toJSON, DESIGN } from './netlist.js';
import { explore, gates } from './explore.js';
import { RESET } from './equiv.js';

const MOST = 64; // states. A picture with more is a carpet.

/** Every state machine in the design, the likeliest one first. */
export async function machines(design, { top, mapper = async (b, g, o) => explore(b, g, o) } = {}) {
  const bare = await build({ design, top });
  if (!bare.ok || bare.trouble) return { ...bare, list: [] };
  const rst = bare.inputs.find((i) => i.name && i.bits.length === 1 && RESET.test(i.name));
  const low = rst && (/n(_?i)?$/i.test(rst.name) || /^n/i.test(rst.name));
  const b = rst ? await build({ design, top, rules: `initial assume (${low ? '!' : ''}${rst.name});\n` }) : bare;
  const names = constants(design), g = await gates(b), list = [];
  for (const reg of b.regs.filter((r) => r.name && r.bits.length <= 6)) {
    const table = await extract(b, reg, rst && { bit: rst.bits[0], active: low ? 0 : 1 });
    if (!table && reg.bits.length > 4) continue;
    const map = await mapper(b, g, { roots: [reg.alias], watch: reg.alias, hold: rst ? { [rst.name]: low ? 1 : 0 } : {} });
    const m = describe(b, reg, table, map.ok ? map : null, names);
    if (m) list.push({ ...m, rst: rst?.name ?? null, active: low ? 0 : 1 });
  }
  const rank = (m) => (m.enum ? 8 : 0) + (m.how === 'code' ? 4 : 0) + (/state|^st$|fsm|phase|mode/i.test(m.reg.name) ? 2 : 0) + (m.named ? 2 : 0) + (m.states.length > 2 ? 1 : 0);
  list.sort((p, q) => rank(q) - rank(p));
  return { ...b, list };
}

/** Yosys' own reading of the next-state logic around one register, or null if it can't make one out. */
async function extract(b, reg, reset) {
  const res = await runYosys({ quiet: false, files: { 'in.json': toJSON(b, { walk: true }) }, script: `read_json in.json; opt -nosdff -nodffe; setattr -unset fsm_encoding w:*; setattr -set fsm_encoding "auto" w:${reg.alias}; fsm_extract; write_json out.json` });
  if (!res.ok || !res.files['out.json']) return null;
  const mod = JSON.parse(res.files['out.json']).modules[b.top];
  const cell = Object.values(mod.cells).find((c) => c.type === '$fsm');
  if (!cell) return null;
  const P = cell.parameters, n = (k) => parseInt(P[k], 2);
  const W = n('STATE_BITS'), L = n('STATE_NUM_LOG2'), CI = n('CTRL_IN_WIDTH'), CO = n('CTRL_OUT_WIDTH');
  const states = Array.from({ length: n('STATE_NUM') }, (_, i) => parseInt(P.STATE_TABLE.slice(P.STATE_TABLE.length - (i + 1) * W, P.STATE_TABLE.length - i * W), 2));
  const size = L + CI + L + CO, rows = [];
  for (let i = 0; i < n('TRANS_NUM'); i++) {
    const row = P.TRANS_TABLE.slice(P.TRANS_TABLE.length - (i + 1) * size, P.TRANS_TABLE.length - i * size);
    rows.push({ from: states[parseInt(row.slice(0, L), 2)], when: row.slice(L, L + CI), to: states[parseInt(row.slice(L + CI, L + CI + L), 2)] });
  }
  // The signals the machine looks at, leftmost first like the rows. A signal is a name if it has one,
  // or the expression in the code that makes it.
  const signals = [...cell.connections.CTRL_IN].reverse().map((bit) => signal(b, mod, bit));
  const at = reset ? signals.findIndex((s) => s.bit === reset.bit) : -1;
  const drop = []; // columns that say nothing: the reset (its rows go), and the state looking at itself
  let kept = rows;
  signals.forEach((s, k) => {
    const own = reg.bits.indexOf(s.bit);
    if (k !== at && own < 0) return;
    drop.push(k);
    kept = kept.filter((r) => {
      if (r.when[k] === '-') return true;
      const v = Number(r.when[k]) ^ (s.flip ? 1 : 0);
      return k === at ? v !== reset.active : v === ((r.from >> own) & 1);
    });
  });
  return { states, signals: signals.filter((_, k) => !drop.includes(k)), rows: kept.map((r) => ({ ...r, when: [...r.when].filter((_, k) => !drop.includes(k)).join('') })) };
}

/** What to call one bit the machine looks at. */
function signal(b, mod, bit) {
  for (const [n, p] of Object.entries(b.mod.ports)) { const i = p.bits.indexOf(bit); if (i >= 0) return { bit, text: p.bits.length > 1 ? `${n}[${i}]` : n }; }
  for (const [n, nn] of Object.entries(b.mod.netnames)) if (!nn.hide_name && nn.bits.length === 1 && nn.bits[0] === bit && !/^z[iqp]_/.test(n)) return { bit, text: n };
  const find = (cells) => Object.values(cells).find((c) => c.connections.Y?.length === 1 && c.connections.Y[0] === bit);
  const cell = find(mod.cells) ?? find(b.mod.cells);
  const text = cell && sourceText(cell.attributes?.src, b.files);
  if (cell && /^\$(logic_)?not$/.test(cell.type) && cell.connections.A.length === 1) { const s = signal(b, mod, cell.connections.A[0]); return { ...s, flip: !s.flip }; }
  for (const [n, nn] of Object.entries(b.mod.netnames)) { const i = nn.bits.indexOf(bit); if (!nn.hide_name && i >= 0 && !/^z[iqp]_/.test(n)) return { bit, text: `${n}[${i}]` }; }
  return { bit, text: plain(text ?? '') || '?' };
}

/** Fewest patterns that cover the same cases: 01 and 00 become 0-. Greedy, which is plenty for a label. */
export function tidy(cubes) {
  let now = [...new Set(cubes)];
  for (let again = true; again;) {
    again = false;
    out: for (let i = 0; i < now.length; i++) for (let j = 0; j < now.length; j++) if (i !== j) {
      const a = now[i], b = now[j], diff = [...a].map((c, k) => (c === b[k] ? '' : k)).filter((k) => k !== '');
      if (diff.every((k) => a[k] === '-')) { now.splice(j, 1); again = true; break out; }
      if (diff.length === 1 && a[diff[0]] !== '-' && b[diff[0]] !== '-') { const k = diff[0]; now[i] = `${a.slice(0, k)}-${a.slice(k + 1)}`; now.splice(j, 1); again = true; break out; }
      // 1- and 01 are 1- and -1: a pattern may grow into what its neighbour already covers.
      const clash = diff.filter((k) => a[k] !== '-' && b[k] !== '-');
      if (clash.length === 1) {
        const k = clash[0], wide = `${b.slice(0, k)}-${b.slice(k + 1)}`;
        if ([...a].every((c, x) => x === k || c === '-' || c === b[x])) { now[j] = wide; again = true; break out; }
      }
    }
  }
  return now.sort();
}

const plain = (t) => t.replace(/\b\d+'d(\d+)\b/g, '$1'); // 3'd7 is a 7
const tight = (t) => /^!?[\w.[\]:']+$/.test(t);
const FLIP = { '==': '!=', '!=': '==', '<': '>=', '>=': '<', '>': '<=', '<=': '>' };
/** The opposite of a condition, the way a person would write it. */
export function negate(t) {
  if (/^![\w.[\]]+$/.test(t)) return t.slice(1);
  const m = /^([\w.[\]:']+)\s*(==|!=|<=|>=|<|>)\s*([\w.[\]:']+)$/.exec(t);
  if (m) return `${m[1]} ${FLIP[m[2]]} ${m[3]}`;
  return tight(t) ? `!${t}` : `!(${t})`;
}

/** "go && !stop" from ['10'] and the signals' names. */
function words(cubes, signals) {
  return tidy(cubes).map((c) => {
    const lits = [...c].map((v, i) => (v === '-' ? null : (v === '1') !== !!signals[i].flip ? signals[i].text : negate(signals[i].text))).filter(Boolean);
    return lits.map((l) => (lits.length > 1 && /\|\||\?/.test(l) ? `(${l})` : l)).join(' && ');
  });
}

function describe(b, reg, table, map, names) {
  const W = reg.bits.length;
  const attrs = Object.values(b.mod.netnames).filter((n) => n.bits.join() === reg.bits.join()).map((n) => n.attributes ?? {});
  const enums = {};
  for (const a of attrs) for (const [k, v] of Object.entries(a)) { const m = /^enum_value_([01]+)$/.exec(k); if (m) enums[parseInt(m[1], 2)] = String(v).replace(/^\\/, ''); }
  const reached = new Map(); // value -> clocks after reset
  if (map) {
    const v = map.vars.find((x) => x.alias === reg.alias);
    if (!v) return null;
    map.reached.forEach((d, s) => { if (d < 0) return; const x = (s >> v.at) & (2 ** W - 1); if (!reached.has(x) || d < reached.get(x)) reached.set(x, d); });
  }
  const isEnum = Object.keys(enums).length > 0;
  // Names the code uses with this register count as well: Yosys drops a state nothing leads to.
  const values = new Set([...(table?.states ?? []), ...reached.keys(), ...Object.keys(enums).map(Number), ...(table ? names.used(reg.name).filter((v) => v < 2 ** W) : [])]);
  if (values.size < 2 || values.size > MOST) return null;
  if (!table && (!map || (reached.size > 16))) return null;

  const arrows = new Map();
  const arrow = (from, to) => { const k = `${from}>${to}`; if (!arrows.has(k)) arrows.set(k, { from, to, when: [], taken: null }); return arrows.get(k); };
  for (const r of table?.rows ?? []) arrow(r.from, r.to).when.push(r.when);
  if (map) {
    for (const a of arrows.values()) a.taken = false;
    for (const m of map.moves) {
      const a = arrow(m.from, m.to);
      a.taken = true;
      a.inputs = m.inputs;
      if (!table) a.set = m.when;
    }
  }
  let signals = table?.signals ?? [];
  if (!table && map) {
    // Without Yosys' table all we have is which inputs did it. Fine if the inputs decide it alone.
    const I = map.inputBits;
    signals = map.inputNames.map(({ name, i }) => { const p = b.inputs.find((x) => x.name === name); return { text: p?.bits.length > 1 ? `${name}[${i}]` : name ?? '?' }; });
    for (const a of arrows.values()) {
      const rest = [...arrows.values()].filter((x) => x !== a && x.from === a.from);
      a.mixed = I > 6 || rest.some((x) => [...x.set].some((n) => a.set.has(n)));
      if (!a.mixed) a.when = [...a.set].map((n) => Array.from({ length: I }, (_, i) => ((n >> i) & 1 ? '1' : '0')).join(''));
    }
  }
  const list = [...arrows.values()].map((a) => {
    const lone = ![...arrows.values()].some((x) => x !== a && x.from === a.from);
    const ways = a.mixed || lone ? [] : words(a.when, signals);
    return { from: a.from, to: a.to, taken: a.taken, inputs: a.inputs ?? null, mixed: !!a.mixed, ways, label: ways.join(' || ') };
  });
  const nameOf = (v) => enums[v] ?? names.pick(reg.name, v, W);
  const states = [...values].sort((x, y) => x - y).map((value) => ({
    value, bits: value.toString(2).padStart(W, '0'), name: nameOf(value) ?? String(value),
    reach: map ? reached.get(value) ?? -1 : null,
    stuck: !list.some((a) => a.from === value && a.to !== value && a.taken !== false),
  }));
  // Without the explorer the arrows alone still settle it one way round: no path, no visit.
  const home = map ? [...reached].filter(([, d]) => d === 0).map(([v]) => v) : [];
  return {
    reg: { name: reg.name, alias: reg.alias, width: W }, states, arrows: list, how: table ? 'code' : 'walk', walked: !!map,
    reset: home.length === 1 ? home[0] : null, enum: isEnum, named: states.some((s) => Number.isNaN(Number(s.name))),
  };
}

/** Names for values, from localparam, parameter and `define. pick(reg, value) finds the one used with that register. */
export function constants(code) {
  const text = blank(code), found = [];
  const num = (t) => {
    const m = /^(\d*)\s*'\s*s?([bdho])\s*([0-9a-f_]+)$/i.exec(t.trim());
    if (m) return parseInt(m[3].replace(/_/g, ''), { b: 2, o: 8, d: 10, h: 16 }[m[2].toLowerCase()]);
    return /^\d+$/.test(t.trim()) ? +t.trim() : null;
  };
  for (const m of text.matchAll(/\b(?:localparam|parameter)\b([^;]*?)(?=;|\)\s*\()/g)) for (const d of m[1].matchAll(/(\w+)\s*=\s*([^,=]+)/g)) { const v = num(d[2]); if (v !== null) found.push({ name: d[1], v }); }
  for (const m of text.matchAll(/`define\s+(\w+)\s+([^\n]+)/g)) { const v = num(m[2]); if (v !== null) found.push({ name: m[1], v }); }
  // A name belongs to a register if the code compares, sets or lists it there: state <= IDLE,
  // state == IDLE, or a label inside case (state). The same goes for the register's "next" wire.
  const uses = (name, reg) => {
    const own = reg.replace(/^.*\./, '').replace(/\W/g, '.');
    const kin = [own, ...[...text.matchAll(new RegExp(`\\b${own}\\s*<=\\s*(\\w+)\\s*;`, 'g'))].map((m) => m[1]).filter((w) => !found.some((f) => f.name === w) && !/^\d/.test(w))];
    const any = `\\b(?:${kin.join('|')})\\b`, it = new RegExp(`\\b${name}\\b`);
    const set = (text.match(new RegExp(`${any}\\s*(?:(?:==|!=)\\s*|<?=(?!=)(?:(?!\\b(?:begin|if)\\b)[^;])*?\\b)\`?${name}\\b`, 'g')) ?? []).length;
    const cases = [...text.matchAll(new RegExp(`\\bcase[zx]?\\s*\\(\\s*${any}\\s*\\)([\\s\\S]*?)\\bendcase`, 'g'))].filter((m) => it.test(m[1])).length;
    return set + cases;
  };
  return {
    list: found,
    used: (reg) => [...new Set(found.filter((f) => uses(f.name, reg)).map((f) => f.v))],
    pick(reg, v) {
      const best = found.filter((f) => f.v === v).map((f) => ({ ...f, n: uses(f.name, reg) })).filter((f) => f.n).sort((a, b) => b.n - a.n)[0];
      return best?.name ?? null;
    },
  };
}

export { DESIGN };
