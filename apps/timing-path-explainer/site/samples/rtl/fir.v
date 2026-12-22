// Made-up 4-tap FIR filter that matches samples/quartus-demo.txt.
module fir (
  input  wire               clk,
  input  wire signed  [7:0] x,
  input  wire         [1:0] coef_sel,
  input  wire signed  [7:0] coef_in,
  output wire signed [23:0] y
);
  reg signed  [7:0] tap_q  [0:3];
  reg signed  [7:0] coef_q [0:3];
  reg signed [23:0] acc_q;
  integer k;

  always @(posedge clk) begin
    tap_q[0] <= x;
    for (k = 1; k < 4; k = k + 1) tap_q[k] <= tap_q[k-1];
    coef_q[coef_sel] <= coef_in;
    // all four products and the sum in one cycle: the failing setup paths
    acc_q <= tap_q[0]*coef_q[0] + tap_q[1]*coef_q[1] + tap_q[2]*coef_q[2] + tap_q[3]*coef_q[3];
  end
  assign y = acc_q;
endmodule
