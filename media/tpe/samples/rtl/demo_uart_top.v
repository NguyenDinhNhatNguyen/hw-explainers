// Made-up design that matches samples/vivado-pass.txt.
module demo_uart_top (
  input  wire       clk,
  input  wire       rst_n,
  input  wire       rx,
  output wire [7:0] rx_data,
  output wire       rx_valid
);
  uart #(
    .CLK_HZ (100_000_000),
    .BAUD   (115_200)
  ) u_uart (
    .clk      (clk),
    .rst_n    (rst_n),
    .rx       (rx),
    .data     (rx_data),
    .valid    (rx_valid)
  );
endmodule
