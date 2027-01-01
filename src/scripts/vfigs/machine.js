// The same garage door written four ways. The learner presses the button and the end stops, and
// sees when the motor turns on: with the state, or a clock behind it.
import { runVerilog } from '../../lib/vlog/index.js';
import { onRoom, onSeg, room, seg } from './kit.js';
import { timeline } from './timeline.js';

const NEXT = `always @(*) begin
  next = state;
  case (state)
    SHUT: if (button) next = RISE;
    RISE: if (top)    next = OPEN;
    OPEN: if (button) next = FALL;
    FALL: if (bottom) next = SHUT;
  endcase
end`;
export const STYLES = {
  one: { name: 'one block', reg: true, code: `always @(posedge clk)
  if (rst) begin state <= SHUT; up <= 0; end
  else case (state)
    SHUT: begin up <= 0; if (button) state <= RISE; end
    RISE: begin up <= 1; if (top)    state <= OPEN; end
    OPEN: begin up <= 0; if (button) state <= FALL; end
    FALL: begin up <= 0; if (bottom) state <= SHUT; end
  endcase`, say: 'up is set in the RISE line, so the machine has to be in RISE already when the edge comes. up is one clock behind, at both ends.' },
  two: { name: 'two', reg: true, code: `always @(posedge clk) state <= rst ? SHUT : next;

${NEXT.replace('next = state;', 'next = state; up = 0;').replace('RISE: if (top)    next = OPEN;', 'RISE: begin up = 1; if (top) next = OPEN; end')}`, say: 'The second block works out where to go next and what to do now. up moves with the state.' },
  three: { name: 'three', reg: false, code: `always @(posedge clk) state <= rst ? SHUT : next;

${NEXT}

assign up = (state == RISE);`, say: 'The same as two, with the output on its own line. The hardware is the same as well.' },
  flop: { name: 'two + flop', reg: true, code: `always @(posedge clk) state <= rst ? SHUT : next;

${NEXT}

always @(posedge clk) up <= !rst && (next == RISE);`, say: 'up looks at next, not at state, so it turns on together with the state. And it comes straight out of a flip-flop.' },
};
export const CLOCKS = 8;
/** state and up after every rising edge. pins: { button, top, bottom }, one value per clock. */
export function machine(style, pins) {
  const s = STYLES[style];
  const r = runVerilog(`module t; localparam SHUT = 0, RISE = 1, OPEN = 2, FALL = 3; reg clk = 0, rst = 1, button = 0, top = 0, bottom = 0; reg [1:0] state, next; ${s.reg ? 'reg' : 'wire'} up;
${s.code}
initial begin #1 clk = 1; #1 clk = 0; #1 clk = 1; #1 clk = 0; rst = 0; ${Array.from({ length: CLOCKS }, (_, i) => `${Object.entries(pins).map(([n, v]) => `${n} = ${v[i]};`).join(' ')} #1 $display("%0d %b", state, up); clk = 1; #1 clk = 0;`).join('\n')} end endmodule`);
  const v = r.log.map((l) => l.text.split(' '));
  return { state: v.map(([a]) => ['SHUT', 'RISE', 'OPEN', 'FALL'][a]), up: v.map(([, b]) => b) };
}

export function mountMachine(box) {
  const st = { style: 'one', pins: { button: [...'01000000'], top: [...'00001100'] } };
  box.innerHTML = `
    ${seg('Written as', Object.entries(STYLES).map(([k, v]) => [k, v.name]), st.style)}
    <div class="xp-fig fit"><svg></svg></div>
    <p class="xp-say" data-say aria-live="polite"></p>
    <pre class="vf-code" data-code tabindex="0"></pre>`;
  const $ = (s) => box.querySelector(s);
  function paint() {
    const bottom = st.pins.top.map(() => '0'), { state, up } = machine(st.style, { ...st.pins, bottom }), marks = [];
    state.forEach((s, i) => { if (up[i] !== (s === 'RISE' ? '1' : '0')) marks.push({ row: 'up', from: i, to: i + 1, v: up[i] }); });
    $('[data-code]').textContent = STYLES[st.style].code;
    timeline($('svg'), { W: room(box), units: CLOCKS, edges: Array.from({ length: CLOCKS + 1 }, (_, i) => i), marks,
      rows: [...['button', 'top'].map((n) => ({ n, kind: 'in', v: st.pins[n], per: 1 })), { n: 'state', kind: 'bus', v: state }, { n: 'up', kind: 'out', v: up }],
      onFlip: (n, i) => { st.pins[n][i] = st.pins[n][i] === '1' ? '0' : '1'; paint(); },
      label: `Waves for eight clocks: button, top, the state, and up. Press button or top to flip them.` });
    $('[data-say]').textContent = marks.length || st.style !== 'one' ? STYLES[st.style].say : 'The door never moves here, so there\'s nothing to see. Press button somewhere.';
    $('[data-say]').className = `xp-say ${marks.length ? 'bad' : 'good'}`;
  }
  onSeg(box.querySelector('.vf-row'), (v) => { st.style = v; paint(); });
  onRoom(box, paint);
  paint();
}
