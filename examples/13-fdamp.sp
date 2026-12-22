* 全差動放大器與共模回授（CDL 寫法）
*.GLOBAL vdd! gnd!
.SUBCKT fda VIP VIN VON VOP VBN VCM
*.PININFO VIP:I VIN:I VBN:I VCM:I VON:O VOP:O
MM0 tail VBN gnd! gnd! nch W=4u L=1u
MM1 VON VIP tail gnd! nch W=8u L=200n
MM2 VOP VIN tail gnd! nch W=8u L=200n
MM3 VON cmfb vdd! vdd! pch W=16u L=500n
MM4 VOP cmfb vdd! vdd! pch W=16u L=500n
RR1 VON sense 50K
RR2 sense VOP 50K
MM5 t2 VBN gnd! gnd! nch W=4u L=1u
MM6 d7 sense t2 gnd! nch W=4u L=200n
MM7 cmfb VCM t2 gnd! nch W=4u L=200n
MM8 cmfb cmfb vdd! vdd! pch W=8u L=500n
MM9 d7 d7 vdd! vdd! pch W=8u L=500n
.ENDS
