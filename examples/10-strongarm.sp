* StrongARM 比較器
.subckt strongarm inp inn clk outp outn vdd gnd
M1 x inp t gnd nmos W=8u L=0.18u
M2 y inn t gnd nmos W=8u L=0.18u
M3 outn outp x gnd nmos W=4u L=0.18u
M4 outp outn y gnd nmos W=4u L=0.18u
M5 outn outp vdd vdd pmos W=4u L=0.18u
M6 outp outn vdd vdd pmos W=4u L=0.18u
M7 t clk gnd gnd nmos W=8u L=0.18u
MS1 outn clk vdd vdd pmos W=2u L=0.18u
MS2 outp clk vdd vdd pmos W=2u L=0.18u
.ends
