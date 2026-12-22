// Made-up UART receiver used by demo_uart_top.
module uart #(
  parameter CLK_HZ = 100_000_000,
  parameter BAUD   = 115_200
) (
  input  wire       clk,
  input  wire       rst_n,
  input  wire       rx,
  output reg  [7:0] data,
  output reg        valid
);
  localparam DIV = CLK_HZ / BAUD;

  // Baud generator: the setup path in the report ends at baud_tick
  reg [15:0] baud_cnt;
  reg        baud_tick;
  always @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      baud_cnt  <= 16'd0;
      baud_tick <= 1'b0;
    end else begin
      baud_tick <= (baud_cnt == DIV - 1);
      baud_cnt  <= (baud_cnt == DIV - 1) ? 16'd0 : baud_cnt + 1'b1;
    end
  end

  // Two-flop synchronizer: the hold path in the report
  reg [1:0] rx_sync;
  always @(posedge clk) rx_sync <= {rx_sync[0], rx};

  reg [3:0] bit_idx;
  reg [7:0] shreg;
  always @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      bit_idx <= 4'd0;
      valid   <= 1'b0;
    end else if (baud_tick) begin
      shreg   <= {rx_sync[1], shreg[7:1]};
      bit_idx <= (bit_idx == 4'd9) ? 4'd0 : bit_idx + 1'b1;
      valid   <= (bit_idx == 4'd9);
      if (bit_idx == 4'd9) data <= shreg;
    end else begin
      valid <= 1'b0;
    end
  end
endmodule
