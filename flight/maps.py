"""Original 1K tileable material maps. uv run --with numpy --with pillow flight/maps.py"""
from PIL import Image, ImageDraw
import numpy as np
from pathlib import Path
root=Path(__file__).parent
rng=np.random.default_rng(13)
n=1024
def noise(size):
 a=rng.normal(size=(size,size)).astype('f')
 return np.array(Image.fromarray(a).resize((n,n),Image.Resampling.BICUBIC))
def save(name,a):
 Image.fromarray(np.clip(a,0,255).astype('uint8')).save(root/(name+'.jpg'),quality=94,subsampling=0)
def normal(h):
 dy,dx=np.gradient(h)
 a=np.stack([-dx,dy,np.ones_like(dx)],-1)
 return 128+127*a/np.linalg.norm(a,axis=2,keepdims=True)
m=Image.new('L',(n,n))
d=ImageDraw.Draw(m)
for i in range(0,n,256):
 for j in range(0,n,512):
  d.rounded_rectangle((j+2,i+2,j+509,i+253),radius=11,fill=170,outline=255,width=2)
  for x in [j+15,j+497]:
   for y in [i+15,i+241]:
    d.ellipse((x-5,y-5,x+5,y+5),fill=65,outline=240)
  for x in range(348,418,9):
   d.rectangle((x+j,i+22,x+j+4,i+42),fill=92)
for _ in range(540):
 x,y=rng.integers(n,size=2)
 d.line((x,y,x+rng.normal()*23,y+rng.normal()*9),fill=int(rng.integers(65,245)))
p=np.asarray(m)/170
dust=noise(8)*6+noise(45)*4+noise(256)*4+noise(n)*7
base=221*np.minimum(1,p**.6)+dust+30*(p>1.2)
save('coat',np.stack([base,base,base],-1))
save('orm',np.stack([np.full_like(p,255),153+dust*2+26*(1-p),228-dust],-1))
save('normal',normal(p*2+dust*.005))
f=sum(noise(2**i)*.8**i for i in range(2,11))
save('stone',np.stack([f*39+126,noise(n)*40+128,noise(32)*31+130],-1))
