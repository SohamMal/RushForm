# Draws the four city names from geometry (cap height 100, y down) and the four doorway shapes.
import json,math
from shapely.geometry import Polygon,LineString,Point,box,MultiPolygon
from shapely.ops import unary_union as U
from shapely.affinity import translate,scale
P=Polygon
def arc(cx,cy,rx,ry,a,b,n=60): return [(cx+rx*math.cos(math.radians(a+(b-a)*i/n)),cy+ry*math.sin(math.radians(a+(b-a)*i/n))) for i in range(n+1)]
def ln(p,w,cap=2): return LineString(p).buffer(w/2,cap_style=cap,join_style=2,mitre_limit=8)
def row(ls,gap):
    x=0;o=[]
    for i,g in enumerate(ls):
        a=g.bounds; o.append(translate(g,x-a[0])); x+=a[2]-a[0]+(gap[i] if isinstance(gap,list) and i<len(gap) else gap if not isinstance(gap,list) else 0)
    return U(o)
# --- Mumbai: Art Deco of Marine Drive. Stripes stepping from heavy to fine, hairline bowls.
T=3
BARS=[(0,13),(16,7),(26,3.4)]
def deco(shape,outline): 
    b=U([box(x,-5,x+w,105) for x,w in BARS]).intersection(shape); return b.union(outline)
def dM():
    full=box(0,0,96,100); v=[(29.5,0),(62,74),(94.5,0)]
    return U([box(x,0,x+w,100) for x,w in BARS]+[ln([(29.4,2),(62,76),(94.5,2)],T),box(93,0,96,100)]).intersection(full)
def dU():
    r=39; path=[(1.5,0),(1.5,100-r)]+arc(r,100-r,r-1.5,r-1.5,180,0)+[(2*r-1.5,0)]
    shape=P([(0,0),(0,100-r)]+arc(r,100-r,r,r,180,0)+[(2*r,0)]); return deco(shape,ln(path,T))
def dB():
    up=[(0,1.5),(40,1.5)]+arc(40,21.5,20,20,-90,90)+[(0,41.5)]; lo=[(0,41.5),(42,41.5)]+arc(42,70,28.5,28.5,-90,90)+[(0,98.5)]
    return U([box(x,0,x+w,100) for x,w in BARS]+[ln(up,T),ln(lo,T)])
def dA():
    W=92; tri=P([(W/2-1,0),(W/2+1,0),(W,100),(0,100)]); s=(W/2)/100
    b=[P([(W/2+x,0),(W/2+x+w,0),(x+w,100),(x,100)]) for x,w in [(0,14),(17.2,7.4),(27.6,3.6)]]
    b=[g.intersection(P([(W/2,0),(W,100),(0,100)])) for g in b]
    return U(b+[ln([(W/2,2),(W-1.6,100)],T),ln([(30,74),(W-13,74)],T)]).intersection(box(0,0,W,100))
def dI(): return U([box(x,0,x+w,100) for x,w in BARS])
mum=row([dM(),dU(),dM(),dB(),dA(),dI()],[11,11,11,5,7])
# --- Jaipur: solid sandstone letters whose openings are cusped palace arches.
def cusp(w,h,n=7,point=True):
    """Multifoil arch opening, base at y=0 going up to -h, centred on x=0."""
    r=w/2; sh=h-r*1.18; pts=[]
    for i in range(n):
        a=math.pi*(i+.5)/n; k=1+(.18*max(0,math.cos((a-math.pi/2)*2.2)) if point else 0)
        pts.append(Point(-math.cos(a)*r*.8,-sh-math.sin(a)*r*.8*k).buffer(r*.265))
    core=P([(-r*.93,0)]+[(-r*.93,-sh)]+[( -math.cos(math.pi*i/40)*r*.84,-sh-math.sin(math.pi*i/40)*r*.86) for i in range(41)]+[(r*.93,-sh),(r*.93,0)])
    return U(pts+[core])
def ogee(w,h,sh):
    """Outer pointed arch: vertical to sh, then curves in to a point at h."""
    r=w/2; L=[]
    for i in range(41):
        t=i/40; x=(1-t)**3*r+3*(1-t)**2*t*r+3*(1-t)*t*t*(r*.42); y=(1-t)**3*sh+3*(1-t)**2*t*(sh+(h-sh)*.62)+3*(1-t)*t*t*(sh+(h-sh)*.8)+t**3*h
        L.append((x,-y))
    return P([(r,0)]+L+[(-x,y) for x,y in reversed(L)]+[(-r,0)])
