// Starting points for the free bench (/prove/bench/). The first one of each mode opens by itself.
export const examples = {
  prove: [
    {
      name: 'A counter with a limit',
      files: [`// Counts packets, up to 9.
module counter (
  input  wire       clk,
  input  wire       rst,
  input  wire       add,
  input  wire       drop,
  output reg  [3:0] n
);
  always @(posedge clk)
    if (rst)                n <= 0;
    else if (add && n != 9) n <= n + 1;
    else if (drop)          n <= n - 1;
endmodule
`, `// The design starts in reset. Before it, registers hold anything.
initial assume (rst);

always @(posedge clk) if (!rst) begin
  limit: assert (n <= 9);
  full:  cover  (n == 9);
end
`],
    },
    {
      name: 'A queue',
      files: [`// Where the next write and the next read go. Eight places.
module queue (
  input  wire clk,
  input  wire rst,
  input  wire push,
  input  wire pop,
  output wire full,
  output wire empty
);
  reg [3:0] wp, rp;   // one bit more than the address
  assign empty = (wp == rp);
  assign full  = (wp[2:0] == rp[2:0]) && (wp[3] != rp[3]);
  always @(posedge clk)
    if (rst) {wp, rp} <= 0;
    else begin
      if (push && !full)  wp <= wp + 1;
      if (pop  && !empty) rp <= rp + 1;
    end
endmodule
`, `initial assume (rst);

wire [3:0] used = wp - rp;
always @(posedge clk) if (!rst) begin
  room:     assert (used <= 8);
  not_both: assert (!(full && empty));
  fills_up: cover  (full);
end
`],
    },
    {
      name: 'Nothing yet',
      files: [`module mine (
  input  wire clk,
  input  wire rst,
  input  wire d,
  output reg  q
);
  always @(posedge clk)
    if (rst) q <= 0;
    else     q <= d;
endmodule
`, `initial assume (rst);

always @(posedge clk) if (!rst && !$past(rst)) begin
  follows: assert (q == $past(d));
end
`],
    },
  ],
  match: [
    {
      name: 'Two ways to pick the bigger one',
      files: [`module bigger (
  input  wire [7:0] a,
  input  wire [7:0] b,
  output wire [7:0] y
);
  assign y = (a > b) ? a : b;
endmodule
`, `module bigger (
  input  wire [7:0] a,
  input  wire [7:0] b,
  output wire [7:0] y
);
  wire [7:0] d = a - b;
  assign y = d[7] ? b : a;   // negative, so b was bigger?
endmodule
`],
    },
    {
      name: 'A Gray counter, twice',
      files: [`// Counts in binary and converts on the way out.
module gray (
  input  wire       clk,
  input  wire       rst,
  input  wire       en,
  output wire [3:0] g
);
  reg [3:0] n;
  always @(posedge clk)
    if (rst)     n <= 0;
    else if (en) n <= n + 1;
  assign g = n ^ (n >> 1);
endmodule
`, `// Keeps the Gray code itself, and converts to add one.
module gray (
  input  wire       clk,
  input  wire       rst,
  input  wire       en,
  output reg  [3:0] g
);
  wire [3:0] b    = {g[3], ^g[3:2], ^g[3:1], ^g};
  wire [3:0] next = b + 1;
  always @(posedge clk)
    if (rst)     g <= 0;
    else if (en) g <= next ^ (next >> 1);
endmodule
`],
    },
  ],
  fsm: [
    {
      name: 'A traffic light',
      files: [`module light (
  input  wire       clk,
  input  wire       rst,
  input  wire       car,
  output wire [2:0] lamps
);
  localparam RED = 0, GREEN = 1, AMBER = 2;
  reg [1:0] state;
  reg [2:0] t;
  always @(posedge clk)
    if (rst) begin state <= RED; t <= 0; end
    else begin
      t <= t + 1;
      case (state)
        RED:     if (car && t >= 3)  begin state <= GREEN; t <= 0; end
        GREEN:   if (!car || t == 7) begin state <= AMBER; t <= 0; end
        AMBER:   if (t == 1)         begin state <= RED;   t <= 0; end
        default: state <= RED;
      endcase
    end
  assign lamps = {state == RED, state == AMBER, state == GREEN};
endmodule
`],
    },
    {
      name: 'Find 1101 in a stream of bits',
      files: [`module detect (
  input  wire clk,
  input  wire rst,
  input  wire bit_in,
  output wire found
);
  localparam NONE = 0, GOT1 = 1, GOT11 = 2, GOT110 = 3, YES = 4;
  reg [2:0] state;
  always @(posedge clk)
    if (rst) state <= NONE;
    else case (state)
      NONE:    state <= bit_in ? GOT1  : NONE;
      GOT1:    state <= bit_in ? GOT11 : NONE;
      GOT11:   state <= bit_in ? GOT11 : GOT110;
      GOT110:  state <= bit_in ? YES   : NONE;
      YES:     state <= bit_in ? GOT11 : NONE;
      default: state <= NONE;
    endcase
  assign found = (state == YES);
endmodule
`],
    },
  ],
};
