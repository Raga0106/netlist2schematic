* Recycling folded-cascode OTA (after the conventional RFC OTA in Sensors 2025, 25(8) 2523, Fig. 1)
.subckt rfc_ota inp inn out vbp vcp vcn vdd vss
M0 tail vbp vdd vdd pch W=40u L=0.5u
M1A x1 inp tail vdd pch W=20u L=0.3u
M1B y2 inp tail vdd pch W=20u L=0.3u
M2B y1 inn tail vdd pch W=20u L=0.3u
M2A x2 inn tail vdd pch W=20u L=0.3u
M11 y1 vcn z1 vss nch W=5u L=0.3u
M12 y2 vcn z2 vss nch W=5u L=0.3u
M3B x1 y1 vss vss nch W=15u L=0.5u
M3A z1 y1 vss vss nch W=5u L=0.5u
M4A z2 y2 vss vss nch W=5u L=0.5u
M4B x2 y2 vss vss nch W=15u L=0.5u
M5 g9 vcn x1 vss nch W=10u L=0.3u
M6 out vcn x2 vss nch W=10u L=0.3u
M7 g9 vcp s7 vdd pch W=20u L=0.3u
M8 out vcp s8 vdd pch W=20u L=0.3u
M9 s7 g9 vdd vdd pch W=20u L=0.5u
M10 s8 g9 vdd vdd pch W=20u L=0.5u
.ends
