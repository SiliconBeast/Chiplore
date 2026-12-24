// Runs a no-code exercise: a few rounds, each checked in the page. The page draws the figure and reads the answer.
//
//   mountDrill({ makers, show, read, check, mark, again })
//
//   makers  list of functions (r) => round. One per round, in order. A round has at least { ask, hint }, both HTML.
//   show    (round) => void     draw it, with nothing filled in
//   read    () => answer
//   check   (round, answer) => { ok, say, ... }   from src/lib/drills/, so tests can call it too.
//           `blank: true` means there's nothing to grade yet, and it doesn't count as a try.
//   mark    (round, result) => void   show on the figure what was right or wrong (optional)
//   again   a round that wasn't right first time comes back at the end with new numbers (optional)
//
// Returns { touched() }, which the page calls when the answer changes, so an old verdict doesn't sit under it.
// ?seed=7 in the address gives the same rounds every time.
import { record } from './progress.js';
import { markSolved } from './practice-store.js';
import { rng } from '../lib/drills/random.js';
import { LEVELS } from '../lib/eye.js';

export function mountDrill({ makers, show, read, check, mark = () => {}, again = false }) {
  const root = document.querySelector('[data-drill]');
  const $ = (s) => root.querySelector(s);
  const ask = $('[data-ask]'), say = $('[data-say]'), hint = $('[data-hint]'), hintBtn = $('[data-hint-btn]'), go = $('[data-check]');
  const asked = Number(new URLSearchParams(location.search).get('seed'));
  const r = rng(asked || (Date.now() ^ (Math.random() * 1e9)));
  r(); r(); // a small seed's first numbers are close together

  let queue, at, round, missed, passed;

  function start() {
    queue = makers().map((make) => ({ make }));
    at = 0;
    $('[data-end]').hidden = true;
    $('[data-round]').hidden = $('[data-foot]').hidden = false;
    next();
  }

  function next() {
    round = queue[at].make(r);
    missed = passed = false;
    root.dataset.state = 'asking';
    ask.innerHTML = queue[at].repeat ? `Another one like before. ${round.ask}` : round.ask;
    hint.innerHTML = `<b>Hint.</b> ${round.hint}`;
    openHint(false);
    tell('');
    go.textContent = 'Check';
    drawRounds();
    show(round);
  }

  function submit() {
    const res = check(round, read());
    if (!res.ok) {
      const back = again && !res.blank && !missed && !queue[at].repeat;
      if (back) queue.push({ make: queue[at].make, repeat: true });
      if (!res.blank) missed = true;
      root.dataset.state = 'wrong';
      tell(res.say + (back ? ' <span class="quiet">You\'ll get another like it at the end.</span>' : ''), res.blank ? 'todo' : 'bad');
      if (back) drawRounds();
    } else {
      passed = true;
      root.dataset.state = 'right';
      tell(res.say, 'good');
      go.textContent = at + 1 < queue.length ? 'Next' : 'Finish';
      go.focus({ preventScroll: true });
      drawRounds();
    }
    mark(round, res);
    say.scrollIntoView({ block: 'nearest' });
  }

  function advance() {
    at += 1;
    if (at < queue.length) {
      next();
      window.scrollTo({ top: 0 });
      ask.focus({ preventScroll: true });
      return;
    }
    const id = root.dataset.drill, before = record(root.dataset.skill, { kind: 'practice', ok: true });
    markSolved(id);
    $('[data-round]').hidden = $('[data-foot]').hidden = true;
    $('[data-end-title]').textContent = before.levelUp ? `Locked. ${root.dataset.skillName} is now ${LEVELS[before.to].name}.` : `Still locked. ${root.dataset.skillName} is ${LEVELS[before.to].name}.`;
    const end = $('[data-end]');
    end.hidden = false;
    end.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }

  function tell(html, cls = '') { say.innerHTML = html; say.className = `dr-say ${cls}`; }
  function openHint(on) {
    hint.hidden = !on;
    hintBtn.setAttribute('aria-expanded', String(on));
    hintBtn.textContent = on ? 'Hide hint' : 'Get a hint';
    if (on) hint.scrollIntoView({ block: 'nearest' });
  }

  /** The rounds as clock pulses: green once passed, white now, grey to come. */
  function drawRounds() {
    const svg = $('[data-rounds]'), w = 26, done = at + (passed ? 1 : 0);
    svg.setAttribute('width', String(queue.length * w + 6));
    svg.setAttribute('viewBox', `0 0 ${queue.length * w + 6} 22`);
    svg.setAttribute('aria-label', `Round ${at + 1} of ${queue.length}`);
    svg.innerHTML = queue.map((_, i) => `<path class="${i < done ? 'done' : i === at ? 'now' : ''}" d="M${i * w + 1} 18h7V4h12v14h7"/>`).join('');
  }

  go.addEventListener('click', () => (passed ? advance() : submit()));
  hintBtn.addEventListener('click', () => openHint(hint.hidden));
  $('[data-again]').addEventListener('click', () => { start(); ask.focus({ preventScroll: true }); });
  root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches?.('input') && !passed) { e.preventDefault(); submit(); } });

  const api = { touched() { if (!passed && say.innerHTML) { root.dataset.state = 'asking'; tell(''); } } };
  start();
  return api;
}