fin=lambda x,y,s=1:U([Point(x,y).buffer(3.4*s),Point(x,y-5.6*s).buffer(2*s),P([(x-1.1*s,y-5*s),(x,y-14*s),(x+1.1*s,y-5*s)])])
def stemJ(x,w=19,y0=0,y1=100): 
    cap=[box(x,y0,x+w,y1),box(x-4,y0,x+w+4,y0+5.5)]
    return cap
def jA():
    g=ogee(82,100,44).difference(U([translate(cusp(42,43),0,0)]))
    g=g.difference(translate(scale(cusp(20,25,5),1,1,origin=(0,0)),0,-54)); return U([translate(g,0,100),box(-45,94.5,-17,100),box(17,94.5,45,100)])
def jU():
    r=40; o=P([(-r,0),(-r,58)]+arc(0,58,r,42,180,0)+[(r,0)]); hole=translate(scale(cusp(43,82),1,-1,origin=(0,0)),0,0)
    return U([o.difference(hole),box(-r-4,0,-17.5,5.5),box(17.5,0,r+4,5.5)])
def jI(): return U(stemJ(0)+[box(-4,94.5,23,100)])
def jJ():
    hook=[(0,0)]; o=P([(26,0),(45,0),(45,66)]+arc(17,66,28,34,0,140)+[(-1,80)]+list(reversed(arc(17,66,9,17,0,140)))+[(26,66)])
    return U([o,box(22,0,49,5.5),Point(-1,79).buffer(9.5)]).buffer(2.5).buffer(-2.5)
def bowl(h=58,w=62):
    o=P([(0,0),(w-29,0)]+arc(w-29,h/2,29,h/2,-90,90)+[(0,h)])
    q=scale(cusp(27,27,6,False),1,1,origin=(0,0)); 
    from shapely.affinity import rotate
    q=rotate(q,90,origin=(0,0)); return o.difference(translate(q,19,h/2))
def jP(): return U([bowl()]+stemJ(0)[:1]+[box(-4,0,19,5.5),box(-4,94.5,23,100)])
def jR(): return U([bowl(55),box(0,0,19,100),box(-4,0,19,5.5),box(-4,94.5,23,100),P([(20,52),(41,50),(66,94.5),(72,94.5),(72,100),(46,100)])])
jai=row([jJ(),jA(),jI(),jP(),jU(),jR()],[1,6,8,4,8])
# --- Delhi: cast concrete slabs with shadow gaps, cut to the rake of the assembly-hall roof.
G=3.6; k=.42
def sl(x,y,w,h,cut=True): return P([(x,y),(x+w,y),(x+w-(h*k if cut else 0),y+h),(x,y+h)])
st=lambda x:box(x,0,x+30,100)
def cE(): x=30+G; return U([st(0),sl(x,0,42,27),sl(x,36.5,34,27),sl(x,73,42,27)])
def cL(): return U([st(0),sl(30+G,73,40,27)])
def cH(): return U([st(0),box(30+G,36.5,30+G+17,63.5),st(47+2*G)])
def cD(): x=30+G; return U([st(0),P([(x,0),(x+22,0),(x+50,28),(x+50,72),(x+22,100),(x,100),(x,73),(x+13,73),(x+21,65),(x+21,35),(x+13,27),(x,27)])])
cT=lambda:U([P([(0,0),(84,0),(84-11,27),(11,27)]),box(27,27+G,57,100)])
dl=row([st(0),st(0),cT(),cD(),cE(),cL(),cH(),st(0)],[9,8,26,9,8,9,10])
# --- Seven Wonders: marble capitals, thick and thin like a flat pen, with an inlaid lozenge.
def nib(p,w,h=1.7):
    o=[]
    for a,b in zip(p,p[1:]): o.append(U([Point(a[0]+s,a[1]).buffer(.01) for s in(-w/2,w/2)]+[Point(b[0]+s,b[1]).buffer(.01) for s in(-w/2,w/2)]).convex_hull)
    return U(o).buffer(h/2,join_style=2) if h else U(o)
