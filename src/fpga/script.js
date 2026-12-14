// The "do it on your own computer" version of the build: one shell script that
// writes the same files the browser used and runs the same open-source tools.
// For browsers without WebUSB, for curious students, and for anyone who wants
// to keep going outside Chiplore. The tools come from OSS CAD Suite; we link to
// it rather than bundling anything.
export const OSS_CAD_SUITE = 'https://github.com/YosysHQ/oss-cad-suite-build/releases/latest';

export function buildScript({ files, board, wrapperTop = 'chiplore_board', constraints }) {
  const names = Object.keys(files);
  let tag = 'CHIPLORE_EOF';
  while (names.some((n) => files[n].includes(tag))) tag += '_';
  const v = names.filter((n) => /\.s?v$/.test(n));
  const mhz = board.clock.hz / 1e6;
  const L = [
    '#!/bin/sh',
    `# Builds your design for the ${board.name} (${board.fpga}) and loads it.`,
    '# Written by Chiplore. Same files and the same tools as the in-browser build.',
    '#',
    '# You need OSS CAD Suite (Yosys, nextpnr, the pack tool and openFPGALoader):',
    `#   ${OSS_CAD_SUITE}`,
    '# Unpack it, run its "environment" script, then run: sh this-file.sh',
    'set -e',
    'mkdir -p chiplore-build',
    'cd chiplore-build',
    '',
  ];
  for (const n of names) {
    L.push(`cat > ${n} <<'${tag}'`, files[n].replace(/\n?$/, ''), tag, '');
  }
  const read = `read_verilog -sv ${v.join(' ')}`;
  if (board.family === 'ice40') {
    L.push(
      '# 1. Synthesize: Verilog to iCE40 lookup tables, carry cells and flip-flops',
      `yosys -q -p "${read}; synth_ice40 -top ${wrapperTop} -json chiplore.json"`,
      '# 2. Place and route',
      `nextpnr-ice40 ${board.pnr.join(' ')} --json chiplore.json --pcf ${constraints} --asc chiplore.asc --freq ${mhz}`,
      '# 3. Pack the bitstream',
      `icepack chiplore.asc ${board.bitstream.file}`,
      '# 4. Load it (writes the board\'s flash, so it stays after power-off)',
      `openFPGALoader -b ${board.loader.board} ${board.loader.args.join(' ')} ${board.bitstream.file}`.replace(/ +/g, ' '),
    );
  } else {
    L.push(
      '# 1. Synthesize: Verilog to Gowin lookup tables, ALUs and flip-flops',
      `yosys -q -p "${read}; synth_gowin -top ${wrapperTop} -json chiplore.json"`,
      '# 2. Place and route',
      `nextpnr-himbaechel ${board.pnr.join(' ')} --json chiplore.json --write chiplore.pnr.json --vopt cst=${constraints} --freq ${mhz}`,
      '# 3. Pack the bitstream',
      `gowin_pack ${board.pack.join(' ')} -o ${board.bitstream.file} chiplore.pnr.json`,
      '# 4. Load it into the FPGA (gone at power-off; add -f to write the flash instead)',
      `openFPGALoader -b ${board.loader.board} ${board.bitstream.file}`,
    );
  }
  L.push('');
  return L.join('\n');
}
