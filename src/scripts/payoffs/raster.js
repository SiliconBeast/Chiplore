// Monitor payoff for the video capstone. Three modes:
//   sync    stages 1 and 4: lock onto hsync/vsync like a real monitor; stage 4 also plays live
//   xy      stage 2: paint every (x, y) the checks visited
//   sprite  stage 3: drag the sprite around over the colour bars, running your block live
import { framesOf, xyFrame, drawFrame, frameDiff, bars, createMonitor, PIC, BAD, MODE } from '../../lib/capstone/raster.js';
import { Live } from '../../lib/capstone/live.js';

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const SCALE = 7;

function screens(box, { cols, rows, scale = SCALE, labels = ['Your signals', 'Expected'] }) {
  box.innerHTML = `
    <div class="mon-pair">
      ${labels.map((l, i) => `<figure class="mon"><canvas width="${cols * scale}" height="${rows * scale}" data-screen="${i}" aria-label="${esc(l)}" role="img"></canvas><figcaption class="caps">${esc(l)}</figcaption></figure>`).join('')}
    </div>
    <p class="mon-legend quiet"><span class="sw" style="background:#141C27"></span>blanking <span class="sw" style="background:#4A3A1A"></span>sync pulse <span class="sw bad"></span>colour where there should be none <span class="sw dash"></span>where the picture belongs</p>
    <p class="mon-note" data-mon-note role="status"></p>
    <div class="mon-ctl" data-mon-ctl></div>`;
  return [...box.querySelectorAll('canvas')];
}

