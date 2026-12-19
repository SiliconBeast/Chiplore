// Drawing a SystemVerilog run: coverage bins, assertion attempts, randomized values.
// Plain DOM/SVG strings so lab components and explorables can share them.
// Colours follow the locked theme: green = pass/action, gold = covered, red = error only,
// grey = vacuous or idle, amber = unfinished / markers.

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const still = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const pct = (x) => `${(Math.round(x * 10) / 10).toFixed(x === 100 || x === 0 ? 0 : 1)}%`;

/** Coverage: one row per coverpoint (a square per bin), a grid per cross, and the closure curve. */
export function coverageHTML(groups) {
  if (!groups?.length) return '<p class="quiet">No covergroups in this test.</p>';
  return groups.map((g) => {
    const points = g.points.map((p) => `
      <div class="cv-row">
        <span class="cv-name mono">${esc(p.name)}</span>
        <span class="cv-bins">${p.bins.map((b) => `<span class="bin${b.hits ? ' hit' : ''}" data-first="${b.first ?? ''}" title="${esc(b.name)}: ${b.hits} hit${b.hits === 1 ? '' : 's'}"><i>${esc(b.name)}</i><b>${b.hits}</b></span>`).join('')}</span>
        <span class="cv-pct mono">${pct(p.pct)}</span>
      </div>`).join('');
    const crosses = g.crosses.map((c) => {
      // Lay out a two-point cross as a grid: rows = first point's bins, columns = second's.
      const auto = c.bins.filter((b) => b.tuple);
      if (c.points.length === 2 && auto.length === c.bins.length) {
        const pa = g.points.find((p) => p.name === c.points[0]);
        const pb = g.points.find((p) => p.name === c.points[1]);
        const cell = (i, j) => c.bins.find((b) => b.tuple[0] === i && b.tuple[1] === j);
        const head = `<span></span>${pb.bins.map((b) => `<span class="cx-h mono">${esc(b.name)}</span>`).join('')}`;
        const rows = pa.bins.map((a, i) => `<span class="cx-h mono">${esc(a.name)}</span>${pb.bins.map((_, j) => {
          const b = cell(i, j);
          if (!b) return '<span class="cx ign" title="ignored"></span>';
          return `<span class="cx${b.hits ? ' hit' : ''}" data-first="${b.first ?? ''}" title="${esc(b.name)}: ${b.hits} hit${b.hits === 1 ? '' : 's'}">${b.hits || ''}</span>`;
        }).join('')}`).join('');
        return `<div class="cv-row cv-cross"><span class="cv-name mono">${esc(c.name)}</span><span class="cx-grid" style="grid-template-columns: auto repeat(${pb.bins.length}, minmax(44px, 1fr))">${head}${rows}</span><span class="cv-pct mono">${pct(c.pct)}</span></div>`;
      }
      return `<div class="cv-row"><span class="cv-name mono">${esc(c.name)}</span><span class="cv-bins">${c.bins.map((b) => `<span class="bin${b.hits ? ' hit' : ''}" data-first="${b.first ?? ''}" title="${esc(b.name)}"><i>${esc(b.name)}</i><b>${b.hits}</b></span>`).join('')}</span><span class="cv-pct mono">${pct(c.pct)}</span></div>`;
    }).join('');
    return `<div class="cv-group">
      <p class="cv-title"><span class="mono">${esc(g.name)}</span> <span class="caps">${g.samples} samples</span> <span class="cv-total mono">${pct(g.pct)}</span></p>
      ${points}${crosses}
      ${curveSVG(g)}
    </div>`;
  }).join('');
}

/** Coverage against samples: the curve that climbs fast and then crawls. */
export function curveSVG(g, w = 560, h = 120) {
  const hist = g.history ?? [];
  if (hist.length < 2) return '';
  const n = Math.max(g.samples, 1);
  const x = (s) => 36 + ((w - 48) * s) / n;
  const y = (p) => h - 20 - ((h - 34) * p) / 100;
  let d = `M${x(0)} ${y(0)}`;
  let last = 0;
  for (const [, p, s] of hist) { d += `H${x(s).toFixed(1)}V${y(p).toFixed(1)}`; last = p; }
  d += `H${x(n).toFixed(1)}`;
  const half = hist.find(([, p]) => p >= last / 2);
  const lastStep = hist[hist.length - 1];
  const note = lastStep && half && lastStep[2] > 3 * half[2] && last < 100
    ? `half the bins in ${half[2]} samples, the last one took until ${lastStep[2]}`
    : last >= 100 ? `closed at sample ${lastStep[2]}` : '';
  return `<svg class="cv-curve" viewBox="0 0 ${w} ${h}" role="img" aria-label="Coverage over time: reached ${pct(last)} after ${n} samples. ${note}">
    <path d="M36 ${y(100)}H${w - 12}" stroke="#273242" stroke-dasharray="3 4"/>
    <path d="M36 ${h - 20}H${w - 12}M36 ${h - 20}V${y(100)}" stroke="#273242"/>
    <text x="30" y="${y(100) + 4}" text-anchor="end">100</text><text x="30" y="${h - 16}" text-anchor="end">0</text>
    <text x="${w - 12}" y="${h - 4}" text-anchor="end">samples →</text>
    <path class="cv-line" d="${d}" pathLength="1" fill="none" stroke="#E7A93A" stroke-width="2"/>
    ${note ? `<text x="${x(n / 2)}" y="${y(Math.min(last, 90)) - 8}" text-anchor="middle" class="cv-note">${esc(note)}</text>` : ''}
  </svg>`;
}

