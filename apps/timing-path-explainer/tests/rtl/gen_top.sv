// Test design: generate loop, instance array style names, retimed and duplicated registers.
module lane (input logic clk, input logic [7:0] d, output logic [7:0] q);
  logic [7:0] data_q;
  always_ff @(posedge clk) data_q <= d + 8'd1;
  assign q = data_q;
endmodule

module gen_top #(parameter N = 4) (input logic clk, input logic [7:0] d [N], output logic [7:0] q [N]);
  genvar i;
  generate
    for (i = 0; i < N; i++) begin : gen_lane
      lane u_lane (.clk(clk), .d(d[i]), .q(q[i]));
    end
  endgenerate
  logic [15:0] sum;
  always_ff @(posedge clk) sum <= q[0] + q[1];
endmodule
