* 二輸入 NAND
.subckt nand2 a b y vdd gnd
MP1 y a vdd vdd pmos W=2u L=0.18u
MP2 y b vdd vdd pmos W=2u L=0.18u
MN1 y a n1 gnd nmos W=2u L=0.18u
MN2 n1 b gnd gnd nmos W=2u L=0.18u
.ends
