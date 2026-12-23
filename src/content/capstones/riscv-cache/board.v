// Your cached CPU on a board: a program in ROM, a memory that takes 20 clocks to answer,
// a clock counter, a serial line and five LEDs. The program is board.s, next to this file.
module cache_board (
  input  wire       clk,     // 460,800 Hz
  input  wire       rst,
  output reg  [4:0] led,     // how many times it has done both walks
  output wire       tx       // 57600 baud
);
  wire [31:0] pc, m_addr, m_wdata, m_rdata, io_addr, io_wdata;
  wire        m_req, m_we, m_ack, io_valid, io_we, busy;
  reg  [31:0] instr, io_rdata, clocks;
  cached_cpu core (.clk(clk), .rst(rst), .pc(pc), .instr(instr),
            .mem_req(m_req), .mem_we(m_we), .mem_addr(m_addr), .mem_wdata(m_wdata), .mem_ack(m_ack), .mem_rdata(m_rdata),
            .io_valid(io_valid), .io_we(io_we), .io_addr(io_addr), .io_wdata(io_wdata), .io_rdata(io_rdata),
            .done(), .done_pc(), .rd_we(), .rd(), .rd_data());

  slow_memory ram (.clk(clk), .rst(rst), .req(m_req), .we(m_we), .addr(m_addr), .wdata(m_wdata), .ack(m_ack), .rdata(m_rdata));

  // Devices. Loads: a letter of the text, the clock counter, or the busy flag.
  reg [7:0] text;
  always @(*)
    if (io_addr[9])       io_rdata = {24'd0, text};
    else if (io_addr[3])  io_rdata = clocks;
    else                  io_rdata = {31'd0, busy};

  // Stores: a character to send, or the LEDs.
  wire out = io_valid && io_we;
  board_tx line (.clk(clk), .rst(rst), .start(out && io_addr[3:2] == 2'd0), .data(io_wdata[7:0]), .tx(tx), .busy(busy));
  always @(posedge clk)
    if (rst) begin
      led    <= 5'd0;
      clocks <= 32'd0;
    end else begin
      clocks <= clocks + 32'd1;
      if (out && io_addr[3:2] == 2'd2) led <= io_wdata[4:0];
    end

  always @(*)
    case (pc[8:2])
      // ROM from board.s
      7'd0: instr = 32'h00001a37;   // lui x20, 0x1
      7'd1: instr = 32'h20000393;   // addi x7, x0, 512
      7'd2: instr = 32'h00100293;   // addi x5, x0, 1
      7'd3: instr = 32'h04100313;   // addi x6, x0, 65
      7'd4: instr = 32'h0053a023;   // sw x5, 0(x7)
      7'd5: instr = 32'h00438393;   // addi x7, x7, 4
      7'd6: instr = 32'h00128293;   // addi x5, x5, 1
      7'd7: instr = 32'hfe629ae3;   // bne x5, x6, 0x10
      7'd8: instr = 32'h20000513;   // addi x10, x0, 512
      7'd9: instr = 32'h00400a93;   // addi x21, x0, 4
      7'd10: instr = 32'h02000b13;   // addi x22, x0, 32
      7'd11: instr = 32'h030000ef;   // jal x1, 0x5c
      7'd12: instr = 32'h22000513;   // addi x10, x0, 544
      7'd13: instr = 32'h02000a93;   // addi x21, x0, 32
      7'd14: instr = 32'h00400b13;   // addi x22, x0, 4
      7'd15: instr = 32'h020000ef;   // jal x1, 0x5c
      7'd16: instr = 32'h00190913;   // addi x18, x18, 1
      7'd17: instr = 32'h012a2423;   // sw x18, 8(x20)
      7'd18: instr = 32'h000312b7;   // lui x5, 0x31
      7'd19: instr = 32'hd4028293;   // addi x5, x5, -704
      7'd20: instr = 32'hfff28293;   // addi x5, x5, -1
      7'd21: instr = 32'hfe029ee3;   // bne x5, x0, 0x50
      7'd22: instr = 32'hfc9ff06f;   // jal x0, 0x20
      7'd23: instr = 32'h00008993;   // addi x19, x1, 0
      7'd24: instr = 32'h068000ef;   // jal x1, 0xc8
      7'd25: instr = 32'h20000393;   // addi x7, x0, 512
      7'd26: instr = 32'h00000693;   // addi x13, x0, 0
      7'd27: instr = 32'h00800413;   // addi x8, x0, 8
      7'd28: instr = 32'h00ca2803;   // lw x16, 12(x20)
      7'd29: instr = 32'h00038493;   // addi x9, x7, 0
      7'd30: instr = 32'h00800593;   // addi x11, x0, 8
      7'd31: instr = 32'h0004a603;   // lw x12, 0(x9)
      7'd32: instr = 32'h00c686b3;   // add x13, x13, x12
      7'd33: instr = 32'h015484b3;   // add x9, x9, x21
      7'd34: instr = 32'hfff58593;   // addi x11, x11, -1
      7'd35: instr = 32'hfe0598e3;   // bne x11, x0, 0x7c
      7'd36: instr = 32'h016383b3;   // add x7, x7, x22
      7'd37: instr = 32'hfff40413;   // addi x8, x8, -1
      7'd38: instr = 32'hfc041ee3;   // bne x8, x0, 0x74
      7'd39: instr = 32'h00ca2883;   // lw x17, 12(x20)
      7'd40: instr = 32'h41088833;   // sub x16, x17, x16
      7'd41: instr = 32'h00068593;   // addi x11, x13, 0
      7'd42: instr = 32'h044000ef;   // jal x1, 0xec
      7'd43: instr = 32'h23800513;   // addi x10, x0, 568
      7'd44: instr = 32'h018000ef;   // jal x1, 0xc8
      7'd45: instr = 32'h00080593;   // addi x11, x16, 0
      7'd46: instr = 32'h034000ef;   // jal x1, 0xec
      7'd47: instr = 32'h24c00513;   // addi x10, x0, 588
      7'd48: instr = 32'h008000ef;   // jal x1, 0xc8
      7'd49: instr = 32'h00098067;   // jalr x0, 0(x19)
      7'd50: instr = 32'h01450533;   // add x10, x10, x20
      7'd51: instr = 32'h00052303;   // lw x6, 0(x10)
      7'd52: instr = 32'h00030c63;   // beq x6, x0, 0xe8
      7'd53: instr = 32'h00450513;   // addi x10, x10, 4
      7'd54: instr = 32'h004a2283;   // lw x5, 4(x20)
      7'd55: instr = 32'hfe029ee3;   // bne x5, x0, 0xd8
      7'd56: instr = 32'h006a2023;   // sw x6, 0(x20)
      7'd57: instr = 32'hfe9ff06f;   // jal x0, 0xcc
      7'd58: instr = 32'h00008067;   // jalr x0, 0(x1)
      7'd59: instr = 32'h3e800613;   // addi x12, x0, 1000
      7'd60: instr = 32'h03000313;   // addi x6, x0, 48
      7'd61: instr = 32'h00c5c863;   // blt x11, x12, 0x104
      7'd62: instr = 32'h40c585b3;   // sub x11, x11, x12
      7'd63: instr = 32'h00130313;   // addi x6, x6, 1
      7'd64: instr = 32'hff5ff06f;   // jal x0, 0xf4
      7'd65: instr = 32'h004a2283;   // lw x5, 4(x20)
      7'd66: instr = 32'hfe029ee3;   // bne x5, x0, 0x104
      7'd67: instr = 32'h006a2023;   // sw x6, 0(x20)
      7'd68: instr = 32'h00100293;   // addi x5, x0, 1
      7'd69: instr = 32'hfc560ae3;   // beq x12, x5, 0xe8
      7'd70: instr = 32'h00a00293;   // addi x5, x0, 10
      7'd71: instr = 32'h00560e63;   // beq x12, x5, 0x138
      7'd72: instr = 32'h06400293;   // addi x5, x0, 100
      7'd73: instr = 32'h00560663;   // beq x12, x5, 0x130
      7'd74: instr = 32'h06400613;   // addi x12, x0, 100
      7'd75: instr = 32'hfc5ff06f;   // jal x0, 0xf0
      7'd76: instr = 32'h00a00613;   // addi x12, x0, 10
      7'd77: instr = 32'hfbdff06f;   // jal x0, 0xf0
      7'd78: instr = 32'h00100613;   // addi x12, x0, 1
      7'd79: instr = 32'hfb5ff06f;   // jal x0, 0xf0
      // end
      default: instr = 32'h0000006f;   // j .
    endcase

  always @(*)
    case (io_addr[7:2])
      // TEXT from board.s
      6'd0: text = 8'd13;
      6'd1: text = 8'd10;
      6'd2: text = 8'd114;
      6'd3: text = 8'd111;
      6'd4: text = 8'd119;
      6'd5: text = 8'd115;
      6'd6: text = 8'd32;
      6'd7: text = 8'd0;
      6'd8: text = 8'd99;
      6'd9: text = 8'd111;
      6'd10: text = 8'd108;
      6'd11: text = 8'd115;
      6'd12: text = 8'd32;
      6'd13: text = 8'd0;
      6'd14: text = 8'd32;
      6'd15: text = 8'd105;
      6'd16: text = 8'd110;
      6'd17: text = 8'd32;
      6'd18: text = 8'd0;
      6'd19: text = 8'd32;
      6'd20: text = 8'd99;
      6'd21: text = 8'd108;
      6'd22: text = 8'd111;
      6'd23: text = 8'd99;
      6'd24: text = 8'd107;
      6'd25: text = 8'd115;
      6'd26: text = 8'd13;
      6'd27: text = 8'd10;
      6'd28: text = 8'd0;
      // end
      default: text = 8'd0;
    endcase
endmodule

// 128 words. It thinks for 20 clocks, then hands over a line, one word per clock.
// A store takes the same 20 clocks.
module slow_memory (
  input  wire        clk,
  input  wire        rst,
  input  wire        req,
  input  wire        we,
  input  wire [31:0] addr,
  input  wire [31:0] wdata,
  output wire        ack,
  output reg  [31:0] rdata
);
  reg [31:0] words [0:127];
  reg [4:0]  n;                       // clocks since the request
  assign ack = req && (n >= 5'd19);

  // The memory block needs its address a clock early.
  wire [1:0] beat = ack ? n[1:0] + 2'd2 : 2'd0;     // 19 is 2'b11: the next word is 1
  always @(posedge clk) begin
    if (ack && we) words[addr[8:2]] <= wdata;
    rdata <= words[{addr[8:4], beat}];
  end

  always @(posedge clk)
    if (rst || !req)                    n <= 5'd0;
    else if (ack && (we || n == 5'd22)) n <= 5'd0;
    else                                n <= n + 5'd1;
endmodule
