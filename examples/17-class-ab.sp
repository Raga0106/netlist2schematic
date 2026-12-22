* Rail-to-rail input, class-AB output (after Hogervorst et al., JSSC 1994, Fig. 11)
.subckt class_ab inp inn out vb1 vb4 ibp ibn vabp vabn vdd vss
Mbp tp ibp vdd vdd pch W=40u L=1u
Mbn tn ibn vss vss nch W=15u L=1u
M1 d1 inn tp vdd pch W=45u L=2u
M2 d2 inp tp vdd pch W=45u L=2u
M3 d3 inn tn vss nch W=15u L=2u
M4 d4 inp tn vss nch W=15u L=2u
M11 d3 g1 vdd vdd pch W=90u L=2u
M12 d4 g1 vdd vdd pch W=90u L=2u
M13 g1 vb1 d3 vdd pch W=90u L=2u
M14 gp vb1 d4 vdd pch W=90u L=2u
M15 g2 vb4 d1 vss nch W=50u L=2u
M16 gn vb4 d2 vss nch W=50u L=2u
M17 d1 g2 vss vss nch W=36u L=2u
M18 d2 g2 vss vss nch W=36u L=2u
M27 g1 vabn g2 vss nch W=20u L=2u
M28 g2 vabp g1 vdd pch W=60u L=2u
M19 gp vabn gn vss nch W=20u L=2u
M20 gn vabp gp vdd pch W=60u L=2u
M25 out gp vdd vdd pch W=120u L=2u
M26 out gn vss vss nch W=40u L=2u
CM1 gp out 2p
CM2 gn out 2p
.ends
