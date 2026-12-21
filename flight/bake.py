"""Run in Blender Cycles from the repo root. Dimensions in metres, Y up."""
import bpy, numpy as np
from mathutils import Vector
from pathlib import Path
from numpy import sin,cos,exp,pi
out=Path(__file__).parent
bpy.ops.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene
s.render.engine='CYCLES'
s.cycles.max_bounces=4
s.cycles.use_denoising=True
s.world=bpy.data.worlds.new('Cold sky')
s.world.use_nodes=True
s.world.node_tree.nodes['Background'].inputs[0].default_value=(.155,.2,.32,1)
sun=bpy.data.lights.new('Dawn','SUN')
sun.energy=8
sun.color=(1,.69,.44)
sun.angle=.019
o=bpy.data.objects.new('Key',sun)
s.collection.objects.link(o)
o.rotation_euler=Vector((-.88,-.49,-.24)).to_track_quat('-Z','Y').to_euler()

def noise(x,z,n):
 a=np.random.default_rng(n).normal(size=(256,256))
 x,z=x/n,z/n
 u,v=np.floor(x).astype(int),np.floor(z).astype(int)
 f,g=x-u,z-v
 f,g=f*f*(3-2*f),g*g*(3-2*g)
 def p(i):
  return a[(u+i)%256,v%256]*(1-g)+a[(u+i)%256,(v+1)%256]*g
 return p(0)*(1-f)+p(1)*f

def land(x,z):
 q=x-13*sin(z*.014)-15
 a=abs(q)+noise(x,z,43)*17
 rock=np.clip((a-75)/154,0,1)
 rock=np.maximum(rock,np.clip((abs(z)-505)/205,0,1))
 h=22*noise(x,z,170)+11*noise(x,z,91)
 d=.076*z+.035*x+1.6*noise(x,z,59)+.5*noise(x,z,25)
 dunes=5*sin(d)+1.6*sin(2*d-.8)+.57*sin(3*d-1.4)
 # Broken terraces and talus interrupt the wind deposits.
 rock=np.maximum(rock,.33*np.clip((noise(x,z,24)-1.05)*.83,0,1)*np.clip((a-24)/42,0,1))
 terr=rock*(38+.67*h+8*noise(x,z,32)+3*noise(x,z,14))
 h=terr+(1-rock)*dunes
 h+=np.sqrt(rock)*(2.3*noise(x,z,6)+1.65*noise(x,z,3)+.8*noise(x,z,1))
 h+=rock*2.2*sin(terr*.45)+6*noise(x,z,132)
 h+=55*exp(-((z-303)/91)**2-((x+18)/111)**2)
 return h,rock

# Packed vertices (X,Y,Z,rock fraction). Arch follows a corrugated elliptical centreline.
t=np.linspace(-900,900,769)
x,z=np.meshgrid(t,t)
h,k=land(x,z)
ground=np.stack([x,h,z,k],-1)
u,v=np.meshgrid(np.linspace(0,2*pi,97),np.linspace(-.32,pi+.32,241))
r=11+3*sin(5*v+.5)+1.6*sin(13*v)+noise(19*cos(u),115*v,5)+.83*noise(22*sin(u),91*v,2)+.52*noise(28*cos(u),82*v,1)
r+=16*np.clip(1-2.2*sin(v),0,1)
arch=np.stack([37+(86+r*cos(u))*cos(v),2+(51+r*cos(u))*sin(v),-135+r*sin(u)+8*sin(3*v),u*0+1],-1)
np.concatenate([a.reshape(-1,4) for a in [ground,arch]]).astype('<f4').tofile(out/'basin.bin')

def mesh(name,xyz,faces,uv):
 m=bpy.data.meshes.new(name)
 m.from_pydata(xyz,[],faces)
 m.update()
 layer=m.uv_layers.new()
 layer.data.foreach_set('uv',np.array(uv,dtype='f').ravel())
 ob=bpy.data.objects.new(name,m)
 s.collection.objects.link(ob)
 mat=bpy.data.materials.new(name)
 mat.use_nodes=True
 mat.node_tree.nodes['Principled BSDF'].inputs[0].default_value=(.21,.14,.10,1)
 m.materials.append(mat)
 return ob
