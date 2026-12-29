// How Verilog picks the width of every step in an expression: sizes come up from the leaves, the
// widest one goes back down, and some operators don't let it through. The simulator reads the
// expression, gives the sizes and works out the values; this file only adds the way down.
import { buildVerilog, runVerilog } from '../../lib/vlog/index.js';
import { exprText } from '../../lib/vlog/text.js';
import { esc, onRoom, onSeg, room, seg } from './kit.js';

const TRY = ['a + b', '(a + b) >> 1', '(a + b) / 2', '{a + b}', "(a + b) > 8'd255", '(a + b) > 255', '~a == 55'];
const COMPARE = new Set(['==', '!=', '===', '!==', '<', '<=', '>', '>=']), SHIFT = new Set(['<<', '>>', '<<<', '>>>', '**']);

/** The parts of an expression, and whether each one takes its width from above (true) or stops it. */
function kids(e) {
  if (e.k === 'un') return [[e.e, ['~', '+', '-'].includes(e.op)]];
  if (e.k === 'bin') return COMPARE.has(e.op) ? [[e.l, 'pair'], [e.r, 'pair']] : e.op === '&&' || e.op === '||' ? [[e.l, false], [e.r, false]] : [[e.l, true], [e.r, !SHIFT.has(e.op)]];
  if (e.k === 'cond') return [[e.c, false], [e.a, true], [e.b, true]];
  if (e.k === 'cat' || e.k === 'rep') return e.es.map((x) => [x, false]);
  return [];
}
const NAME = { cat: '{ }', rep: '{n{ }}', cond: '? :' };

/** @returns {{ error: string } | { root: object, want: number, value: string }} */
export function analyse(expr, y, a, b) {
  const head = `reg [7:0] a, b; `;
  const built = buildVerilog(`module t; ${head} wire [${y - 1}:0] y; assign y = ${expr}\n; endmodule`);
  if (!built.ok) return { error: built.error.message };
  const top = built.design.tops[0], assigns = top.ast.items.filter((i) => i.k === 'assign');
  if (assigns.length !== 1) return { error: 'Type one expression that uses a and b.' };
  const ast = assigns[0].r, nodes = [];
  const walk = (e, w, how) => {
    const own = top.sizes.get(e) ?? built.design.size(e, top), at = how === true || how === 'pair' ? Math.max(own.w, w) : own.w;
    const n = { e, own: own.w, at, stop: how !== true, label: e.k === 'un' || e.k === 'bin' ? e.op : NAME[e.k] ?? exprText(e) };
    nodes.push(n);
    const ks = kids(e), pair = ks[0]?.[1] === 'pair' ? Math.max(...ks.map(([x]) => built.design.size(x, top).w)) : 0;
    n.kids = ks.map(([x, h]) => walk(x, h === 'pair' ? pair : at, h));
    return n;
  };
  const root = walk(ast, y, true);
  root.stop = false;
  if (nodes.length > 12) return { error: 'That\'s too big to draw here. Keep it to a few operators.' };
  // Each step's value, at the width it's worked out in.
  const r = runVerilog(`module t; ${head} ${nodes.map((n, i) => `reg [${n.at - 1}:0] v${i};`).join(' ')} reg [${y - 1}:0] y; initial begin a = ${a}; b = ${b}; ${nodes.map((n, i) => `v${i} = ${exprText(n.e)}; $display("%0d", v${i});`).join(' ')} y = ${expr}\n; $display("%0d", y); end endmodule`);
  if (!r.ok) return { error: r.error.message };
  nodes.forEach((n, i) => { n.value = r.log[i].text; });
  return { root, value: r.log.at(-1).text, want: y };
}

