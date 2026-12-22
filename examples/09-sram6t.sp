* 6T SRAM
.subckt sram6t bl blb wl vdd gnd
MP1 q  qb vdd vdd pmos W=0.2u L=0.18u
MN1 q  qb gnd gnd nmos W=0.4u L=0.18u
MP2 qb q  vdd vdd pmos W=0.2u L=0.18u
MN2 qb q  gnd gnd nmos W=0.4u L=0.18u
MA1 bl  wl q  gnd nmos W=0.3u L=0.18u
MA2 blb wl qb gnd nmos W=0.3u L=0.18u
.ends
