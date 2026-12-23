// What stands on each step of a roadmap (src/data/courses.js), and what you've made at the top.
// Models: src/lib/figures3d/models.js and props.js. One per stage, in order.
export const climb = {
  rtl: { steps: ['gate', 'flipflop', 'code', 'timing', 'arch'], top: 'chip', made: 'Your own chip' },
  dv: { steps: ['gate', 'verify', 'dice', 'score', 'proof'], top: 'chip', made: 'A chip you can trust' },
  pd: { steps: ['gate', 'cells', 'floorplan', 'timing'], top: 'wafer', made: 'A layout ready to make' },
  fpga: { steps: ['flipflop', 'code', 'fpga', 'arch'], top: 'screen', made: 'Video from your own logic' },
  hw: { steps: ['passives', 'schematic', 'traces', 'rf'], top: 'board', made: 'A board you designed' },
  fw: { steps: ['bits', 'mcu', 'bus', 'tasks'], top: 'node', made: 'A working sensor' },
};
