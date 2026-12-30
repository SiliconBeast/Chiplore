// The labs in the Verilog course. Each is a whole program, testbench included, run by the simulator
// in src/lib/vlog/. The page runs it while it's being built, so a lab that breaks fails the build.
//
//   file      the name on the tab
//   view      which result opens first: 'console', 'waves' or 'steps'
//   show      signals for the waves and the step-through, by their full name. Left out: the testbench's own.
//   radix     'bin', 'dec' or 'hex' for a signal
//   run       extra options for runVerilog(), such as maxTime
//   task      what to do; hint is behind a button
//   check     (run, code, again) => [[passed, sentence], ...]. again(module, top) runs the learner's code
//             with one more module added, for a test they can't see or edit
//   solution  a version that passes (tests/vlog/labs.test.js runs both)
//
// Comments and code here are read by learners. docs/verilog-course.md has the rules.

const last = (r, name) => r.signals.find((s) => s.name === name)?.at.at(-1)[1];
const said = (r) => r.log.map((l) => l.text);
/** The values some signals had together, once for each moment something moved. */
const seen = (r, names) => {
  const sigs = names.map((n) => r.signals.find((s) => s.name === n));
  if (sigs.some((s) => !s)) return new Set();
  const out = new Set(), times = [...new Set(sigs.flatMap((s) => s.at.map(([t]) => t)))].sort((a, b) => a - b);
  for (const t of times) if (t < r.time || r.time === 0) out.add(sigs.map((s) => s.at.findLast(([u]) => u <= t)?.[1]).join(''));
  return out;
};
const finished = (r) => [r.stopped === 'finish', r.stopped === 'finish' ? 'The test ran to $finish.' : 'The test never reached $finish.'];
/** Run a hidden test that prints "ok" or "bad: ...". */
const hidden = (again, tb, good) => {
  const r = again(tb, 'hidden_tb');
  if (!r.ok) return [false, `Another test couldn't use your module: ${r.error.message}`];
  const bad = said(r).find((t) => t.startsWith('bad'));
  return bad ? [false, bad.slice(5)] : [said(r).includes('ok'), good];
};

