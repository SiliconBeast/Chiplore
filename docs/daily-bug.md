# The daily bug (`/daily/`)

One small broken circuit a day, the same for everybody. You read the complaint, the waves and the code, find the one line that's wrong, and pick the line that should be there. Six tries for both.

There's no server. The day number is worked out from the date on the player's own clock, so a new one starts at their midnight, and everybody gets number 12 on the same date.

## The rules

| a try | square | what it means |
|---|---|---|
| a line, and nothing it decides is ever wrong | ⬛ | the line is fine |
| a line, and what it decides goes wrong later | 🟨 | it's passing on a mistake from somewhere before it |
| a line that decides the signal where the trouble starts | 🟧 | close, but another line about that signal is the broken one |
| the broken line | 🟩 | now pick one of three fixes |
| a fix that doesn't work | 🟥 | the waves switch to what that fix does |
| the fix that works | 🟩 | done |

So two tries is the best there is, and finding the line on the sixth is a loss. Nobody writes these answers down: the site runs the broken design and the working one side by side and compares every signal, the same way the debugging gym does ([debugging-gym.md](debugging-gym.md)).

The streak counts days in a row fixed on the day itself. Older days can be played from the reel or with `?day=5`, and count as played, but don't fill a gap. It isn't tied to skills or to Your chip.

## Files

| path | what |
|---|---|
| `src/content/daily/<design>.yaml` | a working design, a short run, and a few one-line bugs in it |
| `src/data/daily.js` | the calendar: which bug on which day |
| `src/lib/daily/build.js` | builds and runs every version at build time, and refuses an unfair puzzle |
| `src/lib/daily/lines.js` | which lines can be picked and which signals each one decides |
| `src/lib/daily/game.js` | days, tries, streaks, the shared text |
| `src/lib/daily/trace.js` | packs a run down to its changes |
| `src/lib/daily/reel.js`, `reel3d.js` | the reel of chips, flat and in 3D ([figures3d.md](figures3d.md)) |
| `src/pages/daily/` | the page, and one JSON file per calendar entry (about 7 KB each) |
| `src/scripts/daily.js`, `daily-store.js` | the game on the page, and what the browser remembers (`chiplore:daily:v1`) |
| `src/components/DailyRow.astro` | the row on the home and practice pages |

The page never loads Yosys. Every run it can show was recorded when the site was built, so it opens fast on a phone and works offline, future days included. Those files are readable by anyone who looks for them, like the answers in the problem bank.

## Adding bugs

1. Add a bug to a design, or a new design, in `src/content/daily/`:

   ```yaml
   - id: late-ring
     level: easy                          # easy | medium | hard
     report: "What the person who hit it would say. A symptom, never the cause."
     from: "left == 4'd1"                 # appears exactly once in the design
     to: "left == 4'd0"                   # what the broken version says
     others: ["left == 4'd2", "left != 4'd1"]   # two fixes that don't work
     why: "What happened, and how to spot it next time."
     drive: { ... }                       # only if this bug needs its own inputs
   ```

2. Put `<file>/<id>` at the **end** of `ORDER` in `src/data/daily.js`. Never reorder or insert: people have already played the earlier days. Add whole weeks, three easy, three medium and a hard one, and keep a design at least a week away from itself.
3. Run `node --test "tests/daily/*.test.js"`.

There are 42 now, which is six weeks from Monday 21 December 2026. After the last one the list starts over. If it has already started over when you add more, the days after that move, so add them before **1 February 2027**.

What makes a good one:

- Exactly one line is wrong, and changing any other line wouldn't be a fair fix. The `spec` settles it.
- The report is true of the waves on the page.
- The run is short, at most 28 clocks, and shows the bug, both wrong fixes failing, and something working first.
- The wrong fixes are things a person might really try.
- Bugs people really write. A typo is no fun to find.
- No comment in the code may give it away, or lie about it.

The build stops, and says why, if the bug doesn't show, if a wrong fix works, or if the signal that goes wrong first isn't one the broken line decides.

## The link picture

`public/og/daily-bug.png` is what shows when somebody posts a link. `scripts/daily-og.mjs` draws it from the page.
