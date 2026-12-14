// A textarea with Verilog colouring drawn underneath it. No dependencies.
const KW = /\b(module|endmodule|input|output|inout|always|assign|if|else|begin|end|posedge|negedge|initial|case|endcase|parameter|localparam)\b/;
const TY = /\b(wire|reg|logic|integer)\b/;

// SystemVerilog for verification: the Verilog words plus classes, constraints, coverage and SVA.
const SV_KW = /^(module|endmodule|interface|endinterface|input|output|inout|always|always_ff|always_comb|assign|if|else|begin|end|posedge|negedge|initial|final|case|endcase|default|parameter|localparam|class|endclass|extends|function|endfunction|task|endtask|return|new|this|super|null|virtual|rand|randc|constraint|solve|before|dist|inside|soft|with|covergroup|endgroup|coverpoint|cross|bins|ignore_bins|illegal_bins|binsof|intersect|option|property|endproperty|sequence|endsequence|assert|assume|cover|disable|iff|throughout|fork|join|join_any|join_none|forever|repeat|for|foreach|while|do|wait|typedef|enum|automatic|static|local|protected|break|continue|or|and|not)$/;
const SV_TY = /^(wire|reg|logic|bit|int|integer|byte|shortint|string|void|event|mailbox)$/;

export function highlightSv(src) {
  const out = [];
  const re = /(\/\/[^\n]*)|("(?:[^"\\\n]|\\.)*")|(\d+'[sS]?[bdhoBDHO][0-9a-fA-F_xzXZ]+|'[01xz]\b|\b\d+\b)|(\$[A-Za-z_]\w*)|([A-Za-z_][A-Za-z0-9_]*)|(\|->|\|=>|##|->)|([\s\S])/g;
  let m;
  while ((m = re.exec(src))) {
    if (m[1]) out.push(`<span class="cm">${esc(m[1])}</span>`);
    else if (m[2]) out.push(`<span class="st">${esc(m[2])}</span>`);
    else if (m[3]) out.push(`<span class="num">${esc(m[3])}</span>`);
    else if (m[4]) out.push(`<span class="ty">${esc(m[4])}</span>`);
    else if (m[5]) {
      if (m[5] === 'posedge' || m[5] === 'negedge') out.push(`<span class="num">${m[5]}</span>`);
      else if (SV_KW.test(m[5])) out.push(`<span class="kw">${m[5]}</span>`);
      else if (SV_TY.test(m[5])) out.push(`<span class="ty">${m[5]}</span>`);
      else out.push(esc(m[5]));
    } else if (m[6]) out.push(`<span class="kw">${esc(m[6])}</span>`);
    else out.push(esc(m[7]));
  }
  return out.join('') + '\n';
}

function esc(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Python, for cocotb tests.
const PY_KW = /^(async|await|def|for|in|range|while|if|elif|else|return|assert|import|from|as|with|not|and|or|is|try|except|finally|raise|class|lambda|pass|break|continue|yield)$/;
const PY_CONST = /^(True|False|None)$/;

export function highlightPy(src) {
  const out = [];
  const re = /(#[^\n]*)|("""[\s\S]*?"""|'[^'\n]*'|"[^"\n]*")|(@[A-Za-z_][\w.]*)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_]*)|([\s\S])/g;
  let m;
  while ((m = re.exec(src))) {
    if (m[1]) out.push(`<span class="cm">${esc(m[1])}</span>`);
    else if (m[2]) out.push(`<span class="st">${esc(m[2])}</span>`);
    else if (m[3]) out.push(`<span class="num">${esc(m[3])}</span>`);
    else if (m[4]) out.push(`<span class="num">${m[4]}</span>`);
    else if (m[5]) {
      if (PY_KW.test(m[5])) out.push(`<span class="kw">${m[5]}</span>`);
      else if (PY_CONST.test(m[5])) out.push(`<span class="num">${m[5]}</span>`);
      else if (/^[A-Z]/.test(m[5])) out.push(`<span class="ty">${m[5]}</span>`);
      else out.push(esc(m[5]));
    } else out.push(esc(m[6]));
  }
  return out.join('') + '\n';
}

export function highlight(src) {
  const out = [];
  const re = /(\/\/[^\n]*)|(\d+'[bdh][0-9a-fA-F_xz]+|\b\d+\b)|([A-Za-z_][A-Za-z0-9_]*)|([\s\S])/g;
  let m;
  while ((m = re.exec(src))) {
    if (m[1]) out.push(`<span class="cm">${esc(m[1])}</span>`);
    else if (m[2]) out.push(`<span class="num">${esc(m[2])}</span>`);
    else if (m[3]) {
      if (m[3] === 'posedge' || m[3] === 'negedge') out.push(`<span class="num">${m[3]}</span>`);
      else if (KW.test(m[3])) out.push(`<span class="kw">${m[3]}</span>`);
      else if (TY.test(m[3])) out.push(`<span class="ty">${m[3]}</span>`);
      else out.push(esc(m[3]));
    } else out.push(esc(m[4]));
  }
  return out.join('') + '\n';
}

/** Wire up one editor: <div data-editor><pre data-gutter/><div class="ed"><pre data-hl/><textarea/></div></div> */
export function mountEditor(root, onChange, lang = 'verilog') {
  const hi = lang === 'python' ? highlightPy : lang === 'sv' ? highlightSv : highlight;
  const indent = lang === 'python' ? '    ' : '  ';
  const ta = root.querySelector('textarea');
  const hl = root.querySelector('[data-hl]');
  const gutter = root.querySelector('[data-gutter]');
  const paint = () => {
    hl.innerHTML = hi(ta.value);
    const lines = ta.value.split('\n').length;
    gutter.textContent = Array.from({ length: lines }, (_, i) => i + 1).join('\n');
    ta.style.height = `${lines * 24 + 4}px`;
  };
  ta.addEventListener('input', () => { paint(); onChange?.(ta.value); });
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      const { selectionStart: s, selectionEnd: t } = ta;
      ta.setRangeText(indent, s, t, 'end');
      paint();
    } else if (e.key === 'Enter' && lang === 'python' && !e.isComposing) {
      // Keep the indent of the line above, one more after a colon.
      e.preventDefault();
      const s = ta.selectionStart;
      const line = ta.value.slice(ta.value.lastIndexOf('\n', s - 1) + 1, s);
      const lead = line.match(/^\s*/)[0] + (/:\s*$/.test(line) ? indent : '');
      ta.setRangeText('\n' + lead, s, ta.selectionEnd, 'end');
      paint();
      onChange?.(ta.value);
    }
  });
  paint();
  return {
    get value() { return ta.value; },
    set value(v) { ta.value = v; paint(); },
    clearMarks() { paint(); },
    markLine(n) { gutter.innerHTML = gutter.textContent.split('\n').map((x, i) => (i + 1 === n ? '<span style="color:#F0697F">●</span>' : x)).join('\n'); },
  };
}
