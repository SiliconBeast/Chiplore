// Write a trace as a Value Change Dump, the file every wave viewer reads
// (Surfer, GTKWave, WaveTrace). Only changes are written.

function ident(i) {
  let s = '';
  do { s += String.fromCharCode(33 + (i % 94)); i = Math.floor(i / 94); } while (i > 0);
  return s;
}

/**
 * @param {{signals:{name:string,width:number}[], steps:{t:number, values:Record<string,string>}[], top?:string}} trace
 * @param {{ timescale?: string, date?: string }} [opts]
 */
export function toVCD(trace, opts = {}) {
  const ids = new Map(trace.signals.map((s, i) => [s.name, ident(i)]));
  const lines = [];
  lines.push(`$date ${opts.date ?? new Date().toISOString()} $end`);
  lines.push('$version Chiplore simulator $end');
  lines.push(`$timescale ${opts.timescale ?? '1ns'} $end`);
  lines.push(`$scope module ${trace.top ?? 'top'} $end`);
  for (const s of trace.signals) lines.push(`$var wire ${s.width} ${ids.get(s.name)} ${s.name.replace(/\s/g, '_')} $end`);
  lines.push('$upscope $end', '$enddefinitions $end');
  const last = new Map();
  for (const step of trace.steps) {
    const changes = [];
    for (const s of trace.signals) {
      const v = step.values[s.name];
      if (v === undefined || last.get(s.name) === v) continue;
      last.set(s.name, v);
      changes.push(s.width === 1 ? `${v}${ids.get(s.name)}` : `b${v} ${ids.get(s.name)}`);
    }
    if (changes.length || step === trace.steps[0]) lines.push(`#${step.t}`, ...changes);
  }
  return lines.join('\n') + '\n';
}
