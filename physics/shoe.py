"""uv run --with magpylib==5.2.3 python physics/shoe.py"""
from pathlib import Path
import numpy as np
import magpylib as mag

# Equivalent pole pair behind the wear plate. One octant by reflection.
bars = mag.Collection(*[
    mag.magnet.Cuboid(dimension=(.16,.115,1.32),position=(sign*.096,.068,0),
                      polarization=(0,sign*1.35,0)) for sign in (-1,1)])
z,d,x=np.mgrid[0:1.201:.02,0:.801:.02,0:.801:.02]
B=bars.getB(np.stack((x,-d,z),-1).reshape(-1,3)).reshape(x.shape+(3,))
# Isotropic effective susceptibility, capped magnetization for soft iron.
b=np.linalg.norm(B,axis=-1)
M=np.minimum(1.65e6,3*b/(4e-7*np.pi))
az,ad,ax=np.gradient(b,.02)
a=np.stack((ax,-ad,az),axis=-1)*M[...,None]/7870
a[:,0:,0,0]=0
a[0,:,:,2]=0
for i in [5,10,15,19,25]:
 print(i*.02,a[0,i,0])
# Store acceleration and field magnitude as half floats.
np.concatenate((a,b[...,None]),axis=-1).astype('<f2').tofile(Path(__file__).with_suffix('.bin'))
