// A made-up SoC (GPIO, UART, timer) with register headers v1 and v2, three test apps
// written against v1 with planted mistakes, and two board logs. No real chip data.
globalThis.SAMPLES = (() => {
  const soc1 = `/* soc_map.h - demo SoC, FPGA build A */
#ifndef SOC_MAP_H
#define SOC_MAP_H
#define GPIO0_BASE          0x40000000u
#define UART0_BASE          0x40001000u
#define TIMER0_BASE         0x40002000u
#define FW_CPU_CLK_HZ       20000000u
#endif`;
  const soc2 = `/* soc_map.h - demo SoC, FPGA build B */
#ifndef SOC_MAP_H
#define SOC_MAP_H
#define GPIO0_BASE          0x40000000u
#define UART0_BASE          0x40011000u
#define UART1_BASE          0x40012000u
#define TIMER1_BASE         0x40003000u
#define FW_CPU_CLK_HZ       40000000u
#endif`;
  const gpio1 = `/* gpio_regs.h - generated from gpio_csr v1.0 */
#define GPIO_DATA_OFFSET        0x00u   /* RW */
#define GPIO_DIR_OFFSET         0x04u   /* RW */
#define GPIO_INT_STS_OFFSET     0x08u   /* RO */
#define GPIO_INT_STS_EDGE_MSK   (0xFFu << 0)   /* W1C */
#define GPIO_INT_STS_LVL_MSK    (0xFFu << 8)   /* RO */
#define GPIO_ID_OFFSET          0x0Cu   /* RO, reset 0x00010000 */
#define GPIO_ID_VALUE           0x00010000u`;
  const gpio2 = `/* gpio_regs.h - generated from gpio_csr v1.1 */
#define GPIO_DATA_OFFSET        0x00u   /* RW */
#define GPIO_DIR_OFFSET         0x04u   /* RW */
#define GPIO_INT_STS_OFFSET     0x08u   /* RO */
#define GPIO_INT_STS_EDGE_MSK   (0xFFu << 0)   /* W1C */
#define GPIO_INT_STS_LVL_MSK    (0xFFu << 8)   /* RO */
#define GPIO_IE_OFFSET          0x0Cu   /* RW */
#define GPIO_ID_OFFSET          0x10u   /* RO, reset 0x00010001 */
#define GPIO_ID_VALUE           0x00010001u`;
  const uart1 = `/* uart_regs.h - generated from uart_csr v2.0 */
#define UART_RXD_OFFSET         0x00u   /* RC: reading pops the RX FIFO */
#define UART_TXD_OFFSET         0x04u   /* WO */
#define UART_CTRL_OFFSET        0x08u   /* RW */
#define UART_CTRL_EN_POS        0u
#define UART_CTRL_EN_MSK        (1u << UART_CTRL_EN_POS)   /* RW */
#define UART_CTRL_LOOP_MSK      (1u << 1)                  /* RW */
#define UART_STS_OFFSET         0x0Cu   /* RO */
#define UART_STS_TXE_MSK        (1u << 0)   /* RO */
#define UART_STS_RXNE_MSK       (1u << 1)   /* RO */
#define UART_STS_OVR_MSK        (1u << 2)   /* W1C */
#define UART_SWRST_OFFSET       0x10u   /* RW */
#define UART_DIV_OFFSET         0x14u   /* RW */
#define UART_BAUD_DIV(clk, baud) ((clk) / (16u * (baud)))`;
  const uart2 = `/* uart_regs.h - generated from uart_csr v2.1: software reset removed */
#define UART_RXD_OFFSET         0x00u   /* RC: reading pops the RX FIFO */
#define UART_TXD_OFFSET         0x04u   /* WO */
#define UART_CTRL_OFFSET        0x08u   /* RW */
#define UART_CTRL_EN_POS        0u
#define UART_CTRL_EN_MSK        (1u << UART_CTRL_EN_POS)   /* RW */
#define UART_CTRL_LOOP_MSK      (1u << 2)                  /* RW */
#define UART_STS_OFFSET         0x0Cu   /* RO */
#define UART_STS_TXE_MSK        (1u << 0)   /* RO */
#define UART_STS_RXNE_MSK       (1u << 1)   /* RO */
#define UART_STS_OVR_MSK        (1u << 2)   /* W1C */
#define UART_DIV_OFFSET         0x14u   /* RW */
#define UART_BAUD_DIV(clk, baud) ((clk) / (8u * (baud)))`;
  const timer1 = `/* timer_regs.h - generated from timer_csr v1.2 */
#define TIMER_LOAD_OFFSET       0x00u   /* RW */
#define TIMER_VALUE_OFFSET      0x04u   /* RO */
#define TIMER_CTRL_OFFSET       0x08u   /* RW */
#define TIMER_CTRL_EN_MSK       (1u << 0)   /* RW */
#define TIMER_INT_OFFSET        0x0Cu   /* W1C */`;
  const timer2 = timer1.replace('v1.2', 'v1.3').replace('0x0Cu   /* W1C */', '0x0Cu   /* RC */');

  const t01 = `#include "soc_map.h"
#include "gpio_regs.h"
#include "fw_test.h"

/* T01: GPIO0 registers, no pins driven */
void t01_gpio(void)
{
    uint32_t id = REG32(GPIO0_BASE + GPIO_ID_OFFSET);
    fw_check("T01", 1, id == GPIO_ID_VALUE);

    REG32(GPIO0_BASE + GPIO_DIR_OFFSET) = 0x0u;
    REG32(GPIO0_BASE + GPIO_DATA_OFFSET) = 0xA5u;
    fw_check("T01", 2, (REG32(GPIO0_BASE + GPIO_DATA_OFFSET) & 0xFFu) == 0xA5u);

    /* clear pending edge flags */
    REG32(GPIO0_BASE + GPIO_INT_STS_OFFSET) |= GPIO_INT_STS_EDGE_MSK;
    fw_check("T01", 3, (REG32(GPIO0_BASE + GPIO_INT_STS_OFFSET) & GPIO_INT_STS_EDGE_MSK) == 0u);
}
`;
  const t02 = `#include "soc_map.h"
#include "uart_regs.h"
#include "fw_test.h"

/* T02: UART0 internal loopback, one byte */
void t02_uart(void)
{
    REG32(UART0_BASE + UART_SWRST_OFFSET) = 1u;
    REG32(UART0_BASE + UART_SWRST_OFFSET) = 0u;
    REG32(UART0_BASE + UART_BAUD_OFFSET) = UART_BAUD_DIV(FW_CPU_CLK_HZ, 115200u);
    REG32(UART0_BASE + UART_CTRL_OFFSET) = UART_CTRL_EN_MSK | UART_CTRL_LOOP_MSK;

    write32(UART0_BASE + UART_TXD_OFFSET, 0x55u);
    wait_until(REG32(UART0_BASE + UART_STS_OFFSET) & UART_STS_RXNE_MSK, 1000u);
    uint32_t rx = read32(UART0_BASE + UART_RXD_OFFSET);
    fw_check("T02", 1, rx == 0x55u);

    /* the byte we sent is still in TXD */
    fw_check("T02", 2, read32(UART0_BASE + UART_TXD_OFFSET) == 0x55u);

    /* clear the overrun flag */
    REG32(UART0_BASE + UART_STS_OFFSET) = UART_STS_TXE_MSK;
}
`;
  const t03 = `#include "soc_map.h"
#include "timer_regs.h"
#include "fw_test.h"

/* T03: TIMER0 one-shot, 1 ms */
void t03_timer(void)
{
    REG32(TIMER0_BASE + TIMER_LOAD_OFFSET) = FW_CPU_CLK_HZ / 1000u;
    REG32(TIMER0_BASE + TIMER_VALUE_OFFSET) = 0u;
    REG32(TIMER0_BASE + TIMER_CTRL_OFFSET) = TIMER_CTRL_EN_MSK;
    wait_until(REG32(TIMER0_BASE + TIMER_INT_OFFSET) != 0u, 2000u);
    REG32(TIMER0_BASE + TIMER_INT_OFFSET) |= 1u;
    fw_check("T03", 1, REG32(TIMER0_BASE + TIMER_INT_OFFSET) == 0u);
}
`;
  const logA = `[BOOT] rom ok, strap 100, build A
[T01] step 1 PASS id 0x00010000
[T01] step 2 PASS
[T01] step 3 FAIL edge flags 0x00000004 not cleared
[T01] RESULT FAIL 2/3
[T02] step 1 PASS
[T02] step 2 FAIL got 0x00000000 exp 0x00000055
[T02] RESULT FAIL 1/2
[T03] step 1 FAIL int 0x00000001
[T03] RESULT FAIL 0/1
[BOOT] done`;
  const logB = `[BOOT] rom ok, strap 100, build B
[T01] step 1 FAIL id 0x00010001
[T01] step 2 PASS
[T01] step 3 PASS
[T01] RESULT FAIL 2/3
[T02] step 1 PASS
[T02] step 2 FAIL got 0x00000000 exp 0x00000055
[T02] step 3 PASS
[T02] RESULT FAIL 2/3
[T03] step 1 SKIP TIMER0 not in this build
[BOOT] done`;

  const f = (name, text) => ({name, text});
  return {
    old: [f('soc_map.h', soc1), f('gpio_regs.h', gpio1), f('uart_regs.h', uart1), f('timer_regs.h', timer1)],
    new: [f('soc_map.h', soc2), f('gpio_regs.h', gpio2), f('uart_regs.h', uart2), f('timer_regs.h', timer2)],
    app: [f('t01_gpio.c', t01), f('t02_uart.c', t02), f('t03_timer.c', t03)],
    logA: [f('build_a.log', logA)],
    logB: [f('build_b.log', logB)],
  };
})();
