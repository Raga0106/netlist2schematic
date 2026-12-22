* Fully differential folded cascode with gain boosting and CMFB block (organisation of Rosenfeld et al., 2003, simplified)
.subckt boost_p inp inn out vdd vss
.ends
.subckt boost_n inp inn out vdd vss
.ends
.subckt cmfb vop von vcm out vdd vss
.ends
.subckt fd_gb inp inn vop von vbt vbp vrp vrn vcm vdd vss
M0 t vbt vss vss nch W=40u L=0.5u
M1 f1 inp t vss nch W=60u L=0.2u
M2 f2 inn t vss nch W=60u L=0.2u
M3 f1 vbp vdd vdd pch W=80u L=0.5u
M4 f2 vbp vdd vdd pch W=80u L=0.5u
M5 von gp1 f1 vdd pch W=60u L=0.2u
M6 vop gp2 f2 vdd pch W=60u L=0.2u
M7 von gn1 s1 vss nch W=30u L=0.2u
M8 vop gn2 s2 vss nch W=30u L=0.2u
M9 s1 vcmfb vss vss nch W=20u L=0.5u
M10 s2 vcmfb vss vss nch W=20u L=0.5u
XA1 vrp f1 gp1 vdd vss boost_p
XA2 vrp f2 gp2 vdd vss boost_p
XA3 vrn s1 gn1 vdd vss boost_n
XA4 vrn s2 gn2 vdd vss boost_n
XC vop von vcm vcmfb vdd vss cmfb
.ends
