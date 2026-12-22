// Payoffs for the async FIFO capstone.
//   gray    stage 1: what a late sample could read, in binary and in your Gray code
//   flags   stage 2: move two pointers round a ring of 16 and watch your full and empty
//   sync    stage 3: a pointer crossing onto your clock, and how old the copy is
//   bridge  stage 4: your whole FIFO between two clocks you control
import { Live } from '../../lib/capstone/live.js';
import { Bridge, caught } from '../../lib/capstone/fifo.js';
import { bench, esc, gray, note, num, YOURS, OURS, INPUT, WRONG } from './util.js';

const b5 = (n) => (n == null ? 'xxxxx' : n.toString(2).padStart(5, '0'));
const polar = (slot, r) => { const a = ((slot + 0.5) / 16) * 2 * Math.PI - Math.PI / 2; return [130 + r * Math.cos(a), 130 + r * Math.sin(a)]; };

/** The ring of 16 slots. filled: slot -> label. w and r are the slots the two pointers are at. */
function ring({ filled, w, r }) {
  const hand = (slot, color, name, radius) => {
    const [x, y] = polar(slot, radius), [tx, ty] = polar(slot, radius === 118 ? 124 : 44);
    const [ix, iy] = polar(slot, radius === 118 ? 108 : 66);
    return `<path d="M${x.toFixed(1)} ${y.toFixed(1)}L${ix.toFixed(1)} ${iy.toFixed(1)}" stroke="${color}" stroke-width="4"/><text x="${tx.toFixed(1)}" y="${(ty + 4).toFixed(1)}" text-anchor="middle" fill="${color}">${name}</text>`;
  };
  return `<svg class="ring" viewBox="-8 -8 276 276" role="img" aria-label="Sixteen slots, ${filled.size} filled. Writer at slot ${w}, reader at slot ${r}.">
    ${Array.from({ length: 16 }, (_, i) => { const [x, y] = polar(i, 88); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="15" fill="${filled.has(i) ? '#10241C' : '#141C27'}" stroke="${filled.has(i) ? YOURS : '#273242'}" stroke-width="2"/><text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" fill="${filled.has(i) ? '#E7EAF0' : '#5C6675'}">${esc(filled.get(i) ?? '')}</text>`; }).join('')}
    ${hand(w, YOURS, 'W', 118)}${hand(r, INPUT, 'R', 56)}</svg>`;
}
const flag = (name, v, want) => `<p class="ser-row"><span class="caps">${name}</span><span class="mono" style="color: ${want !== undefined && v !== want ? 'var(--red)' : v === '1' ? 'var(--link)' : 'var(--text2)'}">${esc(v)}${want !== undefined && v !== want ? ` (should be ${esc(want)})` : ''}</span></p>`;

export function mount(box, { P }) {
  const show = P.payoff.show;
  let raf = 0;

  function grayView(r) {
    const live = new Live(r.traces.user.sim, { clock: P.clock, outputs: ['bin', 'gray'] });
    live.reset('rst', 2, 1, { inc: 0 });
    const mine = Array.from({ length: 33 }, () => num(live.cycle({ inc: 1 }).gray));
    box.innerHTML = `
      <p class="quiet pay-lead">The pointer moves on by one, and the other clock samples it right in the middle of the change. What could it read?</p>
      <div class="ser-slider"><label class="caps" for="gr-n">Counting <span data-val></span></label><input id="gr-n" type="range" min="0" max="31" value="7"></div>
      <div data-out></div>
      <p class="mon-note" data-note role="status"></p>`;
    const $ = (s) => box.querySelector(s);
    const row = (name, a, b) => {
      const sa = b5(a), sb = b5(b);
      const bits = (s) => [...s].map((c, i) => `<span${sa[i] !== sb[i] ? ' class="moved"' : ''}>${c}</span>`).join('');
      const seen = a == null || b == null ? [] : caught(a, b);
      return `<tr><th scope="row">${name}</th><td class="mono bits">${bits(sa)}</td><td class="mono bits">${bits(sb)}</td><td>${[...sa].filter((c, i) => c !== sb[i]).length}</td><td class="mono seen">${seen.map((v) => `<span${v === a || v === b ? '' : ' class="never"'}>${b5(v)}</span>`).join(' ')}</td></tr>`;
    };
    const paint = () => {
      const n = +$('#gr-n').value, m = (n + 1) % 32;
      const a = mine[n], b = mine[n + 1];
      $('[data-val]').textContent = `${n} to ${m}`;
      $('[data-out]').innerHTML = `<div class="pay-scroll"><table class="gray-t"><thead><tr><th></th><th>before</th><th>after</th><th>bits moving</th><th>a late sample could read</th></tr></thead><tbody>${row('Binary', n, m)}${row('Your Gray', a, b)}</tbody></table></div>`;
      const k = a == null || b == null ? 0 : caught(a, b).length;
      note($('[data-note]'), k === 2 ? 'Your Gray pointer reads as the old count or the new one, whatever the timing. Anything in red is a count the pointer never had.' : k > 2 ? `Your code moves more than one bit here, so a late sample could read ${k} different values.` : 'Your code doesn’t change here at all, so two counts look the same.', k === 2 ? 'good' : 'bad');
    };
    $('#gr-n').addEventListener('input', paint);
    paint();
  }

  function flags(r) {
    let w = 5, rd = 2;
    box.innerHTML = `
      <p class="quiet pay-lead">You are both sides. Write until it's full, read until it's empty, and take it round the ring a few times.</p>
      <div class="motor-row"><div class="ring-box" data-ring></div><div class="motor-side">
        <div class="mon-ctl"><button type="button" class="btn sm go" data-w>Write</button><button type="button" class="btn sm" data-r>Read</button><button type="button" class="btn sm" data-fill>Fill</button><button type="button" class="btn sm" data-drain>Drain</button></div>
        <p class="ser-row"><span class="caps">wgray</span><span class="mono" data-wg></span></p>
        <p class="ser-row"><span class="caps">rgray</span><span class="mono" data-rg></span></p>
        <div data-flags></div></div></div>
      <p class="mon-note" data-note role="status"></p>`;
    const $ = (s) => box.querySelector(s);
    const mine = new Live(r.traces.user.sim, { clock: null, outputs: ['empty', 'full'] });
    const ours = new Live(r.traces.ref.sim, { clock: null, outputs: ['empty', 'full'] });
    const paint = () => {
      const inp = { wgray: gray(w & 31), rgray: gray(rd & 31) };
      const a = mine.eval(inp), b = ours.eval(inp), used = w - rd;
      const filled = new Map(Array.from({ length: used }, (_, i) => [(rd + i) % 16, String(rd + i)]));
      $('[data-ring]').innerHTML = ring({ filled, w: w % 16, r: rd % 16 });
      $('[data-wg]').textContent = `${b5(inp.wgray)}  count ${w & 31}`;
      $('[data-rg]').textContent = `${b5(inp.rgray)}  count ${rd & 31}`;
      $('[data-flags]').innerHTML = flag('full', a.full, b.full) + flag('empty', a.empty, b.empty);
      $('[data-w]').disabled = $('[data-fill]').disabled = used === 16;
      $('[data-r]').disabled = $('[data-drain]').disabled = used === 0;
      const same = a.full === b.full && a.empty === b.empty;
      note($('[data-note]'), !same ? 'Your flags are wrong for these two pointers.'
        : used === 16 ? 'Full. Both pointers are at the same slot, a whole lap apart, and only the top two Gray bits tell you so.'
        : used === 0 ? 'Empty. Same slot, same lap, same code.' : `${used} of 16 slots in use.`, same ? 'good' : 'bad');
    };
    $('[data-w]').addEventListener('click', () => { w++; paint(); });
    $('[data-r]').addEventListener('click', () => { rd++; paint(); });
    $('[data-fill]').addEventListener('click', () => { w = rd + 16; paint(); });
    $('[data-drain]').addEventListener('click', () => { rd = w; paint(); });
    paint();
  }

  function sync(r) {
    box.innerHTML = `
      <p class="quiet pay-lead">A pointer counts on its own clock. Your synchronizer samples it on yours. The dots are your clock edges.</p>
      <div class="ser-slider"><label class="caps" for="sy-p">Their clock <span data-val></span></label><input id="sy-p" type="range" min="4" max="30" value="13"></div>
      <div class="pay-scroll" data-out></div>
      <p class="mon-note" data-note role="status"></p>`;
    const $ = (s) => box.querySelector(s);
    const N = 16;
    const runIt = (sim, their) => {
      const live = new Live(sim, { clock: P.clock, outputs: ['q'] });
      live.reset('rst', 3, 1, { d: 0 });
      // Edge i is at time 10 i + 5. Their pointer moved on at every multiple of `their`.
      return Array.from({ length: N + 1 }, (_, i) => num(live.cycle({ d: gray(Math.floor((10 * i + 5) / their) & 31) }).q));
    };
    const bus = (segs, y, color, dx) => segs.map(([a, b, v]) => `<path d="M${a * dx + 70} ${y + 13}l4 -11H${b * dx + 66}l4 11l-4 11H${a * dx + 74}Z" fill="none" stroke="${color}" stroke-width="1.5"/>${(b - a) * dx > 22 ? `<text x="${((a + b) / 2) * dx + 70}" y="${y + 17}" text-anchor="middle" fill="${color}">${v}</text>` : ''}`).join('');
    const ungray = (g) => { if (g == null) return 'x'; let n = 0; for (; g; g >>= 1) n ^= g; return n; };
    const paint = () => {
      const their = +$('#sy-p').value;
      const mine = runIt(r.traces.user.sim, their), ours = runIt(r.traces.ref.sim, their);
      const T = 10 * N, dx = 570 / T;
      const src = [];
      for (let t = 0, k = 0; t < T; t += their, k++) src.push([t, Math.min(T, t + their), k & 31]);
      // q read at cycle i is what the flop has held since edge i-1.
      const segs = [];
      for (let i = 1; i <= N; i++) { const a = 10 * i - 5, v = ungray(mine[i]), l = segs[segs.length - 1]; const e = Math.min(T, a + 10); if (l && l[2] === v) l[1] = e; else segs.push([a, e, v]); }
      const same = mine.every((v, i) => v === ours[i]);
      let s = `<text x="0" y="21" fill="${INPUT}">pointer</text>${bus(src, 4, INPUT, dx)}<text x="0" y="51" fill="${OURS}">clk</text>`;
      for (let i = 0; i < N; i++) s += `<line x1="${70 + (10 * i + 5) * dx}" x2="${70 + (10 * i + 5) * dx}" y1="30" y2="88" stroke="#273242"/><circle cx="${70 + (10 * i + 5) * dx}" cy="47" r="3.5" fill="${OURS}"/>`;
      s += `<text x="0" y="81" fill="${same ? YOURS : WRONG}">your q</text>${bus(segs, 64, same ? YOURS : WRONG, dx)}`;
      $('[data-out]').innerHTML = `<svg class="pay-svg" viewBox="0 0 640 96" role="img" aria-label="The pointer on their clock, your clock edges, and your synchronized copy">${s}</svg>`;
      $('[data-val]').textContent = `every ${their} ns, yours every 10 ns`;
      const lag = Math.max(...ours.slice(4).map((g, i) => (Math.floor((10 * (i + 4) + 5) / their) & 31) - ungray(g)));
      note($('[data-note]'), same ? `Your copy runs up to ${lag} count${lag === 1 ? '' : 's'} behind and is never ahead. When it skips numbers, that's fine: their clock was quicker than yours.` : 'Your copy arrives at the wrong time. It should show what the pointer was two of your edges ago.', same ? 'good' : 'bad');
    };
    $('#sy-p').addEventListener('input', paint);
    paint();
  }

  function bridge(r) {
    box.innerHTML = `
      <div class="ser-slider"><label class="caps" for="br-w">Writer's clock <span data-wv></span></label><input id="br-w" type="range" min="6" max="30" value="10"></div>
      <div class="ser-slider"><label class="caps" for="br-r">Reader's clock <span data-rv></span></label><input id="br-r" type="range" min="6" max="30" value="17"></div>
      <div class="motor-row"><div class="ring-box" data-ring></div><div class="motor-side">
        <div class="mon-ctl"><button type="button" class="btn sm go" data-play>Pause</button><button type="button" class="btn sm" data-ww aria-pressed="true">Writer on</button><button type="button" class="btn sm" data-rr aria-pressed="true">Reader on</button></div>
        <div data-flags></div>
        <p class="ser-row"><span class="caps">written</span><span class="mono" data-nw></span></p>
        <p class="ser-row"><span class="caps">read</span><span class="mono" data-nr></span></p></div></div>
      <p class="caps pay-cap">What came out</p>
      <p class="mono ser-out" data-text></p>
      <p class="mon-note" data-note role="status"></p>`;
    const $ = (s) => box.querySelector(s);
    const f = new Bridge(r.traces.user.sim, 'Two clocks, one queue, nothing lost. ');
    let running = true, clock = 0, lastT = 0;
    const paint = () => {
      const filled = new Map(f.stored.slice(-16).map((e) => [e.slot, e.byte === 32 ? '␣' : String.fromCharCode(e.byte)]));
      $('[data-ring]').innerHTML = ring({ filled, w: f.written % 16, r: f.read % 16 });
      $('[data-flags]').innerHTML = flag('full', f.full) + flag('empty', f.empty);
      $('[data-nw]').textContent = f.written;
      $('[data-nr]').textContent = f.read;
      $('[data-text]').textContent = f.out || ' ';
      note($('[data-note]'), f.wrong ? `${f.wrong} byte${f.wrong === 1 ? '' : 's'} came out wrong or were lost on the way.`
        : f.read < 4 ? 'The first byte takes a few clocks to show up on the other side: its pointer has to get through the synchronizer.'
        : `${f.read} bytes across, every one in order. ${f.stored.length > 13 ? 'The writer keeps running into full, so the reader sets the pace.' : f.stored.length < 4 ? 'The reader keeps running into empty, so the writer sets the pace.' : ''}`, f.wrong ? 'bad' : 'good');
    };
    const set = () => {
      f.wperiod = +$('#br-w').value; f.rperiod = +$('#br-r').value;
      $('[data-wv]').textContent = `${f.wperiod} ns`; $('[data-rv]').textContent = `${f.rperiod} ns`;
    };
    $('#br-w').addEventListener('input', set);
    $('#br-r').addEventListener('input', set);
    const toggle = (el, key, name) => el.addEventListener('click', () => { f[key] = !f[key]; el.setAttribute('aria-pressed', String(f[key])); el.textContent = `${name} ${f[key] ? 'on' : 'off'}`; });
    toggle($('[data-ww]'), 'writing', 'Writer');
    toggle($('[data-rr]'), 'reading', 'Reader');
    $('[data-play]').addEventListener('click', () => {
      running = !running;
      $('[data-play]').textContent = running ? 'Pause' : 'Play';
      if (running) { lastT = 0; raf = requestAnimationFrame(tick); } else cancelAnimationFrame(raf);
    });
    const tick = (t) => {
      if (!running || !box.isConnected) return;
      if (lastT) clock += Math.min(100, t - lastT) / 25;     // 1 ns of the design takes 25 ms here
      lastT = t;
      let moved = false;
      while (Math.min(f.nextW, f.nextR) <= clock) { f.edge(); moved = true; }
      if (moved) paint();
      raf = requestAnimationFrame(tick);
    };
    set(); paint();
    raf = requestAnimationFrame(tick);
  }

  return bench(box, {
    before: 'Run the checks, then put your design between two clocks.',
    stop: () => cancelAnimationFrame(raf),
    draw: (r) => ({ gray: grayView, flags, sync, bridge })[show](r),
  });
}