def bake(ob,w,h,samples,margin):
 bpy.ops.object.select_all(action='DESELECT')
 bpy.context.view_layer.objects.active=ob
 ob.select_set(True)
 nodes=ob.data.materials[0].node_tree.nodes
 node=nodes.new('ShaderNodeTexImage')
 im=bpy.data.images.new(ob.name,w,h,float_buffer=True)
 node.image=im
 nodes.active=node
 s.cycles.samples=samples
 bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'},margin=margin)
 a=np.empty(w*h*4,'f')
 im.pixels.foreach_get(a)
 assert np.isfinite(a).all() and a.max()>0
 return a.reshape(h,w,4)[:,:,:3]
for name,a,size in [('sand',ground,1536),('bridge',arch,512)]:
 rows,cols=a.shape[:2]
 i=np.arange(rows*cols).reshape(rows,cols)[:-1,:-1].ravel()
 faces=np.stack([i,i+cols,i+1,i+1,i+cols,i+cols+1],-1).reshape(-1,3)
 uv=np.stack([faces%cols/(cols-1),faces//cols/(rows-1)],-1)
 xyz=a.reshape(-1,4)[:,[0,2,1]]*[1,-1,1]
 ob=mesh(name,xyz.tolist(),faces.tolist(),uv)
 if name=='sand': sand=ob
 else: bridge=ob
for ob,size in [(sand,1536),(bridge,512)]:
 rgb=bake(ob,size,size,16,4)
 print(ob.name,rgb.mean(),rgb.max(),flush=True)
 np.save('/tmp/ferro-'+ob.name+'.npy',rgb)
 np.round(np.sqrt(np.clip(rgb/4,0,1))*255).astype('u1').tofile(out/(ob.name+'.bin'))

# One 2x2 tile per diffuse receiver, X fastest then height then Z.
points=np.array([(x,y,z) for z in range(-900,901,50) for y in range(-25,226,50) for x in range(-900,901,50)])
verts=[]
faces=[]
uv=[]
w=256
count=len(points)*6
height=(count+w-1)//w
for p in points:
 c=Vector((p[0],-p[2],p[1]))
 for d in [(1,0,0),(-1,0,0),(0,0,1),(0,0,-1),(0,-1,0),(0,1,0)]:
  n=Vector(d)
  a=n.orthogonal().normalized()
  b=n.cross(a)
  j=len(faces)
  faces.append(tuple(range(4*j,4*j+4)))
  for u,v in [(0,0),(1,0),(1,1),(0,1)]:
   verts.append(c+.001*(n+a*(2*u-1)+b*(2*v-1)))
   uv.append(((j%w+u)/w,(j//w+v)/height))
ob=mesh('Probes',verts,faces,uv)
ob.visible_shadow=ob.visible_diffuse=ob.visible_glossy=False
a=bake(ob,2*w,2*height,48,0).reshape(height,2,w,2,3).mean((1,3)).reshape(-1,3)[:count].reshape(-1,3,2,3)
# Extend outdoor lighting below terrain, avoiding black interpolation near the ground.
inside=(points[:,1] < land(points[:,0],points[:,2])[0]+2).reshape(37,6,37)
grid=a.reshape(37,6,37,3,2,3)
for i in reversed(range(5)):
 grid[:,i][inside[:,i]]=grid[:,i+1][inside[:,i]]
delta=a[:,:,0]-a[:,:,1]
d=delta@[.2126,.7152,.0722]
strength=np.linalg.norm(d,axis=1,keepdims=True)
direction=d/np.maximum(strength,1e-6)
rgb=(delta*direction[:,:,None]).sum(1)
ambient=a.min(2).mean((1,2))[:,None]
data=np.vstack([np.hstack([direction,strength]),np.hstack([rgb,ambient])])
print('Probe strengths',strength.mean(),strength.max(),flush=True)
assert np.isfinite(data).all() and strength.mean()>.01
data.astype('<f2').tofile(out/'field.bin')
cam=bpy.data.cameras.new('Sky')
cam.type='PANO'
cam.panorama_type='EQUIRECTANGULAR'
o=bpy.data.objects.new('Sky',cam)
s.collection.objects.link(o)
s.camera=o
o.location=(0,-302,land(np.array(0.),np.array(302.))[0]+10)
o.rotation_euler=(pi/2,0,0)
s.render.resolution_percentage=100
s.render.resolution_x,s.render.resolution_y=512,256
s.render.image_settings.file_format='HDR'
s.render.filepath=str(out/'sky.hdr')
s.cycles.samples=16
bpy.ops.render.render(write_still=True)
