* 摺疊疊接 OTA
.subckt folded inp inn out vbn vbp vcn vcp vdd vss
M0 tail vbn vss vss nmos W=20u L=1u
M1 f1 inp tail vss nmos W=20u L=0.5u
M2 f2 inn tail vss nmos W=20u L=0.5u
M3 f1 vbp vdd vdd pmos W=40u L=1u
M4 f2 vbp vdd vdd pmos W=40u L=1u
M5 m1 vcp f1 vdd pmos W=20u L=0.5u
M6 out vcp f2 vdd pmos W=20u L=0.5u
M7 m1 vcn g1 vss nmos W=10u L=0.5u
M8 out vcn g2 vss nmos W=10u L=0.5u
M9 g1 m1 vss vss nmos W=10u L=1u
M10 g2 m1 vss vss nmos W=10u L=1u
CL out vss 2p
.ends
