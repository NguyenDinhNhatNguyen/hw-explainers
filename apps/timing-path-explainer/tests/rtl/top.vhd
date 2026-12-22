-- Test design: VHDL top with one entity instance.
library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;

entity top is
  port (
    clk  : in  std_logic;
    en   : in  std_logic;
    leds : out std_logic_vector(7 downto 0)
  );
end entity top;

architecture rtl of top is
  signal count : unsigned(7 downto 0);
  signal leds_q : std_logic_vector(7 downto 0);
begin
  u_cnt : entity work.counter
    port map (clk => clk, en => en, count => count);

  process (clk)
  begin
    if rising_edge(clk) then
      leds_q <= std_logic_vector(count);
    end if;
  end process;
  leds <= leds_q;
end architecture rtl;
