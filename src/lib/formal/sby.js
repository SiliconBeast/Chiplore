// The same proof as a file for SymbiYosys, the tool people run on their own machine.
// One .sby file holds the settings and the code, so `sby -f proof.sby` is all there is to it.
import { withRules, blank, RULES } from './netlist.js';

export function sbyFile({ design, rules = '', top, depth = 20 }) {
  const name = top ?? /\bmodule\s+(\w+)/.exec(blank(design))?.[1] ?? 'top';
  const code = withRules(design, top)
    .replace(/^[ \t]*`include "rules\.sv"\n`line [^\n]*\n/m, () => `\`ifdef FORMAL\n${rules.replace(/\n*$/, '\n')}\`endif\n`);
  const bare = blank(rules), has = (w) => new RegExp(`\\b${w}\\b`).test(bare);
  const tasks = [has('assert') || !has('cover') ? 'prove' : null, has('cover') ? 'cover' : null].filter(Boolean);
  return `# Made by Chiplore. Install SymbiYosys (https://yosyshq.readthedocs.io/projects/sby/), then run:
#   sby -f ${name}.sby
[tasks]
${tasks.join('\n')}

[options]
${tasks.map((t) => `${t}: mode ${t}`).join('\n')}
depth ${depth}

[engines]
smtbmc

[script]
read -formal design.sv
prep -top ${name}

[file design.sv]
${code.replace(/\n*$/, '\n')}`;
}
export { RULES };
