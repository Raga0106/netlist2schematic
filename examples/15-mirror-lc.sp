* 交叉耦合 LC 振盪器
.subckt lcvco outp outn iref vdd gnd
L1 vdd outp 2n
L2 vdd outn 2n
C1 outp outn 500f
M1 outp outn t gnd nmos W=20u L=0.13u
M2 outn outp t gnd nmos W=20u L=0.13u
M3 t iref gnd gnd nmos W=40u L=0.5u
M4 iref iref gnd gnd nmos W=10u L=0.5u
.ends
