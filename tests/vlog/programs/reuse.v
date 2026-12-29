// Parameters, generate, functions, tasks and a memory.
module cell1 #(parameter W = 2, parameter [W-1:0] INIT = 1) (input [W-1:0] d, output [W-1:0] q); assign q = d ^ INIT; endmodule
module t;
  localparam N = 4; genvar g; wire [N*3-1:0] y; reg [2:0] x = 5; reg [7:0] mem [0:3]; integer i;
  generate for (g = 0; g < N; g = g + 1) begin : row
    if (g % 2) cell1 #(.W(3), .INIT(g)) c (.d(x), .q(y[g*3 +: 3])); else cell1 #(3) c (x, y[g*3 +: 3]);
  end endgenerate
  function automatic integer fact(input integer n); fact = n < 2 ? 1 : n * fact(n - 1); endfunction
  task swap(inout [7:0] p, inout [7:0] q); reg [7:0] k; begin k = p; p = q; q = k; #2; end endtask
  initial begin
    #1 $display("%b", y); $display("%b %m", row[1].genblk1.c.q); $display("%0d", fact(6));
    for (i = 0; i < 4; i = i + 1) mem[i] = i * 17;
    swap(mem[0], mem[3]); $display("%h %h %h %h at %0t", mem[0], mem[1], mem[2], mem[3], $time);
    casez (8'b0110_1100) 8'b1???_????: $display("top"); 8'b01??_????: $display("second"); default: $display("none"); endcase
    repeat (3) $write("."); $write("\n");
  end
endmodule
