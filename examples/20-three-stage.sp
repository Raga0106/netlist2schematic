* Three-stage amplifier with nested Miller compensation (topology of Eschauzier et al., JSSC 1992, Fig. 2, in CMOS)
.subckt nmc inp inn out vbp vbn vdd vss
M0 t vbp vdd vdd pch W=20u L=1u
M1 n1 inn t vdd pch W=20u L=0.5u
M2 n2 inp t vdd pch W=20u L=0.5u
M3 n1 n1 vss vss nch W=5u L=1u
M4 n2 n1 vss vss nch W=5u L=1u
M5 n3 n2 vss vss nch W=10u L=0.5u
M6 n3 n3 vdd vdd pch W=10u L=0.5u
M7 n4 n3 vdd vdd pch W=20u L=0.5u
M8 n4 vbn vss vss nch W=10u L=1u
M9 out n4 vss vss nch W=80u L=0.35u
M10 out vbp vdd vdd pch W=100u L=1u
Cm1 n2 out 4p
Cm2 n4 out 2p
CL out vss 20p
.ends
