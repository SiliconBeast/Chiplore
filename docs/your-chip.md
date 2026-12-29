# Your chip (`/chip/`)

A die that starts as bare silicon and fills up with what you've passed. Every graded design on the site is one block: each capstone stage, each practice problem, each debugging gym exercise, each proof problem. Your name goes on it, and you can share it as a poster or a link.

| what you do | what happens on the chip |
|---|---|
| pass a problem or a stage | its block is lowered onto the floorplan the next time you open the page |
| place your first block | power: the front row of pins gets its bond wires |
| finish a region (a capstone, a problem track, the gym) | it's wired over the top to its pads, and bond wires go to the package |

## Where things go

`src/lib/chip/regions.js` turns the content into regions of blocks, and `src/lib/chip/plan.js` places them. Which regions are neighbours is written by hand in `TREE`; everything else is worked out, so a new problem or stage gets its block without anyone drawing it.

- **Adding a capstone or a problem track:** put its id in `TREE`. The build stops with a message until you do.
- **Adding a problem, stage, gym exercise or proof problem:** run `npm run chip:gates`. It synthesizes our version with Yosys and adds its gate count to `src/data/chip-gates.json`. Until then the block gets a middling size and nothing breaks.

A block's area is a fixed part plus the square root of its gate count, with a larger fixed part for capstone stages. It is *not* to scale: the CPU's 32 registers alone would take a fifth of the die. A stage that builds on earlier ones counts only what's new in it, so nothing is counted twice. The counts are for our solutions, not the learner's, which is why the page says "about". Blocks have one of three patterns: memory, arithmetic, or rows of gates (`looks()`, by module name).

The package is a ceramic one with the lid off, which is how first silicon often comes back from the factory. Real pads carry far more power and ground than this, and real top-level wiring isn't three straight lines.

## Files

- `src/pages/chip.astro`, `src/scripts/chip.js`: the page and what it does.
- `src/lib/chip/plan.js`, `regions.js`, `tally.js`, `share.js`: plain functions, tested in `tests/chip/`.
- `src/lib/chip/paint.js`: the chip from above on a 2D canvas. Its patterns are also the 3D textures.
- `src/lib/chip/chip3d.js`: the 3D model, on the same stage as the lesson figures ([figures3d.md](figures3d.md)).
- `src/lib/chip/poster.js`: the 1080 × 1350 picture.
- `src/scripts/chip-store.js`: what this browser knows. What's placed is read from the problem bank's and the capstones' own records; only the name and which blocks you've already seen land are stored (`chiplore:chip:v1`).
- `src/components/ChipNote.astro`: the "See it land on your chip" link by a passed check. The stores fire `chiplore:passed` on `window`.

## Sharing

The link holds the name and three characters per block, all after the `#`. Browsers don't send that part to any server, so the site still knows nothing about anyone. The characters come from a hash of the block's id, so old links keep working when content is added or moved. Renaming a file changes its id, and that block drops out of old links.

A link is a claim, not a certificate: anyone could write one by hand. Names from links are cut to 24 characters and only ever set as text.

## Without 3D

No GPU, data saver, or a failed load: you get the flat drawing, and the poster is made from it. `?3d=on` and `?3d=off` force either. With reduced motion, blocks are simply there and the wires hold still.
