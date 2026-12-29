// The order things happen inside one moment.
module t;
  reg clk = 0, a = 0, b = 1; reg [3:0] q = 0; wire w = ~a; event go;
  always #5 clk = ~clk;
  always @(posedge clk) begin a <= b; b <= a; q <= q + 1; $display("%0t edge a=%b b=%b w=%b", $time, a, b, w); end
  always @(a or b) $display("%0t moved a=%b b=%b", $time, a, b);
  initial $monitor("%0t monitor q=%0d w=%b", $time, q, w);
  initial begin a = #1 1; $strobe("%0t strobe w=%b", $time, w); #0 $display("after #0 w=%b", w); -> go; end
  initial begin @go $display("%0t go", $time); wait (q == 2) $display("%0t q is 2", $time); end
  initial fork : f
    #3 $display("three");
    #1 $display("one");
    begin #12 disable f; end
    #40 $display("never");
  join
  initial #27 $finish;
endmodule
