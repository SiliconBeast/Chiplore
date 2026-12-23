// "How the parts fit": what's inside each finished capstone, which signals join the
// parts, and one thing to follow through it. tests/capstones/fit.test.js checks every
// part, port and connection here against the reference Verilog. Format: docs/capstones.md.
//
// parts:   { id, stage }         one of this capstone's stages. `inst` is its instance name
//                                in the Verilog when that isn't the same as the id.
//          { id, from, insts }   parts borrowed from another capstone, drawn as one block,
//                                with any nets of its own you write next to them
//          { id, glue, nets }    logic written in the enclosing stage itself
//          { id, group }         a region with a name; not a module
//          insts: [...]          several instances of a stage drawn as one, with times
//          of: [...]             what's inside; times: 8 means eight copies
// outside: things the finished chip talks to
// first:   which of those to draw in front of the chip, if the layout guesses wrong
// aside:   a stage that isn't a part of the finished design, and why
// wires:   id: [name, ...routes]. A route is 'a.port+port > b.port, c.port > d'.
// steps:   run is a list of moments; each moment sends values down wires.
//          on lights parts that work without anything moving.

const PIPE = ['fd', 'dx', 'xm', 'mw', 'ctl', 'dig', 'regs', 'care', 'fa', 'fb', 'sums', 'go'];

