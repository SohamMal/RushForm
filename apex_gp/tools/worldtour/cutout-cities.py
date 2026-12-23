"""Cut the sky out of city pictures taken by shoot.mjs with "matte". python cutout-cities.py <shots folder> <assets folder> [name ...]"""
import sys,glob,os
import numpy as np
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
S,O=sys.argv[1]+"/",sys.argv[2]+"/"
def cut(n):
    L=lambda m:np.asarray(Image.open(f"{S}{n}{m}.png").convert("RGB")).astype(np.float32)
    W,B,EW,EB=[L("."+m) for m in("white","black","ewhite","eblack")]
    a=1-((W-B).mean(2)/np.maximum(1,(EW-EB).mean(2))); a=np.clip((a-.04)/.92,0,1); a[int(a.shape[0]*.772):]=1
    pale=n=="wonders-machu"  # bright cloud: thin the mist over the name and deepen the sky behind it
    if pale: h=int(a.shape[0]*.5); a[:h]=np.where(a[:h]<.8,a[:h]*.3,.24+(a[:h]-.8)/.2*.76)
    f=Image.open(f"{S}{n}.png").convert("RGB"); f.putalpha(Image.fromarray((a*255).astype("uint8"))); f.resize((1920,1080),Image.LANCZOS).save(O+n+"-front.webp",quality=80,method=6)
    s=np.asarray(Image.open(f"{S}{n}.sky.png").convert("RGB")).astype(np.float32)
    if pale: y=np.linspace(0,1,s.shape[0])[:,None,None]; s*=np.array([.56,.66,.76],np.float32)+np.array([.44,.34,.24],np.float32)*np.clip((y-.3)/.4,0,1)
    Image.fromarray(s.astype("uint8")).resize((1280,720),Image.LANCZOS).save(O+n+"-sky.webp",quality=82)
names=sys.argv[3:] or sorted(os.path.basename(p)[:-4] for p in glob.glob(S+"*.png") if os.path.basename(p).count(".")==1)
with ThreadPoolExecutor(4) as x: list(x.map(cut,names))
