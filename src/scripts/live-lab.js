// Runs a figure made with components/fpga/LiveLab.astro: builds what the learner writes, keeps it running, ticks off the goals.
//
//   mountLiveLab(root, lab, { open(design) => machine, tick(machine, dt), tell(machine) => [html, class] })
//
// open     put a design on a fresh machine and return it
// tick     called every frame while the figure is on screen; dt in ms
// tell     what the figure says, asked four times a second
import { frames } from '../lib/explorables/kit.js';
import { explain } from '../lib/judge/explain.js';
import { mountEditor } from './editor.js';

export function mountLiveLab(root, lab, { open, tick, tell }) {
  const $ = (s) => root.querySelector(s);
  const built = JSON.parse($('[data-built]').textContent), say = $('[data-say]'), state = $('[data-state]'), done = new Set();
  const ed = mountEditor($('[data-editor]'), { onRun: () => load() });
  let machine = null, design = built, turn = 0, since = 0, told = '';

  function goals() {
    $('[data-goals]').innerHTML = lab.goals.map((g) => `<li class="${done.has(g.id) ? 'met' : ''}" data-goal="${g.id}"><i></i><div>${g.say} ${done.has(g.id) ? '<b>Done.</b>' : `<span>${g.hint}</span>`}</div></li>`).join('');
  }
  function speak([html, cls = '']) { if (html === told) return; told = html; say.innerHTML = html; say.className = `xp-say ${cls}`; }
  function fail() { machine = null; speak(['The simulation stopped. A signal probably feeds back into itself with no flip-flop in the loop.', 'bad']); }
  function check() {
    if (!machine) return;
    speak(tell(machine));
    let news = false;
    for (const g of lab.goals) if (!done.has(g.id) && g.met(machine)) { done.add(g.id); news = true; }
    if (news) goals();
  }
  function restart() {
    since = 0;
    try { machine = open(design); } catch { fail(); return; }
    check();
  }
  const loop = frames(root, (dt) => {
    if (!machine) return;
    try { tick(machine, dt); } catch { fail(); return; }
    since += dt;
    if (since > 250) { since = 0; check(); }
  });

  async function load() {
    const mine = ++turn, code = ed.value;
    ed.clearMarks();
    state.textContent = 'Building…';
    let r;
    if (code === lab.code) r = { ok: true, ...built };
    else {
      try { r = await (await import('../sim/index.js')).elaborate({ files: { [lab.file]: code, ...(lab.lib ? { 'given.v': lab.lib } : {}) }, top: lab.top }); }
      catch { if (mine === turn) state.textContent = 'The Verilog engine didn\'t load. Check your connection and try again'; return; }
    }
    if (mine !== turn) return;
    if (!r.ok) {
      ed.setNotes(explain(r.diagnostics.filter((d) => !d.file || d.file === lab.file), code));
      state.textContent = 'Didn\'t build. The last one that did is still running';
      return;
    }
    const want = Object.entries(lab.ports), odd = want.find(([name, [dir, width]]) => !r.ports.some((p) => p.name === name && p.direction === dir && p.width === width));
    if (odd || r.ports.length !== want.length) { state.textContent = `The ports have to stay as they were: ${want.map(([n]) => n).join(', ')}`; return; }
    design = r;
    state.textContent = 'Loaded';
    restart();
  }
  $('[data-load]').addEventListener('click', load);
  $('[data-reset]').addEventListener('click', () => { ed.reset(lab.code); load(); });
  goals();
  restart();
  loop.start();
  return { restart, loop, get machine() { return machine; } };
}