/** Draw a frame with the beam sweeping across it over `ms`. */
function sweep(canvas, f, ms = 1200) {
  if (still() || !f.n) { drawFrame(canvas, f); return; }
  const t0 = performance.now();
  const tick = (t) => {
    const k = Math.min(1, (t - t0) / ms);
    drawFrame(canvas, f, { upto: Math.ceil(k * f.n), beam: k < 1 });
    if (k < 1 && canvas.isConnected) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

const countPic = (f) => { let n = 0; for (let i = 0; i < f.kind.length; i++) if (f.kind[i] === PIC) n++; return n; };
const countBad = (f) => { let n = 0; for (let i = 0; i < f.kind.length; i++) if (f.kind[i] === BAD) n++; return n; };

export function mount(box, { P }) {
  const mode = P.payoff.mode ?? 'sync';
  let stopLive = null;
  box.innerHTML = '<p class="quiet" style="margin: 18px 0 0; font-size: 14px">Run the checks and the monitor draws what your signals would put on a screen.</p>';

  function syncMode(r) {
    const hasRgb = P.ports.some((p) => p.name === 'rgb');
    const mine = framesOf(r.traces.user.cycles.map((c) => c.values), { hasRgb });
    const want = framesOf(r.traces.ref.cycles.map((c) => c.values), { hasRgb });
    const [a, b] = screens(box, { cols: MODE.cols, rows: MODE.rows });
    const note = box.querySelector('[data-mon-note]');
    const wf = want.frames[0];
    if (wf) drawFrame(b, wf);
    const f = mine.frames[0];
    if (!f) {
      drawFrame(a, mine.partial);
      note.innerHTML = mine.locked
        ? 'The monitor saw vsync fall once but never again, so it never finished a frame. Is y wrapping back to 0 after line 28?'
        : 'No signal. The monitor never saw vsync fall from 1 to 0, so it has nothing to lock onto. Check that vsync is active low and that it pulses once per frame.';
      note.style.color = 'var(--amber)';
      return;
    }
    sweep(a, f);
    const diff = wf ? frameDiff(f, wf) : 0;
    const pic = countPic(f), bad = countBad(f);
    if (!diff) {
      note.textContent = `Locked. ${mine.frames.length} full frame${mine.frames.length === 1 ? '' : 's'}, ${pic} pixels in the picture, and every one where the monitor expects it.`;
      note.style.color = 'var(--link)';
    } else {
      note.textContent = `Locked, but ${diff} of ${MODE.cols * MODE.rows} positions differ from the expected frame${bad ? `, and ${bad} carry colour during blanking` : ''}. A shifted picture usually means a porch or sync pulse is the wrong length.`;
      note.style.color = 'var(--amber)';
    }
    if (P.payoff.frames && r.status === 'pass') liveVideo(a, note, r);
  }

  // Stage 4: keep running your design, one frame per tick, so the sprite actually bounces.
  function liveVideo(canvas, note, r) {
    const ctl = box.querySelector('[data-mon-ctl]');
    ctl.innerHTML = '<button type="button" class="btn sm go" data-play>Play it live</button><span class="caps" data-frame-count></span>';
    const btn = ctl.querySelector('[data-play]');
    const count = ctl.querySelector('[data-frame-count]');
    let running = false, raf = 0;
    const live = new Live(r.traces.user.sim, { clock: P.clock });
    let n = 0;
    const mon = createMonitor({ hasRgb: true, onFrame: (f) => { drawFrame(canvas, f); n++; count.textContent = `FRAME ${n}`; } });
    const stop = () => { running = false; cancelAnimationFrame(raf); btn.textContent = 'Play it live'; };
    stopLive = stop;
    btn.addEventListener('click', () => {
      if (running) return stop();
      if (!n) live.reset('rst', 2);
      running = true;
      btn.textContent = 'Pause';
      note.textContent = P.payoff.live ?? 'Your design, running in this tab. One frame is 1,160 clocks; the sprite moves once per frame and bounces off the edges.';
      note.style.color = 'var(--text2)';
      let last = 0;
      const tick = (t) => {
        if (!running || !canvas.isConnected) return;
        if (t - last > 90) {                       // about 11 frames a second, slow enough to follow
          last = t;
          for (let i = 0; i < MODE.cols * MODE.rows; i++) mon.push(live.cycle({ rst: 0 }));
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
  }

  function xyMode(r) {
    const ph = r.stimulus.phases.filter((p) => p.check);
    const all = ph[ph.length - 1];                 // the last check walks every pixel
    const pick = (t) => t.cycles.slice(all.start, all.end).map((c) => c.values);
    const f = xyFrame(pick(r.traces.user)), w = xyFrame(pick(r.traces.ref));
    const [a, b] = screens(box, { cols: 64, rows: 32, scale: 5 });
    sweep(a, f, 900);
    drawFrame(b, w);
    const note = box.querySelector('[data-mon-note]');
    const bad = countBad(f), diff = frameDiff(f, w);
    note.textContent = diff
      ? `${diff} pixels differ from the expected picture${bad ? `, ${bad} of them colour in the blanking area (outlined in red)` : ''}. The dashed box is the 32 × 24 picture; everything outside it should be black.`
      : 'Every pixel matches, including the black outside the picture. This shows all 64 × 32 counter values, so you can see the blanking area as well.';
    note.style.color = diff ? 'var(--amber)' : 'var(--link)';
  }

  function spriteMode(r) {
    const [a, b] = screens(box, { cols: 64, rows: 32, scale: 5 });
    const note = box.querySelector('[data-mon-note]');
    const ctl = box.querySelector('[data-mon-ctl]');
    ctl.innerHTML = '<span class="caps" data-pos></span><span class="quiet" style="font-size: 14px">Click the left screen to move the sprite. Arrow keys nudge it. Try it near the right edge.</span>';
    a.tabIndex = 0;
    const mine = new Live(r.traces.user.sim, { clock: null, outputs: ['rgb'] });
    const ours = new Live(r.traces.ref.sim, { clock: null, outputs: ['rgb'] });
    let sx = 12, sy = 8;
    const paint = () => {
      const sm = [], sw = [];
      for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
        const inp = { x, y, sx, sy, bg: bars(x, y) };
        sm.push({ x: x.toString(2), y: y.toString(2), rgb: mine.eval(inp).rgb });
        sw.push({ x: x.toString(2), y: y.toString(2), rgb: ours.eval(inp).rgb });
      }
      const f = xyFrame(sm), w = xyFrame(sw);
      drawFrame(a, f); drawFrame(b, w);
      ctl.querySelector('[data-pos]').textContent = `SX ${sx} · SY ${sy}`;
      const diff = frameDiff(f, w);
      note.textContent = diff ? `${diff} pixels differ at this position.` : 'Matches the expected picture at this position.';
      note.style.color = diff ? 'var(--amber)' : 'var(--link)';
    };
    a.addEventListener('click', (e) => {
      const rect = a.getBoundingClientRect();
      sx = Math.max(0, Math.min(63, Math.floor(((e.clientX - rect.left) / rect.width) * 64)));
      sy = Math.max(0, Math.min(31, Math.floor(((e.clientY - rect.top) / rect.height) * 32)));
      paint();
    });
    a.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!d) return;
      e.preventDefault();
      sx = (sx + d[0] + 64) % 64; sy = (sy + d[1] + 32) % 32;
      paint();
    });
    paint();
  }

  return {
    update(r) {
      stopLive?.();
      if (!r?.traces) { box.innerHTML = '<p class="quiet" style="margin: 18px 0 0; font-size: 14px">The monitor needs a design that builds. Fix the messages first.</p>'; return; }
      if (mode === 'xy') xyMode(r);
      else if (mode === 'sprite') spriteMode(r);
      else syncMode(r);
    },
  };
}
