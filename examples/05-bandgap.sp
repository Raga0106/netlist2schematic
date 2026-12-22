* 能隙參考電壓
.subckt bandgap vref vdd gnd
MP1 a g vdd vdd pmos W=10u L=2u
MP2 b g vdd vdd pmos W=10u L=2u
MP3 vref g vdd vdd pmos W=10u L=2u
MN1 g a t gnd nmos W=5u L=1u
MN2 h b t gnd nmos W=5u L=1u
MP4 h h vdd vdd pmos W=5u L=1u
MP5 g h vdd vdd pmos W=5u L=1u
MN3 t vref gnd gnd nmos W=5u L=2u
Q1 gnd gnd a pnp
R1 b e2 5.4k
Q2 gnd gnd e2 pnp
R2 vref e3 50k
Q3 gnd gnd e3 pnp
.ends