/** Replay: bins light up in the order they were first hit, over about two seconds. */
export function replayCoverage(root) {
  const bins = [...root.querySelectorAll('.bin.hit, .cx.hit')];
  const line = root.querySelector('.cv-line');
  if (still() || !bins.length) return;
  const times = bins.map((b) => +b.dataset.first || 0);
  const tmax = Math.max(1, ...times);
  bins.forEach((b, i) => {
    b.classList.add('pending');
    setTimeout(() => { b.classList.remove('pending'); b.classList.add('pop'); }, 200 + (1800 * times[i]) / tmax);
  });
  if (line) line.classList.add('draw');
}

/** Assertions: one row each, with every attempt drawn as a thread from its start tick to its end. */
export function assertionsHTML(list, endTime) {
  if (!list?.length) return '<p class="quiet">No concurrent assertions in this test.</p>';
  const T = Math.max(endTime, 1);
  return list.map((a) => {
    const W = 600; const H = 30;
    const x = (t) => (W * t) / T;
    let marks = '';
    for (const at of a.attempts) {
      if (at.st === 'vacuous' || at.st === 'nomatch' || at.st === 'disabled') continue;
      const x0 = x(at.s); const x1 = x(at.e ?? T);
      const col = at.st === 'fail' ? '#F0697F' : at.st === 'unfinished' ? '#F2B35A' : '#3FBF86';
      const yy = at.st === 'fail' ? 21 : 11;
      marks += `<path d="M${x0.toFixed(1)} ${yy}H${Math.max(x1, x0 + 1.5).toFixed(1)}" stroke="${col}" stroke-width="${at.st === 'fail' ? 3 : 2}" stroke-linecap="round" opacity="${at.st === 'fail' ? 1 : 0.7}"/>`;
      if (at.st === 'fail') marks += `<circle cx="${x1.toFixed(1)}" cy="21" r="3.5" fill="#F0697F"/>`;
    }
    const counts = a.kind === 'cover'
      ? `<b>${a.pass}</b> matched`
      : `<b class="${a.fail ? 'bad' : ''}">${a.fail}</b> failed · <b>${a.pass}</b> passed · ${a.vacuous} vacuous${a.unfinished ? ` · <span class="amber">${a.unfinished} unfinished</span>` : ''}${a.disabled ? ` · ${a.disabled} disabled` : ''}`;
    return `<div class="as-row${a.fail ? ' failed' : ''}">
      <p class="as-head"><span class="mono as-name">${esc(a.name)}</span><span class="as-counts mono">${counts}</span></p>
      <p class="as-src mono">@(${esc(a.clock)})${a.disable ? ` disable iff (${esc(a.disable)})` : ''} ${esc(a.text)}</p>
      <svg class="as-strip" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-label="${esc(a.name)}: ${a.fail} failing and ${a.pass} passing attempts over the run">
        <path d="M0 ${H - 1}H${W}" stroke="#1F2937"/>${marks}
      </svg>
    </div>`;
  }).join('') + '<p class="as-key caps"><span class="k g"></span>pass <span class="k r"></span>fail <span class="k a"></span>unfinished · each line is one attempt, from the tick it started to the tick it was decided</p>';
}

/** Randomized values as a scatter, with the page boundary when the lab asks for one. */
export function valuesSVG(rand, plot) {
  if (!rand?.length || !plot) return '';
  const W = 560; const H = 260; const L = 40; const B = 30;
  const x = (v) => L + ((W - L - 12) * v) / plot.xMax;
  const y = (v) => H - B - ((H - B - 12) * v) / plot.yMax;
  const pts = rand.map((r) => r.values).filter((v) => plot.x in v && plot.y in v);
  const bad = (v) => v[plot.y] < 1 || v[plot.y] > 8 || v[plot.x] + v[plot.y] > 64 || (v.kind === 1 && v[plot.x] % 4 !== 0);
  const dots = pts.map((v, i) => `<circle class="dot${bad(v) ? ' bad' : ''}" cx="${x(v[plot.x]).toFixed(1)}" cy="${y(v[plot.y]).toFixed(1)}" r="3.2" style="--i:${i}"/>`).join('');
  const nb = pts.filter(bad).length;
  return `<svg class="rv" viewBox="0 0 ${W} ${H}" role="img" aria-label="${pts.length} randomized packets plotted as ${plot.x} against ${plot.y}; ${nb} break the spec.">
    <path d="M${L} ${H - B}H${W - 12}M${L} ${H - B}V12" stroke="#3A4A5E"/>
    <path d="M${x(56)} ${y(8)}L${x(63)} ${y(1)}" stroke="#F2B35A" stroke-dasharray="4 4"/>
    <path d="M${L} ${y(8)}H${x(56)}M${L} ${y(1)}H${x(63)}" stroke="#273242" stroke-dasharray="2 4"/>
    <text x="${x(56)}" y="${y(8) - 6}" class="amber" text-anchor="end">addr + len = 64</text>
    <text x="${W - 12}" y="${H - 8}" text-anchor="end">${plot.x} →</text>
    <text x="${L - 6}" y="16" text-anchor="end">${plot.y}</text>
    <text x="${L - 6}" y="${y(8) + 4}" text-anchor="end">8</text><text x="${L - 6}" y="${y(1) + 4}" text-anchor="end">1</text>
    ${dots}
  </svg><p class="rv-note mono">${pts.length} packets · <span class="${nb ? 'bad' : ''}">${nb} outside the spec</span> (red)</p>`;
}

/** The log, one line per message. */
export function logHTML(log) {
  if (!log?.length) return '<span class="quiet">Nothing was printed.</span>';
  return log.map((l) => `<span class="lv-${l.level}">${String(l.t).padStart(6)} ns  ${(l.level === 'display' ? '' : l.level.toUpperCase()).padEnd(8)}${esc(l.msg)}</span>`).join('\n');
}
