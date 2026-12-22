import numpy as np
from PIL import Image
import os
S="v2/";O="D:/RUSHFORM/game/apex_gp/docs/worldtour-concept/doors/";os.makedirs(O,exist_ok=True)
sh=[]
for n in ['jaipur-lake', 'jaipur-gate', 'jaipur-hall', 'jaipur-obs', 'jaipur-city', 'delhi-avenue', 'delhi-circle', 'delhi-square', 'delhi-food', 'wonders-colosseum', 'wonders-wall', 'wonders-petra', 'wonders-pyramid', 'wonders-machu', 'wonders-christ']:
    L=lambda m:np.asarray(Image.open(f"{S}{n}{m}.png").convert("RGB")).astype(float)
    W,B,EW,EB=[L("."+m) for m in("white","black","ewhite","eblack")]
    print(n,"W",W.mean().round(),"B",B.mean().round(),"EW",EW.mean().round(),"EB",EB.mean().round())
    a=1-((W-B).mean(2)/np.maximum(1,(EW-EB).mean(2))); a=np.clip((a-.04)/.92,0,1); a[int(a.shape[0]*.772):]=1
    f=Image.open(f"{S}{n}.png").convert("RGB"); f.putalpha(Image.fromarray((a*255).astype("uint8")))
    f=f.resize((1920,1080),Image.LANCZOS); f.save(O+n+"-front.webp",quality=90); Image.open(f"{S}{n}.sky.png").convert("RGB").resize((1280,720),Image.LANCZOS).save(O+n+"-sky.webp",quality=88)
    t=Image.new("RGB",f.size,(255,0,255));t.paste(f,(0,0),f);sh.append(t.resize((950,534)));0
im=Image.new("RGB",(1900,534*8))
for i,t in enumerate(sh): im.paste(t,(i%2*950,i//2*534))
im.save("m5.jpg",quality=88)
