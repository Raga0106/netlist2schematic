* 自偏壓互補摺疊疊接放大器（Bazes VCDA）
.subckt vcda inp inn out vdd vss
M3 tp bias vdd vdd pch W=20u L=0.5u
M1a a2 inp tp vdd pch W=20u L=0.5u
M1b b2 inn tp vdd pch W=20u L=0.5u
M4 tn bias vss vss nch W=8u L=0.5u
M2a a1 inp tn vss nch W=8u L=0.5u
M2b b1 inn tn vss nch W=8u L=0.5u
M5a a1 bias vdd vdd pch W=20u L=0.5u
M7a bias bias a1 vdd pch W=20u L=0.5u
M8a bias bias a2 vss nch W=8u L=0.5u
M6a a2 bias vss vss nch W=8u L=0.5u
M5b b1 bias vdd vdd pch W=20u L=0.5u
M7b out bias b1 vdd pch W=20u L=0.5u
M8b out bias b2 vss nch W=8u L=0.5u
M6b b2 bias vss vss nch W=8u L=0.5u
.ends
