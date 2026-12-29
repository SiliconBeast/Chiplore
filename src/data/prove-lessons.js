// The designs in the formal verification lessons. They live here because the text, the figures and the
// benches in a lesson all use the same ones. tests/formal/ checks that each does what its lesson says.
export const dial = `// A dial for the oven, 0 to 47. Turning fast moves it by 3.
module dial (
  input  wire       clk,
  input  wire       rst,
  input  wire       up,
  input  wire       down,
  input  wire       fast,
  output reg  [5:0] n
);
  wire [5:0] step = fast ? 3 : 1;
  always @(posedge clk)
    if (rst) n <= 0;
    else if (up && !down && n != 47) n <= n + step;
    else if (down && !up) n <= (n < step) ? 0 : n - step;
endmodule
`;
export const dialRules = `initial assume (rst);

always @(posedge clk) if (!rst) begin
  limit: assert (n <= 47);
end
`;

export const till = `// A money box. It takes coins of 1 or 2 and opens at 10 or more.
module till (
  input  wire       clk,
  input  wire       rst,
  input  wire       one,
  input  wire       two,
  output reg  [3:0] sum,
  output wire       open
);
  assign open = (sum >= 10);
  always @(posedge clk)
    if (rst || open) sum <= 0;
    else             sum <= sum + one + (two << 1);
endmodule
`;
export const tillRules = `initial assume (rst);

always @(posedge clk) if (!rst) begin
  small: assert (sum <= 11);
  if (sum == 14) lots: assert (open);
end
`;

export const ring = `// Two pointers chase each other round a ring of 32.
// The writer may be ahead by up to 4.
module ring (
  input  wire clk,
  input  wire rst,
  input  wire put,
  input  wire get,
  output wire full
);
  reg  [4:0] w, r;
  wire [4:0] used = w - r;
  assign full = (used == 4);
  always @(posedge clk)
    if (rst) begin w <= 0; r <= 0; end
    else begin
      if (put && !full)     w <= w + 1;
      if (get && used != 0) r <= r + 1;
    end
endmodule
`;
export const ringRules = `initial assume (rst);

always @(posedge clk) if (!rst) begin
  sane: assert (used != 28);
end
`;

export const maxA = `module bigger (
  input  wire [7:0] a,
  input  wire [7:0] b,
  output wire [7:0] y
);
  assign y = (a > b) ? a : b;
endmodule
`;
export const maxB = `// If a - b comes out negative, b was the bigger one.
module bigger (
  input  wire [7:0] a,
  input  wire [7:0] b,
  output wire [7:0] y
);
  wire [7:0] d = a - b;
  assign y = d[7] ? b : a;
endmodule
`;
export const grayA = `module gray (input wire clk, input wire rst, input wire en, output wire [3:0] g);
  reg [3:0] n;
  always @(posedge clk) if (rst) n <= 0; else if (en) n <= n + 1;
  assign g = n ^ (n >> 1);
endmodule
`;
export const grayB = `module gray (input wire clk, input wire rst, input wire en, output reg [3:0] g);
  wire [3:0] b = {g[3], ^g[3:2], ^g[3:1], ^g}, next = b + 1;
  always @(posedge clk) if (rst) g <= 0; else if (en) g <= next ^ (next >> 1);
endmodule
`;

export const gate = `// The barrier of a car park.
module barrier (
  input  wire clk,
  input  wire rst,
  input  wire ticket,
  input  wire up,         // the arm is all the way up
  input  wire car_gone,
  input  wire down,       // the arm is all the way down
  output wire motor
);
  localparam CLOSED = 0, LIFT = 1, OPEN = 2, LOWER = 3;
  reg [1:0] state;
  always @(posedge clk)
    if (rst) state <= CLOSED;
    else case (state)
      CLOSED: if (ticket)   state <= LIFT;
      LIFT:   if (up)       state <= OPEN;
      OPEN:   if (car_gone) state <= LOWER;
      LOWER:  if (down)     state <= CLOSED;
    endcase
  assign motor = (state == LIFT) || (state == LOWER);
endmodule
`;
