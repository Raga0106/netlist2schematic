* 五顆電晶體 OTA
.subckt ota5t inp inn out vb vdd vss
M1 n1  inp tail vss nmos W=10u L=0.5u
M2 out inn tail vss nmos W=10u L=0.5u
M3 n1  n1  vdd  vdd pmos W=20u L=0.5u
M4 out n1  vdd  vdd pmos W=20u L=0.5u
M5 tail vb vss  vss nmos W=20u L=1u
.ends
