// Serial payoffs for the console capstone, all running your design live in this tab:
//   (default)  stage 1: type a word, your transmitter sends it, we draw and decode the line
//   events     stage 2: type a word, we send it with a clock error you choose, your receiver reads it
//   commands   stage 3: type a command line, see the pulses your parser makes
//   terminal   stage 4: a terminal wired to your chip's rx and tx, with its eight LEDs
import { Live, uartBits, uartReader } from '../../lib/capstone/live.js';
import { decodeSerial, showBytes } from '../../lib/judge/compare.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const BAUD = 8;
const visible = (b) => (b == null ? '·' : b === 10 ? '↵' : b === 13 ? '␍' : b >= 32 && b < 127 ? String.fromCharCode(b) : `\\x${b.toString(16).padStart(2, '0')}`);
const bytesOf = (s) => [...s].map((c) => c.charCodeAt(0) & 0xff);

/** One UART frame drawn as a wave with each bit labelled, so LSB-first is something you can see. */
function frameSvg(bits, at, baud = BAUD) {
  const w = 600, h = 70, n = 10, bw = w / n;
  const lvl = (b) => (b === '1' || b === 1 ? 14 : 46);
  let d = '', lab = '';
  for (let i = 0; i < n; i++) {
    const v = bits[Math.min(bits.length - 1, at + Math.floor(baud / 2) + Math.round(i * baud))];
    const x0 = i * bw, x1 = x0 + bw;
    d += `${i ? 'L' : 'M'}${x0} ${lvl(v)}L${x1} ${lvl(v)}`;
    const name = i === 0 ? 'start' : i === 9 ? 'stop' : `d${i - 1}`;
    const ok = i === 0 ? v === '0' : i === 9 ? v === '1' : true;
    lab += `<text x="${x0 + bw / 2}" y="64" text-anchor="middle" fill="${ok ? '#8A94A6' : '#F0697F'}">${name}</text><text x="${x0 + bw / 2}" y="34" text-anchor="middle" fill="#E7EAF0">${v === '1' ? 1 : v === '0' ? 0 : 'x'}</text>`;
    if (i) lab += `<line x1="${x0}" x2="${x0}" y1="8" y2="52" stroke="#1F2937"/>`;
  }
  return `<svg class="uframe" viewBox="0 0 ${w} ${h}" role="img" aria-label="One serial frame, bit by bit"><path d="${d}" fill="none" stroke="#62D6A2" stroke-width="2"/>${lab}</svg>`;
}

