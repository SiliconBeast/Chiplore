# Signal lock: how mastery and review work

Every skill on Chiplore is drawn as a tiny eye diagram. It has two readings, and they never mix:

| Reading | Shown as | Moves when | Goes down? |
|---|---|---|---|
| **Level** | Colour | You prove more (practice, lab, quiz, test, review) | Never |
| **Lock** | Sharpness | Time passes / you review | Yes, it decays, and comes back with one review |

## Levels

| Level | Colour | Earned by |
|---|---|---|
| Simulated | grey `#8A94A6` | Any attempt, right or wrong |
| Synthesized | dark green `#2C9A66` | Passing a practice or a lab, or clearing its unit on the starting quiz |
| Verified | green `#3FBF86` | Passing it **again once its review has come due** (2 days later at the earliest) |
| Taped out | gold `#E7A93A` | Passing it once more at review time, **7+ days after** it was Verified |

The top two need a delay on purpose: they're the levels that prove you *kept* something. "Passing it again" is a review card or the practice itself, whichever the skill has. An in-lesson question and the starting quiz are too easy to guess, so they never lift a skill past Synthesized.

Until December 2026 Verified could only come from a unit quiz or unit test. The site has neither, so no skill could pass Synthesized, and every counter that waited for Verified sat at 0. A `quiz` or `test` still earns Verified at once if we write one.

The counters on course pages, the home page and the roadmaps count skills at Synthesized or higher, which is what "passed" means on the site.

## Lock, drift and the schedule

Lock and review only start once a skill is Synthesized. Simulated never drifts, because there's nothing to lose yet.

