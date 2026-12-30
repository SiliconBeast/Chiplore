// Helpers for reading the JSON that Yosys `write_json` produces.
// Bits are numbers (net ids) or the strings "0", "1", "x", "z" for constants.

/** Pick the top module: the one marked top, else the only one, else by name. */
export function topModule(netlist, name) {
  const mods = netlist?.modules ?? {};
  if (name && mods[name]) return { name, mod: mods[name] };
  for (const [n, m] of Object.entries(mods)) {
    if (m.attributes && parseInt(m.attributes.top ?? '0', 2) === 1) return { name: n, mod: m };
  }
  const names = Object.keys(mods);
  if (names.length === 1) return { name: names[0], mod: mods[names[0]] };
  throw new Error(`Couldn't tell which module is the top. Modules: ${names.join(', ') || 'none'}.`);
}

/** Top-level ports in declaration order: [{ name, direction, width }]. A range that isn't [N:0] adds `offset` (its lowest index) or `upto` ([0:N]). */
export function ports(netlist, top) {
  const { mod } = topModule(netlist, top);
  return Object.entries(mod.ports ?? {}).map(([name, p]) => ({ name, direction: p.direction, width: p.bits.length, ...(p.offset && { offset: p.offset }), ...(p.upto && { upto: true }) }));
}

/** Parameter strings in Yosys JSON are binary; numbers may also appear. */
export function param(cell, key, fallback = 0) {
  const v = cell.parameters?.[key];
  if (v === undefined) return fallback;
  if (typeof v === 'number') return v;
  if (/^[01xz]+$/i.test(v)) return /[xz]/i.test(v) ? fallback : parseInt(v, 2);
  return v;
}

/** Parameter as an LSB-first array of 0/1/2 (2 = X), padded to width. */
export function paramBits(cell, key, width) {
  const v = cell.parameters?.[key];
  const out = new Array(width).fill(0);
  if (v === undefined) return out;
  if (typeof v === 'number') { for (let i = 0; i < width; i++) out[i] = (v >> i) & 1; return out; }
  const s = String(v);
  for (let i = 0; i < width && i < s.length; i++) {
    const c = s[s.length - 1 - i];
    out[i] = c === '1' ? 1 : c === '0' ? 0 : 2;
  }
  return out;
}

/** Parse a Yosys src attribute such as "design.v:6.18-6.30|design.v:9.1-9.4". */
export function parseSrc(src) {
  if (!src) return [];
  return String(src).split('|').map((part) => {
    const m = part.match(/^(.*?):(\d+)(?:\.(\d+))?(?:-(\d+)(?:\.(\d+))?)?$/);
    if (!m) return null;
    const line = +m[2];
    return { file: m[1], line, col: m[3] ? +m[3] : 1, endLine: m[4] ? +m[4] : line, endCol: m[5] ? +m[5] : undefined };
  }).filter(Boolean);
}

/** Named wires a person would recognise (ports + user-declared nets), deduped by bits. */
export function namedNets(netlist, top) {
  const { mod } = topModule(netlist, top);
  const portNames = Object.keys(mod.ports ?? {});
  const seen = new Set();
  const out = [];
  const add = (name, bits, direction, src) => {
    const key = bits.join(',');
    // One name per net is enough inside a design. A port is always kept, even when it's the same
    // wire as another one (assign out = in).
    if (direction === 'internal' && seen.has(key)) return;
    seen.add(key);
    out.push({ name, bits, width: bits.length, direction, src: parseSrc(src) });
  };
  for (const name of portNames) {
    const nn = mod.netnames?.[name];
    add(name, mod.ports[name].bits, mod.ports[name].direction, nn?.attributes?.src);
  }
  for (const [name, nn] of Object.entries(mod.netnames ?? {})) {
    if (nn.hide_name || portNames.includes(name)) continue;
    add(name, nn.bits, 'internal', nn.attributes?.src);
  }
  return out;
}

/** Count cells by type, e.g. { $_AND_: 3, $_DFF_P_: 1 }, plus a total. */
export function cellCounts(netlist, top) {
  const { mod } = topModule(netlist, top);
  const counts = {};
  let total = 0;
  for (const c of Object.values(mod.cells ?? {})) {
    counts[c.type] = (counts[c.type] ?? 0) + 1;
    total++;
  }
  return { counts, total };
}
