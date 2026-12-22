// Made-up Vivado post-synthesis netlist (write_verilog -mode funcsim style) matching samples/vivado-demo.txt.
`timescale 1 ps / 1 ps

(* STRUCTURAL_NETLIST = "yes" *)
module demo_top
   (clk, clk_a, clk_b, din, coef, load, dout, prod_out);
  input clk;
  input clk_a;
  input clk_b;
  input [31:0]din;
  input [15:0]coef;
  input load;
  output [31:0]dout;
  output [31:0]prod_out;

  FDRE #(
    .INIT(1'b0)) 
    \acc_reg[3] 
       (.C(n_0),
        .CE(n_1),
        .D(n_2),
        .Q(n_3),
        .R(n_4));
  LUT2 #(
    .INIT(4'h6)) 
    \sum[3]_i_5 
       (.I0(n_5),
        .I1(n_6),
        .O(n_7));
  FDRE #(
    .INIT(1'b0)) 
    \sum_reg[31] 
       (.C(n_8),
        .CE(n_9),
        .D(n_10),
        .Q(n_11),
        .R(n_12));
  FDRE #(
    .INIT(1'b0)) 
    \mult_a_reg[7] 
       (.C(n_13),
        .CE(n_14),
        .D(n_15),
        .Q(n_16),
        .R(n_17));
  FDRE #(
    .INIT(1'b0)) 
    \prod_reg[20] 
       (.C(n_18),
        .CE(n_19),
        .D(n_20),
        .Q(n_21),
        .R(n_22));
  FDRE #(
    .INIT(1'b0)) 
    ctrl_en_reg
       (.C(n_23),
        .CE(n_24),
        .D(n_25),
        .Q(n_26),
        .R(n_27));
  FDRE #(
    .INIT(1'b0)) 
    \buf_mem_reg[127][5] 
       (.C(n_28),
        .CE(n_29),
        .D(n_30),
        .Q(n_31),
        .R(n_32));
  FDRE #(
    .INIT(1'b0)) 
    \cnt_reg[2] 
       (.C(n_33),
        .CE(n_34),
        .D(n_35),
        .Q(n_36),
        .R(n_37));
  FDRE #(
    .INIT(1'b0)) 
    \sync_q_reg[2] 
       (.C(n_38),
        .CE(n_39),
        .D(n_0),
        .Q(n_1),
        .R(n_2));
  FDRE #(
    .INIT(1'b0)) 
    \wr_ptr_reg[0] 
       (.C(n_3),
        .CE(n_4),
        .D(n_5),
        .Q(n_6),
        .R(n_7));
  FDRE #(
    .INIT(1'b0)) 
    \wr_ptr_gray_reg[0] 
       (.C(n_8),
        .CE(n_9),
        .D(n_10),
        .Q(n_11),
        .R(n_12));
endmodule
