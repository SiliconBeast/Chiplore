// Runs Verilog off the page's own thread, so a loop that never ends can't freeze it.
import { runVerilog, buildVerilog } from './index.js';
import { labs } from '../../data/verilog-labs.js';

self.onmessage = ({ data }) => {
  const { id, kind, code, lab } = data;
  let out;
  try {
    if (kind === 'check') { const b = buildVerilog(code); out = b.ok ? { ok: true, warnings: b.design.warnings } : { ok: false, error: b.error, warnings: [] }; }
    else {
      out = runVerilog(code, { record: 2500, maxTime: 1e7, ...labs[lab]?.run });
      if (out.story) out.storyFull = !!out.story.full;
      const goal = labs[lab]?.check;
      if (goal && out.ok) out.checks = goal(out, code, (extra, top) => runVerilog(`${code}\n${extra}`, { top, maxTime: 1e6, files: labs[lab].run?.files }));
    }
  } catch (e) { out = { ok: false, error: { message: `The simulator itself hit a problem: ${e.message}`, line: null }, log: [], warnings: [], signals: [], blocks: [], tops: [], story: null, time: 0 }; }
  self.postMessage({ id, out });
};
