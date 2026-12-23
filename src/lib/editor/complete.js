// Suggestions while typing: the problem's ports, names already in the file, the language's
// words, and a few blocks nobody should have to type twice. Tab takes one. Enter is always
// a new line unless you've moved into the list, so finishing a word never surprises you.
import { snippetCompletion } from '@codemirror/autocomplete';
import { stripVerilog } from './indent.js';

const words = (s) => s.trim().split(/\s+/);
const WORDS = {
  verilog: words('module endmodule input output inout wire reg logic integer always assign if else begin end posedge negedge initial case casez endcase default parameter localparam signed function endfunction generate endgenerate genvar for'),
  sv: words('module endmodule input output wire reg logic bit int byte string always_ff always_comb assign if else begin end posedge negedge initial case endcase default parameter localparam class endclass extends virtual function endfunction task endtask return new this super null rand randc constraint inside dist solve before with covergroup endgroup coverpoint cross bins ignore_bins illegal_bins option property endproperty sequence endsequence assert assume cover disable iff throughout fork join join_any join_none forever repeat foreach while wait automatic mailbox $display $error $fatal $finish $time $past $rose $fell $stable $urandom_range $sformatf randomize'),
  python: words('async await def for in range while if elif else return assert import from as with not and or is try except finally raise class lambda pass break continue True False None RisingEdge FallingEdge Timer ClockCycles ReadOnly Clock start_soon'),
  asm: [],
};

const block = (template, label, detail, boost = 3) => snippetCompletion(template, { label, detail, type: 'snippet', boost });
function blocksFor(lang, clk) {
  if (lang === 'verilog' || lang === 'sv') {
    const ff = lang === 'sv' ? 'always_ff' : 'always', comb = lang === 'sv' ? 'always_comb' : 'always @(*)';
    return [
      block(`${ff} @(posedge ${clk}) begin\n\t\${}\nend`, `${ff} @(posedge ${clk})`, 'clocked block', 4),
      block(`${comb} begin\n\t\${}\nend`, comb, 'combinational block'),
      block('case (${sel})\n\t${value}: ${};\n\tdefault: ;\nendcase', 'case (…)', 'case with a default'),
      block('if (${cond}) begin\n\t${}\nend else begin\n\t\nend', 'if … else', 'both branches'),
    ];
  }
  if (lang === 'python') return [block('@cocotb.test()\nasync def ${name}(dut):\n\t${}', '@cocotb.test()', 'a new test')];
  return [];
}

/** ports: [{ name, dir: 'in'|'out', width, about }], as the problem pages have them. */
export function completer(lang, ports = []) {
  const clk = ports.find((p) => p.dir === 'in' && /clk|clock/.test(p.name))?.name ?? 'clk';
  const fromPorts = ports.map((p) => ({ label: p.name, type: 'port', boost: 2, detail: `${p.dir === 'in' ? 'input' : 'output'}${p.width > 1 ? ` [${p.width - 1}:0]` : ''}`, info: p.about }));
  const fixed = [...fromPorts, ...blocksFor(lang, clk), ...WORDS[lang].map((label) => ({ label, type: 'word' }))];
  const known = new Set([...fromPorts.map((o) => o.label), ...WORDS[lang]]);
  return (cx) => {
    const at = cx.matchBefore(/[$@A-Za-z_][\w$]*/);
    if (!at || (!cx.explicit && at.to - at.from < 2)) return null;
    const doc = cx.state.doc.toString();
    const code = lang === 'python' || lang === 'asm' ? doc.replace(/#[^\n]*|"[^"\n]*"/g, (m) => ' '.repeat(m.length)) : stripVerilog(doc);
    if (code[at.from] === ' ') return null;                        // inside a comment or a string
    const names = new Set();
    for (const m of code.matchAll(/[A-Za-z_][\w$]*/g)) if (m[0].length > 2 && m.index !== at.from && !known.has(m[0])) names.add(m[0]);
    const all = [...fixed, ...[...names].map((label) => ({ label, type: 'name', boost: 1 }))];
    // Nothing to offer for a word that's already finished, unless a whole block starts with it.
    if (all.some((o) => o.label === at.text) && !all.some((o) => o.type === 'snippet' && o.label.startsWith(at.text))) return null;
    return { from: at.from, options: all };                        // asked again on every key, so a finished word closes the list
  };
}
