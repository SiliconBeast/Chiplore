// Gates, strengths, delays that swallow a pulse, and a user-defined primitive.
primitive mux(output o, input s, input a, input b); table 0 0 ? : 0; 0 1 ? : 1; 1 ? 0 : 0; 1 ? 1 : 1; x 0 0 : 0; x 1 1 : 1; endtable endprimitive
module t;
  reg e1 = 0, e2 = 0, d = 0, s = 1'bx; tri1 bus; wire slow, g, m, weak; wand wa;
  bufif1 (bus, 1'b0, e1); bufif1 (bus, 1'b1, e2);
  assign #5 slow = d; nand #(2, 3) (g, d, 1'b1); mux u (m, s, d, 1'b1);
  assign (weak0, weak1) weak = 1; assign weak = d; assign wa = 1; assign wa = d;
  always @(slow) $display("%0t slow=%b", $time, slow);
  always @(g) $display("%0t g=%b", $time, g);
  initial begin
    #1 $display("%b %v %b %b", bus, bus, weak, wa); e1 = 1; #1 $display("%b", bus); e2 = 1; #1 $display("%b", bus); e1 = 0; e2 = 0;
    #10 d = 1; #3 d = 0; #10 d = 1; #1 $display("%b %b %b", m, weak, wa); #10 s = 1; d = 0; #1 $display("%b", m);
  end
endmodule
