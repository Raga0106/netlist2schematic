* 套筒式疊接放大器
.subckt tele inp inn out vb vcn vcp vdd vss
M0 tail vb vss vss nmos W=20u L=1u
M1 a inp tail vss nmos W=20u L=0.5u
M2 b inn tail vss nmos W=20u L=0.5u
M3 x vcn a vss nmos W=20u L=0.5u
M4 out vcn b vss nmos W=20u L=0.5u
M5 x vcp c vdd pmos W=40u L=0.5u
M6 out vcp d vdd pmos W=40u L=0.5u
M7 c x vdd vdd pmos W=40u L=0.5u
M8 d x vdd vdd pmos W=40u L=0.5u
.ends