export function mountWidths(box) {
  const st = { y: '8', stage: 'up' };
  box.innerHTML = `
    <div class="vf-in"><label class="xp-k" for="vf-wx">y =</label><input id="vf-wx" type="text" value="${esc(TRY[1])}" spellcheck="false" autocomplete="off" autocapitalize="off" /></div>
    <div class="vf-try" role="group" aria-label="Expressions to try">${TRY.map((t) => `<button type="button" class="linkish">${esc(t)}</button>`).join('')}</div>
    ${seg('y is', ['8', '9', '16'].map((v) => [v, `${v} bits`]), st.y)}
    ${seg('Show', [['up', '1. sizes'], ['down', '2. widest wins'], ['value', '3. values']], st.stage)}
    <div class="xp-fig fit"><svg role="img"></svg></div>
    <p class="xp-say" data-say aria-live="polite"></p>`;
  const $ = (s) => box.querySelector(s), svg = $('svg'), input = $('input'), rows = box.querySelectorAll('.vf-row');

  function paint() {
    const r = analyse(input.value, +st.y, 200, 100), say = $('[data-say]');
    input.setAttribute('aria-invalid', String(!!r.error));
    if (r.error) { svg.innerHTML = ''; say.textContent = r.error; say.className = 'xp-say bad'; return; }
    let leaf = 0, deep = 0;
    const place = (n, d) => { deep = Math.max(deep, d); n.kids.forEach((k) => place(k, d + 1)); n.d = d; n.x = n.kids.length ? n.kids.reduce((s, k) => s + k.x, 0) / n.kids.length : leaf++; };
    place(r.root, 1);
    const W = room(box), gap = Math.min(170, (W - 60) / Math.max(1, leaf)), X = (x) => W / 2 + (x - (leaf - 1) / 2) * gap, Y = (d) => 26 + d * 74, H = Y(deep) + 34;
    const text = (n) => (st.stage === 'up' ? `${n.own} bit${n.own === 1 ? '' : 's'}` : st.stage === 'down' ? `${n.at} bit${n.at === 1 ? '' : 's'}` : n.value);
    const cls = (n) => (st.stage === 'down' && n.at > n.own ? 'grew' : st.stage === 'value' ? 'val' : '');
    const out = [`<text x="${X(r.root.x)}" y="20" text-anchor="middle" class="vf-mid lbl">y</text><text x="${X(r.root.x) + 24}" y="20" class="${st.stage === 'value' ? 'val' : ''}">${st.stage === 'value' ? r.value : `${r.want} bits`}</text>`];
    const line = (x0, y0, x1, y1, stop) => {
      out.push(`<path class="vf-t ${st.stage} ${stop ? 'stop' : ''}" pathLength="1" d="${st.stage === 'down' ? `M${x0} ${y0}L${x1} ${y1}` : `M${x1} ${y1}L${x0} ${y0}`}"/>`);
      if (stop && st.stage !== 'value') out.push(`<path class="vf-wall" d="M${(x0 + x1) / 2 - 11} ${(y0 + y1) / 2}h22"/>`);
    };
    const draw = (n) => {
      const x = X(n.x), y = Y(n.d);
      n.kids.forEach((k) => { line(x, y + 14, X(k.x), Y(k.d) - 22, k.stop); draw(k); });
      out.push(`<text x="${x}" y="${y - 2}" text-anchor="middle" class="vf-mid lbl">${esc(n.label)}</text><text x="${x + 10 + Math.min(60, n.label.length * 6)}" y="${y - 2}" class="${cls(n)}">${text(n)}</text>`);
    };
    line(X(r.root.x), 28, X(r.root.x), Y(1) - 22, false);
    draw(r.root);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = out.join('');
    const isSum = (n) => n.label === '+' && n.kids.map((k) => k.label).sort().join() === 'a,b';
    const some = (n, f) => f(n) || n.kids.some((k) => some(k, f)), lost = (n) => some(n, (k) => isSum(k) && k.at === 8), wall = (n) => n.stop || n.kids.some(wall);
    say.textContent = st.stage === 'up' ? 'Every name and number has a size of its own. An operator like + takes the bigger of its two sides, and doesn\'t add a bit for the carry.'
      : st.stage === 'down' ? `Now the widest size, y included, goes back down, and everything it reaches is stretched to it${wall(r.root) ? '. The amber bars are where it can\'t get through: what\'s below them keeps its own size' : ' before any sums are done'}.`
      : `a is 200 and b is 100. ${lost(r.root) ? 'The + was done in 8 bits, so 300 turned into 44.' : some(r.root, isSum) ? 'The + had room for all of 300.' : ''} y gets ${r.value}.`;
    say.className = `xp-say ${st.stage === 'value' ? (lost(r.root) ? 'bad' : 'good') : ''}`;
    svg.setAttribute('aria-label', `The expression ${input.value} as a tree. y gets ${r.value}.`);
  }
  input.addEventListener('input', paint);
  box.querySelectorAll('.vf-try button').forEach((b) => b.addEventListener('click', () => { input.value = b.textContent; paint(); }));
  onSeg(rows[0], (v) => { st.y = v; paint(); });
  onSeg(rows[1], (v) => { st.stage = v; paint(); });
  onRoom(box, paint);
  paint();
}
