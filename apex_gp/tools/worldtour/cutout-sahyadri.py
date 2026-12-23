"""Cut the sky out of the Sahyadri pictures. python cutout-sahyadri.py <shots folder> <assets folder>"""
import sys,glob,os
import numpy as np
from PIL import Image
S,O=sys.argv[1]+"/",sys.argv[2]+"/"
for n in sorted(os.path.basename(p)[:-4] for p in glob.glob(S+"sahyadri*.png") if os.path.basename(p).count(".")==1):
    L=lambda m:np.asarray(Image.open(f"{S}{n}{m}.png").convert("RGB")).astype(float)
    W,B,EW,EB=[L("."+m) for m in("white","black","ewhite","eblack")]
    a=1-((W-B).mean(2)/np.maximum(1,(EW-EB).mean(2))); a=np.clip((a-.04)/.92,0,1); a[int(a.shape[0]*.772):]=1
    if n.endswith(("dudhsagar","sindhudurg")): a=np.where(a<.85,a*.22,.187+(a-.85)/.15*.813)  # thin the mist so the name can be read
    f=Image.open(f"{S}{n}.png").convert("RGB"); f.putalpha(Image.fromarray((a*255).astype("uint8"))); f.resize((1920,1080),Image.LANCZOS).save(O+n+"-front.webp",quality=78,method=6)
    s=L(".sky"); y=np.linspace(0,1,s.shape[0])[:,None,None]; s*=.74+.26*np.clip((y-.12)/.4,0,1)  # heavier monsoon sky behind the name
    Image.fromarray(s.astype("uint8")).resize((1280,720),Image.LANCZOS).save(O+n+"-sky.webp",quality=82)
