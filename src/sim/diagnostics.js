// Turn Yosys' log text into structured diagnostics:
//   [{ file, line, col, severity: 'error' | 'warning', message }]
// Rewriting them into friendly language is the judge's job (src/lib/judge);
// this layer only finds them and points at the right line.

const ANSI = /\x1b\[[0-9;]*m/g;

export function stripAnsi(s) { return String(s ?? '').replace(ANSI, ''); }

export function parseDiagnostics(log, files = {}) {
  const lines = stripAnsi(log).split(/\r?\n/);
  const out = [];
  const head = /^(?:(\S+?):(\d+)(?:\.(\d+))?(?:-\d+(?:\.\d+)?)?:\s*)?(ERROR|Warning):\s*(.*)$/;
  for (let i = 0; i < lines.length; i++) {
    const m = head.exec(lines[i].trim());
    if (!m) continue;
    let message = m[5].trim();
    while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1]) && !head.test(lines[i + 1].trim())) {
      message += '\n' + lines[++i].trim();
    }
    let file = m[1], line = m[2] ? +m[2] : undefined, col = m[3] ? +m[3] : undefined;
    if (!file) {
      // Many Yosys messages carry the location inside the text: "... at design.v:2.10-2.15."
      const names = Object.keys(files).map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') || '[\\w./-]+\\.s?v';
      const inner = new RegExp(`(${names}):(\\d+)(?:\\.(\\d+))?`).exec(message);
      if (inner) { file = inner[1]; line = +inner[2]; col = inner[3] ? +inner[3] : undefined; }
    }
    const d = { severity: m[4] === 'ERROR' ? 'error' : 'warning', message: message.replace(/\\(?=[A-Za-z_])/g, '').replace(/\s+$/, '') };
    if (file) d.file = file;
    if (line) d.line = line;
    if (col) d.col = col;
    if (!out.some((o) => o.message === d.message && o.line === d.line)) out.push(d);
  }
  return out;
}
