// Your chip on a board: a program in ROM, a serial line for it to talk on, and five LEDs.
// The program is board.s, next to this file. It works in registers only, so there's no data
// RAM, just the text it prints.
module soc_board (
  input  wire       clk,     // 460,800 Hz: 460,800 clocks a second
  input  wire       rst,
  output wire [4:0] led,     // half seconds, counted by the interrupt handler
  output wire       tx       // 57600 baud
);
  wire [31:0] pc, addr;
  reg  [31:0] instr;
  reg  [7:0]  text;
  wire        valid, busy;
  wire [7:0]  data;
  soc chip (.clk(clk), .rst(rst), .pc(pc), .instr(instr),
            .ram_valid(), .ram_we(), .ram_addr(addr), .ram_wdata(), .ram_rdata({24'd0, text}),
            .tx_valid(valid), .tx_ready(!busy), .tx_data(data), .led(led),
            .done(), .done_pc(), .rd_we(), .rd(), .rd_data());

  // The line is ready when it isn't busy. That's the whole connection.
  board_tx line (.clk(clk), .rst(rst), .start(valid), .data(data), .tx(tx), .busy(busy));

  always @(*)
    case (pc[8:2])
      // ROM from board.s
      7'd0: instr = 32'h0d400293;   // addi x5, x0, 212
      7'd1: instr = 32'h30529073;   // csrrw x0, mtvec, x5
      7'd2: instr = 32'h00001a37;   // lui x20, 0x1
      7'd3: instr = 32'h00038ab7;   // lui x21, 0x38
      7'd4: instr = 32'h400a8a93;   // addi x21, x21, 1024
      7'd5: instr = 32'h015a2a23;   // sw x21, 20(x20)
      7'd6: instr = 32'h00000e13;   // addi x28, x0, 0
      7'd7: instr = 32'h08000293;   // addi x5, x0, 128
      7'd8: instr = 32'h30429073;   // csrrw x0, mie, x5
      7'd9: instr = 32'h30046073;   // csrrsi x0, mstatus, 8
      7'd10: instr = 32'h20000513;   // addi x10, x0, 512
      7'd11: instr = 32'h00052303;   // lw x6, 0(x10)
      7'd12: instr = 32'h00030863;   // beq x6, x0, 0x40
      7'd13: instr = 32'h006a2023;   // sw x6, 0(x20)
      7'd14: instr = 32'h00450513;   // addi x10, x10, 4
      7'd15: instr = 32'hff1ff06f;   // jal x0, 0x2c
      7'd16: instr = 32'h00200913;   // addi x18, x0, 2
      7'd17: instr = 32'h00200593;   // addi x11, x0, 2
      7'd18: instr = 32'h01258e63;   // beq x11, x18, 0x64
      7'd19: instr = 32'h00090613;   // addi x12, x18, 0
      7'd20: instr = 32'h40b60633;   // sub x12, x12, x11
      7'd21: instr = 32'hfeb65ee3;   // bge x12, x11, 0x50
      7'd22: instr = 32'h00060a63;   // beq x12, x0, 0x6c
      7'd23: instr = 32'h00158593;   // addi x11, x11, 1
      7'd24: instr = 32'hfe9ff06f;   // jal x0, 0x48
      7'd25: instr = 32'h00090513;   // addi x10, x18, 0
      7'd26: instr = 32'h014000ef;   // jal x1, 0x7c
      7'd27: instr = 32'h00190913;   // addi x18, x18, 1
      7'd28: instr = 32'h3e800293;   // addi x5, x0, 1000
      7'd29: instr = 32'hfc5948e3;   // blt x18, x5, 0x44
      7'd30: instr = 32'hfb1ff06f;   // jal x0, 0x28
      7'd31: instr = 32'h02000313;   // addi x6, x0, 32
      7'd32: instr = 32'h006a2023;   // sw x6, 0(x20)
      7'd33: instr = 32'h06400613;   // addi x12, x0, 100
      7'd34: instr = 32'h00000693;   // addi x13, x0, 0
      7'd35: instr = 32'h03000313;   // addi x6, x0, 48
      7'd36: instr = 32'h00c54a63;   // blt x10, x12, 0xa4
      7'd37: instr = 32'h40c50533;   // sub x10, x10, x12
      7'd38: instr = 32'h00130313;   // addi x6, x6, 1
      7'd39: instr = 32'h00100693;   // addi x13, x0, 1
      7'd40: instr = 32'hff1ff06f;   // jal x0, 0x90
      7'd41: instr = 32'h00100393;   // addi x7, x0, 1
      7'd42: instr = 32'h00760463;   // beq x12, x7, 0xb0
      7'd43: instr = 32'h00068463;   // beq x13, x0, 0xb4
      7'd44: instr = 32'h006a2023;   // sw x6, 0(x20)
      7'd45: instr = 32'h00a00393;   // addi x7, x0, 10
      7'd46: instr = 32'h00760863;   // beq x12, x7, 0xc8
      7'd47: instr = 32'h00764a63;   // blt x12, x7, 0xd0
      7'd48: instr = 32'h00a00613;   // addi x12, x0, 10
      7'd49: instr = 32'hfc9ff06f;   // jal x0, 0x8c
      7'd50: instr = 32'h00100613;   // addi x12, x0, 1
      7'd51: instr = 32'hfc1ff06f;   // jal x0, 0x8c
      7'd52: instr = 32'h00008067;   // jalr x0, 0(x1)
      7'd53: instr = 32'h001e0e13;   // addi x28, x28, 1
      7'd54: instr = 32'h03ca2023;   // sw x28, 32(x20)
      7'd55: instr = 32'h014a2e83;   // lw x29, 20(x20)
      7'd56: instr = 32'h015e8eb3;   // add x29, x29, x21
      7'd57: instr = 32'h01da2a23;   // sw x29, 20(x20)
      7'd58: instr = 32'h30200073;   // mret
      // end
      default: instr = 32'h0000006f;   // j .
    endcase

  always @(*)
    case (addr[7:2])
      // TEXT from board.s
      6'd0: text = 8'd13;
      6'd1: text = 8'd10;
      6'd2: text = 8'd80;
      6'd3: text = 8'd114;
      6'd4: text = 8'd105;
      6'd5: text = 8'd109;
      6'd6: text = 8'd101;
      6'd7: text = 8'd115;
      6'd8: text = 8'd58;
      6'd9: text = 8'd0;
      // end
      default: text = 8'd0;
    endcase
endmodule
