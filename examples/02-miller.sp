* 兩級 Miller 補償運算放大器
.subckt opamp2 inn inp out ibias vdd vss
M1 n1 inn tail vdd pmos W=20u L=0.5u
M2 n2 inp tail vdd pmos W=20u L=0.5u
M3 n1 n1 vss vss nmos W=5u L=0.5u
M4 n2 n1 vss vss nmos W=5u L=0.5u
M5 tail ibias vdd vdd pmos W=20u L=1u
M6 out n2 vss vss nmos W=40u L=0.5u
M7 out ibias vdd vdd pmos W=80u L=1u
M8 ibias ibias vdd vdd pmos W=10u L=1u
Rz n2 nz 2k
Cc nz out 3p
CL out vss 5p
.ends