export const labs = {
  buzzer: {
    file: 'buzzer.v',
    view: 'console',
    task: 'The test only tries two of the four combinations. Add the other two, 5 ns each, and run it again. Leave <code>assign</code> alone.',
    hint: 'Copy one of the pairs of lines. You still need <code>door_open = 1</code> with <code>engine_on = 0</code>, and both at 1. They go above <code>$finish</code>, because nothing after <code>$finish</code> happens.',
    code: `// The design: a car that beeps if you open the door with the engine running.
module buzzer (
  input  wire door_open,
  input  wire engine_on,
  output wire beep
);
  assign beep = door_open & engine_on;
endmodule

// The test: no pins, because nothing is outside it.
module tb;
  reg  door, engine;
  wire beep;

  buzzer dut (.door_open(door), .engine_on(engine), .beep(beep));

  initial begin
    door = 0; engine = 0;
    #5 $display("%0t ns: door=%b engine=%b beep=%b", $time, door, engine, beep);
    door = 0; engine = 1;
    #5 $display("%0t ns: door=%b engine=%b beep=%b", $time, door, engine, beep);
    $finish;
  end
endmodule
`,
    check(r) {
      const got = seen(r, ['tb.dut.door_open', 'tb.dut.engine_on', 'tb.dut.beep']);
      const cases = ['00', '01', '10', '11'].filter((c) => [...got].some((g) => g.startsWith(c)));
      const right = [...got].every((g) => !/^[01]{2}/.test(g) || g[2] === String(+(g[0] === '1' && g[1] === '1')));
      return [
        [cases.length === 4, cases.length === 4 ? 'All four combinations were tried.' : `${cases.length} of the 4 combinations were on the inputs for long enough to see.`],
        [right, right ? 'It beeps when both are 1, and only then.' : 'The buzzer itself has changed: it should beep when both are 1, and only then.'],
        finished(r),
      ];
    },
    solution: [['    $finish;', '    door = 1; engine = 0;\n    #5 $display("%0t ns: door=%b engine=%b beep=%b", $time, door, engine, beep);\n    door = 1; engine = 1;\n    #5 $display("%0t ns: door=%b engine=%b beep=%b", $time, door, engine, beep);\n    $finish;']],
  },

  'two-blocks': {
    file: 'two_blocks.v',
    view: 'steps',
    task: 'Step through it with Next. Then change one delay so that the kettle clicks off <b>before</b> the toast pops, and still prints both lines.',
    hint: 'The toast pops at 30 ns. The kettle\'s block waits 10 and then 40, so it clicks at 50. Make those two add up to less than 30.',
    code: `module kitchen;
  reg kettle, toaster;

  initial begin
    kettle = 0;
    #10 kettle = 1;
    #40 kettle = 0;
    $display("%0t ns: the kettle clicks off", $time);
  end

  initial begin
    toaster = 1;
    #30 toaster = 0;
    $display("%0t ns: the toast pops", $time);
  end
endmodule
`,
    check(r) {
      const at = (re) => r.log.find((l) => re.test(l.text))?.t;
      const k = at(/kettle/), t = at(/toast/);
      const off = r.signals.find((s) => s.name === 'kitchen.kettle');
      return [
        [k !== undefined && t !== undefined, k !== undefined && t !== undefined ? 'Both lines were printed.' : 'One of the two lines never came out.'],
        [k < t, k < t ? `The kettle is done at ${k} ns and the toast at ${t} ns, though the kettle's block is still written first.` : `The kettle clicks at ${k} ns and the toast pops at ${t} ns.`],
        [off?.at.some(([, v]) => v === '1') ?? false, 'The kettle was on for a while.'],
      ];
    },
    solution: [['#40 kettle', '#15 kettle']],
  },

  unknown: {
    file: 'laps.v',
    view: 'waves',
    radix: { 'tb.laps': 'dec' },
    task: 'The counter prints <code>x</code> for ever. Fix it with one line inside the <code>initial</code> block, without touching the <code>always</code> block or the declarations.',
    hint: '<code>x + 1</code> is <code>x</code>, so counting never gets it out. It has to be given a number once, before the first edge at 5 ns.',
    code: `module tb;
  reg        clk = 0;
  reg  [3:0] laps;        // nobody gives this a starting value
  wire       spare;       // nobody drives this at all

  always #5 clk = ~clk;
  always @(posedge clk) laps = laps + 1;

  initial begin
    #1 $display("laps=%b  spare=%b", laps, spare);
    if (laps == 0) $display("laps is zero");
    else           $display("laps is not zero, or so the else says");
    #40 $display("after four laps: %d", laps);
    $finish;
  end
endmodule
`,
    check(r, code) {
      const v = last(r, 'tb.laps') ?? 'x', kept = /reg\s*\[3:0\]\s*laps\s*;/.test(code) && /laps\s*=\s*laps\s*\+\s*1/.test(code);
      const isX = /[xz]/.test(v), n = isX ? null : parseInt(v, 2);
      return [
        [!isX, isX ? 'laps is still x when the test ends.' : 'laps is a real number all the way to the end.'],
        [n === 4, n === 4 ? 'Four edges, and it counted four.' : isX ? 'So it can\'t have counted to 4.' : `Four edges should count to 4, and it holds ${n}.`],
        [kept, kept ? 'The counter itself is as it was.' : 'Leave the declaration and the always block as they were: the fix goes in the initial block.'],
      ];
    },
    solution: [['  initial begin\n', '  initial begin\n    laps = 0;\n']],
  },

  literals: {
    file: 'thermostat.v',
    view: 'console',
    task: 'Three of these constants don\'t hold what their comments say. Fix the literals (and nothing else) until every line says ok.',
    hint: '300 needs 9 bits, and <code>8\'d300</code> keeps only the low 8. <code>1010</code> with no base is one thousand and ten. And <code>4\'hA5</code> has two hex digits, which is 8 bits, squeezed into 4.',
    code: `module tb;
  reg [8:0] limit;    // 300 degrees
  reg [3:0] mask;     // bits 3 and 1
  reg [7:0] key;      // A5 in hex
  reg [7:0] ones;     // all ones

  initial begin
    limit = 8'd300;
    mask  = 1010;
    key   = 4'hA5;
    ones  = 8'b1111_1111;

    $display("limit = %0d  %s", limit, limit === 300   ? "ok" : "WRONG");
    $display("mask  = %b  %s",  mask,  mask  === 4'b1010 ? "ok" : "WRONG");
    $display("key   = %h  %s",  key,   key   === 8'hA5   ? "ok" : "WRONG");
    $display("ones  = %b  %s",  ones,  ones  === 8'hFF   ? "ok" : "WRONG");
  end
endmodule
`,
    check(r, code) {
      const want = { limit: 300, mask: 10, key: 0xa5, ones: 255 }, widths = { limit: 9, mask: 4, key: 8, ones: 8 };
      const bad = Object.keys(want).filter((k) => parseInt(last(r, `tb.${k}`) ?? 'x', 2) !== want[k]);
      const w = Object.keys(widths).every((k) => r.signals.find((s) => s.name === `tb.${k}`)?.width === widths[k]);
      return [
        [!bad.length, bad.length ? `Still wrong: ${bad.join(', ')}.` : 'All four hold what their comments say.'],
        [w, w ? 'The registers are still the size they were.' : 'The sizes of the registers have changed. Fix the numbers instead.'],
        [/limit\s*===\s*300/.test(code) && !/WRONG/.test(said(r).join()), /WRONG/.test(said(r).join()) ? 'The console still says WRONG.' : 'Every line says ok.'],
      ];
    },
    solution: [["8'd300", "9'd300"], ['= 1010;', "= 4'b1010;"], ["4'hA5;", "8'hA5;"]],
  },

  pixel: {
    file: 'pixel.v',
    view: 'console',
    radix: { 'tb.px': 'hex', 'tb.rgb': 'hex' },
    task: 'A cheap screen sends a colour in 16 bits: 5 of red, 6 of green, 5 of blue. Your monitor wants 8 of each. Copy the top bits of each colour into the gap at the bottom, so that full white comes out as <code>ffffff</code>. Red is done for you.',
    hint: 'Green has 6 bits, <code>px[10:5]</code>, so it only needs 2 more: its own top two, <code>px[10:9]</code>. Blue is <code>px[4:0]</code> and needs 3 more, like red.',
    code: `module widen (
  input  wire [15:0] px,     // rrrrrggggggbbbbb
  output wire [23:0] rgb     // rrrrrrrrggggggggbbbbbbbb
);
  wire [7:0] r = {px[15:11], px[15:13]};
  wire [7:0] g = {px[10:5], 2'b00};
  wire [7:0] b = {px[4:0], 3'b000};

  assign rgb = {r, g, b};
endmodule

module tb;
  reg  [15:0] px;
  wire [23:0] rgb;

  widen dut (.px(px), .rgb(rgb));

  initial begin
    px = 16'hFFFF; #1 $display("white  %h -> %h", px, rgb);
    px = 16'hF800; #1 $display("red    %h -> %h", px, rgb);
    px = 16'h07E0; #1 $display("green  %h -> %h", px, rgb);
    px = 16'h001F; #1 $display("blue   %h -> %h", px, rgb);
    px = 16'h0000; #1 $display("black  %h -> %h", px, rgb);
    $finish;
  end
endmodule
`,
    check(r, code, again) {
      return [
        hidden(again, `module hidden_tb; reg [15:0] p; wire [23:0] q; widen u(.px(p), .rgb(q)); integer i; reg stop;
initial begin stop = 0; for (i = 0; i < 65536 && !stop; i = i + 41) begin p = i; #1;
if (q !== {p[15:11],p[15:13],p[10:5],p[10:9],p[4:0],p[4:2]}) begin stop = 1; $display("bad: For %h it gives %h, and it should be %h.", p, q, {p[15:11],p[15:13],p[10:5],p[10:9],p[4:0],p[4:2]}); end end
if (!stop) $display("ok"); end endmodule`, 'Right for all 1,599 colours it was tried on.'),
        finished(r),
      ];
    },
    solution: [["{px[10:5], 2'b00}", '{px[10:5], px[10:9]}'], ["{px[4:0], 3'b000}", '{px[4:0], px[4:2]}']],
  },

  adder: {
    file: 'adder.v',
    view: 'console',
    show: ['tb.a', 'tb.b', 'tb.sum', 'tb.dut.c1', 'tb.dut.c2', 'tb.dut.c3'],
    radix: { 'tb.a': 'dec', 'tb.b': 'dec', 'tb.sum': 'dec' },
    task: 'This adder is made of four copies of <code>full_adder</code>, and two of them are wired up wrong. The simulator warned about one. Find both, and all 256 sums will be right.',
    hint: 'Follow the carry. It should leave each stage by <code>cout</code> and enter the next by <code>cin</code>. One name is misspelt, which quietly makes a new wire. In the other copy the pins are given by position, and the order doesn\'t match the list at the top of <code>full_adder</code>.',
    code: `module full_adder (
  input  wire a, b, cin,
  output wire sum, cout
);
  assign {cout, sum} = a + b + cin;
endmodule

module adder4 (
  input  wire [3:0] a, b,
  output wire [4:0] sum
);
  wire c1, c2, c3;

  full_adder fa0 (.a(a[0]), .b(b[0]), .cin(1'b0), .sum(sum[0]), .cout(c1));
  full_adder fa1 (.a(a[1]), .b(b[1]), .cin(cl),   .sum(sum[1]), .cout(c2));
  full_adder fa2 (a[2], b[2], c2, c3, sum[2]);
  full_adder fa3 (.a(a[3]), .b(b[3]), .cin(c3),   .sum(sum[3]), .cout(sum[4]));
endmodule

module tb;
  reg  [3:0] a, b;
  wire [4:0] sum;
  integer i, wrong;

  adder4 dut (.a(a), .b(b), .sum(sum));

  initial begin
    wrong = 0;
    for (i = 0; i < 256; i = i + 1) begin
      {a, b} = i;
      #1 if (sum !== a + b) begin
        wrong = wrong + 1;
        if (wrong <= 3) $display("%0d + %0d gave %b", a, b, sum);
      end
    end
    $display("%0d of 256 sums are wrong", wrong);
    $finish;
  end
endmodule
`,
    check(r, code, again) {
      const n = (code.match(/^\s*full_adder\s+\w+\s*\(/gm) ?? []).length;
      const names = !r.warnings.some((w) => w.code === 'implicit');
      return [
        hidden(again, `module hidden_tb; reg [3:0] a, b; wire [4:0] s; adder4 u(.a(a), .b(b), .sum(s)); integer i, n;
initial begin n = 0; for (i = 0; i < 256; i = i + 1) begin {a, b} = i; #1; if (s !== a + b) n = n + 1; end
if (n) $display("bad: %0d of the 256 sums are still wrong.", n); else $display("ok"); end endmodule`, 'All 256 sums are right.'),
        [names, names ? 'Every wire was declared.' : 'There\'s still a wire nobody declared.'],
        [n === 4, n === 4 ? 'It\'s still four full adders.' : 'It should still be made of four copies of full_adder.'],
      ];
    },
    solution: [['.cin(cl),  ', '.cin(c1),  '], ['c2, c3, sum[2])', 'c2, sum[2], c3)']],
  },

  sensors: {
    file: 'sensors.v',
    view: 'console',
    task: 'Eight door sensors, 1 for open. Three of the four lights are wrong, and each is wrong by an operator or a pair of brackets. Fix them.',
    hint: '<code>any</code> asks for all eight at once: which reduction asks for at least one? <code>~</code> flips all eight bits, and a one-bit output keeps only the lowest of them. And <code>==</code> goes before <code>&amp;</code>, so the last line compares two constants first.',
    code: `module sensors (
  input  wire [7:0] door,
  output wire any,       // at least one is open
  output wire none,      // they're all shut
  output wire odd,       // an odd number are open
  output wire front      // doors 0 and 1 are both open
);
  assign any   = &door;
  assign none  = ~door;
  assign odd   = ^door;
  assign front = door & 8'h03 == 8'h03;
endmodule

module tb;
  reg  [7:0] door;
  wire any, none, odd, front;

  sensors dut (.door(door), .any(any), .none(none), .odd(odd), .front(front));

  initial begin
    $display("door      any none odd front");
    door = 8'b0000_0000; #1 $display("%b   %b   %b    %b   %b", door, any, none, odd, front);
    door = 8'b0001_0000; #1 $display("%b   %b   %b    %b   %b", door, any, none, odd, front);
    door = 8'b0000_0011; #1 $display("%b   %b   %b    %b   %b", door, any, none, odd, front);
    door = 8'b0000_0001; #1 $display("%b   %b   %b    %b   %b", door, any, none, odd, front);
    door = 8'b1111_1111; #1 $display("%b   %b   %b    %b   %b", door, any, none, odd, front);
    $finish;
  end
endmodule
`,
    check(r, code, again) {
      const one = (name, want, good) => hidden(again, `module hidden_tb; reg [7:0] d; wire any, none, odd, front; sensors u(.door(d), .any(any), .none(none), .odd(odd), .front(front)); integer i; reg stop;
initial begin stop = 0; for (i = 0; i < 256 && !stop; i = i + 1) begin d = i; #1; if (${name} !== (${want})) begin stop = 1; $display("bad: ${name} is %b when door is %b.", ${name}, d); end end if (!stop) $display("ok"); end endmodule`, good);
      return [one('any', 'd != 0', 'any is right for all 256 settings.'), one('none', 'd == 0', 'none is right for all 256.'),
        one('odd', 'd[0]^d[1]^d[2]^d[3]^d[4]^d[5]^d[6]^d[7]', 'odd is right for all 256.'), one('front', 'd[0] && d[1]', 'front is right for all 256.')];
    },
    solution: [['= &door', '= |door'], ['= ~door', '= !door'], ["door & 8'h03 ==", "(door & 8'h03) =="]],
  },

  average: {
    file: 'average.v',
    view: 'console',
    radix: { 'tb.a': 'dec', 'tb.b': 'dec', 'tb.avg': 'dec' },
    task: 'The average of 200 and 100 comes out as 22, and <code>loud</code> never lights up. Both lose the same bit. Fix them without changing the ports.',
    hint: 'The sum needs 9 bits. In both lines nothing is wider than 8, so the + is done in 8. Give one side of the + a ninth bit, as in <code>{1\'b0, a}</code>, or put the sum in a 9-bit wire first.',
    code: `// Two microphones, 0 to 255 each.
module mixer (
  input  wire [7:0] a, b,
  output wire [7:0] avg,     // halfway between them
  output wire       loud     // together they're over 255
);
  assign avg  = (a + b) >> 1;
  assign loud = (a + b) > 8'd255;
endmodule

module tb;
  reg  [7:0] a, b;
  wire [7:0] avg;
  wire       loud;

  mixer dut (.a(a), .b(b), .avg(avg), .loud(loud));

  initial begin
    a = 10;  b = 20;  #1 $display("%3d and %3d: average %3d, loud %b", a, b, avg, loud);
    a = 200; b = 100; #1 $display("%3d and %3d: average %3d, loud %b", a, b, avg, loud);
    a = 255; b = 255; #1 $display("%3d and %3d: average %3d, loud %b", a, b, avg, loud);
    $finish;
  end
endmodule
`,
    check(r, code, again) {
      const tb = (test, bad) => `module hidden_tb; reg [7:0] a, b; wire [7:0] v; wire l; mixer u(.a(a), .b(b), .avg(v), .loud(l)); integer i, j; reg stop;
initial begin stop = 0; for (i = 0; i < 256 && !stop; i = i + 5) for (j = 0; j < 256 && !stop; j = j + 3) begin a = i; b = j; #1; if (${test}) begin stop = 1; $display("bad: ${bad}); end end if (!stop) $display("ok"); end endmodule`;
      return [
        hidden(again, tb('v !== ((i + j) / 2)', 'The average of %0d and %0d should be %0d, and it says %0d.", i, j, (i + j) / 2, v'), 'The average is right for all 4,472 pairs it was tried on.'),
        hidden(again, tb('l !== (i + j > 255)', '%0d and %0d make %0d, and loud says %b.", i, j, i + j, l'), 'loud is right for all of them too.'),
      ];
    },
    solution: [['(a + b) >> 1', "({1'b0, a} + b) >> 1"], ["(a + b) > 8'd255", "({1'b0, a} + b) > 9'd255"]],
  },

  frost: {
    file: 'frost.v',
    view: 'console',
    radix: { 'tb.temp': 'dec', 'tb.fixed': 'dec', 'tb.half': 'dec' },
    task: 'It works in summer. Below zero, all three outputs are wrong, and each for its own reason. Fix the three <code>assign</code> lines.',
    hint: '<code>8\'d5</code> is unsigned, so it drags <code>temp</code> along: write <code>8\'sd5</code>. <code>trim</code> is unsigned too, and has to become a signed number with room for its top bit: <code>$signed({1\'b0, trim})</code>. And <code>&gt;&gt;</code> always brings in zeros.',
    code: `module frost (
  input  wire signed [7:0] temp,    // degrees, -128 to 127
  input  wire        [3:0] trim,    // 0 to 15, added to correct the sensor
  output wire              cold,    // temp is below 5
  output wire signed [8:0] fixed,   // temp plus trim
  output wire signed [7:0] half     // temp / 2, rounded down
);
  assign cold  = temp < 8'd5;
  assign fixed = temp + trim;
  assign half  = temp >> 1;
endmodule

module tb;
  reg  signed [7:0] temp;
  reg         [3:0] trim;
  wire              cold;
  wire signed [8:0] fixed;
  wire signed [7:0] half;

  frost dut (.temp(temp), .trim(trim), .cold(cold), .fixed(fixed), .half(half));

  initial begin
    trim = 3;
    temp = 20;  #1 $display("temp %4d: cold %b, fixed %4d, half %4d", temp, cold, fixed, half);
    temp = 4;   #1 $display("temp %4d: cold %b, fixed %4d, half %4d", temp, cold, fixed, half);
    temp = -20; #1 $display("temp %4d: cold %b, fixed %4d, half %4d", temp, cold, fixed, half);
    $finish;
  end
endmodule
`,
    check(r, code, again) {
      const tb = (test, bad) => `module hidden_tb; reg signed [7:0] t; reg [3:0] m; wire c; wire signed [8:0] f; wire signed [7:0] h; frost u(.temp(t), .trim(m), .cold(c), .fixed(f), .half(h)); integer i, j; reg stop;
initial begin stop = 0; for (i = -128; i < 128 && !stop; i = i + 1) for (j = 0; j < 16 && !stop; j = j + 1) begin t = i; m = j; #1; if (${test}) begin stop = 1; $display("bad: ${bad}); end end if (!stop) $display("ok"); end endmodule`;
      return [
        hidden(again, tb('c !== (i < 5)', 'At %0d degrees, cold is %b.", i, c'), 'cold is right from −128 to 127.'),
        hidden(again, tb('f !== i + j', '%0d plus %0d should be %0d, and fixed says %0d.", i, j, i + j, f'), 'fixed is right for every temperature and every trim.'),
        hidden(again, tb('h !== (i >>> 1)', 'Half of %0d, rounded down, is %0d, and half says %0d.", i, i >>> 1, h'), 'half is right all the way down.'),
      ];
    },
    solution: [["8'd5", "8'sd5"], ['temp + trim', "temp + $signed({1'b0, trim})"], ['temp >> 1', 'temp >>> 1']],
  },

  alarm: {
    file: 'alarm.v',
    view: 'steps',
    task: 'Somebody turns the alarm on while the door is already open, and the siren stays quiet. Step through to see what the block was waiting for. Then fix the line it waits on.',
    hint: 'The block only wakes up when <code>door</code> changes. At 20 ns it\'s <code>armed</code> that changes. <code>@(*)</code> means "anything this block reads".',
    code: `module alarm (
  input  wire door,      // 1 = open
  input  wire armed,
  output reg  siren
);
  always @(door)
    siren = door & armed;
endmodule

module tb;
  reg  door, armed;
  wire siren;

  alarm dut (.door(door), .armed(armed), .siren(siren));

  initial begin
    door = 0; armed = 0;
    #10 door = 1;
    #10 armed = 1;
    #10 $display("door=%b armed=%b siren=%b", door, armed, siren);
    $finish;
  end
endmodule
`,
    check(r, code, again) {
      return [hidden(again, `module hidden_tb; reg d, a; wire s; alarm u(.door(d), .armed(a), .siren(s)); integer i, j; reg stop;
initial begin stop = 0; for (i = 0; i < 4 && !stop; i = i + 1) for (j = 0; j < 4 && !stop; j = j + 1) begin {d, a} = i; #1; {d, a} = j; #1; if (s !== (d & a)) begin stop = 1; $display("bad: From door=%b armed=%b to door=%b armed=%b, and the siren says %b.", i[1], i[0], d, a, s); end end if (!stop) $display("ok"); end endmodule`,
        'The siren is right however you get there: all 16 ways from one state to another.')];
    },
    solution: [['always @(door)', 'always @(*)']],
  },

  parcel: {
    file: 'parcel.v',
    view: 'steps',
    task: 'The parcel arrives at 10 ns and you look at 20. You wait for ever, right beside it. Change one line so that you notice a parcel that\'s already there, and still wait for one that isn\'t.',
    hint: '<code>@(posedge arrived)</code> waits for the moment it goes from 0 to 1, and that moment has passed. <code>wait (arrived)</code> only asks whether it\'s 1.',
    code: `module you (
  input  wire arrived,
  output reg  opened
);
  initial begin
    opened = 0;
    #20;                    // you're in the shower
    @(posedge arrived);
    opened = 1;
    $display("%0t ns: opened the parcel", $time);
  end
endmodule

module tb;
  reg  arrived;
  wire opened;

  you dut (.arrived(arrived), .opened(opened));

  initial begin
    arrived = 0;
    #10 arrived = 1;
    $display("%0t ns: the parcel is at the door", $time);
  end
endmodule
`,
    check(r, code, again) {
      const tb = (t, want) => `module hidden_tb; reg p; wire o; you u(.arrived(p), .opened(o)); initial begin p = 0; #${t} p = 1; end
initial begin #${want - 1}; if (o !== 0) $display("bad: A parcel that comes at ${t} ns was opened before ${want} ns."); else begin #2; if (o !== 1) $display("bad: A parcel that comes at ${t} ns still isn't open at ${want + 1} ns."); else $display("ok"); end $finish; end endmodule`;
      return [hidden(again, tb(10, 20), 'A parcel that\'s already there gets opened at 20 ns, as soon as you look.'),
        hidden(again, tb(50, 50), 'A late one, at 50 ns, gets opened when it comes.')];
    },
    solution: [['@(posedge arrived);', 'wait (arrived);']],
  },

  washer: {
    file: 'washer.v',
    view: 'console',
    task: 'Turn the dial from wash to spin and back to wash, and the pump keeps emptying the drum. Fix the block so that the dial\'s position decides everything, including at position 3, where the machine should be off.',
    hint: 'In <b>wash</b> nobody mentions <code>pump</code>, so it keeps its last value. You could set all three in every branch. It\'s shorter to set all three to 0 on the lines before the <code>case</code>, and let the branches change what they need.',
    code: `module washer (
  input  wire [1:0] dial,
  output reg        motor, heater, pump
);
  always @(*)
    begin
      case (dial)
        2'd0: begin motor = 0; heater = 0; pump = 0; end   // off
        2'd1: begin motor = 1; heater = 1; end             // wash
        2'd2: begin motor = 1; pump = 1; end               // spin
      endcase
    end
endmodule

module tb;
  reg  [1:0] dial;
  wire motor, heater, pump;

  washer dut (.dial(dial), .motor(motor), .heater(heater), .pump(pump));

  initial begin
    $display("dial  motor heater pump");
    dial = 0; #1 $display("  %0d     %b     %b      %b", dial, motor, heater, pump);
    dial = 1; #1 $display("  %0d     %b     %b      %b", dial, motor, heater, pump);
    dial = 2; #1 $display("  %0d     %b     %b      %b", dial, motor, heater, pump);
    dial = 1; #1 $display("  %0d     %b     %b      %b", dial, motor, heater, pump);
    dial = 3; #1 $display("  %0d     %b     %b      %b", dial, motor, heater, pump);
    $finish;
  end
endmodule
`,
    check(r, code, again) {
      const tb = (sig, want, good) => hidden(again, `module hidden_tb; reg [1:0] d; wire motor, heater, pump; washer u(.dial(d), .motor(motor), .heater(heater), .pump(pump)); integer i, j; reg stop;
initial begin stop = 0; for (i = 0; i < 4 && !stop; i = i + 1) for (j = 0; j < 4 && !stop; j = j + 1) begin d = i; #1; d = j; #1; if (${sig} !== (${want})) begin stop = 1; $display("bad: Turn the dial from %0d to %0d, and ${sig} is %b.", i, j, ${sig}); end end if (!stop) $display("ok"); end endmodule`, good);
      return [tb('motor', 'j == 1 || j == 2', 'The motor only depends on the dial.'), tb('heater', 'j == 1', 'So does the heater.'), tb('pump', 'j == 2', 'And the pump.')];
    },
    solution: [['      case (dial)', '      motor = 0; heater = 0; pump = 0;\n      case (dial)']],
  },

  score: {
    file: 'score.v',
    view: 'steps',
    radix: { 'tb.score': 'dec' },
    task: 'At 5 ns the score goes to 1, and the line says 0. Every line is one behind. Leave the counter as it is, and make each line print what <code>score</code> holds once the edge is over.',
    hint: 'Both blocks wake at the same edge, and the new score is still in the queue when <code>$display</code> looks. <code>$strobe</code> takes the same arguments and prints at the very end of the moment.',
    code: `module tb;
  reg       clk = 0;
  reg [3:0] score = 0;

  always #5 clk = ~clk;

  always @(posedge clk)
    score <= score + 1;

  always @(posedge clk)
    $display("%0t ns: the score is %0d", $time, score);

  initial #30 $finish;
endmodule
`,
    check(r, code) {
      const sig = r.signals.find((s) => s.name === 'tb.score'), held = (t) => parseInt(sig?.at.findLast(([u]) => u <= t)?.[1] ?? 'x', 2);
      const lines = said(r).map((t) => t.match(/^(\d+) ns: the score is (\d+)$/)).filter(Boolean);
      const wrong = lines.find(([, t, v]) => held(+t) !== +v), kept = /score\s*<=\s*score\s*\+\s*1/.test(code) && (code.match(/score\s*\+/g) ?? []).length === 1;
      return [
        [lines.length >= 3, lines.length >= 3 ? `${lines.length} lines came out.` : 'There should be a line for each of the three edges.'],
        [!wrong && lines.length > 0, wrong ? `The line for ${wrong[1]} ns says ${wrong[2]}, and the score ends that moment at ${held(+wrong[1])}.` : lines.length ? 'Every line says what the score holds.' : 'No line to look at.'],
        [kept, kept ? 'The counter is as it was.' : 'Keep score <= score + 1 as it is, and don\'t add 1 in the printing.'],
      ];
    },
    solution: [['$display', '$strobe']],
  },

  relay: {
    file: 'relay.v',
    view: 'waves',
    show: ['tb.clk', 'tb.d', 'tb.a', 'tb.b', 'tb.c'],
    task: 'A bit should move one step per clock: from <code>d</code> to <code>a</code>, then <code>b</code>, then <code>c</code>. Look at how it moves instead. Fix it so that it can\'t depend on which block goes first.',
    hint: 'Swapping the blocks around only changes the kind of wrong. With <code>&lt;=</code>, each block reads the old value first, and nobody sees a new one until all three have read.',
    code: `module relay (
  input  wire clk,
  input  wire d,
  output reg  a, b, c
);
  always @(posedge clk) a = d;
  always @(posedge clk) b = a;
  always @(posedge clk) c = b;
endmodule

module tb;
  reg  clk = 0, d = 0;
  wire a, b, c;

  relay dut (.clk(clk), .d(d), .a(a), .b(b), .c(c));

  always #5 clk = ~clk;
  always @(negedge clk) $display("%2d ns: d=%b  a=%b b=%b c=%b", $time, d, a, b, c);

  initial begin
    #12 d = 1;        // up and down away from the clock's edge
    #10 d = 0;
    #20 d = 1;
    #10 d = 0;
    #30 $finish;
  end
endmodule
`,
    check(r, code, again) {
      const mod = code.slice(0, code.indexOf('endmodule')).replace(/\/\/.*/g, ''), bad = /\b[abc]\s*=[^=]/.test(mod);
      return [
        hidden(again, `module hidden_tb; reg clk, d; wire a, b, c; relay u(.clk(clk), .d(d), .a(a), .b(b), .c(c)); reg [15:0] bits; reg [2:0] want; integer i; reg stop;
initial begin stop = 0; bits = 16'b0100_1101_0111_0010; clk = 0; want = 0; for (i = 0; i < 16 && !stop; i = i + 1) begin d = bits[i]; #5 clk = 1; want = {want[1:0], d}; #5 clk = 0; if (i > 2 && {c, b, a} !== want) begin stop = 1; $display("bad: At edge %0d, a b c should be %b %b %b, and they're %b %b %b.", i + 1, want[0], want[1], want[2], a, b, c); end end if (!stop) $display("ok"); $finish; end endmodule`,
          'Sixteen bits went through, one step per clock.'),
        [!bad, bad ? 'Some block still uses =, so the answer depends on who goes first.' : 'Every block uses <=, so it doesn\'t matter who goes first.'],
      ];
    },
    solution: [['a = d', 'a <= d'], ['b = a', 'b <= a'], ['c = b', 'c <= b']],
  },

  votes: {
    file: 'votes.v',
    view: 'console',
    radix: { 'tb.yes': 'dec' },
    task: 'Eight judges press a button, and the count comes out as <code>x</code>. There are two mistakes in the block. Fix the first and the second shows itself.',
    hint: 'What does <code>yes</code> hold before the first judge is counted? Give it a value inside the block, above the loop. Then count how many times the loop goes round.',
    code: `module votes (
  input  wire [7:0] press,
  output reg  [3:0] yes
);
  integer i;

  always @(*)
    begin
      for (i = 0; i < 7; i = i + 1)
        yes = yes + press[i];
    end
endmodule

module tb;
  reg  [7:0] press;
  wire [3:0] yes;

  votes dut (.press(press), .yes(yes));

  initial begin
    press = 8'b0000_0000; #1 $display("%b: %0d said yes", press, yes);
    press = 8'b0010_0110; #1 $display("%b: %0d said yes", press, yes);
    press = 8'b1000_0001; #1 $display("%b: %0d said yes", press, yes);
    press = 8'b1111_1111; #1 $display("%b: %0d said yes", press, yes);
    $finish;
  end
endmodule
`,
    check(r, code, again) {
      return [hidden(again, `module hidden_tb; reg [7:0] p; wire [3:0] y; votes u(.press(p), .yes(y)); integer i; reg stop;
initial begin stop = 0; for (i = 0; i < 512 && !stop; i = i + 1) begin p = i * 37; #1; if (y !== p[0]+p[1]+p[2]+p[3]+p[4]+p[5]+p[6]+p[7]) begin stop = 1; $display("bad: For %b the count is %0d.", p, y); end end if (!stop) $display("ok"); end endmodule`,
        'The count is right for all 256 ways to vote.')];
    },
    solution: [['      for (i = 0; i < 7;', '      yes = 0;\n      for (i = 0; i < 8;']],
  },
};

for (const l of Object.values(labs)) l.code = l.code.trimEnd();

/** A lab's code with its solution's changes made. */
export const solved = (lab) => lab.solution.reduce((s, [from, to]) => { if (!s.includes(from)) throw new Error(`"${from}" isn't in ${lab.file}`); return s.replace(from, to); }, lab.code);
