// Made-up multiply-accumulate block that matches samples/genus-demo.txt.
// Genus flattens the hierarchy, so u_mac/acc_q appears as u_mac_acc_q_reg in the report.
module mac (
  input  wire        clk,
  input  wire  [7:0] a,
  input  wire  [7:0] b,
  output wire [15:0] y
);
  reg  [7:0] a_q, b_q;
  reg [15:0] acc_q;
  always @(posedge clk) begin
    a_q   <= a;
    b_q   <= b;
    acc_q <= acc_q + a_q * b_q;   // multiply and add in one cycle
  end
  assign y = acc_q;
endmodule

module demo_mac (
  input  wire        clk,
  input  wire  [7:0] a,
  input  wire  [7:0] b,
  output wire [15:0] y
);
  mac u_mac (.clk(clk), .a(a), .b(b), .y(y));
endmodule
