# Course icons

The twelve icons beside courses and capstones are small 3D models, built from the same parts as the [home page dive](dive.md). They're drawn ahead of time, so pages load plain images and never start a 3D engine for them.

- `src/lib/figures3d/models.js`: the models. The [roadmaps climb](figures3d.md) uses them live. Each has a `play(seconds)` that runs one loop of the part doing its job: the AND gate's output goes to 1 only when both inputs are 1, the flip-flop waits for its clock, the wafer gives up a die.
- `npm run art`: draws them into `public/art/`, a still and a 24-frame strip each. `npm run art gate rf` draws only those two. Look at the result, then commit it.
- `src/lib/art.js`: the list of names, the frame size and the frame count.
- `src/components/CourseArt.astro`: shows one. Inside a link, the strip plays while you point at the link or focus it, and finishes its loop when you leave. On its own, it plays once when the page opens. With reduced motion only the still is shown.

`npm run art` also draws one still for each model in `src/lib/figures3d/props.js`, listed as `PROPS` in `src/lib/art.js`. The roadmaps page shows those when there's no GPU.

To add an icon, add a model to `MODELS`, its name to `ICONS`, and run `npm run art`. Keep shapes chunky, because icons are shown as small as 44 pixels. Green wires mean 1, as everywhere else. A model must end its loop where it began.