export function mount(box, { P }) {
  const show = P.payoff.show ?? 'line';
  let raf = 0;
  box.innerHTML = '<p class="quiet" style="margin: 18px 0 0; font-size: 14px">Run the checks, then send your own characters through your design.</p>';

  function lineBench(r) {
    // What the checks sent, decoded.
    const got = decodeSerial(r.traces.user, P.payoff.line, BAUD);
    const want = decodeSerial(r.traces.ref, P.payoff.line, BAUD);
    box.innerHTML = `
      <p class="caps" style="margin-top: 16px">During the checks your tx line carried</p>
      <p class="mono ser-out">${esc(showBytes(got, 12))}</p>
      <p class="quiet" style="margin: 4px 0 0; font-size: 14px">Expected: ${esc(showBytes(want, 12))}</p>
      <form class="ser-form" data-send><label class="caps" for="ser-in">Send your own</label><input id="ser-in" class="mono" maxlength="12" value="Hello" autocomplete="off" spellcheck="false"><button class="btn sm go">Send</button></form>
      <div data-ser-result></div>`;
    const form = box.querySelector('[data-send]');
    const out = box.querySelector('[data-ser-result]');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = form.querySelector('input').value || 'A';
      const live = new Live(r.traces.user.sim, { clock: P.clock, outputs: ['tx', 'busy'] });
      live.reset('rst', 2, 1, { start: 0 });
      const line = [];
      const bytes = bytesOf(text);
      let i = 0, guard = 0;
      while ((i < bytes.length || line.length < 10) && guard++ < bytes.length * 200 + 400) {
        const o = live.cycle({ start: i < bytes.length ? 1 : 0, data: bytes[i] ?? 0 });
        line.push(o.tx);
        // start is accepted on an edge where busy is 0: move on to the next byte after that edge.
        if (i < bytes.length && o.busy === '0') i++;
      }
      for (let k = 0; k < 100; k++) line.push(live.cycle({ start: 0 }).tx);
      const trace = { cycles: line.map((v) => ({ values: { tx: v } })) };
      const dec = decodeSerial(trace, 'tx', BAUD);
      const first = dec[0];
      out.innerHTML = `<p class="mono ser-out">${dec.map((b) => esc(visible(b.byte))).join('') || '(nothing)'}</p>
        ${first ? `<p class="caps" style="margin-top: 14px">Your first frame, ${esc(visible(first.byte))} = 8'b${(first.byte ?? 0).toString(2).padStart(8, '0')}, bit by bit</p>${frameSvg(line, first.cycle)}<p class="quiet" style="margin: 6px 0 0; font-size: 14px">Read the data bits right to left (d7 down to d0) and you get the byte. The wire sends the low bit first.</p>` : '<p class="quiet">Your transmitter never pulled the line low, so no frame started.</p>'}`;
    });
    form.requestSubmit();
  }

  function rxBench(r) {
    box.innerHTML = `
      <form class="ser-form" data-send><label class="caps" for="ser-in">Send</label><input id="ser-in" class="mono" maxlength="16" value="Chiplore" autocomplete="off" spellcheck="false"><button class="btn sm go">Send</button></form>
      <div class="ser-slider"><label class="caps" for="ser-err">Sender's clock error <span data-err-val>0%</span></label><input id="ser-err" type="range" min="-8" max="8" step="0.5" value="0"></div>
      <div class="ser-rows" data-ser-result></div>
      <p class="quiet" style="margin: 10px 0 0; font-size: 14px">Slide the error until bytes start to break. Sampling in the middle of each bit gives you about half a bit to lose over ten bits, so somewhere near 5%.</p>`;
    const form = box.querySelector('[data-send]');
    const err = box.querySelector('#ser-err');
    const out = box.querySelector('[data-ser-result]');
    const listen = (sim, bits) => {
      const live = new Live(sim, { clock: P.clock, outputs: ['valid', 'data', 'frame_err'] });
      live.reset('rst', 2, 1, { rx: 1 });
      const got = [];
      for (const b of [...bits, ...new Array(40).fill(1)]) {
        const o = live.cycle({ rx: b });
        if (o.valid === '1') got.push({ byte: /x/.test(o.data) ? null : parseInt(o.data, 2), ok: o.frame_err === '0' });
      }
      return got;
    };
    const go = () => {
      const pct = +err.value;
      box.querySelector('[data-err-val]').textContent = `${pct > 0 ? '+' : ''}${pct}%`;
      const bits = [1, 1, 1, ...uartBits(bytesOf(form.querySelector('input').value || 'A'), { baud: BAUD / (1 + pct / 100), gap: 1 })];
      const row = (name, list) => `<p class="ser-row"><span class="caps">${name}</span><span class="mono">${list.map((b) => `<span${b.ok ? '' : ' class="ser-bad" title="framing error"'}>${esc(visible(b.byte))}</span>`).join('') || '<span class="quiet">nothing</span>'}</span></p>`;
      out.innerHTML = row('Your receiver', listen(r.traces.user.sim, bits)) + row('Ours', listen(r.traces.ref.sim, bits));
    };
    form.addEventListener('submit', (e) => { e.preventDefault(); go(); });
    err.addEventListener('input', go);
    go();
  }

  function parserBench(r) {
    box.innerHTML = `
      <form class="ser-form" data-send><label class="caps" for="ser-in">Type commands</label><input id="ser-in" class="mono" maxlength="40" value="W2A5 R2 W1? r1" autocomplete="off" spellcheck="false"><button class="btn sm go">Parse</button></form>
      <ol class="ser-pulses" data-ser-result></ol>`;
    const form = box.querySelector('[data-send]');
    const out = box.querySelector('[data-ser-result]');
    const go = () => {
      const text = form.querySelector('input').value;
      const live = new Live(r.traces.user.sim, { clock: P.clock });
      live.reset('rst', 2, 1, { in_valid: 0 });
      const items = [];
      const bytes = bytesOf(text);
      let last = '';
      for (let i = 0; i < bytes.length * 3 + 3; i++) {
        const k = i / 3;
        const feed = Number.isInteger(k) && k < bytes.length;
        const o = live.cycle({ in_valid: feed ? 1 : 0, in_byte: feed ? bytes[k] : 0 });
        if (feed) last = visible(bytes[k]);
        if (o.wr_en === '1') items.push(`<li><span class="mono" style="color: var(--link)">write</span> register ${parseInt(o.wr_addr, 2)} ← 8'h${parseInt(o.wr_data, 2).toString(16).toUpperCase().padStart(2, '0')}</li>`);
        if (o.rd_en === '1') items.push(`<li><span class="mono" style="color: var(--blue)">read</span> register ${parseInt(o.rd_addr, 2)}</li>`);
        if (o.bad === '1') items.push(`<li><span class="mono" style="color: var(--red)">bad</span> after <span class="mono">${esc(last)}</span></li>`);
      }
      out.innerHTML = items.join('') || '<li class="quiet">No pulses. Nothing in that line finished a command.</li>';
    };
    form.addEventListener('submit', (e) => { e.preventDefault(); go(); });
    go();
  }

  function terminal(r) {
    box.innerHTML = `
      <div class="term-leds" aria-label="LEDs: register 0" data-leds>${Array.from({ length: 8 }, (_, i) => `<span class="led" data-led="${7 - i}"></span>`).join('')}<span class="caps" data-leds-hex>LEDS 8'h00</span></div>
      <pre class="term" data-term aria-live="polite"></pre>
      <form class="ser-form term-in" data-send><span class="mono quiet" aria-hidden="true">&gt;</span><input class="mono" aria-label="Type a command for your chip" maxlength="40" placeholder="W0A5 lights LEDs, R0 reads them back" autocomplete="off" spellcheck="false"><button class="btn sm go">Send</button></form>
      <p class="quiet" style="margin: 8px 0 0; font-size: 14px">Every character goes out as serial bits on your rx pin, through your receiver, parser and registers, and back out of your transmitter. Nothing here knows the protocol except your design.</p>`;
    const term = box.querySelector('[data-term]');
    const form = box.querySelector('[data-send]');
    const input = form.querySelector('input');
    const live = new Live(r.traces.user.sim, { clock: P.clock, outputs: ['tx', 'leds'] });
    live.reset('rst', 2, 1, { rx: 1 });
    let queue = [];
    let idle = 0;
    const reader = uartReader(BAUD, ({ byte }) => { term.textContent += byte == null ? '·' : String.fromCharCode(byte); term.scrollTop = term.scrollHeight; });
    const say = (s, cls = '') => { const span = document.createElement('span'); if (cls) span.className = cls; span.textContent = s; term.appendChild(span); term.scrollTop = term.scrollHeight; };
    say('Your chip is listening. Try W0A5, then R0.\n', 'quiet');
    const leds = (bits) => {
      const v = /x/.test(bits) ? null : parseInt(bits, 2);
      box.querySelectorAll('[data-led]').forEach((el) => el.classList.toggle('on', v != null && ((v >> +el.dataset.led) & 1) === 1));
      box.querySelector('[data-leds-hex]').textContent = v == null ? 'LEDS x' : `LEDS 8'h${v.toString(16).toUpperCase().padStart(2, '0')}`;
    };
    const tick = () => {
      if (!box.isConnected) return;
      // Run hard while there's anything to send or hear, then rest.
      const budget = queue.length || idle < 2000 ? 6000 : 0;
      for (let i = 0; i < budget; i++) {
        const b = queue.length ? queue.shift() : 1;
        const o = live.cycle({ rx: b });
        reader.push(o.tx);
        idle = queue.length || o.tx === '0' ? 0 : idle + 1;
        if (i % 500 === 0) leds(o.leds);
      }
      raf = requestAnimationFrame(tick);
    };
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = input.value;
      if (!text) return;
      say(`> ${text}\n`, 'term-you');
      queue.push(...uartBits(bytesOf(text + '\n'), { baud: BAUD, gap: 1 }));
      idle = 0;
      input.value = '';
    });
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(tick);
  }

  return {
    update(r) {
      cancelAnimationFrame(raf);
      if (!r?.traces) { box.innerHTML = '<p class="quiet" style="margin: 18px 0 0; font-size: 14px">Get the design building first, then come back here.</p>'; return; }
      if (show === 'events') rxBench(r);
      else if (show === 'commands') parserBench(r);
      else if (show === 'terminal') {
        if (r.status !== 'pass') { box.innerHTML = '<p class="quiet" style="margin: 18px 0 0; font-size: 14px">The terminal opens once every check passes. Until then, a broken chip would just sit there.</p>'; return; }
        terminal(r);
      } else lineBench(r);
    },
  };
}
