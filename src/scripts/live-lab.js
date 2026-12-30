// Runs a figure made with components/fpga/LiveLab.astro: builds what the learner writes, keeps it running, ticks off the goals.
//
//   mountLiveLab(root, lab, { open(design) => machine, tick(machine, dt), tell(machine) => [html, class], stopped(), reset() })
//
// open     put a design on a fresh machine and return it
// tick     called every frame while the figure is on screen; dt in ms
// tell     what the figure says, asked four times a second. A screen reader only hears it when more than a number changed.
// stopped  the simulation gave up: clear the figure (optional)
// reset    Start over was pressed: put your own controls back (optional)
import { frames } from '../lib/explorables/kit.js';
import { explain } from '../lib/judge/explain.js';
import { mountEditor } from './editor.js';

/** The parts we provide, without any module the learner has written themselves. */
export function given(lab, code) {
  const theirs = new Set([...code.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '').matchAll(/\bmodule\s+(\w+)/g)].map((m) => m[1]));
  const kept = (lab.lib ?? '').replace(/^module\s+(\w+)[\s\S]*?^endmodule/gm, (all, name) => (theirs.has(name) ? '' : all));
  return /\bmodule\b/.test(kept.replace(/\/\/.*/g, '')) ? { 'given.v': kept } : {};
}

/** One line for an error the editor can't pin to a line. */
function why(r, lab) {
  const d = r.diagnostics.find((x) => x.severity === 'error' && (!x.line || (x.file && x.file !== lab.file)));
  if (!d) return '';
  if (/not found/.test(d.message) && d.message.includes(lab.top)) return `Keep the module called ${lab.top}. `;
  return `${d.message.replace(/\s+$/, '').replace(/\.$/, '')}. `;
}

export function mountLiveLab(root, lab, { open, tick, tell, stopped = () => {}, reset = () => {} }) {
  const $ = (s) => root.querySelector(s);
  const built = JSON.parse($('[data-built]').textContent), say = $('[data-say]'), aloud = $('[data-aloud]'), state = $('[data-state]'), done = new Set();
  const ed = mountEditor($('[data-editor]'), { onRun: () => load() });
  let machine = null, design = built, turn = 0, since = 0, told = '', heard = '';

  function goals() {
    $('[data-goals]').innerHTML = lab.goals.map((g) => `<li class="${done.has(g.id) ? 'met' : ''}" data-goal="${g.id}"><i></i><div>${g.say} ${done.has(g.id) ? '<b>Done.</b>' : `<span>${g.hint}</span>`}</div></li>`).join('');
  }
  function speak([html, cls = '']) { if (html === told) return; told = html; say.innerHTML = html; say.className = `xp-say ${cls}`;
    const gist = say.textContent.replace(/[\d,]+/g, '#');
    if (gist !== heard) { heard = gist; aloud.textContent = say.textContent; }
  }
  function fail() { machine = null; stopped(); state.textContent = ''; speak(['The simulation stopped. A signal probably feeds back into itself with no flip-flop in the loop.', 'bad']); }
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
      try { r = await (await import('../sim/index.js')).elaborate({ files: { [lab.file]: code, ...given(lab, code) }, top: lab.top }); }
      catch { if (mine === turn) state.textContent = 'The Verilog engine didn\'t load. Check your connection and try again'; return; }
    }
    if (mine !== turn) return;
    if (!r.ok) {
      ed.setNotes(explain(r.diagnostics.filter((d) => !d.file || d.file === lab.file), code));
      state.textContent = `Didn't build. ${why(r, lab)}${machine ? 'The last one that did is still running' : 'Nothing is running'}`;
      return;
    }
    const want = Object.entries(lab.ports), odd = want.find(([name, [dir, width]]) => !r.ports.some((p) => p.name === name && p.direction === dir && p.width === width));
    if (odd || r.ports.length !== want.length) { state.textContent = `The ports have to stay as they were: ${want.map(([n]) => n).join(', ')}`; return; }
    design = r;
    restart();
    if (machine) state.textContent = 'Loaded';
  }
  $('[data-load]').addEventListener('click', load);
  $('[data-reset]').addEventListener('click', () => { ed.reset(lab.code); reset(); load(); });
  goals();
  restart();
  loop.start();
  return { restart, loop, note(text) { state.textContent = text; }, get machine() { return machine; } };
}
