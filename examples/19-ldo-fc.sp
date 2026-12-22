* LDO with folded-cascode error amplifier and MOS capacitors (after Electronics 2022, 11(6) 949, Fig. 3, simplified)
.subckt ldo_fc vref vout vb1 vb2 vb3 vbn vdd vss
MT t vbn vss vss nch W=10u L=1u
M1A a1 vfb t vss nch W=20u L=0.5u
M1B a2 vref t vss nch W=20u L=0.5u
M2A a1 vb1 vdd vdd pch W=20u L=1u
M2B a2 vb1 vdd vdd pch W=20u L=1u
M3A m vb2 a1 vdd pch W=20u L=0.5u
M3B v1 vb2 a2 vdd pch W=20u L=0.5u
M4A m vb3 b1 vss nch W=10u L=0.5u
M4B v1 vb3 b2 vss nch W=10u L=0.5u
M5A b1 m vss vss nch W=10u L=1u
M5B b2 m vss vss nch W=10u L=1u
MP vout v1 vdd vdd pch W=5000u L=0.18u
MC vout v1 vout vout pch W=10u L=2u m=20
MD vss vdd vss vss nch W=20u L=5u m=10
Rf1 vout vfb 100k
Rf2 vfb vss 100k
CL vout vss 1u
.ends
