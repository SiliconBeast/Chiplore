// Your CPU on a board, running C. The program is riscv-c/programs/mandel.c, compiled by gcc.
// Its bytes sit in the ROM below, and it has 4 KB of real memory for its variables and its stack.
// To keep this file short there's no bus here: a serial line and five LEDs hang straight on the
// CPU. Your chip from the last unit does it properly.
module c_board (
  input  wire       clk,     // 460,800 Hz: 460,800 clocks a second
  input  wire       rst,
  output reg  [4:0] led,     // which row it's drawing
  output wire       tx       // 57600 baud
);
  wire [31:0] pc, addr, wdata, done_pc;
  wire [3:0]  wstrb;
  wire        valid, we, busy, done;
  reg  [31:0] instr, rdata;

  // When the program is over it jumps to itself. After a second or so of that, start again.
  reg  [31:0] was;
  reg  [18:0] idle;
  wire        again = &idle;
  always @(posedge clk)
    if (rst || again) begin
      idle <= 19'd0;
      was  <= 32'd0;
    end else if (done) begin
      idle <= (done_pc == was) ? idle + 19'd1 : 19'd0;
      was  <= done_pc;
    end

  // A character goes out if the line is free. If it isn't, the CPU waits.
  wire io    = valid && addr[12];
  wire send  = io && we && addr[5:4] == 2'd0;
  wire stall = send && busy;
  board_tx line (.clk(clk), .rst(rst), .start(send), .data(wdata[7:0]), .tx(tx), .busy(busy));
  always @(posedge clk)
    if (rst)                                 led <= 5'd0;
    else if (io && we && addr[5:4] == 2'd2)  led <= wdata[4:0];

  rv32i_cpu cpu (.clk(clk), .rst(rst || again), .stall(stall), .irq(1'b0), .pc(pc), .instr(instr),
                 .mem_valid(valid), .mem_we(we), .mem_addr(addr), .mem_wdata(wdata), .mem_wstrb(wstrb),
                 .mem_rdata(rdata), .done(done), .done_pc(done_pc), .rd_we(), .rd(), .rd_data());

  // The data memory: four lanes, a byte wide each. The memory blocks on these chips only answer on
  // a clock edge, and your CPU wants its answer within the clock. So they get the falling edge,
  // halfway through. At this speed there's plenty of time on both sides of it.
  reg [7:0] lane0 [0:1023];
  reg [7:0] lane1 [0:1023];
  reg [7:0] lane2 [0:1023];
  reg [7:0] lane3 [0:1023];
  wire       ram = !rst && valid && we && addr[13];
  wire [9:0] at  = addr[11:2];
  always @(posedge clk) if (ram && wstrb[0]) lane0[at] <= wdata[7:0];
  always @(posedge clk) if (ram && wstrb[1]) lane1[at] <= wdata[15:8];
  always @(posedge clk) if (ram && wstrb[2]) lane2[at] <= wdata[23:16];
  always @(posedge clk) if (ram && wstrb[3]) lane3[at] <= wdata[31:24];
  always @(negedge clk) rdata <= {lane3[at], lane2[at], lane1[at], lane0[at]};
  initial begin
    // DATA from mandel.c
    lane0[0] = 8'd32; lane1[0] = 8'd46; lane2[0] = 8'd58; lane3[0] = 8'd45;
    lane0[1] = 8'd61; lane1[1] = 8'd43; lane2[1] = 8'd42; lane3[1] = 8'd35;
    lane0[2] = 8'd37; lane1[2] = 8'd64; lane2[2] = 8'd0; lane3[2] = 8'd0;
    // end
  end

  always @(*)
    case (pc[11:2])
      // ROM from mandel.c
      10'd0: instr = 32'h00003117;   // auipc sp, 0x3
      10'd1: instr = 32'h00010113;   // addi sp, sp, 0
      10'd2: instr = 32'h008000ef;   // jal ra, 0x10
      10'd3: instr = 32'h0000006f;   // jal zero, 0xc
      10'd4: instr = 32'hfb010113;   // addi sp, sp, -80
      10'd5: instr = 32'h000017b7;   // lui a5, 0x1
      10'd6: instr = 32'h03812423;   // sw s8, 40(sp)
      10'd7: instr = 32'h02078793;   // addi a5, a5, 32
      10'd8: instr = 32'h00002c37;   // lui s8, 0x2
      10'd9: instr = 32'h03412c23;   // sw s4, 56(sp)
      10'd10: instr = 32'h03512a23;   // sw s5, 52(sp)
      10'd11: instr = 32'h03612823;   // sw s6, 48(sp)
      10'd12: instr = 32'h03712623;   // sw s7, 44(sp)
      10'd13: instr = 32'h03912223;   // sw s9, 36(sp)
      10'd14: instr = 32'h04112623;   // sw ra, 76(sp)
      10'd15: instr = 32'h04812423;   // sw s0, 72(sp)
      10'd16: instr = 32'h04912223;   // sw s1, 68(sp)
      10'd17: instr = 32'h05212023;   // sw s2, 64(sp)
      10'd18: instr = 32'h03312e23;   // sw s3, 60(sp)
      10'd19: instr = 32'h03a12023;   // sw s10, 32(sp)
      10'd20: instr = 32'h01b12e23;   // sw s11, 28(sp)
      10'd21: instr = 32'hb0000a93;   // addi s5, zero, -1280
      10'd22: instr = 32'h00000c93;   // addi s9, zero, 0
      10'd23: instr = 32'h01b00b13;   // addi s6, zero, 27
      10'd24: instr = 32'h00001a37;   // lui s4, 0x1
      10'd25: instr = 32'h000c0c13;   // addi s8, s8, 0
      10'd26: instr = 32'h30000b93;   // addi s7, zero, 768
      10'd27: instr = 32'h00f12623;   // sw a5, 12(sp)
      10'd28: instr = 32'hfffff9b7;   // lui s3, 0xfffff
      10'd29: instr = 32'h70098993;   // addi s3, s3, 1792
      10'd30: instr = 32'h00000d13;   // addi s10, zero, 0
      10'd31: instr = 32'h00000493;   // addi s1, zero, 0
      10'd32: instr = 32'h00000913;   // addi s2, zero, 0
      10'd33: instr = 32'h00000413;   // addi s0, zero, 0
      10'd34: instr = 32'h00000d93;   // addi s11, zero, 0
      10'd35: instr = 32'h00040593;   // addi a1, s0, 0
      10'd36: instr = 32'h000d8513;   // addi a0, s11, 0
      10'd37: instr = 32'h0e8000ef;   // jal ra, 0x17c
      10'd38: instr = 32'h41f55413;   // srai s0, a0, 31
      10'd39: instr = 32'h1ff47413;   // andi s0, s0, 511
      10'd40: instr = 32'h00a40433;   // add s0, s0, a0
      10'd41: instr = 32'h41a487b3;   // sub a5, s1, s10
      10'd42: instr = 32'h01378db3;   // add s11, a5, s3
      10'd43: instr = 32'h40945413;   // srai s0, s0, 9
      10'd44: instr = 32'h00190913;   // addi s2, s2, 1
      10'd45: instr = 32'h000d8593;   // addi a1, s11, 0
      10'd46: instr = 32'h000d8513;   // addi a0, s11, 0
      10'd47: instr = 32'h01540433;   // add s0, s0, s5
      10'd48: instr = 32'h0b690a63;   // beq s2, s6, 0x174
      10'd49: instr = 32'h0b8000ef;   // jal ra, 0x17c
      10'd50: instr = 32'h00050493;   // addi s1, a0, 0
      10'd51: instr = 32'h00040593;   // addi a1, s0, 0
      10'd52: instr = 32'h00040513;   // addi a0, s0, 0
      10'd53: instr = 32'h0a8000ef;   // jal ra, 0x17c
      10'd54: instr = 32'h40a4d493;   // srai s1, s1, 10
      10'd55: instr = 32'h40a55d13;   // srai s10, a0, 10
      10'd56: instr = 32'h01a486b3;   // add a3, s1, s10
      10'd57: instr = 32'hfada54e3;   // bge s4, a3, 0x8c
      10'd58: instr = 32'h00300593;   // addi a1, zero, 3
      10'd59: instr = 32'h00090513;   // addi a0, s2, 0
      10'd60: instr = 32'h0b0000ef;   // jal ra, 0x1a0
      10'd61: instr = 32'h00ac0533;   // add a0, s8, a0
      10'd62: instr = 32'h00054783;   // lbu a5, 0(a0)
      10'd63: instr = 32'h00fa2023;   // sw a5, 0(s4)
      10'd64: instr = 32'h03098993;   // addi s3, s3, 48
      10'd65: instr = 32'hf7799ae3;   // bne s3, s7, 0x78
      10'd66: instr = 32'h000017b7;   // lui a5, 0x1
      10'd67: instr = 32'h00d00713;   // addi a4, zero, 13
      10'd68: instr = 32'h00e7a023;   // sw a4, 0(a5)
      10'd69: instr = 32'h00a00713;   // addi a4, zero, 10
      10'd70: instr = 32'h00e7a023;   // sw a4, 0(a5)
      10'd71: instr = 32'h00c12783;   // lw a5, 12(sp)
      10'd72: instr = 32'h06aa8a93;   // addi s5, s5, 106
      10'd73: instr = 32'h0197a023;   // sw s9, 0(a5)
      10'd74: instr = 32'h001c8c93;   // addi s9, s9, 1
      10'd75: instr = 32'h01800793;   // addi a5, zero, 24
      10'd76: instr = 32'hf4fc90e3;   // bne s9, a5, 0x70
      10'd77: instr = 32'h04c12083;   // lw ra, 76(sp)
      10'd78: instr = 32'h04812403;   // lw s0, 72(sp)
      10'd79: instr = 32'h04412483;   // lw s1, 68(sp)
      10'd80: instr = 32'h04012903;   // lw s2, 64(sp)
      10'd81: instr = 32'h03c12983;   // lw s3, 60(sp)
      10'd82: instr = 32'h03812a03;   // lw s4, 56(sp)
      10'd83: instr = 32'h03412a83;   // lw s5, 52(sp)
      10'd84: instr = 32'h03012b03;   // lw s6, 48(sp)
      10'd85: instr = 32'h02c12b83;   // lw s7, 44(sp)
      10'd86: instr = 32'h02812c03;   // lw s8, 40(sp)
      10'd87: instr = 32'h02412c83;   // lw s9, 36(sp)
      10'd88: instr = 32'h02012d03;   // lw s10, 32(sp)
      10'd89: instr = 32'h01c12d83;   // lw s11, 28(sp)
      10'd90: instr = 32'h00000513;   // addi a0, zero, 0
      10'd91: instr = 32'h05010113;   // addi sp, sp, 80
      10'd92: instr = 32'h00008067;   // jalr zero, 0(ra)
      10'd93: instr = 32'h04000793;   // addi a5, zero, 64
      10'd94: instr = 32'hf85ff06f;   // jal zero, 0xfc
      10'd95: instr = 32'h00050613;   // addi a2, a0, 0
      10'd96: instr = 32'h00000513;   // addi a0, zero, 0
      10'd97: instr = 32'h0015f693;   // andi a3, a1, 1
      10'd98: instr = 32'h00068463;   // beq a3, zero, 0x190
      10'd99: instr = 32'h00c50533;   // add a0, a0, a2
      10'd100: instr = 32'h0015d593;   // srli a1, a1, 1
      10'd101: instr = 32'h00161613;   // slli a2, a2, 1
      10'd102: instr = 32'hfe0596e3;   // bne a1, zero, 0x184
      10'd103: instr = 32'h00008067;   // jalr zero, 0(ra)
      10'd104: instr = 32'h06054063;   // blt a0, zero, 0x200
      10'd105: instr = 32'h0605c663;   // blt a1, zero, 0x210
      10'd106: instr = 32'h00058613;   // addi a2, a1, 0
      10'd107: instr = 32'h00050593;   // addi a1, a0, 0
      10'd108: instr = 32'hfff00513;   // addi a0, zero, -1
      10'd109: instr = 32'h02060c63;   // beq a2, zero, 0x1ec
      10'd110: instr = 32'h00100693;   // addi a3, zero, 1
      10'd111: instr = 32'h00b67a63;   // bgeu a2, a1, 0x1d0
      10'd112: instr = 32'h00c05863;   // bge zero, a2, 0x1d0
      10'd113: instr = 32'h00161613;   // slli a2, a2, 1
      10'd114: instr = 32'h00169693;   // slli a3, a3, 1
      10'd115: instr = 32'hfeb66ae3;   // bltu a2, a1, 0x1c0
      10'd116: instr = 32'h00000513;   // addi a0, zero, 0
      10'd117: instr = 32'h00c5e663;   // bltu a1, a2, 0x1e0
      10'd118: instr = 32'h40c585b3;   // sub a1, a1, a2
      10'd119: instr = 32'h00d56533;   // or a0, a0, a3
      10'd120: instr = 32'h0016d693;   // srli a3, a3, 1
      10'd121: instr = 32'h00165613;   // srli a2, a2, 1
      10'd122: instr = 32'hfe0696e3;   // bne a3, zero, 0x1d4
      10'd123: instr = 32'h00008067;   // jalr zero, 0(ra)
      10'd124: instr = 32'h00008293;   // addi t0, ra, 0
      10'd125: instr = 32'hfb5ff0ef;   // jal ra, 0x1a8
      10'd126: instr = 32'h00058513;   // addi a0, a1, 0
      10'd127: instr = 32'h00028067;   // jalr zero, 0(t0)
      10'd128: instr = 32'h40a00533;   // sub a0, zero, a0
      10'd129: instr = 32'h00b04863;   // blt zero, a1, 0x214
      10'd130: instr = 32'h40b005b3;   // sub a1, zero, a1
      10'd131: instr = 32'hf9dff06f;   // jal zero, 0x1a8
      10'd132: instr = 32'h40b005b3;   // sub a1, zero, a1
      10'd133: instr = 32'h00008293;   // addi t0, ra, 0
      10'd134: instr = 32'hf91ff0ef;   // jal ra, 0x1a8
      10'd135: instr = 32'h40a00533;   // sub a0, zero, a0
      10'd136: instr = 32'h00028067;   // jalr zero, 0(t0)
      10'd137: instr = 32'h00008293;   // addi t0, ra, 0
      10'd138: instr = 32'h0005ca63;   // blt a1, zero, 0x23c
      10'd139: instr = 32'h00054c63;   // blt a0, zero, 0x244
      10'd140: instr = 32'hf79ff0ef;   // jal ra, 0x1a8
      10'd141: instr = 32'h00058513;   // addi a0, a1, 0
      10'd142: instr = 32'h00028067;   // jalr zero, 0(t0)
      10'd143: instr = 32'h40b005b3;   // sub a1, zero, a1
      10'd144: instr = 32'hfe0558e3;   // bge a0, zero, 0x230
      10'd145: instr = 32'h40a00533;   // sub a0, zero, a0
      10'd146: instr = 32'hf61ff0ef;   // jal ra, 0x1a8
      10'd147: instr = 32'h40b00533;   // sub a0, zero, a1
      10'd148: instr = 32'h00028067;   // jalr zero, 0(t0)
      // end
      default: instr = 32'h0000006f;   // j .
    endcase
endmodule
