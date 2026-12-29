// Widths, signs and unknown bits in expressions.
module t;
  reg [3:0] a = 4'd12, b = 4'd7; reg signed [3:0] s = -4'sd3; reg [7:0] w; reg [3:0] u = 4'b1x0z;
  initial begin
    w = a + b; $display("%0d", w);
    w = {a + b}; $display("%0d", w);
    w = s; $display("%b %0d", w, w);
    w = s + a; $display("%b", w);
    $display("%0d %0d %0d", s / 2, s % 2, -7 / 2);
    $display("%b %b %b", s >>> 1, s >> 1, s <<< 1);
    $display("%b %b %b %b", u & 4'b0011, u | 4'b0011, u ^ 4'b0011, ~u);
    $display("%b %b %b", &u, |u, ^u);
    $display("%b %b %b %b", u == 4'b1x0z, u === 4'b1x0z, u != 4'b0000, u !== 4'b1x0z);
    $display("%b %b", s < 0, $signed(a) < 0);
    $display("%b", u ? 4'b1010 : 4'b1001);
    $display("%b", 1'bx ? 4'b1010 : 4'b1001);
    $display("%0d %0d", 2 ** 10, 4'd3 ** 2);
    $display("%h %o %d|%0d|%5d|%e", 16'hbeef, 8'o17, a, a, 32'd42, 1.5);
    $display("%b %b", {2{2'b10}}, {a[1:0], b[3 -: 2]});
  end
endmodule
