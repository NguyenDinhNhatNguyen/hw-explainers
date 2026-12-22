// Made-up Vivado post-synthesis netlist (write_verilog -mode funcsim style)
// matching samples/vivado-pass.txt and samples/rtl/uart.v.
`timescale 1 ps / 1 ps

(* STRUCTURAL_NETLIST = "yes" *)
module demo_uart_top
   (clk,
    rst_n,
    rx,
    rx_data,
    rx_valid);
  input clk;
  input rst_n;
  input rx;
  output [7:0]rx_data;
  output rx_valid;

  wire clk;
  wire clk_IBUF_BUFG;
  wire rst_n;
  wire rx;
  wire [7:0]rx_data;
  wire rx_valid;

  BUFG clk_IBUF_BUFG_inst
       (.I(clk),
        .O(clk_IBUF_BUFG));
  uart u_uart
       (.clk_IBUF_BUFG(clk_IBUF_BUFG),
        .rst_n(rst_n),
        .rx(rx),
        .rx_data(rx_data),
        .rx_valid(rx_valid));
endmodule

(* ORIG_REF_NAME = "uart" *)
module uart
   (clk_IBUF_BUFG,
    rst_n,
    rx,
    rx_data,
    rx_valid);
  input clk_IBUF_BUFG;
  input rst_n;
  input rx;
  output [7:0]rx_data;
  output rx_valid;

  wire [15:0]baud_cnt;
  wire baud_tick;
  wire baud_tick_eq;
  wire baud_tick_i_1_n_0;
  wire baud_tick_i_4_n_0;
  wire baud_tick_reg_i_2_n_0;
  wire [1:0]rx_sync;

  FDCE #(
    .INIT(1'b0))
    \baud_cnt_reg[3]
       (.C(clk_IBUF_BUFG),
        .CE(1'b1),
        .CLR(rst_n),
        .D(baud_cnt[3]),
        .Q(baud_cnt[3]));
  LUT4 #(
    .INIT(16'h8000))
    baud_tick_i_4
       (.I0(baud_cnt[0]),
        .I1(baud_cnt[3]),
        .I2(baud_cnt[1]),
        .I3(baud_cnt[2]),
        .O(baud_tick_i_4_n_0));
  CARRY4 baud_tick_reg_i_2
       (.CI(1'b0),
        .CO(baud_tick_reg_i_2_n_0),
        .CYINIT(1'b1),
        .DI({1'b0,1'b0,1'b0,1'b0}),
        .S({1'b0,1'b0,baud_tick_i_4_n_0,1'b1}));
  CARRY4 baud_tick_reg_i_1
       (.CI(baud_tick_reg_i_2_n_0),
        .CO(baud_tick_eq),
        .CYINIT(1'b0),
        .DI({1'b0,1'b0,1'b0,1'b0}),
        .S({1'b1,1'b1,1'b1,1'b1}));
  LUT6 #(
    .INIT(64'h00000000FFFF8000))
    baud_tick_i_1
       (.I0(baud_tick_eq),
        .I1(baud_cnt[4]),
        .I2(baud_cnt[5]),
        .I3(baud_cnt[6]),
        .I4(baud_cnt[7]),
        .I5(1'b0),
        .O(baud_tick_i_1_n_0));
  FDCE #(
    .INIT(1'b0))
    baud_tick_reg
       (.C(clk_IBUF_BUFG),
        .CE(1'b1),
        .CLR(rst_n),
        .D(baud_tick_i_1_n_0),
        .Q(baud_tick));
  FDRE #(
    .INIT(1'b0))
    \rx_sync_reg[0]
       (.C(clk_IBUF_BUFG),
        .CE(1'b1),
        .D(rx),
        .Q(rx_sync[0]),
        .R(1'b0));
  FDRE #(
    .INIT(1'b0))
    \rx_sync_reg[1]
       (.C(clk_IBUF_BUFG),
        .CE(1'b1),
        .D(rx_sync[0]),
        .Q(rx_sync[1]),
        .R(1'b0));
endmodule
