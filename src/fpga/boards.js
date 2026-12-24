// The boards Chiplore can build for. Each entry is everything the build and the
// pin-mapping table need: the FPGA, its toolchain flags, the board clock, and
// every LED, button and serial pin a student can wire a port to.
//
// Pin numbers come from each board's own published schematic and constraint
// files (links in docs/fpga-boards.md). They are facts about the hardware, so
// the files Chiplore writes are its own, not copies.
//
// `activeLow` means the physical pin is 0 when the LED is lit or the button is
// pressed. The wrapper hides that: in a student's design, 1 always means lit or
// pressed. Telling the student which pins are inverted is part of the lesson.

export const BOARDS = {
  icebreaker: {
    id: 'icebreaker',
    name: 'iCEBreaker',
    maker: '1BitSquared',
    fpga: 'Lattice iCE40UP5K',
    family: 'ice40',
    // nextpnr-ice40 device flags
    pnr: ['--up5k', '--package', 'sg48'],
    capacity: { lut: 5280, ff: 5280, lutName: 'ICESTORM_LC' },
    clock: { pin: 'CLK', loc: '35', hz: 12_000_000 },
    bitstream: { file: 'chiplore.bin', mime: 'application/octet-stream' },
    // openFPGALoader board name and the USB id of the on-board FT2232H.
    // It has no board called icebreaker: its own docs list the iCEBreaker under ice40_generic.
    // iCE40 boards load from their SPI flash, so a flash write is the only option and it stays after power-off.
    loader: { board: 'ice40_generic', usb: [{ vendorId: 0x0403, productId: 0x6010 }], args: ['-f'], keepArgs: null },
    resources: [
      { id: 'led1', label: 'Snap-off LED 1', kind: 'led', pin: 'LED1', loc: '26' },
      { id: 'led2', label: 'Snap-off LED 2', kind: 'led', pin: 'LED2', loc: '27' },
      { id: 'led3', label: 'Snap-off LED 3', kind: 'led', pin: 'LED3', loc: '25' },
      { id: 'led4', label: 'Snap-off LED 4', kind: 'led', pin: 'LED4', loc: '23' },
      { id: 'led5', label: 'Snap-off LED 5 (centre)', kind: 'led', pin: 'LED5', loc: '21' },
      { id: 'led_g', label: 'Green LED', kind: 'led', pin: 'LEDG_N', loc: '37', activeLow: true },
      { id: 'led_r', label: 'Red LED', kind: 'led', pin: 'LEDR_N', loc: '11', activeLow: true },
      { id: 'btn_user', label: 'User button', kind: 'button', pin: 'BTN_N', loc: '10', activeLow: true },
      { id: 'btn1', label: 'Snap-off button 1', kind: 'button', pin: 'BTN1', loc: '20' },
      { id: 'btn2', label: 'Snap-off button 2', kind: 'button', pin: 'BTN2', loc: '19' },
      { id: 'btn3', label: 'Snap-off button 3', kind: 'button', pin: 'BTN3', loc: '18' },
      { id: 'uart_tx', label: 'Serial out (to the computer)', kind: 'uart_tx', pin: 'TX', loc: '9' },
      { id: 'uart_rx', label: 'Serial in (from the computer)', kind: 'uart_rx', pin: 'RX', loc: '6' },
      ...[4, 2, 47, 45].map((loc, i) => ({ id: `hdr${i + 1}`, label: `PMOD 1A pin ${i + 1}`, kind: 'header', pin: `P1A${i + 1}`, loc: String(loc) })),
    ],
    note: 'The five LEDs and three buttons are on the snap-off strip. If you broke it off, plug it back into PMOD 2.',
  },

  tangnano9k: {
    id: 'tangnano9k',
    name: 'Tang Nano 9K',
    maker: 'Sipeed',
    fpga: 'Gowin GW1NR-9C',
    family: 'gowin',
    // nextpnr-himbaechel-gowin device flags
    pnr: ['--device', 'GW1NR-LV9QN88PC6/I5', '--vopt', 'family=GW1N-9C'],
    pack: ['-d', 'GW1N-9C'],
    capacity: { lut: 8640, ff: 6480, lutName: 'LUT4' },
    clock: { pin: 'clk', loc: '52', hz: 27_000_000 },
    bitstream: { file: 'chiplore.fs', mime: 'text/plain' },
    // The on-board BL702 pretends to be an FT2232, so it has the same USB id.
    // Default is a fast load into the FPGA's SRAM (gone at power-off); keepArgs writes the on-chip flash instead.
    loader: { board: 'tangnano9k', usb: [{ vendorId: 0x0403, productId: 0x6010 }], args: [], keepArgs: ['-f'] },
    resources: [
      ...[10, 11, 13, 14, 15, 16].map((loc, i) => ({ id: `led${i}`, label: `LED ${i}`, kind: 'led', pin: `led${i}`, loc: String(loc), activeLow: true })),
      { id: 's1', label: 'Button S1', kind: 'button', pin: 'btn_s1', loc: '3', activeLow: true },
      { id: 's2', label: 'Button S2', kind: 'button', pin: 'btn_s2', loc: '4', activeLow: true },
      { id: 'uart_tx', label: 'Serial out (to the computer)', kind: 'uart_tx', pin: 'uart_tx', loc: '17' },
      { id: 'uart_rx', label: 'Serial in (from the computer)', kind: 'uart_rx', pin: 'uart_rx', loc: '18' },
      // 3.3 V pins on the header, numbered as printed on the board. (The LED and button pins are 1.8 V.)
      ...[25, 26, 27, 28].map((loc, i) => ({ id: `hdr${i + 1}`, label: `Header pin ${loc}`, kind: 'header', pin: `hdr${loc}`, loc: String(loc) })),
    ],
    note: 'The six LEDs are in a row next to the HDMI socket. S1 and S2 are the two buttons by the USB-C port.',
  },
};

export const BOARD_LIST = Object.values(BOARDS);

/** Signals the wrapper can make for an input that isn't a board pin. */
export const VIRTUAL_INPUTS = [
  { id: 'por', label: 'Power-on reset (high for the first 8 ticks)', kind: 'por' },
  { id: 'zero', label: 'Tied to 0', kind: 'const', value: 0 },
  { id: 'one', label: 'Tied to 1', kind: 'const', value: 1 },
];

/** A clock that gives 57600 baud at 8 ticks a bit: 0.2% fast from 12 MHz, 1% fast from 27 MHz, and serial allows about 5%. */
export const SERIAL_HZ = 460_800;

/** Clock choices. `hz` of null means "the board's own clock". */
export function clockModes(board) {
  const mhz = board.clock.hz / 1e6;
  return [
    { id: 'board', label: `Full speed (${mhz} MHz)`, hz: null },
    { id: 'serial', label: '460,800 ticks a second (serial at 57600 baud)', hz: SERIAL_HZ },
    { id: 'hz10', label: '10 ticks a second', hz: 10 },
    { id: 'hz2', label: '2 ticks a second', hz: 2 },
    { id: 'button', label: 'One tick per button press', hz: 0 },
  ];
}
