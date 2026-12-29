// Offline support, built after `astro build`.
//
// Walks dist/, sorts every file into the "shell" (all pages and the small assets
// they need, saved as soon as the service worker installs) or one of the
// engines (big WASM runtimes, saved the first time a student runs them, or
// all at once from /offline/). Each group gets a content hash, so a cache only
// changes when its files change: a lesson fix doesn't throw away 85 MB of Yosys.
//
// Writes dist/offline-manifest.json (read by /offline/) and dist/sw.js
// (src/offline/sw.js with the manifest inlined, so any change to the site
// changes the worker's bytes and the browser picks up the new version).
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Big runtimes, cached on first use. `match` gets a path relative to dist/, with / separators. */
export const ENGINES = [
  { id: 'yosys', label: 'Yosys', runs: 'Builds and runs your Verilog: lessons, the Lab, practice problems', match: (p) => p.startsWith('engines/yosys/') },
  { id: 'cocotb', label: 'Python and cocotb', runs: 'Python testbenches in the verification course (Pyodide)', match: (p) => p.startsWith('pyodide/') },
  { id: 'ngspice', label: 'ngspice', runs: 'Analog and RF circuit simulation', match: (p) => /^_astro\/spice\.worker[-.][^/]+\.js$/.test(p) },
  { id: 'kicanvas', label: 'KiCanvas', runs: 'The interactive KiCad board viewer', match: (p) => p.startsWith('vendor/kicanvas/') || p.startsWith('boards/') },
  { id: 'verilator', label: 'Verilator', runs: 'Checks your SystemVerilog in the SV labs', match: (p) => p.startsWith('engines/verilator/') },
  { id: 'fpga', label: 'FPGA board tools', runs: 'Builds your design for a real FPGA board and loads it over USB', match: (p) => /^engines\/(nextpnr-ice40|nextpnr-gowin|openfpgaloader)\//.test(p) },
  { id: 'silicon', label: 'A CPU, laid out', runs: 'The big example in the chip layout viewer', match: (p) => p === 'silicon/cpu.json' },
  { id: 'surfer', label: 'Surfer', runs: 'The full waveform viewer tab', match: (p) => p.startsWith('engines/surfer/') },
];

// Never precached: link preview pictures and the files for search engines, source maps, extensionless VERSION and NOTICE stamps (the preview server 404s them), the worker and manifest themselves, and font
// formats a modern browser never asks for when a .woff2 sits beside them.
const SKIP = [/^og\//, /^(sitemap\.xml|robots\.txt)$/, /\.map$/, /(^|\/)(VERSION|NOTICE)$/, /^sw\.js$/, /^offline-manifest\.json$/, /^_astro\/.+\.(ttf|woff)$/];

// A file this big landing in the shell would make every student download it on
// their first visit. Give it an engine group instead (or raise this on purpose).
export const SHELL_FILE_LIMIT = 2_500_000;

function walk(dir, rel = '', out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) walk(join(dir, e.name), r, out);
    else out.push(r);
  }
  return out;
}

/** The URL a file is requested at: pages by their directory, everything else as is. */
export function urlFor(rel, base) {
  if (rel === 'index.html') return base;
  if (rel.endsWith('/index.html')) return base + rel.slice(0, -'index.html'.length);
  return base + rel;
}

const short = (h) => h.digest('hex').slice(0, 12);

/** Build the manifest for a dist/ directory. Pure apart from reading files, so tests can run it on a fixture. */
export function buildManifest(dist, base = '/Chiplore/', engines = ENGINES) {
  const files = walk(dist).sort();
  const groups = new Map([['shell', []], ...engines.map((e) => [e.id, []])]);
  const tooBig = [];
  for (const rel of files) {
    if (SKIP.some((r) => r.test(rel))) continue;
    const engine = engines.find((e) => e.match(rel));
    const buf = readFileSync(join(dist, rel));
    const entry = { rel, url: urlFor(rel, base), bytes: buf.length, hash: createHash('sha256').update(buf).digest('hex') };
    if (!engine && buf.length > SHELL_FILE_LIMIT) tooBig.push(`${rel} (${(buf.length / 1e6).toFixed(1)} MB)`);
    groups.get(engine ? engine.id : 'shell').push(entry);
  }
  if (tooBig.length) {
    throw new Error(`offline: these files would be precached for every visitor; add them to an engine in scripts/offline.mjs:\n  ${tooBig.join('\n  ')}`);
  }
  const pack = (id, list, extra = {}) => {
    const h = createHash('sha256');
    for (const f of list) h.update(`${f.rel}\0${f.hash}\n`);
    const hash = short(h);
    return {
      id, ...extra, hash, cache: `chiplore-${id}-${hash}`,
      bytes: list.reduce((n, f) => n + f.bytes, 0),
      files: list.map((f) => [f.url, f.bytes]),
    };
  };
  const shellList = groups.get('shell');
  // The manifest itself is part of the shell, so /offline/ can read it offline.
  const shell = pack('shell', shellList, { label: 'Lessons and site', runs: 'Every page, lesson, exercise and the small simulators' });
  shell.files.push([`${base}offline-manifest.json`, 0]);
  const eng = engines
    .map((e) => pack(e.id, groups.get(e.id), { label: e.label, runs: e.runs }))
    .filter((g) => g.files.length);
  const version = short(createHash('sha256').update([shell.hash, ...eng.map((g) => g.hash)].join(',')));
  return { version, base, shell, engines: eng };
}

/** Write dist/offline-manifest.json and dist/sw.js. */
export function writeOffline(dist, base, template) {
  const m = buildManifest(dist, base);
  writeFileSync(join(dist, 'offline-manifest.json'), JSON.stringify(m));
  const src = readFileSync(template, 'utf8');
  if (!src.includes('self.__CHIPLORE_MANIFEST__')) throw new Error('offline: sw template lost its manifest placeholder');
  writeFileSync(join(dist, 'sw.js'), src.replace('self.__CHIPLORE_MANIFEST__', JSON.stringify(m)));
  return m;
}

const mb = (n) => `${(n / 1e6).toFixed(1)} MB`;

export const offline = () => {
  let base = '/';
  return {
    name: 'chiplore-offline',
    hooks: {
      'astro:config:done': ({ config }) => { base = config.base.replace(/\/?$/, '/'); },
      'astro:build:done': ({ dir, logger }) => {
        const template = new URL('../src/offline/sw.js', import.meta.url).pathname;
        const m = writeOffline(dir.pathname, base, template);
        logger.info(`shell ${mb(m.shell.bytes)} precached (${m.shell.files.length} files); on first use: ${m.engines.map((e) => `${e.id} ${mb(e.bytes)}`).join(', ')}`);
      },
    },
  };
};
