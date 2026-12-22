* 階層式 D 型正反器：點方塊看內部
.subckt inv a y vdd gnd
MP y a vdd vdd pmos W=2u L=0.18u
MN y a gnd gnd nmos W=1u L=0.18u
.ends
.subckt tg a b en enb vdd gnd
MN a en b gnd nmos W=1u L=0.18u
MP a enb b vdd pmos W=2u L=0.18u
.ends
.subckt latch d q en enb vdd gnd
X1 d m en enb vdd gnd tg
X2 m qb vdd gnd inv
X3 qb q vdd gnd inv
X4 q m enb en vdd gnd tg
.ends
.subckt dff d clk q vdd gnd
XI1 clk ckb vdd gnd inv
XI2 ckb ck vdd gnd inv
XM d mq ckb ck vdd gnd latch
XS mq q ck ckb vdd gnd latch
.ends
XFF1 d clk q vdd gnd dff
VDD vdd gnd 1.8
.end
