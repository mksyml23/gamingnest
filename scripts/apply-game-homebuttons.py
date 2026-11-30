from pathlib import Path
import base64, json, os, zlib

ROOT = Path(os.environ.get("GN_ROOT", Path(__file__).resolve().parents[1]))
DATA = """c-rk+ZExE+68<aP1XxReWJ~f(9Qoz0?e)3~G>2~6{cu3O&=O@4kwh&?#dZz<_Zw1@Ejf1L-4A!b!6=a0;&9$)o*5<E8^K7v#3>QI@@Ga^W-mCwLEMdHn%wv|Qz17AK{T8_-Yhd)(b*Y(w)Nx3oB3mQTR#q1COJ#QHfMrL$}&HqYZ6W*%l#Cu4cE!n7RjCsfg@sL5M$F!5NQK}X-*On$=B%=1rYv#uOV6co;$c3jQft`OhPL11aJH(A?wK!=l(cfPjEs(H7ZFe{D5SV@JR$J+7V7^vhm+>iW5uVOxS{O8tqP)g0S`S*`kn=Wm}x*1aq7P#LrkpCJV+x!hJViBf%0HqG!wv+lK4qiFG?7<Sx25D@vQ=kQTzf2UT+%hBRBM&&ch=g9Q$rmYfw?=pWcDExue}V{ExY%NtwWdk?%3u!Qjgk^XAk5+_<jk*N*#?;J;S?YUhS9h*IoWG(HG1dL-HG;K^mB>2k~IS!OwUB@FS=)JZ@j6=5a9W+p?f}4@n$+6VGZhr_06<mNuIiuR;s~94n87V)lIL=Qy+K<_@a?%-hm&d?C8a_lDFA@@(+lVG0!(VW^jAcfIFu=sIIgt<-5iy?n`cr}>`L|(1Xv~wsD-ku{EmLO8jo%#(YjZ%bjgy3}NO(s7hy{hPpQ)h0<GdX$vMnoQLNns`_gQlrMbV^sY_lkW#P_{?4MP8(l8|BpO2l5#P{#gX43%PTUlyRMfFa!ZQ~6xypo*y~!LnEc{Xu+JDF7Nwd%EnQ=%*s!G?(qZP;<1)L){&WsK^49SBANL%n+gxGD2`c3I*9+68SM9>f`&(uc6U7X4ElF#EC3;Hc@xsv5;ti`E1W2fbJkk#l+}9XX-$GVcrGBUb53C;LvwcatdY>ql2Lw>;x}J(y=<9fEpcyYoYpzvRYmI!dXtZ+!&okVZ+7S(I^^4Q6>8vxvtHNsTWHi)x~vZxn5cD1GAwO%`(D&`Tp>E)|ujcBw_{@mmz(;K`|#0JnzBBgQf7`tM)3A41vuM^?woYth%a#R(O5KYaC2_c;3-s_kLfnaMM*CFbhA#Gzkq*NNKh+4fP)+icW#~jr9U#RGuYd!GySC%oSs<7<0v#E5=-eF^&@sF2|UQs1F!3++&RQe}FLpeE&p#K$p2<%oSs<7<0v#E5=-iF;Nr*mt)KY)CY{Yx7>l{jiBI1|1*r4mMr&Ta$Jap9J$E}9PGchgnd!8D8({};i#@MCC44PNS{u7<<(2EtWE~4#(RBr_F7ss)va6zEv~#C&LW%$a?JHJ-jMT|7E+aI2f{kxN{+T_RscwyCPh2(AjJp-7%Dnp%QmYM8Je;Xs|=OAAa4@a>HMHPUfEa~-Bh@dK48rpke;(_IsfwR_irEnp-NqUJq|o4qDaq2e*RUTm(kuwb=p%BI>#>lAjDY*>$0d#1;VbvsSi+_a60SUzHs&N)S*WP-#MBVy!-q6{j{Kw4n75>JtZ{2SJz+Py0cus+q<!;&q63vyM~^m;09o!*_tiB#W1#@?*!ccz%pi~@Iyo3?xo^$aLpD<t!nDtz-bHwo*HB{LhEVfgod~7z`gTE_4wf(fTZj)N7IHoP}4;d$Q{%l9$?%X!ffFTtgbh%XNy}h0!&(*P#u*yvaKDuNLcVRNikni)f^%8sjp^)no*^Z9!k6s2!-AN`6SRciMd4Hm&cnUSGBTj4^ggL4IeLuuG3bJ+auMjGxmtLsMS)4dl;0|U~@KpN7K#js9nVbhpl#1XRkRq-_i~>S=MNcm`GuQ_P6njlY*20it47NpH0d~G^$Ay;C(H!4BS+;wI{L>v+Zt@U?IQLl+2vTyCS6QVX3eO{QmyagP}>=eMQ4k6<KI)oQ735E8A_m9-)^H7b8>_f1B==2G#5pora4}H1Jj;bj+?EqhO!el@1`F{`S1~s?s}?rf*auJ-7sLS51p*nD4@n3VdI>NZl}B^}rs@E_Ofz8Nq%|{wM%$-(@t_qxe5LC~PRLKQma7T1;E^@Aj>|I)ys<_zY@&rUJAh+~@=e4W2rdVb11T$d)pP%tMA%384I_vZ>*!29b8b&TQxW1;Kh%onswJ_ABVxY^8knt12|eZbR$dw6dNgW<QnY{QUDz4ZSBjXk^ZXi?5{VLd{+Q1HRYQ_qzICSKsUEdtH4mS$!9GWH7#X^}UGtu=@7LFp*mB-GBLac)!56Q(JEd6SgcQQ@!Ne;u~X;v%JXRpxp0(^WT8!N(oin`me6LCAU|W(rTG3Kh&9Uq_tg<m7*)k_A-ccWI+8x#SOjIUNSgL_0a&P-f?TbhUwaM$0w%qGW^Fo$*3wh{Rvw2aQLEEg9qOTh8-kKkhk7Nd{9KF5y0BgC}CLox|_C48Q^~38#Gsi3#}SA+%>8jOB*4;D6P+7PmaBY>(v?sa5K_)qZT`-RwEooeT*AzO2q@Xeb+8Q-}M}WAekL^fPO1r)<T~O8iJtMn@{uk`vQ^+ZCJrk=|$*-f+`e2G(#9gWCePVT=>&oKA*B=uT^D{9!Px8(^97i1v``wtY+B)Rwu~`QOOQ_)UztD6=Pu+*1RIkp%Z5zB55vRf6SQ_C?h0PdgvRRfah1;X%Cnx#=om@#RQh2B<aBb3R0>zrKm+r^U@9h5d}6%P$>XIjl<qXHV0nsiw!FBB?O2Fb(^L+2W$l`;X)9zJO|S(6jQJOLyD*|JOGybiEv?Qwjx)`7CBN{%J{(h<2r}X5X3-Pj?}MEz)+!dLq(?cVr4}-LF$jh(1JpP0kPn2u%E3m1d1&6Dy)QPBlJR7@$a#u^$z8H!zk<d?GgQ`c-|V)t2QBGwt7&nq73s-izw^!LP45#FQj~S_8uvB8q$ST4fL4JW|bG(%yz9#S|;>cZ=XuCm+ziVx76*ST>`Ke_uli$8jjSYGEpZnQQgHK51-?GXK?Cv;+$%VjYg!Wxg1u4OzzHW;QRFps_pSxtZGiZ^Ul1)>Z=j)JZA(2m(Xq1mAXTcB4^i`oPYIEy6)uuwfhe<#iIN"""
PATCHES = json.loads(zlib.decompress(base64.b85decode(DATA)).decode())

def apply_patch(relative_path, block):
    path = ROOT / relative_path
    raw = path.read_bytes().decode("utf-8")
    newline = "\\r\\n" if "\\r\\n" in raw else "\\n"
    text = raw.replace("\\r\\n", "\\n")
    if block in text:
        return
    marker = "</body>"
    count = text.count(marker)
    if count != 1:
        raise RuntimeError(f"Expected exactly one </body> in {relative_path}; found {count}")
    if "id=\\\"gn-game-nav-style\\\"" in text or "id=\\\"gn-game-controls-script\\\"" in text:
        raise RuntimeError(f"Partial/conflicting game controls patch in {relative_path}")
    path.write_bytes(text.replace(marker, block + "\\n" + marker, 1).replace("\\n", newline).encode("utf-8"))

for relative_path, block in PATCHES.items():
    apply_patch(relative_path, block)
print(f"Applied game controls patch to {len(PATCHES)} pages (idempotent).")