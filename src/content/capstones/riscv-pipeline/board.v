// The pipelined CPU on a board: a program in ROM, a serial line to print on, and five
// LEDs. The program is board.s of the riscv-cpu capstone. It works in registers only,
// so there's no data RAM, just the text it prints.
module pipe_board (
  input  wire       clk,     // 460,800 Hz: 460,800 clocks a second
  input  wire       rst,
  output reg  [4:0] led,     // the last number it squared
  output wire       tx       // 57600 baud
);
  wire [31:0] pc, addr, wdata;
  wire        valid, we, busy;
  reg  [31:0] instr, rdata;
  pipe_cpu core (.clk(clk), .rst(rst), .pc(pc), .instr(instr),
            .mem_valid(valid), .mem_we(we), .mem_addr(addr), .mem_wdata(wdata), .mem_rdata(rdata),
            .done(), .done_pc(), .rd_we(), .rd(), .rd_data());

  // Loads: the busy flag, or a letter of the text.
  reg [7:0] text;
  always @(*)
    if (addr[12]) rdata = {31'd0, busy};
    else          rdata = {24'd0, text};

  // Stores: a character to send, or the LEDs.
  wire out = valid && we && addr[12];
  board_tx line (.clk(clk), .rst(rst), .start(out && addr[3:2] == 2'd0), .data(wdata[7:0]), .tx(tx), .busy(busy));
  always @(posedge clk)
    if (rst) led <= 5'd0;
    else if (out && addr[3:2] == 2'd2) led <= wdata[4:0];

  always @(*)
    case (pc[8:2])
      // ROM from board.s
      7'd0: instr = 32'h00001a37;   // lui x20, 0x1
      7'd1: instr = 32'h20000513;   // addi x10, x0, 512
      7'd2: instr = 32'h070000ef;   // jal x1, 0x78
      7'd3: instr = 32'h00000913;   // addi x18, x0, 0
      7'd4: instr = 32'h00090513;   // addi x10, x18, 0
      7'd5: instr = 32'h084000ef;   // jal x1, 0x98
      7'd6: instr = 32'h26000513;   // addi x10, x0, 608
      7'd7: instr = 32'h05c000ef;   // jal x1, 0x78
      7'd8: instr = 32'h00090513;   // addi x10, x18, 0
      7'd9: instr = 32'h074000ef;   // jal x1, 0x98
      7'd10: instr = 32'h27000513;   // addi x10, x0, 624
      7'd11: instr = 32'h04c000ef;   // jal x1, 0x78
      7'd12: instr = 32'h00000513;   // addi x10, x0, 0
      7'd13: instr = 32'h00090593;   // addi x11, x18, 0
      7'd14: instr = 32'h00058863;   // beq x11, x0, 0x48
      7'd15: instr = 32'h01250533;   // add x10, x10, x18
      7'd16: instr = 32'hfff58593;   // addi x11, x11, -1
      7'd17: instr = 32'hff5ff06f;   // jal x0, 0x38
      7'd18: instr = 32'h050000ef;   // jal x1, 0x98
      7'd19: instr = 32'h28000513;   // addi x10, x0, 640
      7'd20: instr = 32'h028000ef;   // jal x1, 0x78
      7'd21: instr = 32'h012a2423;   // sw x18, 8(x20)
      7'd22: instr = 32'h0000f2b7;   // lui x5, 0xf
      7'd23: instr = 32'ha6028293;   // addi x5, x5, -1440
      7'd24: instr = 32'hfff28293;   // addi x5, x5, -1
      7'd25: instr = 32'hfe029ee3;   // bne x5, x0, 0x60
      7'd26: instr = 32'h00190913;   // addi x18, x18, 1
      7'd27: instr = 32'h01000293;   // addi x5, x0, 16
      7'd28: instr = 32'hfa5940e3;   // blt x18, x5, 0x10
      7'd29: instr = 32'hf91ff06f;   // jal x0, 0x4
      7'd30: instr = 32'h00052303;   // lw x6, 0(x10)
      7'd31: instr = 32'h00030c63;   // beq x6, x0, 0x94
      7'd32: instr = 32'h00450513;   // addi x10, x10, 4
      7'd33: instr = 32'h004a2383;   // lw x7, 4(x20)
      7'd34: instr = 32'hfe039ee3;   // bne x7, x0, 0x84
      7'd35: instr = 32'h006a2023;   // sw x6, 0(x20)
      7'd36: instr = 32'hfe9ff06f;   // jal x0, 0x78
      7'd37: instr = 32'h00008067;   // jalr x0, 0(x1)
      7'd38: instr = 32'h06400613;   // addi x12, x0, 100
      7'd39: instr = 32'h00000693;   // addi x13, x0, 0
      7'd40: instr = 32'h03000313;   // addi x6, x0, 48
      7'd41: instr = 32'h00c54a63;   // blt x10, x12, 0xb8
      7'd42: instr = 32'h40c50533;   // sub x10, x10, x12
      7'd43: instr = 32'h00130313;   // addi x6, x6, 1
      7'd44: instr = 32'h00100693;   // addi x13, x0, 1
      7'd45: instr = 32'hff1ff06f;   // jal x0, 0xa4
      7'd46: instr = 32'h00100393;   // addi x7, x0, 1
      7'd47: instr = 32'h00760463;   // beq x12, x7, 0xc4
      7'd48: instr = 32'h00068863;   // beq x13, x0, 0xd0
      7'd49: instr = 32'h004a2383;   // lw x7, 4(x20)
      7'd50: instr = 32'hfe039ee3;   // bne x7, x0, 0xc4
      7'd51: instr = 32'h006a2023;   // sw x6, 0(x20)
      7'd52: instr = 32'h00a00393;   // addi x7, x0, 10
      7'd53: instr = 32'h00760863;   // beq x12, x7, 0xe4
      7'd54: instr = 32'h00764a63;   // blt x12, x7, 0xec
      7'd55: instr = 32'h00a00613;   // addi x12, x0, 10
      7'd56: instr = 32'hfc1ff06f;   // jal x0, 0xa0
      7'd57: instr = 32'h00100613;   // addi x12, x0, 1
      7'd58: instr = 32'hfb9ff06f;   // jal x0, 0xa0
      7'd59: instr = 32'h00008067;   // jalr x0, 0(x1)
      // end
      default: instr = 32'h0000006f;   // j .
    endcase

  always @(*)
    case (addr[7:2])
      // TEXT from board.s
      6'd0: text = 8'd13;
      6'd1: text = 8'd10;
      6'd2: text = 8'd72;
      6'd3: text = 8'd101;
      6'd4: text = 8'd108;
      6'd5: text = 8'd108;
      6'd6: text = 8'd111;
      6'd7: text = 8'd32;
      6'd8: text = 8'd102;
      6'd9: text = 8'd114;
      6'd10: text = 8'd111;
      6'd11: text = 8'd109;
      6'd12: text = 8'd32;
      6'd13: text = 8'd121;
      6'd14: text = 8'd111;
      6'd15: text = 8'd117;
      6'd16: text = 8'd114;
      6'd17: text = 8'd32;
      6'd18: text = 8'd67;
      6'd19: text = 8'd80;
      6'd20: text = 8'd85;
      6'd21: text = 8'd13;
      6'd22: text = 8'd10;
      6'd23: text = 8'd0;
      6'd24: text = 8'd32;
      6'd25: text = 8'd120;
      6'd26: text = 8'd32;
      6'd27: text = 8'd0;
      6'd28: text = 8'd32;
      6'd29: text = 8'd61;
      6'd30: text = 8'd32;
      6'd31: text = 8'd0;
      6'd32: text = 8'd13;
      6'd33: text = 8'd10;
      6'd34: text = 8'd0;
      // end
      default: text = 8'd0;
    endcase
endmodule