ser=lambda x,y,w:box(x-w/2,y-(0 if y<50 else 2),x+w/2,y+(2 if y<50 else 0))
def lz(x,y): return P([(x,y-9),(x+3.1,y),(x,y+9),(x-3.1,y)])
def stem(x,w=14.5): return U([box(x-w/2,0,x+w/2,100),ser(x,0,w+15),ser(x,100,w+15)]).difference(lz(x,50))
def thin(x): return U([box(x-1.1,0,x+1.1,100),ser(x,0,19),ser(x,100,19)])
def wW():
    d=lambda a,b,w:P([(a-w/2,0),(a+w/2,0),(b+w/2,100),(b-w/2,100)])
    return U([d(8,38,14.5),P([(36,100),(39,100),(66,0),(63.4,0)]),d(58,86,14.5),P([(84,100),(87,100),(113,0),(110.4,0)]),ser(8,0,30),ser(58,0,26),ser(112,0,20)])
def wO():
    o=P(arc(48,50,48,51.5,0,360,120)); i=P(arc(48,50,33,48.8,0,360,120)); return o.difference(i).difference(U([lz(7.6,50),lz(88.4,50)]))
def wN(): return U([thin(8),thin(84),P([(5,0),(22,0),(85,100),(80,100)]),ser(8,0,24)]).intersection(box(-6,0,100,101))
def wD():
    o=P([(10,0),(38,0)]+arc(38,50,50,50,-90,90)+[(10,100)]); i=P([(10,2),(38,2)]+arc(38,50,35,48,-90,90)+[(10,98)]); return U([stem(10),o.difference(i)]).difference(lz(80.6,50))
def wE(): return U([stem(8),box(8,0,60,2),box(8,98,62,100),box(15,48.6,46,50.6),box(58,0,60,20),box(60,79,62,100),box(44,40,46,59)]).difference(lz(8,50))
def wR():
    st=U([box(2.75,0,17.25,100),ser(10,0,29.5),ser(10,100,29.5)])
    o=P([(10,0),(38,0)]+arc(38,25.5,31,25.5,-90,90)+[(10,51)]); i=P([(10,2),(36,2)]+arc(36,25.5,18.5,23.5,-90,90)+[(10,49)])
    leg=P([(36,50),(52,50)]+[(52+17*math.sin(t/20*1.5708),50+46*(t/20)) for t in range(1,21)]+[(78,98),(78,100),(64,100),(55,92)]); return U([st,o.difference(i),leg]).difference(lz(10,50))
def wS():
    import numpy as np
    from numpy import array
    seg=[[(61,18),(54,2),(40,1),(32,1)],[(32,1),(14,1),(8,14),(8,25)],[(8,25),(8,46),(58,50),(58,74)],[(58,74),(58,90),(46,99),(32,99)],[(32,99),(20,99),(8,95),(3,79)]]
    pts=[]
    for a,b,c,d in seg:
        for i in range(24):
            t=i/24; pts.append(tuple((1-t)**3*array(a)+3*(1-t)**2*t*array(b)+3*(1-t)*t*t*array(c)+t**3*array(d)))
    pts.append((3,79)); n=len(pts); o=[]
    for i in range(n-1):
        q=[]
        for j in(i,i+1):
            u=j/(n-1); w=1+15*math.exp(-((u-.5)/.17)**2)+7*math.exp(-((u-.3)/.09)**2)+7*math.exp(-((u-.7)/.09)**2); q+=[(pts[j][0]-w/2,pts[j][1]),(pts[j][0]+w/2,pts[j][1])]
        o.append(P(q).convex_hull)
    return U([U(o).buffer(.8),P([(60,0),(62,0),(62,28),(60,28)]),P([(2,72),(4,72),(4,100),(2,100)])]).intersection(box(-9,-.6,75,100.6))
won=row([wW(),wO(),wN(),wD(),wE(),wR(),wS()],[3,9,9,8,8,5])
# --- Sahyadri: the hill forts. Battered basalt bastions, a low parapet of leaf-shaped battlements, pointed gates.
def mer(x0,x1,y=0,p=8,h=6.4):
    n=max(2,round((x1-x0)/p)); d=(x1-x0)/n; o=[]
    for i in range(n):
        c=x0+(i+.5)*d; r=d*.4; o.append(P([(c-r,y+1),(c-r,y-h*.42),(c-r*.55,y-h*.76),(c,y-h),(c+r*.55,y-h*.76),(c+r,y-h*.42),(c+r,y+1)]))
    return U(o)
