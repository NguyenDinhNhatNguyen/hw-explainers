-- Test design: VHDL counter used by top.vhd.
library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;

entity counter is
  port (
    clk   : in  std_logic;
    en    : in  std_logic;
    count : out unsigned(7 downto 0)
  );
end entity counter;

architecture rtl of counter is
  signal cnt_q : unsigned(7 downto 0) := (others => '0');
begin
  process (clk)
  begin
    if rising_edge(clk) then
      if en = '1' then
        cnt_q <= cnt_q + 1;
      end if;
    end if;
  end process;
  count <= cnt_q;
end architecture rtl;
