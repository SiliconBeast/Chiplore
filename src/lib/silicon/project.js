// Turns somebody's Verilog into the folder the chip recipe expects: src/, test/, chip.yaml and the workflow. (docs/silicon.md)

const bare = (code) => code.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*$/gm, '').replace(/"(?:\\.|[^"\\\n])*"/g, '""');
const all = (re, s) => [...s.matchAll(re)].map((m) => m[1]);

/** The names of the modules a file defines. */
export const modulesIn = (code) => all(/\bmodule\s+(?:automatic\s+)?([A-Za-z_]\w*)/g, bare(code));

/** The module nobody else uses: that one is the chip. When several are left over, the last one written. */
export function topOf(files) {
  const code = Object.values(files).map(bare).join('\n'), names = modulesIn(code);
  const used = new Set(names.filter((n) => new RegExp(`\\b${n}\\s*(?:#\\s*\\(|[A-Za-z_]\\w*\\s*(?:\\[[^\\]]*\\]\\s*)?\\()`).test(code.replace(/\bmodule\s+\w+/g, 'module'))));
  return names.filter((n) => !used.has(n)).at(-1) ?? names.at(-1) ?? null;
}

/** The top module's clock port: an input called something like clk. null if it has none. */
export function clockOf(files, top) {
  const code = Object.values(files).map(bare).join('\n'), m = code.match(new RegExp(`\\bmodule\\s+${top}\\b([\\s\\S]*?)\\bendmodule\\b`));
  if (!m) return null;
  const inputs = all(/\binput\b([^;)]*)/g, m[1]).flatMap((s) => s.split(/\boutput\b|\binout\b/)[0].match(/[A-Za-z_]\w*/g) ?? []);
  const edges = all(/\b(?:posedge|negedge)\s+(\w+)/g, m[1]);
  return inputs.find((n) => /^(?:i_)?(?:sys_?)?cl(?:oc)?k(?:_i|_in)?$/i.test(n)) ?? inputs.find((n) => /cl(oc)?k/i.test(n)) ?? inputs.find((n) => edges.includes(n) && !/re?se?t/i.test(n)) ?? null;
}

/** A file is a test if it makes its own stimulus: a module with no ports, or one that calls $finish. */
export const isTest = (code) => /\$(finish|fatal|stop)\b/.test(bare(code)) || /\bmodule\s+\w+\s*(?:\(\s*\)\s*)?;/.test(bare(code));

const safe = (name) => name.split(/[\\/]/).pop().replace(/[^\w.-]/g, '_').replace(/^\.+/, '') || 'design.v';

/** files: { 'name.v': code }. Returns { top, clock, files: { 'src/name.v': code, 'chip.yaml': ... } }, or { problem } in words. */
export function project(files, { top, starterYaml }) {
  const src = {}, test = {};
  for (const [name, code] of Object.entries(files)) (isTest(code) ? test : src)[safe(name)] = code;
  if (!Object.values(src).some((c) => modulesIn(c).length)) return { problem: Object.keys(test).length ? 'Those files are all testbenches. Add the design they test.' : 'There is no Verilog module in there.' };
  const chip = top && Object.values(src).some((c) => modulesIn(c).includes(top)) ? top : topOf(src), clock = clockOf(src, chip), ext = Object.keys(src).some((n) => n.endsWith('.sv'));
  const yaml = starterYaml.replace(/^DESIGN_NAME: \S+/m, `DESIGN_NAME: ${chip}`).replace(/^CLOCK_PORT: \S+/m, `CLOCK_PORT: ${clock ?? 'null'}`)
    .replace(/^VERILOG_FILES: .*$/m, (l) => (ext ? 'VERILOG_FILES: ["dir::src/*.v", "dir::src/*.sv"]' : l));
  const out = {};
  for (const [n, c] of Object.entries(src)) out[`src/${n}`] = c;
  for (const [n, c] of Object.entries(test)) out[`test/${n}`] = c;
  out['chip.yaml'] = yaml;
  // Uploading can't delete the copied project's own design, so these take its place.
  if (chip !== 'breathe') for (const f of ['src/breathe.v', 'test/breathe_tb.v']) out[f] ??= '// The starter design was here. Yours has taken its place, so you can delete this file.\n';
  return { top: chip, clock, files: out, tests: Object.keys(test).length };
}

/** The GitHub pages for each step, once we know the account and the repository. */
export function links(owner, repo) {
  const o = /^[A-Za-z\d](?:[A-Za-z\d-]{0,38})$/.test(owner) ? owner : '', r = /^[\w.-]{1,100}$/.test(repo) && !/^\.+$/.test(repo) ? repo : 'my-chip', at = `https://github.com/${o}/${r}`;
  return {
    make: `https://github.com/new?${new URLSearchParams({ template_owner: 'SiliconBeast', template_name: 'my-chip-template', ...(o && { owner: o }), name: r, visibility: 'public' })}`,
    upload: o && `${at}/upload/main`, runs: o && `${at}/actions`, view: o && `view/?${new URLSearchParams({ repo: `${o}/${r}` })}`,
  };
}

/* ---------- a zip file, stored without compression ---------- */
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function zip(files) {
  const text = new TextEncoder(), body = [], index = []; let at = 0;
  const pack = (sig, fields) => { const v = new DataView(new ArrayBuffer(4 + fields.reduce((n, [size]) => n + size, 0))); v.setUint32(0, sig, true); let p = 4; for (const [size, n] of fields) { size === 2 ? v.setUint16(p, n, true) : v.setUint32(p, n, true); p += size; } return new Uint8Array(v.buffer); };
  for (const [name, content] of Object.entries(files)) {
    const n = text.encode(name), d = text.encode(content);
    // Version 2.0, names in UTF-8, no compression, dated 1 January 1980 (zip's zero).
    const same = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 0x21], [4, crc(d)], [4, d.length], [4, d.length], [2, n.length], [2, 0]];
    body.push(pack(0x04034b50, same), n, d);
    index.push(pack(0x02014b50, [[2, 20], ...same, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]]), n);
    at += 30 + n.length + d.length;
  }
  const size = index.reduce((s, b) => s + b.length, 0), count = Object.keys(files).length;
  return new Blob([...body, ...index, pack(0x06054b50, [[2, 0], [2, 0], [2, count], [2, count], [4, size], [4, at], [2, 0]])], { type: 'application/zip' });
}