export const FIT = {
  video: {
    follow: 'Follow one pixel',
    chip: [{ id: 'top', stage: 4, of: [
      { id: 'timing', stage: 1, note: 'where is the beam?' },
      { id: 'bars', stage: 2, note: 'the background' },
      { id: 'bounce', glue: 'bounce', note: 'moves once a frame', nets: ['sx', 'sy'] },
      { id: 'chip', stage: 3, note: 'the chip on top' },
      { id: 'regs', glue: 'output registers', note: 'all pins on one edge', nets: ['hsync', 'vsync', 'de', 'rgb'] },
    ] }],
    outside: { monitor: 'monitor' },
    wires: {
      xy: ['x, y', 'timing.x+y > bars.x+y, chip.x+y, bounce'],
      bg: ['background', 'bars.rgb > chip.bg'],
      pos: ['position', 'bounce > chip.sx+sy'],
      pixel: ['pixel', 'chip.rgb > regs'],
      sync: ['syncs', 'timing.hsync+vsync+de > regs'],
      out: ['video', 'regs > top.hsync+vsync+de+rgb > monitor'],
    },
    steps: [
      { run: [{ xy: '24, 12' }], say: 'The beam is at column 24, row 12. `video_timing` tells everybody at once.' },
      { run: [{ bg: 'blue' }], say: '`pattern_gen` only knows about bars. Column 24 is in the blue one, so it says blue.' },
      { run: [{ pos: '22, 12' }], say: 'The bounce logic says where the sprite is: its corner sits at 22, 12 in the first frame.' },
      { on: ['chip'], run: [{ pixel: 'gold' }], say: 'So this pixel is column 2, row 0 of the sprite, and that\'s one of its gold pins. `sprite` drops the blue and says gold. If it had been see-through, the blue would have gone on.' },
      { run: [{ sync: 'de = 1' }, { out: 'gold' }], say: 'The colour and the syncs leave through flip-flops on the same edge, one clock late together. The monitor paints one gold dot. Next clock, column 25.' },
    ],
  },

  'serial-console': {
    follow: 'Follow the letters R0',
    chip: [{ id: 'top', stage: 4, of: [
      { id: 'receiver', stage: 2, note: 'bits to bytes' },
      { id: 'parser', stage: 3, note: 'bytes to commands' },
      { id: 'four', glue: 'four registers', note: 'r0 to r3', nets: ['r0', 'r1', 'r2', 'r3', 'picked'] },
      { id: 'replies', glue: 'reply queue', note: 'up to 16 letters waiting', nets: ['reply', 'q', 'pop'] },
      { id: 'sender', stage: 1, note: 'bytes to bits' },
    ] }],
    outside: { keyboard: 'keyboard', screen: 'screen', lamps: 'eight LEDs' },
    wires: {
      rx: ['rx', 'keyboard > top.rx > receiver.rx'],
      byte: ['byte', 'receiver.valid+data+frame_err > parser.in_valid+in_byte'],
      write: ['write', 'parser.wr_en+wr_addr+wr_data > four'],
      read: ['read', 'parser.rd_en+rd_addr > four'],
      bad: ['bad', 'parser.bad > replies'],
      value: ['value', 'four > replies'],
      next: ['letter', 'replies > sender.start+data'],
      busy: ['busy', 'sender.busy > replies'],
      tx: ['tx', 'sender.tx > top.tx > screen'],
      leds: ['r0', 'four > top.leds > lamps'],
    },
    steps: [
      { run: [{ rx: 'R' }], say: 'Say register 0 holds 3C and you type R. It arrives as ten bits on one wire, eight clocks each.' },
      { run: [{ byte: "'R'" }], say: '`uart_rx` has the whole byte and pulses `valid`. `cmd_parser` now knows it\'s a read, but not of what, so nothing else happens.' },
      { run: [{ rx: '0' }, { byte: "'0'" }, { read: '0' }], say: 'You type 0. Now the parser has a whole command, and asks for register 0.' },
      { run: [{ value: '3C' }], say: 'One byte turns into three letters: 3, C and a new line. They go in the queue in three clocks. Sending them takes 240.' },
      { run: [{ next: "'3'" }, { tx: '3', busy: '1' }], say: '`uart_tx` takes the first letter and says it\'s busy. The queue waits for `busy` to drop before it hands over the next one. That\'s the whole reason there is a queue.' },
      { run: [{ next: "'C'" }, { tx: 'C', busy: '1' }], say: 'Then C, then the new line. If you\'d typed something that made no sense, `bad` would have queued a question mark instead.' },
    ],
  },

  'audio-filter': {
    follow: 'Put one sample through all three',
    chip: [
      { id: 'avg', stage: 2, note: 'the last four, averaged' },
      { id: 'fir', stage: 3, of: [
        { id: 'sum8', glue: 'eight multipliers', note: 'all in one clock', nets: ['acc', 'd1', 'd7'] },
        { id: 'round8', inst: 'out', stage: 1, note: 'back to 8 bits' },
      ] },
      { id: 'one', stage: 4, of: [
        { id: 'mac', glue: 'one multiplier', note: 'eight clocks in a row', nets: ['total', 'taps', 'product'] },
        { id: 'round1', inst: 'out', stage: 1, note: 'the same block again' },
      ] },
    ],
    outside: { noisy: 'noisy sound', ear: 'your ears' },
    wires: {
      x: ['x', 'noisy > avg.x+in_valid, fir.x+in_valid, one.x+in_valid', 'fir.x+in_valid > sum8', 'one.x+in_valid > mac'],
      s8: ['sum', 'sum8 > round8.acc'],
      s1: ['sum', 'mac > round1.acc'],
      ya: ['y', 'avg.y+out_valid > ear'],
      y8: ['y', 'round8.y > fir.y+out_valid > ear'],
      y1: ['y', 'round1.y > one.y+out_valid > ear'],
    },
    steps: [
      { run: [{ x: 'sample' }], say: 'These are three filters, not one chain. The same sample goes to each, and at the end you listen to them side by side.' },
      { on: ['avg'], run: [{ ya: 'average' }], say: '`moving_avg` is the warm-up. It adds the last four samples and divides by four. Nothing else uses it.' },
      { run: [{ s8: '16 bits' }, { y8: '8 bits' }], say: '`fir8` gives eight samples their own weights, all in the same clock. The sum is 16 bits wide, and your `round_sat` from stage 1 brings it back to 8.' },
      { run: [{ s1: '16 bits' }, { y1: '8 bits' }], say: '`fir_serial` has one multiplier and uses it eight times. The sum it ends up with is the same, and so is the block that rounds it.' },
      { on: ['round8', 'round1'], say: 'So stage 1 is in there twice, once per filter. A module you wrote once can be on the chip as often as you like.' },
    ],
  },

  'logic-analyzer': {
    follow: 'Skip one match, catch the next',
    chip: [{ id: 'top', stage: 3, of: [
      { id: 'counter', stage: 1, note: 'this one only counts' },
      { id: 'skipper', glue: 'skip counter', note: 'how many to let go', nets: ['left', 'skipping', 'again'] },
      { id: 'cap', stage: 2, of: [
        { id: 't', stage: 1, note: 'this one says stop' },
        { id: 'ring', glue: '16 samples', note: 'round and round', nets: ['mem', 'wp', 'done', 'counting'] },
      ] },
    ] }],
    outside: { probes: 'four probes', you: 'you' },
    wires: {
      probe: ['probe', 'probes > top.probe > counter.probe, cap.probe > t.probe, ring'],
      start: ['arm, skip', 'you > top.arm+skip > skipper'],
      hit: ['match', 'counter.trig > skipper'],
      again: ['arm again', 'skipper > counter.arm'],
      off: ['arm', 'skipper > cap.arm > t.arm'],
      trig: ['trig', 't.trig > ring'],
      out: ['samples', 'ring > cap.rdata+done > top.rdata+done > you'],
    },
    steps: [
      { run: [{ start: 'skip 1' }, { again: '1', off: '1' }], say: 'You ask it to let one match go by. Both triggers get armed. They\'re the same module from stage 1, used twice.' },
      { run: [{ probe: 'match' }, { hit: '1', trig: '1' }], say: 'The probes match the pattern. Both triggers notice on the same clock, and the capture starts its countdown to stop.' },
      { run: [{ off: '1' }], say: 'But this is the one to skip. So the skip counter arms the capture again, which calls the countdown off. The buffer never stopped recording, so nothing is lost.' },
      { run: [{ probe: 'match' }, { trig: '1' }], say: 'The second match. The counting trigger has done its job and isn\'t armed any more, so nobody calls it off this time.' },
      { on: ['ring'], run: [{ out: '16 samples' }], say: 'Seven more samples and it stops. You read out all 16: the 8 before the match, the match, and the 7 after.' },
    ],
  },

  'tiny-synth': {
    follow: 'Follow the first note',
    chip: [{ id: 'top', stage: 3, of: [
      { id: 'timer', glue: 'note timer', note: 'how long, key up or down', nets: ['count', 'hold', 'gate'] },
      { id: 'tune', glue: 'the tune', note: '16 notes in a ROM', nets: ['step', 'pos'] },
      { id: 'voice', stage: 2, of: [
        { id: 'osc', stage: 1, note: 'a saw at any pitch' },
        { id: 'env', glue: 'envelope', note: 'swell and fade', nets: ['level', 'up'] },
        { id: 'times', glue: 'multiplier', note: 'saw × level', nets: ['prod'] },
      ] },
    ] }],
    outside: { speaker: 'speaker' },
    wires: {
      next: ['next note', 'timer > tune'],
      step: ['step', 'tune > voice.step > osc.step'],
      gate: ['gate', 'timer > voice.gate > env'],
      saw: ['saw', 'osc.saw > times'],
      level: ['level', 'env > times'],
      out: ['out', 'times > voice.out > top.out > speaker'],
    },
    steps: [
      { on: ['tune'], run: [{ step: '169' }], say: 'Note 0 of the tune is 169. That isn\'t a pitch yet, only a step size.' },
      { run: [{ saw: '330 Hz' }], say: '`synth_osc` adds 169 to a 12-bit number on every sample. At 8,000 samples a second it wraps about 330 times a second, and that\'s an E.' },
      { run: [{ gate: '1' }, { level: 'up' }], say: 'Meanwhile the timer holds the key down. The envelope climbs by 4 on every sample until it\'s at full.' },
      { run: [{ saw: 'saw', level: '255' }, { out: 'E' }], say: 'The saw times the level is the sound. The oscillator never stops. When the level is 0 you just can\'t hear it.' },
      { run: [{ gate: '0' }, { level: 'down' }], say: 'After three quarters of the note the key comes up and the level drops by 1 a sample.' },
      { run: [{ next: '1' }, { step: '169' }], say: 'The timer runs out and moves the tune on. Note 1 is the same E. Without that gap at the end you\'d hear one long note.' },
    ],
  },

  'async-fifo': {
    follow: 'Follow one byte across',
    chip: [{ id: 'top', stage: 4, of: [
      { id: 'w', group: 'on the writer\'s clock', of: [
        { id: 'wptr', stage: 1, note: 'where to write' },
        { id: 'to_writer', stage: 3, note: 'two flops' },
        { id: 'wflags', stage: 2, note: 'is it full?' },
      ] },
      { id: 'mem', glue: 'the memory', note: '16 bytes', nets: ['mem', 'rdata'] },
      { id: 'r', group: 'on the reader\'s clock', of: [
        { id: 'to_reader', stage: 3, note: 'two flops' },
        { id: 'rflags', stage: 2, note: 'is it empty?' },
        { id: 'rptr', stage: 1, note: 'where to read' },
      ] },
    ] }],
    outside: { writer: 'writer', reader: 'reader' },
    wires: {
      wdata: ['wdata', 'writer > top.wdata > mem'],
      wen: ['wr_en', 'writer > top.wr_en > wptr.inc'],
      waddr: ['slot', 'wptr.bin > mem'],
      wgray: ['gray', 'wptr.gray > wflags.wgray, to_reader.d'],
      wsafe: ['settled', 'to_reader.q > rflags.wgray'],
      empty: ['empty', 'rflags.empty > top.empty > reader'],
      ren: ['rd_en', 'reader > top.rd_en > rptr.inc'],
      raddr: ['slot', 'rptr.bin > mem'],
      rdata: ['rdata', 'mem > top.rdata > reader'],
      rgray: ['gray', 'rptr.gray > rflags.rgray, to_writer.d'],
      rsafe: ['settled', 'to_writer.q > wflags.rgray'],
      full: ['full', 'wflags.full > top.full > writer'],
    },
    steps: [
      { run: [{ wdata: "'A'", wen: '1' }], say: 'The FIFO is empty and the writer has a byte. It lands in slot 0 on the writer\'s clock. It won\'t move again.' },
      { run: [{ wgray: '00001' }], say: 'The write pointer goes from 0 to 1. The reader has to hear about it, so the pointer crosses over in Gray code: one bit changes, so a badly timed look gives the old number or the new one, never nonsense.' },
      { run: [{ wsafe: '00001' }], say: 'Two flip-flops on the reader\'s clock give it time to settle.' },
      { run: [{ empty: '0' }], say: 'Now the reader\'s flags see two different pointers, so there must be something in there. `empty` drops.' },
      { run: [{ ren: '1', raddr: '0' }, { rdata: "'A'" }], say: 'The reader takes the byte straight out of slot 0. It has been sitting still the whole time, which is why the data never needs a synchronizer.' },
      { run: [{ rgray: '00001' }, { rsafe: '00001' }, { full: '0' }], say: 'The read pointer makes the same trip the other way, so the writer knows slot 0 is free. Until it gets there the writer thinks the FIFO is a bit fuller than it is. That\'s the safe way to be wrong.' },
    ],
  },

  stepper: {
    follow: 'Follow a move of 20 steps',
    chip: [{ id: 'top', stage: 3, of: [
      { id: 'ramp', glue: 'ramp and count', note: 'when to step', nets: ['busy', 'fwd', 'timer', 'notch'] },
      { id: 'seq', stage: 2, of: [
        { id: 'p', stage: 1, note: 'how hard to pull' },
        { id: 'where', glue: 'position', note: 'which two coils', nets: ['pos', 'pattern'] },
        { id: 'gate', glue: 'AND gates', note: 'one per coil', nets: ['coils'] },
      ] },
    ] }],
    outside: { you: 'you', motor: 'motor' },
    wires: {
      go: ['go, count', 'you > top.go+dir+count > ramp'],
      step: ['step', 'ramp > seq.step+dir > where'],
      duty: ['duty', 'ramp > seq.duty > p.duty'],
      pwm: ['pwm', 'p.pwm > gate'],
      which: ['pattern', 'where > gate'],
      coils: ['coils', 'gate > seq.coils > top.coils > motor'],
      busy: ['busy', 'ramp > top.busy > you'],
    },
    steps: [
      { run: [{ go: '20' }, { busy: '1' }], say: 'You ask for 20 steps. From here on it runs by itself.' },
      { run: [{ step: '1' }, { which: 'B C' }], say: 'After 32 clocks comes the first step. The position moves from A and B to B and C, and the magnet gets pulled round after them.' },
      { run: [{ duty: '15' }, { pwm: '15 of 16' }], say: 'How hard the coils pull is a separate question. While it moves the duty is 15, so `pwm16` is on for 15 clocks out of 16.' },
      { run: [{ which: 'B C', pwm: 'on' }, { coils: 'B C' }], say: 'An AND gate per coil puts the two together: the right coils, at the right strength.' },
      { on: ['ramp'], run: [{ step: 'sooner' }], say: 'Each wait is 4 clocks shorter than the last, down to 8. Then the same thing backwards, so it isn\'t still racing when it gets to step 20.' },
      { run: [{ duty: '4', busy: '0' }, { pwm: '4 of 16' }], say: 'Done. The duty drops to 4: enough to hold the shaft still without cooking the motor.' },
    ],
  },

  'packet-sniffer': {
    follow: 'Follow one frame',
    chip: [{ id: 'top', stage: 3, of: [
      { id: 'rx', stage: 2, of: [
        { id: 'hunt', glue: 'hunt and count', note: 'where does it start?', nets: ['busy', 'sh', 'cnt', 'good', 'bad'] },
        { id: 'c', stage: 1, note: 'one bit at a time' },
      ] },
      { id: 'keep', glue: 'last 25 bits', note: 'just in case', nets: ['sh'] },
      { id: 'score', glue: 'result', note: 'what it said, and the score', nets: ['valid', 'ok', 'data', 'good_count', 'bad_count'] },
    ] }],
    outside: { line: 'the line', you: 'you' },
    wires: {
      din: ['din', 'line > top.din > rx.din > hunt, c.din', 'top.din > keep'],
      busy: ['busy', 'hunt > c.clr+en'],
      crc: ['crc', 'c.crc > hunt'],
      verdict: ['good, bad', 'hunt > rx.good+bad > score'],
      bytes: ['two bytes', 'keep > score'],
      out: ['data, ok', 'score > top.valid+ok+data+good_count+bad_count > you'],
    },
    steps: [
      { run: [{ din: '1 1 0 1' }], say: 'Bits come in one per clock, and nobody says where a frame begins. Every bit goes to two places: the frame checker, and a shift register that keeps the last 25.' },
      { on: ['hunt'], run: [{ busy: '1' }], say: 'The last eight bits spell D5. That\'s the start mark, so the frame begins with the next bit and the CRC is let off its leash.' },
      { run: [{ din: '24 bits' }, { crc: '00' }], say: '24 bits go through `crc8`: two bytes of data, then the CRC the sender worked out. If nothing got damaged, what\'s left over is 0.' },
      { run: [{ verdict: 'good' }], say: 'It\'s 0, so `sniff_frame` pulses `good`.' },
      { run: [{ bytes: '16 bits' }, { out: 'ok = 1' }], say: 'Only now does anybody read the data. It\'s still in the shift register. You get the two bytes, a 1 on `ok`, and one more on the count of good frames.' },
    ],
  },

  life: {
    follow: 'Follow one generation',
    chip: [{ id: 'top', stage: 4, of: [
      { id: 'timing', from: 'video/01-sync-timing', insts: ['timing'], name: 'video_timing', note: 'where is the beam?' },
      { id: 'paint', glue: 'scale and colour', note: 'cells to pixels', nets: ['row', 'col', 'advance', 'pixel', 'rgb'] },
      { id: 'board', stage: 3, of: [
        { id: 'rows', glue: '64 flip-flops', note: 'the board itself', nets: ['rows', 'rdata'] },
        { id: 'r', stage: 2, times: 8, of: [
          { id: 'c', stage: 1, times: 8, note: 'live or die' },
        ] },
      ] },
    ] }],
    outside: { monitor: 'monitor' },
    wires: {
      xy: ['x, y', 'timing.x+y+hsync+vsync+de > paint'],
      raddr: ['which row', 'paint > board.raddr > rows'],
      rdata: ['its cells', 'rows > board.rdata > paint'],
      step: ['step', 'paint > board.step > rows'],
      old: ['three rows', 'rows > r.above+row+below > c.alive+n'],
      next: ['next', 'c.next > r.next > rows'],
      out: ['video', 'paint > top.hsync+vsync+de+rgb > monitor'],
    },
    steps: [
      { run: [{ xy: '4, 0' }, { raddr: 'row 0' }, { rdata: '0100 0000' }], say: 'The beam is at pixel 4, 0. Each cell is 4 pixels wide and 3 high, so that\'s cell 1 of row 0. The board hands over the whole row at once.' },
      { run: [{ out: 'green' }], say: 'Cell 1 is alive in the glider, so the pixel is green.' },
      { run: [{ old: '3 rows' }], say: 'All that time, eight copies of `life_row` have each been looking at a row and its two neighbours. Inside each one are eight copies of the rule from stage 1. That\'s 64, one per cell.' },
      { run: [{ next: '64 answers' }], say: 'So the next generation is always ready and waiting. Nobody has to go through the cells one by one.' },
      { run: [{ xy: '0, 24' }, { step: '1' }], say: 'The beam reaches the first row below the picture. Nobody\'s looking, so now is the time: `step` goes high for one clock.' },
      { on: ['rows'], say: 'All 64 flip-flops take their new value on the same edge. The next frame shows a new board.' },
    ],
  },

  'riscv-cpu': {
    follow: 'Follow a load: lw x5, 8(x2)',
    chip: [{ id: 'top', stage: 6, of: [
      { id: 'pc', glue: 'pc', note: 'where are we?', nets: ['pc'] },
      { id: 'ctl', stage: 5, note: 'what does it want?' },
      { id: 'dig', stage: 3, note: 'the constant' },
      { id: 'regs', stage: 2, note: 'x0 to x31' },
      { id: 'sums', stage: 1, note: 'ten operations' },
      { id: 'go', stage: 4, note: 'which one next?' },
      { id: 'wb', glue: 'write-back mux', note: 'which answer to keep', nets: ['rd_data'] },
    ] }],
    outside: { program: 'program', memory: 'data memory' },
    wires: {
      pc: ['pc', 'pc > top.pc > program', 'pc > go.pc'],
      instr: ['instr', 'program > top.instr > ctl.instr, dig.instr, regs.rs1+rs2+rd'],
      sel: ['settings', 'ctl.alu_op+a_pc+b_imm > sums.op+a+b'],
      jump: ['branch, jump', 'ctl.branch+jal+jalr > go.branch+jal+jalr'],
      pick: ['which', 'ctl.wb > wb'],
      r: ['r1, r2', 'regs.r1+r2 > sums.a+b, go.r1+r2'],
      imm: ['imm', 'dig.imm > sums.b, go.imm'],
      y: ['y', 'sums.y > wb', 'sums.y > top.mem_addr > memory'],
      mem: ['word', 'memory > top.mem_rdata > wb'],
      back: ['answer', 'wb > regs.wdata'],
      next: ['next', 'go.next > pc'],
    },
    steps: [
      { run: [{ pc: '0x0C' }, { instr: 'lw' }], say: 'The pc is 0x0C. The program answers with the instruction that lives there: load a word into x5, from 8 past the address in x2.' },
      { run: [{ sel: 'add', pick: 'memory' }], say: '`control` sets the switches. The ALU should add, its second number is the constant, and the answer will come from memory.' },
      { run: [{ r: '0x100', imm: '8' }], say: 'At the same time, the registers give x2, which is 0x100, and `immediate` digs the 8 out of the instruction.' },
      { run: [{ y: '0x108' }], say: '`alu` adds them. For an `add` this would be the answer. For a load it\'s an address.' },
      { run: [{ mem: '42' }, { back: '42' }], say: 'The memory says 42. The mux lets that through instead of the ALU\'s sum, and it waits at the door of x5.' },
      { run: [{ next: '0x10' }], say: '`next_pc` saw no branch and no jump, so it says 0x10. On the clock edge x5 becomes 42 and the pc becomes 0x10. Everything you just saw was one clock.' },
    ],
  },

  'riscv-pipeline': {
    follow: 'Follow two neighbours that share x5',
    aside: 'Stage 2, `five_stages`, isn\'t a part in here. It\'s the first version of this whole drawing, before `hazard` and `forward` went in.',
    chip: [{ id: 'top', stage: 5, of: [
      { id: 'pc', glue: 'pc', note: 'Fetch', nets: ['pc'] },
      { id: 'fd', stage: 1, note: 'wall 1' },
      { id: 'care', stage: 4, note: 'wait or drop' },
      { id: 'dec', from: 'riscv-cpu', insts: ['ctl', 'dig', 'regs'], name: 'Decode', note: 'read registers' },
      { id: 'dx', stage: 1, note: 'wall 2' },
      { id: 'fwd', insts: ['fa', 'fb'], stage: 3, times: 2, note: 'take it early' },
      { id: 'exe', from: 'riscv-cpu', insts: ['sums', 'go'], name: 'Execute', note: 'alu, next_pc', nets: ['jump'] },
      { id: 'xm', stage: 1, note: 'wall 3' },
      { id: 'mw', stage: 1, note: 'wall 4' },
    ] }],
    outside: { program: 'program', memory: 'data memory' },
    first: ['program'],
    wires: {
      pc: ['pc', 'pc > top.pc > program', 'pc > fd.d'],
      instr: ['instr', 'program > top.instr > fd.d'],
      d: ['instr', 'fd.q > dec, care.d_instr'],
      dq: ['values', 'dec > dx.d'],
      x: ['old', 'dx.q > fwd.value+rs'],
      ab: ['right', 'fwd.out > exe'],
      y: ['answer', 'exe > xm.d'],
      m: ['answer', 'xm.q > mw.d, fwd.m_value+m_rd+m_we'],
      w: ['answer', 'mw.q > dec, fwd.w_value+w_rd+w_we'],
      addr: ['addr', 'xm.q > top.mem_addr+mem_wdata+mem_valid+mem_we > memory'],
      load: ['word', 'memory > top.mem_rdata > mw.d'],
      isload: ['load?', 'dx.q > care.x_load+x_rd'],
      jump: ['jump', 'exe > pc, care.x_jump'],
      hold: ['hold', 'care.hold > pc, fd.hold'],
      flush: ['flush', 'care.flush_d+flush_x > fd.flush, dx.flush'],
    },
    steps: [
      { run: [{ d: 'sub' }, { dq: 'x5: 0' }, { y: 'x5: 5' }], say: 'Two neighbours: `add x5, x1, x2`, then `sub x6, x5, x3`. The add is in Execute and has just worked out 5. The sub is in Decode, reading x5. It gets the old value, 0.' },
      { run: [{ x: 'x5: 0', m: 'x5: 5' }], say: 'Next clock. The sub is in Execute with the wrong x5. The right one is only one wall further on, on its way to the registers.' },
      { run: [{ ab: '5' }], say: '`forward` compares register numbers, sees that the instruction ahead is about to write x5, and takes the 5 from there. No waiting at all.' },
      { run: [{ isload: 'lw x5' }, { hold: '1', flush: '1' }], say: 'If the first one had been a load, there\'d be nothing to take yet. The word is still in memory. So `hazard` holds the sub in Decode for one clock and sends an empty slot ahead of it.' },
      { run: [{ load: 'x5: 9' }, { w: 'x5: 9' }, { ab: '9' }], say: 'By the time the sub does get to Execute, the word has come back, and `forward` picks it up from the last wall.' },
      { run: [{ jump: '0x40' }, { flush: '1' }], say: 'A taken branch is the other kind of trouble. The two instructions behind it should never have been fetched, so `hazard` empties both walls.' },
    ],
  },

  'riscv-cache': {
    follow: 'Follow a load that misses',
    chip: [{ id: 'top', stage: 5, of: [
      { id: 'core', stage: 4, note: 'your CPU, able to wait' },
      { id: 'd', stage: 3, of: [
        { id: 'tags', stage: 1, note: 'is it here?' },
        { id: 'fsm', stage: 2, note: 'go and get it' },
        { id: 'words', glue: 'the words', note: '8 lines of 4', nets: ['data'] },
      ] },
    ] }],
    outside: { program: 'program', slow: 'slow memory', devices: 'devices' },
    wires: {
      pc: ['pc', 'core.pc > top.pc > program'],
      instr: ['instr', 'program > top.instr > core.instr'],
      ask: ['request', 'core.mem_addr+mem_valid+mem_we+mem_wdata > d.addr+valid+we+wdata > tags.addr, words'],
      hit: ['hit', 'tags.hit > fsm.start'],
      stall: ['stall', 'tags.hit > d.stall > core.stall'],
      miss: ['busy', 'fsm.busy > d.mem_req+mem_we+mem_addr+mem_wdata > top.mem_req+mem_we+mem_addr+mem_wdata > slow'],
      come: ['words', 'slow > top.mem_ack+mem_rdata > d.mem_ack+mem_rdata > fsm.mem_ack, words'],
      take: ['take', 'fsm.take+word > words'],
      last: ['last', 'fsm.last > tags.fill'],
      give: ['rdata', 'words > d.rdata > core.mem_rdata'],
      dev: ['bit 12 set', 'core.mem_addr+mem_valid+mem_we+mem_wdata > top.io_addr+io_valid+io_we+io_wdata > devices'],
      devback: ['answer', 'devices > top.io_rdata > core.mem_rdata'],
    },
    steps: [
      { run: [{ ask: '0x48' }], say: 'The program loads from 0x48. The CPU puts the address out and expects an answer in the same clock.' },
      { run: [{ hit: '0', stall: '1' }], say: '`tag_store` looks at line 4. Nothing there yet, so it\'s a miss. `stall` goes up, and all five stages of your CPU stand still.' },
      { run: [{ miss: '0x40' }], say: '`refill` asks the slow memory. It doesn\'t ask for one word but for the whole line, so the address is 0x40.' },
      { run: [{ come: '4 words' }, { take: '0 1 2 3' }], say: 'Some 20 clocks later the words start to arrive. `refill` counts them in: 0, 1, 2, 3.' },
      { run: [{ last: '1' }, { hit: '1', stall: '0' }], say: 'With the fourth one it tells `tag_store` that the line is here. On the next clock the same question gets a different answer: hit.' },
      { run: [{ give: '0x48' }], say: 'The CPU gets its word and moves on. It never knew why it was waiting. And 0x40, 0x44 and 0x4C are in there now as well, for nothing.' },
      { run: [{ dev: '0x1000' }, { devback: 'ready' }], say: 'One kind of address never sees any of this. If bit 12 is set it\'s a device, and it goes around the cache.' },
    ],
  },

  'riscv-soc': {
    follow: 'Follow an alarm that prints a letter',
    chip: [{ id: 'top', stage: 6, of: [
      { id: 'core', stage: 5, of: [
        { id: 'pipe', from: 'riscv-pipeline', insts: PIPE, name: 'your pipeline', note: 'from two capstones ago' },
        { id: 'back', stage: 4, note: 'where was I?' },
      ] },
      { id: 'bridge', stage: 2, note: 'two clocks to say it' },
      { id: 'sel', glue: 'address decoder', note: 'who is it for?', nets: ['sel_serial', 'sel_timer', 'sel_led', 'prdata', 'pready'] },
      { id: 'clock', stage: 3, note: 'an alarm clock' },
      { id: 'chars', stage: 1, note: 'four places' },
      { id: 'lamps', glue: 'five LEDs', note: 'one register', nets: ['led'] },
    ] }],
    outside: { ram: 'data memory', serial: 'serial line' },
    wires: {
      irq: ['irq', 'clock.irq > core.irq > back.irq'],
      want: ['want', 'back.want > pipe'],
      trap: ['pc, trap', 'pipe > back.pc+trap+mret'],
      where: ['mtvec, mepc', 'back.mtvec+mepc > pipe'],
      bus: ['request', 'pipe > core.mem_addr+mem_valid+mem_we+mem_wdata > bridge.addr+valid+we+wdata'],
      ram: ['bit 12 clear', 'core.mem_addr+mem_valid+mem_we+mem_wdata > top.ram_addr+ram_valid+ram_we+ram_wdata > ram'],
      ramback: ['word', 'ram > top.ram_rdata > core.mem_rdata'],
      stall: ['stall', 'bridge.stall > core.stall'],
      ioback: ['answer', 'bridge.rdata > core.mem_rdata'],
      apb: ['the bus', 'bridge.psel+penable+pwrite+paddr+pwdata > sel'],
      ready: ['ready, data', 'sel > bridge.pready+prdata'],
      toclock: ['timer', 'sel > clock.psel+penable+pwrite+paddr+pwdata'],
      tochars: ['letter', 'sel > chars.in_valid+in_data'],
      room: ['room', 'chars.in_ready > sel'],
      toled: ['LEDs', 'sel > lamps'],
      tx: ['letter', 'chars.out_valid+out_data > top.tx_valid+tx_data > serial'],
    },
    steps: [
      { run: [{ irq: '1' }], say: 'The program is busy with something else. The timer\'s count reaches the number it was given, and one wire goes high.' },
      { run: [{ want: '1' }, { trap: 'pc' }, { where: 'mtvec' }], say: '`trap_regs` checks that interrupts are on. Then it writes down where the program was, and the pipeline jumps to the handler instead.' },
      { run: [{ bus: "'!' to 0x1000" }], say: 'The handler stores a letter to 0x1000. Bit 12 is set, so this isn\'t memory. It goes to the bridge.' },
      { run: [{ apb: 'setup', stall: '1' }, { apb: 'access' }], say: 'The bridge says it twice: one clock to put the address on the bus, one to mean it. The CPU stands still for that.' },
      { run: [{ tochars: "'!'" }, { room: '1' }, { ready: '1' }], say: 'Bits 5 and 4 of the address say who it\'s for: 0 is the serial port. The queue has room, so the store is over in two clocks. With a full queue the bridge would keep waiting.' },
      { run: [{ tx: "'!'" }], say: 'The serial line picks the letter up whenever it\'s ready. The CPU is long gone by then.' },
      { run: [{ trap: 'mret' }, { where: 'mepc' }], say: 'The handler ends with `mret`. The saved address comes back out, and the program carries on as if nothing had happened.' },
    ],
  },

  'riscv-c': {
    follow: 'Follow one byte out and back',
    chip: [{ id: 'top', stage: 4, of: [
      { id: 'back', stage: 3, note: 'who asked, and why' },
      { id: 'pipe', from: 'riscv-pipeline', insts: PIPE, name: 'your pipeline', note: 'the CPU so far' },
      { id: 'put', stage: 2, note: 'four lanes, four switches' },
      { id: 'get', stage: 1, note: 'pick a byte out' },
    ] }],
    outside: { program: 'program', memory: 'data memory', timer: 'timer' },
    wires: {
      pc: ['pc', 'pipe > top.pc > program'],
      instr: ['instr', 'program > top.instr > pipe'],
      store: ['value, address', 'pipe > put.value+addr+size'],
      lanes: ['four lanes', 'put.wdata+wstrb > top.mem_wdata+mem_wstrb > memory'],
      addr: ['address', 'pipe > top.mem_addr+mem_valid+mem_we > memory'],
      word: ['word', 'memory > top.mem_rdata > get.word'],
      which: ['which byte', 'pipe > get.addr+funct3'],
      value: ['value', 'get.value > pipe'],
      irq: ['irq', 'timer > top.irq > back.irq'],
      asked: ['ecall, pc', 'pipe > back.ecall+ebreak+pc+valid+mret'],
      trap: ['trap, mtvec', 'back.trap+mtvec+mepc > pipe'],
    },
    steps: [
      { run: [{ store: 'AB, lane 3' }], say: 'In C it\'s `s[3] = 0xAB`. In your CPU it\'s an `sb` to an address that ends in 3, and the memory only does whole words.' },
      { run: [{ lanes: 'ABABABAB', addr: '0x103' }], say: '`store_bytes` puts AB on all four lanes and switches on just one, the top one. The three neighbours never notice.' },
      { run: [{ which: 'lane 3', word: 'AB000000' }], say: 'Reading it back, the whole word comes. Say the other three bytes were 0.' },
      { run: [{ value: 'FFFFFFAB' }], say: '`load_bytes` slides the byte down and fills up the rest. With `lb` the top bit of AB gets copied upwards. With `lbu` you\'d get 000000AB. That\'s the difference between `signed char` and `unsigned char`.' },
      { run: [{ asked: 'ecall' }, { trap: 'mtvec' }], say: 'The program wants something printed, so it does an `ecall`. `cause_regs` writes down where it was and why it stopped, and sends the pipeline to the handler.' },
      { run: [{ irq: '1' }, { trap: 'mtvec' }], say: 'The timer uses the same door. That\'s why the handler reads `mcause` first: 11 means the program asked, and the top bit set means the timer did.' },
    ],
  },
};
