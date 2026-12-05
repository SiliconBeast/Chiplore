// Draws a cocotb run's trace as waveforms, at the real pixel width so text
// isn't stretched. trace = { name: [[time_ps, value|null], ...] }.

const C = { line: '#1F2937', grid: '#273242', one: '#C9D0DC', clk: '#8A94A6', bus: '#9DB8FF', x: '#F0697F', text: '#E7EAF0' };
const ROW = 30;
const HI = 5;
const LO = 25;

function valueAt(tr, t) {
  let v = null;
  for (const [tt, vv] of tr) { if (tt <= t) v = vv; else break; }
  return v;
}

function niceStep(totalNs, px) {
  const target = totalNs / Math.max(2, Math.floor(px / 90));
  const p = 10 ** Math.floor(Math.log10(target));
  for (const m of [1, 2, 5, 10]) if (p * m >= target) return p * m;
  return p * 10;
}

const fmtNs = (ns) => (ns >= 1000 ? `${+(ns / 1000).toFixed(2)} µs` : `${+ns.toFixed(2)}`);

/** Order: clock first, then inputs as given, then the rest. */
export function signalOrder(trace, signals) {
  return signals.map((s) => s.name).filter((n) => n in trace);
}

export function drawWaves(root, run, signals) {
  const width = Math.max(260, root.clientWidth - 72 - 18);
  const total = Math.max(Math.ceil(run.time * 1.06), run.time + 1000, 1000);
  const xs = (t) => (t / total) * width;
  const names = signalOrder(run.trace, signals);
  const info = Object.fromEntries(signals.map((s) => [s.name, s]));
  const clkTr = run.trace.clk;
  const edges = clkTr ? clkTr.filter(([, v], i) => v === 1 && (i === 0 || clkTr[i - 1][1] !== 1)).map(([t]) => t) : [];
  const grid = edges.length && edges.length < 120 ? edges.map((t) => `M${xs(t).toFixed(1)} 0V${ROW}`).join('') : '';

  const rows = names.map((name) => {
    const tr = run.trace[name];
    const w = run.widths[name];
    const segs = tr.map(([t, v], i) => [xs(t), i + 1 < tr.length ? xs(tr[i + 1][0]) : width, v]);
    let body = '';
    if (w === 1) {
      let d = '';
      let xd = '';
      for (const [a, b, v] of segs) {
        if (v === null) { xd += `M${a} ${HI}H${b}M${a} ${LO}H${b}`; d += `M${b} ${LO}`; continue; }
        const y = v ? HI : LO;
        d += d ? `V${y}H${b}` : `M${a} ${y}H${b}`;
      }
      const col = name === 'clk' ? C.clk : C.one;
      body = `<path d="${xd}" stroke="${C.x}" stroke-width="1.5" fill="none" opacity=".8"/>` +
        `<path class="wv" d="${d}" stroke="${col}" stroke-width="${name === 'clk' ? 1.5 : 2}" fill="none" stroke-linejoin="round"/>`;
    } else {
      for (const [a, b, v] of segs) {
        if (b - a < 0.5) continue;
        const k = Math.min(3, (b - a) / 2);
        const col = v === null ? C.x : C.bus;
        body += `<path d="M${a} 15L${a + k} ${HI}H${b - k}L${b} 15L${b - k} ${LO}H${a + k}Z" fill="none" stroke="${col}" stroke-width="1.5"/>`;
        const label = v === null ? 'X' : String(v);
        if (b - a > label.length * 7.5 + 8) {
          body += `<text x="${(a + b) / 2}" y="19" text-anchor="middle" fill="${v === null ? C.x : C.text}">${label}</text>`;
        }
      }
    }
    return `<span class="sig" data-sig="${name}">${name}<b data-val></b></span>` +
      `<svg width="${width}" height="${ROW}" viewBox="0 0 ${width} ${ROW}" aria-hidden="true"><path d="${grid}" stroke="${C.line}"/>${body}</svg>`;
  });

  const totalNs = total / 1000;
  const step = niceStep(totalNs, width);
  let ticks = '';
  for (let ns = 0; ns <= totalNs + 1e-9; ns += step) {
    ticks += `<span style="left:${xs(ns * 1000)}px">${fmtNs(ns)}</span>`;
  }
  root.innerHTML = `<div class="cw-grid">${rows.join('')}<span></span><div class="cw-axis">${ticks}<em>ns</em></div></div><div class="cw-cursor" hidden></div>`;
  root.style.setProperty('--cw-w', `${width}px`);

  // Cursor: hover to read every value at one instant.
  const cursor = root.querySelector('.cw-cursor');
  const grid0 = root.querySelector('.cw-grid svg');
  const labels = [...root.querySelectorAll('[data-sig]')];
  const move = (e) => {
    const r = grid0.getBoundingClientRect();
    const px = e.clientX - r.left;
    if (px < 0 || px > width) { cursor.hidden = true; labels.forEach((l) => (l.querySelector('[data-val]').textContent = '')); return; }
    const t = (px / width) * total;
    cursor.hidden = false;
    cursor.style.left = `${r.left - root.getBoundingClientRect().left + px}px`;
    cursor.dataset.t = `${fmtNs(t / 1000)} ns`;
    for (const l of labels) {
      const v = valueAt(run.trace[l.dataset.sig], t);
      l.querySelector('[data-val]').textContent = v === null ? 'X' : String(v);
    }
  };
  root.onpointermove = move;
  root.onpointerleave = () => move({ clientX: -1e9 });
  return { names, info };
}
