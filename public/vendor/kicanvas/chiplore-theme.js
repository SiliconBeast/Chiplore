// Chiplore's colours for KiCanvas boards and schematics (Chiplore patch, MIT like the rest of the code).
// kicanvas.js imports this and registers it as the theme "chiplore"; <BoardView /> asks for it by name.
// Plain CSS colour strings here. The patch turns them into KiCanvas Color objects.
//
// The rules, from the brief: dark ground #0D131C, colour only where it means something, red only
// for errors. The layers a student reads on Chiplore Blinky match <BoardStack /> on the same page,
// so the exploded stack and the flat board say the same thing:
//   top copper = gold, solder mask = PCB green, silkscreen = near-white, board edge = bright green.
// Bottom copper is blue, not BoardStack's darker copper: here both copper layers sit on top of each
// other in one flat picture, and two shades of gold can't be told apart at a glance.
// Inner layers (not on Blinky, but other boards may have them) cycle through the rest of the palette.
// Everything a beginner doesn't need (fab, courtyard, user layers, grid) stays in quiet greys.

const inner = ['#62D6A2', '#C3A6FF', '#F2B35A', '#8FD3E8', '#E7EAF0', '#9DB8FF'];
const copper = { f: '#E7A93A', b: '#2F4C80' };
for (let i = 1; i <= 30; i++) copper[`in${i}`] = inner[(i - 1) % inner.length];

export default {
  name: 'chiplore',
  friendly_name: 'Chiplore',
  board: {
    background: '#0D131C',
    copper,
    // Pads and vias: through-hole pads in the top copper's gold, holes cut out to the ground colour.
    pad_through_hole: '#E7A93A',
    pad_plated_hole: '#F2B35A',
    via_through: '#C9D0DC',
    via_blind_buried: '#C3A6FF',
    via_micro: '#9DB8FF',
    via_hole: '#0D131C',
    non_plated_hole: '#A9B2C1',
    // Mask: see-through so the copper under it still reads. Paste: faint, it is only stencil openings.
    f_mask: '#1E7A5266',
    b_mask: '#2A5FA055',
    f_paste: '#C9D0DC55',
    b_paste: '#A9B2C144',
    f_silks: '#E7EAF0',
    b_silks: '#A9B2C1',
    edge_cuts: '#3FBF86',
    margin: '#3A4A5E',
    // Drawings for the people who build the board, not the board itself.
    f_fab: '#8A94A6',
    b_fab: '#5B6B80',
    f_crtyd: '#5B6B80',
    b_crtyd: '#46546A',
    f_adhes: '#5B6B80',
    b_adhes: '#46546A',
    dwgs_user: '#A9B2C1',
    cmts_user: '#9DB8FF',
    eco1_user: '#62D6A2',
    eco2_user: '#C3A6FF',
    user_1: '#A9B2C1', user_2: '#9DB8FF', user_3: '#8FD3E8', user_4: '#F2B35A', user_5: '#A9B2C1',
    user_6: '#9DB8FF', user_7: '#8FD3E8', user_8: '#F2B35A', user_9: '#C3A6FF',
    footprint_text_invisible: '#3A4A5E',
    ratsnest: '#E7EAF099',
    anchor: '#C3A6FF',
    aux_items: '#A9B2C1',
    no_connect: '#F2B35A',
    cursor: '#E7EAF0',
    grid: '#273242',
    grid_axes: '#3A4A5E',
    worksheet: '#3A4A5E',
    // Red only for errors.
    drc_error: '#F0697FCC',
    drc_warning: '#F2B35ACC',
    drc_exclusion: '#E7EAF0CC',
  },
  schematic: {
    background: '#0D131C',
    sheet_background: '#0D131C',
    wire: '#3FBF86',
    bus: '#62D6A2',
    bus_junction: '#62D6A2',
    junction: '#3FBF86',
    component_outline: '#C9D0DC',
    component_body: '#141C27',
    pin: '#A9B2C1',
    pin_name: '#C9D0DC',
    pin_number: '#8A94A6',
    reference: '#9DB8FF',
    value: '#A9B2C1',
    fields: '#8A94A6',
    label_local: '#E7EAF0',
    label_global: '#C3A6FF',
    label_hier: '#62D6A2',
    netclass_flag: '#A9B2C1',
    no_connect: '#F2B35A',
    note: '#A9B2C1',
    hidden: '#3A4A5E',
    brightened: '#E7EAF0',
    shadow: '#62D6A2',
    anchor: '#C3A6FF',
    aux_items: '#A9B2C1',
    rule_area: '#C3A6FF',
    sheet: '#9DB8FF',
    sheet_fields: '#A9B2C1',
    sheet_filename: '#8A94A6',
    sheet_label: '#62D6A2',
    sheet_name: '#9DB8FF',
    cursor: '#E7EAF0',
    grid: '#273242',
    grid_axes: '#3A4A5E',
    worksheet: '#3A4A5E',
    erc_error: '#F0697FCC',
    erc_warning: '#F2B35ACC',
  },
};
