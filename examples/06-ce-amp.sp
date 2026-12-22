* 共射極放大器
VCC vcc 0 12
Vin in 0 AC 1
C1 in b 10u
R1 vcc b 47k
R2 b 0 10k
RC vcc c 3.3k
Q1 c b e 2N3904
RE e 0 1k
CE e 0 100u
C2 c out 10u
RL out 0 10k
.model 2N3904 NPN(BF=200)
.end
