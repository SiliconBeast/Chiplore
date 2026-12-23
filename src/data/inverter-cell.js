// One inverter standard cell as rectangles, seen from above: 360 across, 420 down. Simplified and not to scale.
// Layer names follow the SkyWater 130 nm process. The flat drawing (InverterDrawing.astro) and the 3D one
// (lib/figures3d/cell.js) are both made from this, so they can't disagree.
export const W = 360, H = 420;
/** [x, y, width, height] per layer. */
export const RECTS = {
  nwell: [[0, 0, 360, 205]],
  diff: [[70, 62, 220, 88], [70, 262, 220, 70]],
  poly: [[165, 40, 30, 316], [40, 186, 155, 44]],
  contact: [[101, 94, 18, 18], [241, 94, 18, 18], [101, 288, 18, 18], [241, 288, 18, 18], [47, 199, 18, 18]],
  via: [[101, 7, 18, 18], [101, 395, 18, 18]],
  li: [[92, 0, 36, 126], [92, 272, 36, 148], [232, 84, 36, 236], [28, 190, 56, 36]],
  met1: [[0, 0, 360, 32], [0, 388, 360, 32]],
};
/** Where poly crosses diffusion. */
export const CHANNELS = { p: [165, 62, 30, 88], n: [165, 262, 30, 70] };
/** Bottom to top. The plugs under metal 1 (via) come and go with metal 1. */
export const LAYERS = [
  { id: 'nwell', name: 'N-well', what: 'A region doped to hold the PMOS transistor. The top half of every cell.' },
  { id: 'diff', name: 'Diffusion', what: 'Doped silicon where transistors live. Source and drain sit either side of the gate.' },
  { id: 'poly', name: 'Polysilicon', what: 'The gate. Where it crosses diffusion, it makes a transistor.' },
  { id: 'contact', name: 'Contacts', what: 'Tiny plugs joining silicon and poly to the wiring above.' },
  { id: 'li', name: 'Local interconnect', what: 'The first wiring layer (li1). Short hops inside the cell.' },
  { id: 'met1', name: 'Metal 1', what: 'Power rails. Every cell in a row shares them, end to end.' },
];