- **Drifting**: no clean result for 21 days (the brief's "three weeks"), or for the current review gap if that's longer. A skill that has survived a 90-day gap doesn't nag you at day 22.
- **Lock** is a number from 1 (sharp) to 0 (closed). It stays at 1 for the first half of the drift window, then eases down: 0.5 at the drift line, 0 at twice it. The eye's jitter and noise scale with it (`eyeParams()` in `src/lib/eye.js`).
- **Due**: the spaced-review clock. Gaps climb a ladder: **2 → 5 → 12 → 21 → 45 → 90 → 180 days**.
  - A clean result that lands when the skill is due or drifting climbs one rung.
  - Passing early refreshes the lock but doesn't climb (no cramming your way up).
  - A miss *at review time* drops two rungs and brings it back in 2 days. The colour stays.
  - A miss while you're still practising (not due yet) isn't counted against you. That's just learning.

The ladder is a fixed Leitner-style schedule rather than SM-2 or FSRS. Those need per-card ratings and lots of reviews to tune, and we have a handful of skills and a single right/wrong signal. The ladder is easy to explain on the page, and every number lives in `src/lib/mastery.js` if we want to switch later (FSRS has a small MIT JS port, `ts-fsrs`).

## The review page (`/review/`)

- Lists drifting skills first (most blurred first), then due ones (most overdue first). If nothing is waiting, it shows what's coming up in the next 7 days.
- A session asks one card per skill that has cards. The scope on the left shows that skill's eye at its current lock; a right answer opens it over 450 ms (the `--morph` token) before the colour settles.
- Skills without cards link back to their own exercise: the no-code one if there is one, else the easiest problem that lists the skill. Passing that when it's due counts as the review. The [no-code exercises](drills.md) deal new numbers each time, so it can't be done from memory.
- The header nav shows the waiting count in gold (`data-review-count`).
- "Why an eye diagram?" is a small explorable: drag days forward and watch the eye close using the real `lock()` curve.

## API for lessons, labs and the problem bank

Everything that tests a learner calls one function:

```js
import { record } from '../scripts/progress.js';

record('the-d-flip-flop', { kind: 'practice', ok: true });
record('logic-gates', { kind: 'quiz', score: 0.85 }); // score >= 0.8 counts as a pass
```

`kind` is one of:

| kind | A pass earns |
|---|---|
| `check` | Simulated (in-lesson question) |
| `practice` | Synthesized |
| `lab` | Synthesized |
| `quiz` | Verified (no unit quizzes exist yet) |
| `test` | Verified (no unit tests exist yet) |
| `placement` | Synthesized (a unit cleared on the starting quiz, see [placement.md](placement.md)) |
| `review` | Nothing new by itself; refreshes the lock |

On top of that, any of these but `check` and `placement` lifts the skill a level when it passes at review time: Synthesized to Verified, then Verified to Taped out.

It returns `{ id, levelUp, from, to, relocked, status }`, redraws every glyph on the page (animating the one that changed), and fires a `chiplore:mastery` event on `window`.

Other exports from `src/scripts/progress.js`:

- `get(id)` → `{ level, lock, drifting, due, dueAt, last, step, lapses, reviews }`
- `all()` → every stored record
- `reviewQueue({ ahead, limit })` → what `/review/` lists
- `overview()` → `{ earned, drifting, due, waiting, nextAt }`
- `onChange(fn)` → runs on every change, including from other tabs; returns an unsubscribe function
- `raise(id, level)` → old v0.1 call, still works, maps onto `record()`

**Skill ids** are `skillId(name)` from `src/data/courses.js` (e.g. "The D flip-flop" → `the-d-flip-flop`). Use the same names as the course's `skills` list or the glyphs won't light up (`tests/courses.test.js` fails if a problem, lesson or capstone records a skill no course lists). Two courses that list the same name share one skill, so a name that means something else in another course needs its own wording: PCB says "Placing parts", chip design says "Placement".

To show a glyph anywhere: `<Eye skill="The D flip-flop" />`. `paint()` fills it in on load.

## Writing review cards

Cards live in `src/data/review.js`, keyed by skill id:

```js
'the-d-flip-flop': [
  { q: 'd changes halfway between two rising edges. When does q change?',
    options: ['Right away', 'At the next rising edge', 'At the next falling edge', 'Never'],
    answer: 1,
    why: 'A D flip-flop only looks at d on the rising edge...' },
],
```

- One idea per card. If you need a diagram to ask it, it's a practice, not a card.
- No trick wording. Wrong options should be mistakes people actually make.
- The `why` should teach something even to someone who got it right.
- Two to five cards per skill. The page avoids showing the same card twice in a row.

## Storage

- Key `chiplore:mastery:v2` in `localStorage`. One record per skill: `{ level, step, last, due, tested, lapses, reviews, log }`. `log` keeps the last 24 results.
- v0.1 data (`chiplore:progress:v1`, `{ level, at }`) is moved over on first load. The old key is left in place. If a skill is ever renamed, add it to `RENAMED` in `src/scripts/progress.js` so its record moves along.
- `chiplore:review:last` remembers the last card shown per skill.
- Nothing is ever sent anywhere. The review page has a "Clear it" link (two clicks) that removes every `chiplore:` key: skills, solved problems, saved code, the bookmark, the daily bug. It keeps how you set up the page (split position, chosen board, what is saved for offline), listed in `KEEP`.

## Where you stopped

The bookmark is separate from mastery, and mastery never reads it. `src/scripts/place.js` keeps `chiplore:place:v1`: which course pages were opened, and which were finished. The home page button ("Carry on") and each course's "Up next" row use it. The rules are in `src/lib/place.js`.

- A lesson is finished when every question on it is answered right, or when you leave it through "Next". One right answer still only earns Simulated.
- A practice, gym problem, lab or capstone stage is finished when it passes. Ones solved before the bookmark existed count.
- A page you opened but didn't finish is where you carry on. Otherwise it's the next unfinished page after the last one you opened.
- A solved practice or gym problem doesn't move the bookmark, because people pick those from the practice page in any order. The last lesson you opened decides. One you opened and didn't solve is still where you carry on.
- The gym's list and the board page are never the bookmark. They have no end to carry on to.
- A course page ticks every lesson, lab and practice you've finished, by the same rules.
- In a course you haven't opened, "Up next" starts where the starting quiz placed you, if that was in this course.

## Tests

`npm test` runs `tests/mastery.test.js` with Node's built-in runner (no dependencies). The rules are pure functions in `src/lib/mastery.js` that take `now` as an argument, so every case can be tested at a fixed date.