def gateway(cx,base,w,h): return translate(ogee(w,h,h*.5),cx,base)
def bast(x,w=23,b=2): return U([P([(x+b,0),(x+w-b,0),(x+w,100),(x,100)]),mer(x+b,x+w-b)])
course=lambda g:g.difference(box(-9,6.4,200,8.2))
def fS():
    c=[(64,10.5),(29,10.5)]+arc(29,30.2,19.7,19.7,-90,-270)+[(40,49.9)]+arc(40,69.7,19.8,19.8,-90,90)+[(2,89.5)]
    return course(U([LineString(c).buffer(10.5,cap_style=2,join_style=1),mer(25,64)]))
def fA(): return course(U([P([(25,0),(57,0),(84,100),(-2,100)]).difference(U([P([(23,100.1),(29.5,76),(52.5,76),(59,100.1)]),gateway(41,59,17,38)])),mer(25,57)]))
def fH(): return U([course(bast(0)),course(bast(57)),box(21,39,59,66).difference(gateway(40,82,35,28))])
def fY(): return course(U([P([(0,0),(24,0),(41.5,39),(59,0),(83,0),(53,60),(54,100),(29,100),(30,60)]),mer(0,24),mer(59,83)]))
def fD(): return course(U([P([(2,0),(36,0)]+arc(36,50,43,50,-90,90)+[(0,100)]).difference(gateway(39.5,83,33,66)),mer(2,42)]))
def fR(): return course(U([P([(2,0),(40,0)]+arc(40,29.5,32,29.5,-90,90)+[(23.6,59),(23.6,100),(0,100)]).difference(gateway(36.5,43,25,27)),P([(30,55),(55,54),(80,100),(53,100)]),mer(2,46)]))
sah=row([fS(),fA(),fH(),fY(),fA(),fD(),fR(),course(bast(0))],[6,9,5,-5,9,9,8])
bastion=U([P([(5,0),(73,0),(78,92),(0,92)]),mer(5,73,0,13.6,11)])
def path(g):
    g=g.simplify(.04); o=""
    for p in (g.geoms if isinstance(g,MultiPolygon) else [g]):
        for r in [p.exterior]+list(p.interiors): o+="M"+"L".join(f"{x:.2f} {y:.2f}" for x,y in list(r.coords)[:-1])+"Z"
    return o
out={}
for n,g in(("mumbai",mum),("jaipur",jai),("delhi",dl),("sahyadri",sah),("wonders",won)):
    a=g.bounds; g=translate(g,-a[0],-a[1]); out[n]={"w":round(a[2]-a[0],2),"h":round(a[3]-a[1],2),"d":path(g)}
# doorways, unit box 0..1 wide, 0..1 tall, all with the same number of points
def door(g):
    a=g.bounds; g=scale(translate(g,-a[0],-a[1]),1/(a[2]-a[0]),1/(a[3]-a[1]),origin=(0,0)); r=g.exterior
    s=r.project(Point(0,1)); return [[round(v,4) for v in r.interpolate((s+r.length*i/160)%r.length).coords[0]] for i in range(160)]
taj=ogee(78,100,66)
doors={"mumbai":door(P([(-39,0),(-39,-58)]+arc(8,-58,47,47,180,260,40)+list(reversed([(-x,y) for x,y in arc(8,-58,47,47,180,260,40)]))+[(39,-58),(39,0)])),"jaipur":door(cusp(78,100,7)),"delhi":door(P([(-39,0),(-39,-44),(14,-100),(39,-52),(39,0)])),"wonders":door(taj),"sahyadri":door(bastion)}
json.dump({"names":out,"doors":doors},open("letters.json","w"))
h="<body style='background:#335;margin:10px'>"+"".join(f"<svg viewBox='-3 -3 {v['w']+6} {v['h']+6}' width=1150 style='display:block;margin:12px'><path fill-rule=evenodd fill='#fff6e8' d='{v['d']}'/></svg>" for v in out.values())+"".join("<svg viewBox='-.05 -.05 1.1 1.1' width=130 height=165 preserveAspectRatio=none><polygon fill='#fff6e8' points='"+" ".join(f"{x},{y}" for x,y in d)+"'/></svg>" for d in doors.values())
open("letters.html","w").write(h); print({k:v["w"] for k,v in out.items()})
