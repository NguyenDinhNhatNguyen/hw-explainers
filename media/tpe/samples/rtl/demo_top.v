// Made-up design that matches samples/vivado-demo.txt.
// Each block below is the source of one failing path in that report.
module demo_top (
  input  wire        clk,
  input  wire        clk_a,
  input  wire        clk_b,
  input  wire        rst,
  input  wire [31:0] din,
  input  wire [15:0] coef,
  input  wire        load,
  output wire [31:0] dout,
  output wire [31:0] prod_out
);
  // Path 1: 32-bit accumulate in one cycle -> long CARRY4 chain
  reg [31:0] acc;
  reg [31:0] sum;
  always @(posedge clk) begin
    acc <= din;
    sum <= sum + acc;
  end
  assign dout = sum;

  // Path 2: multiply with no pipeline registers inside the DSP
  reg  [15:0] mult_a;
  reg  [15:0] mult_b;
  reg  [31:0] prod;
  always @(posedge clk) begin
    mult_a <= din[15:0];
    mult_b <= coef;
    prod   <= mult_a * mult_b + sum[15:0];
  end
  assign prod_out = prod;

  // Path 3: one enable register drives a 128-entry buffer
  reg       ctrl_en;
  reg [7:0] buf_mem [0:127];
  integer i;
  always @(posedge clk) begin
    ctrl_en <= load;
    if (ctrl_en)
      for (i = 0; i < 128; i = i + 1)
        buf_mem[i] <= din[7:0];
  end

  // Path 4: counter in clk_a read directly in clk_b (missing synchronizer)
  reg [7:0] cnt;
  reg [7:0] sync_q;
  always @(posedge clk_a) cnt <= cnt + 1'b1;
  always @(posedge clk_b) sync_q <= cnt;

  // Hold path: binary to Gray pointer
  reg [3:0] wr_ptr;
  reg [3:0] wr_ptr_gray;
  always @(posedge clk) begin
    wr_ptr      <= wr_ptr + 1'b1;
    wr_ptr_gray <= wr_ptr ^ (wr_ptr >> 1);
  end
endmodule
