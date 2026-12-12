# The starting quiz (`/start/`)

A student picks what they want to do, says roughly how much they've done, and answers a few questions. The quiz skips what they already know and sends them to the first lesson that's new to them. It takes two or three minutes.

Files:

| What | Where |
|---|---|
| Goals, routes and questions | `src/data/placement.js` |
| The rules (pure functions) | `src/lib/placement.js` |
| The page | `src/pages/start.astro` |
| Unit tests (rules and content) | `tests/placement.test.js` |
| Browser tests | `e2e/placement.spec.js` |

## How it decides

Each **goal** has a **route**: units from `src/data/courses.js` in the order we'd teach them. Each unit on a route has **two questions**.

1. The quiz starts at one unit of the route. "A class or a few tutorials" starts at the first unit; "I do this already" starts halfway along. "Nothing yet" skips the quiz and goes straight to the first lesson.
2. Both questions right **clears** the unit, and the quiz moves up to the next one. A miss, or "I'm not sure", ends that unit after one question.
3. The first unit that isn't cleared is where the student starts.
4. If the quiz started halfway and the student misses that first unit, it steps **down** one unit at a time until they clear one, and starts them just above it. Starting high should never leave anyone stuck above their head.
5. Units below a cleared unit that were never asked count as **assumed**: the student said they've done this work, and they've just shown they know something that builds on it.

Why these rules:

- **Two right to clear, one miss to stop.** With four options a guess lands a quarter of the time, so one right answer says little. Two right in a row is a 1 in 16 guess. Missing one question is enough doubt to start there: re-reading a lesson you half know costs ten minutes, skipping one you needed costs much more.
- **"I'm not sure" is a button, not an option.** It counts as a miss, and the page says so. Students who would otherwise guess get an honest way out.
- **Feedback after every question.** Each answer shows the `why` straight away, so even a student who gets placed at the very start has learned something.
- **At most two questions per unit.** The longest route (chip and FPGA design, 9 units) is 18 questions if someone clears everything from the bottom; most runs are 3 to 9.

## Mastery

Clearing a unit records each of its two questions' skills with `record(skill, { kind: 'placement', ok: true })`. `placement` earns **Synthesized**, the same as passing a practice, so:

- the skill lights up dark green on course pages and roadmaps, and
- it enters the review schedule, so `/review/` checks it in two days. A placement quiz is a quick read, and the review is what confirms it.

Skills already at Synthesized or above are left alone, so retaking the quiz can't be used to refresh a drifting skill. Misses on the quiz record nothing.

Only skills that were actually asked are recorded. Assumed units are shown on the map but earn nothing.

## What's stored

`chiplore:placement:v1` in `localStorage`: `{ goal, unit, lesson, href, at }`. The home page reads it and swaps its "take the quiz" line for a link to that lesson; `/start/` shows it at the top on a return visit. Nothing is sent anywhere.

## The route map

Beside the questions, the route is drawn the way the roadmaps page draws one: vias joined by a trace. Clearing a unit fills the trace down to the next via, so the student watches themselves move along the path they'll take. On the result, the map lights up from the top one via at a time and the starting unit turns gold ("up next" in the brief). Under reduced motion it just appears. On phones the map hides during the quiz and shows on the result.

## Adding a goal or a question

- A route unit must exist in `courses.js` **and have at least one written lesson**, or the quiz would send someone nowhere. The tests check this.
- Every unit on any route needs exactly two questions, keyed `'course-slug/Unit title'`.
- Each question's `skill` must be one of that unit's `skills`. The tests check this too.
- Write `answer` as the index of the right option; the page shuffles options with a fixed seed per question id, so the right answer isn't always A and doesn't move between visits.
- Three or four options. Wrong options should be mistakes people really make (the 213 MHz answer that forgets setup time), not jokes.
- Put code in `code` (shown as a block under the question). Set `mono: true` when the options themselves are code.
- The `why` should teach something to someone who got it right. Same voice as lessons: short, plain, no em-dashes.
- When a new unit gets its first lesson, add it to the routes it belongs on, with two questions.

All questions are original. Don't adapt questions from other sites or interview lists.
