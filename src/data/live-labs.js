// The two live figures of unit 2: what each one starts with, and what to try on it.
// `answer` meets every goal. tests/fpga/live-labs.test.js runs both.
import { W, H, LINE } from '../lib/fpga/monitor.js';

/** A receiver and a transmitter, ready made: the learner builds their own in the serial console project. */
export const SERIAL = `// Reads bytes off rx. got is 1 for one clock when a new one is in data.
module serial_in #(parameter CLKS = 104) (
  input  wire clk, input wire rx,
  output reg  got = 0, output reg [7:0] data = 0
);
  reg  [1:0] safe = 2'b11;
  reg [15:0] wait_for = 0;
  reg  [3:0] left = 0;
  always @(posedge clk) begin
    safe <= {safe[0], rx};
    got  <= 0;
    if (left == 0) begin
      if (!safe[1]) begin left <= 10; wait_for <= CLKS / 2 - 1; end
    end else if (wait_for != 0) wait_for <= wait_for - 1;
    else begin
      wait_for <= CLKS - 1;
      left     <= left - 1;
      if (left == 10 && safe[1]) left <= 0;
      else if (left == 1) got <= safe[1];
      else if (left != 10) data <= {safe[1], data[7:1]};
    end
  end
endmodule

// Sends data over tx when send is 1.
module serial_out #(parameter CLKS = 104) (
  input  wire clk, input wire send, input wire [7:0] data,
  output wire tx, output wire busy
);
  reg  [9:0] frame = 10'h3ff;
  reg [15:0] n = 0;
  reg  [3:0] left = 0;
  assign tx   = frame[0];
  assign busy = left != 0;
  always @(posedge clk)
    if (!busy) begin
      if (send) begin frame <= {1'b1, data, 1'b0}; left <= 10; n <= 0; end
    end else if (n == CLKS - 1) begin
      n <= 0; left <= left - 1; frame <= {1'b1, frame[9:1]};
    end else n <= n + 1;
endmodule
`;

const top = (clks, reply) => `module talk #(parameter CLKS = ${clks}) (
  input  wire clk,
  input  wire rx,
  output wire tx
);
  wire       got;      // 1 for one clock when a letter is in
  wire [7:0] letter;

  serial_in  #(.CLKS(CLKS)) in  (.clk(clk), .rx(rx),
                                 .got(got), .data(letter));

  ${reply}

  serial_out #(.CLKS(CLKS)) out (.clk(clk), .send(got), .data(reply),
                                 .tx(tx), .busy());
endmodule`;
const lower = (b) => b >= 97 && b <= 122;
const sentAny = (t, b) => t.sent.some((s) => s.byte === b);

export const TALK = {
  file: 'talk.v', top: 'talk', lib: SERIAL,
  ports: { clk: ['input', 1], rx: ['input', 1], tx: ['output', 1] },
  code: top(104, 'wire [7:0] reply = letter;'),
  goals: [
    { id: 'upper', say: 'Type in small letters and get capitals back.', hint: 'a is 97 and A is 65. The same goes for every other pair: 32 apart.',
      met: (t) => t.got.some((g) => g.ok && lower(g.byte + 32) && sentAny(t, g.byte + 32) && !sentAny(t, g.byte)) },
    { id: 'answer', say: 'Make it answer <code>?</code> with <code>!</code>, and leave the rest alone.', hint: 'Verilog lets you write a character as a string: letter == "?".',
      met: (t) => sentAny(t, 63) && !sentAny(t, 33) && t.got.some((g) => g.ok && g.byte === 33) && t.got.some((g) => g.ok && g.byte !== 33) },
    { id: 'slow', say: 'Bring the terminal and your chip together at 57,600.', hint: 'The clock is 12 MHz, and both ends have to change. Then type a word.',
      met: (t) => { const got = t.got.slice(-3), sent = t.sent.slice(-3); return t.baud === 57_600 && got.length === 3 && got.every((g, i) => g.ok && [0, 32, 30].includes(sent[i].byte - g.byte)); } },
  ],
  answer: top(208, `wire       small = letter >= "a" && letter <= "z";
  wire [7:0] reply = letter == "?" ? "!" : small ? letter - 8'd32 : letter;`),
};

const screen = (front, sync, back, extra, colour) => `module screen (
  input  wire       clk,
  output wire       hsync, vsync,
  output wire [5:0] rgb        // two bits each: red, green, blue
);
  localparam FRONT = ${front}, SYNC = ${sync}, BACK = ${back};    // 80 + 20 = 100
  localparam LINE  = 80 + FRONT + SYNC + BACK;

  reg [6:0] x = 0, y = 0;
${extra}
  always @(posedge clk)
    if (x == LINE - 1) begin
      x <= 0;
      y <= (y == 65) ? 0 : y + 1;
    end else
      x <= x + 1;

  assign hsync = ~(x >= 80 + FRONT && x < 80 + FRONT + SYNC);
  assign vsync = ~(y >= 61 && y < 63);

  wire on = x < 80 && y < 60;
${colour}
endmodule`;
const px = (f, x, y) => f.px[y * W + x];
const WHITE = 63;
export const SCREEN = {
  file: 'screen.v', top: 'screen',
  ports: { clk: ['input', 1], hsync: ['output', 1], vsync: ['output', 1], rgb: ['output', 6] },
  code: screen(2, 12, 6, '', "  assign rgb  = on ? {2'b01, y[5:4], x[6:5]} : 0;"),
  goals: [
    { id: 'frame', say: 'Draw a white line, one pixel wide, round the edge of the picture.', hint: 'The first column is x == 0. What\'s the last one?',
      met: (m) => { const f = m.frame, s = m.state(); if (!f || !s.ok || s.odd) return false;
        for (let x = 0; x < W; x++) if (px(f, x, 0) !== WHITE || px(f, x, H - 1) !== WHITE) return false;
        for (let y = 0; y < H; y++) if (px(f, 0, y) !== WHITE || px(f, W - 1, y) !== WHITE) return false;
        for (let x = 1; x < W - 1; x++) if (px(f, x, 1) === WHITE && px(f, x, 2) === WHITE) return false;
        return px(f, 1, 30) !== WHITE && px(f, W - 2, 30) !== WHITE; } },
    { id: 'move', say: 'Make something move.', hint: 'Add a register that steps once a frame, when x and y are both at their last value, and use it in the colour.',
      met: (m) => m.moved >= 5 },
    { id: 'slide', say: 'Slide the whole picture 5 pixels to the left, without touching the colours.', hint: 'The monitor times everything from hsync. Send the pulse later, and keep the line at 100 clocks.',
      // Five black columns on the right, the picture up to them, and the rest off the left edge.
      met: (m) => { const f = m.frame, s = m.state(); if (!f || !s.ok || f.line !== LINE || !f.stray) return false;
        for (let y = 0; y < H; y++) { for (let x = W - 5; x < W; x++) if (px(f, x, y)) return false; }
        let lit = 0; for (let y = 0; y < H; y++) if (px(f, W - 6, y)) lit += 1;
        return lit > H / 2; } },
  ],
  answer: {
    first: screen(2, 12, 6, `  reg [6:0] move = 0;
  always @(posedge clk) if (x == LINE - 1 && y == 65) move <= move + 1;
`, `  wire edge_px = x == 0 || x == 79 || y == 0 || y == 59;
  wire [6:0] bar = x + move;
  assign rgb  = !on ? 0 : edge_px ? 6'h3f : {2'b01, y[5:4], bar[5:4]};`),
    slide: screen(7, 12, 1, '', "  assign rgb  = on ? {2'b01, y[5:4], x[6:5]} : 0;"),
  },
};
