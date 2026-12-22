// Payoffs for the stepper capstone.
//   pwm     stage 1: a duty slider, your pulse, and a lamp as bright as its average
//   steps   stage 2: a motor you step by hand; the rotor faces whichever coils are pulling
//   move    stage 3: a whole move played back, with the speed of every step
import { Live } from '../../lib/capstone/live.js';
import { rotorAngle, turnTo, recordMove, coilDrive } from '../../lib/capstone/motor.js';
import { bench, bitPath, note, still, YOURS, OURS, INPUT, WRONG } from './util.js';

const COILS = [['A', 100, 26], ['B', 174, 100], ['C', 100, 174], ['D', 26, 100]];
const motorSvg = () => `<svg class="motor" viewBox="0 0 200 200" role="img" aria-label="Stepper motor with four coils and a rotor" data-motor>
  <circle cx="100" cy="100" r="96" fill="none" stroke="#273242" stroke-width="2"/>
  ${COILS.map(([n, x, y], i) => `<g data-coil="${i}"><rect x="${x - 18}" y="${y - 18}" width="36" height="36" rx="3" fill="#141C27" stroke="#3A4A5E" stroke-width="2"/><rect data-glow x="${x - 18}" y="${y - 18}" width="36" height="36" rx="3" fill="${YOURS}" opacity="0"/><text x="${x}" y="${y + 5}" text-anchor="middle" fill="#E7EAF0">${n}</text></g>`).join('')}
  <g data-rotor><circle cx="100" cy="100" r="44" fill="#141C27" stroke="#3A4A5E" stroke-width="2"/><path d="M100 60 L110 92 H90 Z" fill="#E7EAF0"/><circle cx="100" cy="100" r="6" fill="#3A4A5E"/></g></svg>`;

