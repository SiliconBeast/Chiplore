// Verilator checks: lint a testbench (plus the design it drives) with real Verilator
// compiled to WebAssembly. Used by the browser worker and by the Node tests.

export const LINT_ARGS = ['--lint-only', '--timing', '-Wno-fatal', '-Wno-lint', '-Wno-style'];

/** Turn Verilator's stderr into [{ severity, code, file, line, col, message }]. */
export function parseVerilator(stderr) {
  const out = [];
  const lines = stderr.split('\n');
  for (const l of lines) {
    const m = /^%(Error|Warning)(?:-([A-Z0-9_]+))?: (?:([\w./-]+):(\d+):(\d+): )?(.*)$/.exec(l);
    if (!m) continue;
    if (/^Exiting due to/.test(m[6])) continue;
    out.push({ severity: m[1] === 'Error' ? 'error' : 'warning', code: m[2] ?? null, file: m[3] ?? null, line: m[4] ? +m[4] : null, col: m[5] ? +m[5] : null, message: m[6] });
  }
  return out;
}

/** files: { 'tb.sv': src, 'fifo.sv': design }. Returns { ok, diagnostics }. */
export async function lint(verilator, files) {
  const names = Object.keys(files);
  const r = await verilator.run({ args: [...LINT_ARGS, ...names], files: { ...files, '/dev/null': '' } });
  const diagnostics = parseVerilator(r.stderr).filter((d) => d.severity === 'error');
  return { ok: r.exitCode === 0 && !diagnostics.length, diagnostics, raw: r.stderr };
}
