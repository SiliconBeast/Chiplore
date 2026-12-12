// SystemVerilog labs. Each one is an editable testbench run by Chiplore's teaching
// simulator (src/lib/sv/) after Verilator has checked it. See docs/sv-course.md.
//
//   design   key in src/lib/sv/designs.js, or null for a testbench with no design
//   goal     how a run is judged:
//              { kind: 'clean' }                 no errors, ends with $finish
//              { kind: 'coverage', min }         ... and every covergroup at min %
//              { kind: 'catch', good, bad }      quiet on the good design, at least
//                                                one error on the broken one
//   show     result panels to open: 'values' (randomized values), 'coverage',
//            'assertions', 'waves', 'flow' (the UVM-lite animation)
//   solution a version that meets the goal (tests/sv/labs.test.js runs both)

export const svLabs = {
  'packet-constraints': {
    file: 'packet_test.sv',
    design: null,
    goal: { kind: 'clean' },
    show: ['values'],
    plot: { x: 'addr', y: 'len', xMax: 63, yMax: 15 },
    task: 'Add constraints to <code>packet</code> until all 200 packets pass the checks, then press Run. The checks at the bottom are the spec; leave them alone.',
    hint: 'You need three rules: a length from 1 to 8, <code>addr + len &lt;= 64</code> so a burst never runs past the end of the 64-byte page, and <code>kind == WRITE -&gt; addr % 4 == 0</code>. The last one uses implication: it only bites when the left side is true.',
    code: `// A bus moves bursts of 1 to 8 bytes inside a 64-byte page.
typedef enum {READ, WRITE} kind_t;

class packet;
  rand kind_t      kind;
  rand bit [5:0]   addr;     // 0 to 63
  rand bit [3:0]   len;      // bytes in the burst

  constraint c_len { len inside {[1:15]}; }
  // TODO: a burst must not run past the end of the page,
  //       and every WRITE starts on a 4-byte boundary.
endclass

module tb;
  initial begin
    packet p = new();
    int bad = 0;
    repeat (200) begin
      if (!p.randomize()) $fatal(1, "randomize() failed");
      // ---- the spec: don't edit below this line ----
      if (p.len < 1 || p.len > 8)             begin bad++; $error("len %0d is out of range", p.len); end
      if (p.addr + p.len > 64)                begin bad++; $error("addr %0d + len %0d runs past the page", p.addr, p.len); end
      if (p.kind == WRITE && p.addr % 4 != 0) begin bad++; $error("WRITE at %0d isn't 4-byte aligned", p.addr); end
      if (bad > 5) $fatal(1, "Too many bad packets, stopping.");
    end
    $display("200 packets, %0d broke the spec", bad);
    $finish;
  end
endmodule`,
    solution: `typedef enum {READ, WRITE} kind_t;

class packet;
  rand kind_t      kind;
  rand bit [5:0]   addr;
  rand bit [3:0]   len;

  constraint c_len  { len inside {[1:8]}; }
  constraint c_page { addr + len <= 64; }
  constraint c_algn { kind == WRITE -> addr % 4 == 0; }
endclass

module tb;
  initial begin
    packet p = new();
    int bad = 0;
    repeat (200) begin
      if (!p.randomize()) $fatal(1, "randomize() failed");
      if (p.len < 1 || p.len > 8)             begin bad++; $error("len %0d is out of range", p.len); end
      if (p.addr + p.len > 64)                begin bad++; $error("addr %0d + len %0d runs past the page", p.addr, p.len); end
      if (p.kind == WRITE && p.addr % 4 != 0) begin bad++; $error("WRITE at %0d isn't 4-byte aligned", p.addr); end
      if (bad > 5) $fatal(1, "Too many bad packets, stopping.");
    end
    $display("200 packets, %0d broke the spec", bad);
    $finish;
  end
endmodule`,
  },

  'fifo-coverage': {
    file: 'fifo_cov_test.sv',
    design: 'fifo',
    goal: { kind: 'coverage', min: 100 },
    show: ['coverage', 'waves'],
    task: 'Run it and look at which bins stay empty. Then change the stimulus, not the covergroup, until coverage reaches 100% in the same 300 cycles.',
    hint: 'Pushes come one cycle in four and pops one in two, so the FIFO drains faster than it fills and rarely gets full. Balance them: <code>push dist {1 := 1, 0 := 1};</code>. Push too hard and it sits full, so the empty bins go hungry instead.',
    code: `// Random push/pop traffic into a 4-entry FIFO, with a covergroup that
// records which situations the test actually reached.
class op;
  rand bit push, pop;
  rand bit [7:0] data;
  constraint c_mix {
    push dist {1 := 1, 0 := 3};   // pushes are rare
    pop  dist {1 := 1, 0 := 1};
  }
endclass

module tb;
  logic clk = 0;
  always #5 clk = ~clk;
  logic rst, push, pop, full, empty;
  logic [7:0] din, dout;

  fifo dut (.clk(clk), .rst(rst), .push(push), .pop(pop), .din(din),
            .dout(dout), .full(full), .empty(empty));

  covergroup cg_fifo @(posedge clk);
    option.at_least = 2;
    cp_level: coverpoint dut.count {
      bins empty   = {0};
      bins partial = {[1:3]};
      bins full    = {4};
    }
    cp_op: coverpoint {push, pop} {
      bins idle      = {2'b00};
      bins pop_only  = {2'b01};
      bins push_only = {2'b10};
      bins both      = {2'b11};
    }
    level_x_op: cross cp_level, cp_op;   // every op at every fill level
  endgroup

  cg_fifo cov = new();

  initial begin
    op o = new();
    rst = 1; push = 0; pop = 0; din = 0;
    repeat (2) @(posedge clk);
    rst <= 0;
    repeat (300) begin
      @(posedge clk);
      if (!o.randomize()) $fatal(1, "randomize() failed");
      push <= o.push; pop <= o.pop; din <= o.data;
    end
    $display("coverage: %0.1f%%", cov.get_coverage());
    $finish;
  end
endmodule`,
    solution: `class op;
  rand bit push, pop;
  rand bit [7:0] data;
  constraint c_mix {
    push dist {1 := 1, 0 := 1};
    pop  dist {1 := 1, 0 := 1};
  }
endclass

module tb;
  logic clk = 0;
  always #5 clk = ~clk;
  logic rst, push, pop, full, empty;
  logic [7:0] din, dout;

  fifo dut (.clk(clk), .rst(rst), .push(push), .pop(pop), .din(din),
            .dout(dout), .full(full), .empty(empty));

  covergroup cg_fifo @(posedge clk);
    option.at_least = 2;
    cp_level: coverpoint dut.count {
      bins empty   = {0};
      bins partial = {[1:3]};
      bins full    = {4};
    }
    cp_op: coverpoint {push, pop} {
      bins idle      = {2'b00};
      bins pop_only  = {2'b01};
      bins push_only = {2'b10};
      bins both      = {2'b11};
    }
    level_x_op: cross cp_level, cp_op;
  endgroup

  cg_fifo cov = new();

  initial begin
    op o = new();
    rst = 1; push = 0; pop = 0; din = 0;
    repeat (2) @(posedge clk);
    rst <= 0;
    repeat (300) begin
      @(posedge clk);
      if (!o.randomize()) $fatal(1, "randomize() failed");
      push <= o.push; pop <= o.pop; din <= o.data;
    end
    $display("coverage: %0.1f%%", cov.get_coverage());
    $finish;
  end
endmodule`,
  },

  'handshake-assert': {
    file: 'handshake_test.sv',
    design: 'producer_bug',
    goal: { kind: 'catch', good: 'producer', bad: 'producer_bug' },
    show: ['assertions', 'waves'],
    task: 'The producer must hold <code>valid</code> and keep <code>data</code> still until the consumer says <code>ready</code>. Write that rule as an assertion in place of the TODO. It should stay quiet on a correct producer and fail on this one.',
    hint: 'Read it as: if valid is up and ready isn\'t, then on the next cycle valid is still up and data hasn\'t changed. In SVA: <code>valid &amp;&amp; !ready |=&gt; valid &amp;&amp; $stable(data)</code>.',
    code: `// A producer offers bytes on a valid/ready handshake. The consumer here is slow:
// it raises ready on about one cycle in four.
module tb;
  logic clk = 0;
  always #5 clk = ~clk;
  logic rst, start, ready, valid;
  logic [7:0] data;

  producer dut (.clk(clk), .rst(rst), .start(start), .ready(ready),
                .valid(valid), .data(data));

  // Data is never X while it's on offer. (This one is already right.)
  a_known: assert property (@(posedge clk) disable iff (rst)
    valid |-> !$isunknown(data));

  // TODO: once valid is up, it stays up, with the same data, until ready.
  // a_hold: assert property (@(posedge clk) disable iff (rst) ...);

  initial begin
    rst = 1; start = 0; ready = 0;
    repeat (2) @(posedge clk);
    rst <= 0;
    repeat (120) begin
      @(posedge clk);
      start <= ($urandom_range(0, 2) == 0);
      ready <= ($urandom_range(0, 3) == 0);
    end
    $finish;
  end
endmodule`,
    solution: `module tb;
  logic clk = 0;
  always #5 clk = ~clk;
  logic rst, start, ready, valid;
  logic [7:0] data;

  producer dut (.clk(clk), .rst(rst), .start(start), .ready(ready),
                .valid(valid), .data(data));

  a_known: assert property (@(posedge clk) disable iff (rst)
    valid |-> !$isunknown(data));

  a_hold: assert property (@(posedge clk) disable iff (rst)
    valid && !ready |=> valid && $stable(data));

  initial begin
    rst = 1; start = 0; ready = 0;
    repeat (2) @(posedge clk);
    rst <= 0;
    repeat (120) begin
      @(posedge clk);
      start <= ($urandom_range(0, 2) == 0);
      ready <= ($urandom_range(0, 3) == 0);
    end
    $finish;
  end
endmodule`,
  },

  'fifo-scoreboard': {
    file: 'fifo_env.sv',
    design: 'fifo_bug',
    goal: { kind: 'catch', good: 'fifo', bad: 'fifo_bug' },
    show: ['flow', 'log', 'waves', 'coverage'],
    flow: { gen: 'gen2drv', mon: 'mon2sb' },
    task: 'The scoreboard only prints what it sees. Finish <code>write()</code> so it keeps its own copy of the FIFO in a queue and compares every value that comes out. A good scoreboard stays quiet on a correct FIFO and complains about this one.',
    hint: 'On an accepted push, <code>expected.push_back(t.data)</code>. On a pop from a non-empty FIFO, <code>pop_front()</code> the expected value and compare it with <code>t.dout</code>. A push is accepted when the FIFO isn\'t full, or when a pop frees a slot in the same cycle; use the <code>full</code> and <code>empty</code> the monitor recorded.',
    code: `// A small class-based testbench in the UVM style, without the UVM library:
// generator -> mailbox -> driver -> FIFO -> monitor -> mailbox -> scoreboard.

interface fifo_if (input logic clk);
  logic rst, push, pop, full, empty;
  logic [7:0] din, dout;
endinterface

class txn;                        // one cycle of traffic
  rand bit       push, pop;
  rand bit [7:0] data;
  bit      [7:0] dout;            // filled in by the monitor
  bit            full, empty;
  constraint c_mix { push dist {1 := 3, 0 := 1}; pop dist {1 := 1, 0 := 1}; }
endclass

class generator;
  mailbox #(txn) out;
  int n;
  function new(mailbox #(txn) out, int n); this.out = out; this.n = n; endfunction
  task run();
    repeat (n) begin
      txn t = new();
      if (!t.randomize()) $fatal(1, "randomize() failed");
      out.put(t);
    end
  endtask
endclass

class driver;                     // the only class that writes pins
  virtual fifo_if vif;
  mailbox #(txn) in;
  function new(virtual fifo_if vif, mailbox #(txn) in); this.vif = vif; this.in = in; endfunction
  task run();
    txn t;
    forever begin
      in.get(t);
      @(posedge vif.clk);
      vif.push <= t.push; vif.pop <= t.pop; vif.din <= t.data;
    end
  endtask
endclass

class monitor;                    // only reads pins, never drives
  virtual fifo_if vif;
  mailbox #(txn) out;
  function new(virtual fifo_if vif, mailbox #(txn) out); this.vif = vif; this.out = out; endfunction
  task run();
    forever begin
      @(posedge vif.clk);
      if (!vif.rst && (vif.push || vif.pop)) begin
        txn t = new();
        t.push = vif.push; t.pop = vif.pop; t.data = vif.din;
        t.dout = vif.dout; t.full = vif.full; t.empty = vif.empty;
        out.put(t);
      end
    end
  endtask
endclass

class scoreboard;
  mailbox #(txn) in;
  bit [7:0] expected[$];          // what should be in the FIFO, oldest first
  int checked, errors;
  function new(mailbox #(txn) in); this.in = in; endfunction

  function void write(txn t);
    // TODO: keep 'expected' in step with the FIFO and check every pop.
    if (t.pop && !t.empty) $display("popped %h", t.dout);
  endfunction

  task run();
    txn t;
    forever begin in.get(t); write(t); end
  endtask
endclass

class env;
  generator gen; driver drv; monitor mon; scoreboard sb;
  mailbox #(txn) gen2drv, mon2sb;
  function new(virtual fifo_if vif);
    gen2drv = new(); mon2sb = new();
    gen = new(gen2drv, 60);
    drv = new(vif, gen2drv);
    mon = new(vif, mon2sb);
    sb  = new(mon2sb);
  endfunction
  task run();
    fork drv.run(); mon.run(); sb.run(); join_none
    gen.run();
    wait (gen2drv.num() == 0);
    repeat (3) @(posedge drv.vif.clk);
    $display("scoreboard: %0d pops checked, %0d errors", sb.checked, sb.errors);
  endtask
endclass

module tb;
  logic clk = 0;
  always #5 clk = ~clk;
  fifo_if bus (clk);
  fifo dut (.clk(clk), .rst(bus.rst), .push(bus.push), .pop(bus.pop), .din(bus.din),
            .dout(bus.dout), .full(bus.full), .empty(bus.empty));
  initial begin
    env e = new(bus);
    bus.rst = 1; bus.push = 0; bus.pop = 0; bus.din = 0;
    repeat (2) @(posedge clk);
    bus.rst <= 0;
    e.run();
    $finish;
  end
endmodule`,
    solution: null, // filled below: same file with write() finished
  },
};

svLabs['fifo-scoreboard'].solution = svLabs['fifo-scoreboard'].code.replace(
  `  function void write(txn t);
    // TODO: keep 'expected' in step with the FIFO and check every pop.
    if (t.pop && !t.empty) $display("popped %h", t.dout);
  endfunction`,
  `  function void write(txn t);
    if (t.pop && !t.empty) begin
      bit [7:0] want = expected.pop_front();
      checked++;
      if (t.dout !== want) begin
        errors++;
        $error("popped %h, expected %h", t.dout, want);
      end
    end
    if (t.push && (!t.full || t.pop)) expected.push_back(t.data);
  endfunction`,
);

/** The UVM-lite lesson's demo: the finished testbench on the correct FIFO. */
export const uvmDemo = { src: svLabs['fifo-scoreboard'].solution, design: 'fifo' };