export function mount(box, { P }) {
  const show = P.payoff.show;
  let raf = 0;

  function pwm(r) {
    box.innerHTML = `
      <div class="ser-slider"><label class="caps" for="mo-duty">duty <span data-val></span></label><input id="mo-duty" type="range" min="0" max="15" value="4"></div>
      <div class="motor-row"><svg class="lamp" viewBox="0 0 80 80" role="img" aria-label="A lamp as bright as your pulse's average"><circle cx="40" cy="40" r="30" fill="#141C27" stroke="#3A4A5E" stroke-width="2"/><circle data-lamp cx="40" cy="40" r="30" fill="${YOURS}"/></svg><div class="motor-side" data-out></div></div>
      <p class="mon-note" data-note role="status"></p>`;
    const $ = (s) => box.querySelector(s);
    const sample = (sim, duty) => {
      const live = new Live(sim, { clock: P.clock, outputs: ['pwm'] });
      live.reset('rst', 2, 1, { duty });
      return Array.from({ length: 64 }, () => live.cycle({ duty }).pwm);
    };
    const paint = () => {
      const duty = +$('#mo-duty').value;
      // Start the picture where a period starts, so the pulses line up with the grid.
      const all = [r.traces.user.sim, r.traces.ref.sim].map((sim) => sample(sim, duty));
      const from = Math.max(0, all[1].findIndex((v, i) => i > 0 && v === '1' && all[1][i - 1] === '0'));
      const [mine, ours] = all.map((v) => v.slice(from, from + 48));
      const same = mine.every((v, i) => v === ours[i]);
      const on = mine.slice(0, 16).filter((v) => v === '1').length;
      $('[data-val]').textContent = `${duty}/16`;
      $('[data-lamp]').setAttribute('opacity', (on / 16).toFixed(3));
      $('[data-out]').innerHTML = `<svg class="pay-svg" viewBox="0 0 480 80" role="img" aria-label="Three periods of your pulse">
        ${[0, 16, 32].map((k) => `<line x1="${k * 10}" x2="${k * 10}" y1="4" y2="76" stroke="#273242"/>`).join('')}
        ${same ? '' : `<path d="${bitPath(ours, { dx: 10, hi: 14, lo: 62 })}" fill="none" stroke="${OURS}" stroke-width="2" stroke-dasharray="5 4"/>`}
        <path d="${bitPath(mine, { dx: 10, hi: 14, lo: 62 })}" fill="none" stroke="${same ? YOURS : WRONG}" stroke-width="2"/></svg>`;
      note($('[data-note]'), `On for ${on} clocks out of every 16${same ? ', so it averages ' + Math.round((100 * on) / 16) + '% of full power. The lamp shows the average, which is all a coil feels.' : `. It should be ${duty}.`}`, same ? 'good' : 'bad');
    };
    $('#mo-duty').addEventListener('input', paint);
    paint();
  }

  /** Drives the picture: coil glow from the average drive, rotor eased to where they pull it. */
  function motorView() {
    const el = box.querySelector('[data-motor]');
    const rotor = el.querySelector('[data-rotor]');
    let angle = 45;
    rotor.style.transform = `rotate(${angle}deg)`;
    return (drive, ms = 220) => {
      drive.forEach((v, i) => el.querySelector(`[data-coil="${i}"] [data-glow]`).setAttribute('opacity', (0.75 * v).toFixed(2)));
      const target = rotorAngle(drive);
      if (target == null) return angle;       // no coil pulling: it stays where it is
      angle = turnTo(angle, target);
      rotor.style.transition = still() ? 'none' : `transform ${ms}ms var(--ease)`;
      rotor.style.transform = `rotate(${angle}deg)`;
      return angle;
    };
  }

  function steps(r) {
    box.innerHTML = `
      <div class="motor-row">${motorSvg()}<div class="motor-side">
        <div class="mon-ctl"><button type="button" class="btn sm" data-dir="0">Step back</button><button type="button" class="btn sm go" data-dir="1">Step forwards</button></div>
        <div class="ser-slider"><label class="caps" for="mo-duty">duty <span data-val>15/16</span></label><input id="mo-duty" type="range" min="0" max="15" value="15"></div>
        <p class="ser-row"><span class="caps">pos</span><span class="mono" data-pos></span></p>
        <p class="ser-row"><span class="caps">coils ABCD</span><span class="mono" data-coils></span></p>
      </div></div>
      <p class="mon-note" data-note role="status"></p>`;
    const $ = (s) => box.querySelector(s);
    const turn = motorView();
    const mine = new Live(r.traces.user.sim, { clock: P.clock, outputs: ['pos', 'coils'] });
    const ours = new Live(r.traces.ref.sim, { clock: P.clock, outputs: ['pos', 'coils'] });
    const duty = () => +$('#mo-duty').value;
    for (const l of [mine, ours]) l.reset('rst', 2, 1, { step: 0, dir: 1, duty: 15 });
    const settle = (live) => Array.from({ length: 16 }, () => live.cycle({ step: 0, duty: duty() }));
    const paint = () => {
      const a = settle(mine), b = settle(ours);
      const drive = coilDrive(a.map((o) => o.coils));
      const want = coilDrive(b.map((o) => o.coils));
      const angle = turn(drive);
      $('[data-pos]').textContent = /x/.test(a[0].pos) ? 'x' : parseInt(a[0].pos, 2);
      $('[data-coils]').textContent = drive.map((v) => (v > 0 ? 1 : 0)).join('');
      const same = drive.every((v, i) => v === want[i]) && a[0].pos === b[0].pos;
      note($('[data-note]'), !same ? `The shaft should be at position ${parseInt(b[0].pos, 2)}, with coils ${want.map((v) => (v > 0 ? 1 : 0)).join('')} on.`
        : duty() === 0 ? 'With no current nothing holds the shaft. You could turn it with a finger.'
        : `The magnet sits between the two coils that are pulling. ${Math.round(angle)}° from the top, in this four-step motor.`, same ? 'good' : 'bad');
    };
    box.querySelectorAll('[data-dir]').forEach((b) => b.addEventListener('click', () => {
      for (const l of [mine, ours]) l.cycle({ step: 1, dir: +b.dataset.dir, duty: duty() });
      paint();
    }));
    $('#mo-duty').addEventListener('input', () => { $('[data-val]').textContent = `${duty()}/16`; paint(); });
    paint();
  }

  function move(r) {
    box.innerHTML = `
      <form class="ser-form" data-set><span class="pair"><label class="caps" for="mo-n">Steps</label><input id="mo-n" class="mono narrow" type="number" min="1" max="60" value="24"></span>
        <button class="btn sm" value="0">Go back</button><button class="btn sm go" value="1">Go forwards</button></form>
      <div class="motor-row">${motorSvg()}<div class="motor-side"><p class="caps">Speed at each step</p><div data-plot></div></div></div>
      <p class="mon-note" data-note role="status"></p>`;
    const $ = (s) => box.querySelector(s);
    const turn = motorView();
    const mine = new Live(r.traces.user.sim, { clock: P.clock, outputs: ['busy', 'step', 'pos', 'coils'] });
    const ours = new Live(r.traces.ref.sim, { clock: P.clock, outputs: ['busy', 'step', 'pos', 'coils'] });
    const idle = { go: 0, dir: 1, count: 0 };
    for (const l of [mine, ours]) l.reset('rst', 2, 1, idle);

    // One bar per step, as tall as the step was quick. Bars fill in as the motor gets there.
    const plot = (a, b, upto) => {
      const n = Math.max(a.length, b.length, 1), dx = 400 / n;
      const h = (w) => 110 * (8 / Math.max(8, w));
      let s = '';
      b.forEach((w, i) => { s += `<path d="M${i * dx} ${120 - h(w)}H${(i + 1) * dx}" stroke="${OURS}" stroke-width="1.5" stroke-dasharray="4 3"/>`; });
      a.slice(0, upto).forEach((w, i) => { s += `<rect x="${i * dx + dx * 0.12}" y="${120 - h(w)}" width="${dx * 0.76}" height="${h(w)}" fill="${w === b[i] ? YOURS : WRONG}"/>`; });
      $('[data-plot]').innerHTML = `<svg class="pay-svg" viewBox="0 0 400 124" role="img" aria-label="Speed of each step, yours as bars and the expected ramp dashed">${s}<line x1="0" x2="400" y1="121" y2="121" stroke="#273242"/></svg>`;
    };
    function go(dir) {
      cancelAnimationFrame(raf);
      const count = Math.max(1, Math.min(60, +$('#mo-n').value || 1));
      const a = recordMove(mine, { count, dir }), b = recordMove(ours, { count, dir });
      const same = a.waits.length === b.waits.length && a.waits.every((w, i) => w === b.waits[i]);
      const finish = () => {
        plot(a.waits, b.waits, a.waits.length);
        const top = Math.min(...b.waits);
        note($('[data-note]'), !same ? `The dashed line is the ramp it should follow. Yours took ${a.waits.length} of ${count} steps${a.waits.length === count ? ', at the wrong moments' : ''}.`
          : top > 8 ? `${count} steps in ${b.cycles} clocks. It had to start slowing down before it got to full speed.`
          : `${count} steps in ${b.cycles} clocks: six steps to get up to speed, and the same to come down.`, same ? 'good' : 'bad');
      };
      if (still()) { a.frames.forEach((f) => turn(f.drive)); return finish(); }
      note($('[data-note]'), 'Slowed down so you can follow it.');
      const MS = 9, t0 = performance.now();   // one clock of the design lasts 9 ms here
      let k = 0;
      plot(a.waits, b.waits, 0);
      const tick = (t) => {
        if (!box.isConnected) return;
        const now = (t - t0) / MS;
        while (k < a.frames.length && a.frames[k].at <= now) { turn(a.frames[k].drive, 8 * MS); plot(a.waits, b.waits, a.frames[k].steps); k++; }
        if (k < a.frames.length) raf = requestAnimationFrame(tick); else finish();
      };
      raf = requestAnimationFrame(tick);
    }
    $('[data-set]').addEventListener('submit', (e) => { e.preventDefault(); go(+(e.submitter?.value ?? 1)); });
    go(1);
  }

  return bench(box, {
    before: 'Run the checks, then see what your outputs do to a motor.',
    stop: () => cancelAnimationFrame(raf),
    draw: (r) => (show === 'pwm' ? pwm(r) : show === 'steps' ? steps(r) : move(r)),
  });
}
