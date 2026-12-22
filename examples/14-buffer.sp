* 反相器鏈（輸出緩衝器）
.subckt buf in out vdd gnd
MP1 a in vdd vdd pmos W=2u L=0.18u
MN1 a in gnd gnd nmos W=1u L=0.18u
MP2 b a vdd vdd pmos W=6u L=0.18u
MN2 b a gnd gnd nmos W=3u L=0.18u
MP3 out b vdd vdd pmos W=18u L=0.18u
MN3 out b gnd gnd nmos W=9u L=0.18u
.ends
