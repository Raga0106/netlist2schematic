* Sallen-Key 低通濾波器
.subckt opa inp inn out
E1 out 0 inp inn 1e5
.ends
V1 in 0 AC 1
R1 in a 10k
R2 a b 10k
C1 a out 2.2n
C2 b 0 1n
X1 b fb out opa
Rf out fb 10k
Rg fb 0 10k
.end
