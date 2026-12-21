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
# The source disc is at (2455,1090) from bottom left. Split direct
# sunlight into the analytic key, limiting the World to sky radiance.
tree=s.world.node_tree
sky=tree.nodes.new('ShaderNodeTexEnvironment')
sky.image=bpy.data.images.load(str(out/'sky/syferfontein_6d_clear_puresky_4k.hdr'))
rot=tree.nodes.new('ShaderNodeVectorRotate')
rot.inputs['Angle'].default_value=-(2*pi*(2455.5/4096-.5)+np.arctan2(.57,.82))
tree.links.new(tree.nodes.new('ShaderNodeTexCoord').outputs['Generated'],rot.inputs['Vector'])
tree.links.new(rot.outputs[0],sky.inputs[0])
cap=tree.nodes.new('ShaderNodeVectorMath')
cap.operation='MINIMUM'
cap.inputs[1].default_value=(1.7,1.38,1.24)
tree.links.new(sky.outputs[0],cap.inputs[0])
bg=tree.nodes['Background']
tree.links.new(cap.outputs[0],bg.inputs[0])
bg.inputs[1].default_value=.73
sun=bpy.data.lights.new('Dawn','SUN')
sun.energy=12.5
sun.color=(1,.565,.238)
sun.angle=.012
o=bpy.data.objects.new('Key',sun)
s.collection.objects.link(o)
o.rotation_euler=Vector((-.82,-.57,-.102)).to_track_quat('-Z','Y').to_euler()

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
 d=.082*z+.042*x+1.42*sin(x*.055+z*.009)+.94*noise(x,z,59)+.21*noise(x,z,25)
 dunes=5.1*sin(d)+1.52*sin(2*d-1.1)+.56*sin(3*d-2.1)
 # Broken terraces and talus interrupt the wind deposits.
 rock=np.maximum(rock,.33*np.clip((noise(x,z,24)-1.05)*.83,0,1)*np.clip((a-24)/42,0,1))
 terr=rock*(28+.48*h+5*noise(x,z,32)+3*noise(x,z,14))
 h=terr+(1-rock)*dunes
 h+=np.sqrt(rock)*(1.13*noise(x,z,6)+.77*noise(x,z,3)+.38*noise(x,z,1))
 h+=rock*2.2*sin(terr*.45)+6*noise(x,z,132)
 h+=72*exp(-((z-325)/72)**2-((x+3)/90)**2)
 # Low summit at launch opens the foreground to the sun and reveals the dunes.
 crest=exp(-((z-302)/47)**2-(x/42)**2)
 h-=crest*(.84*dunes+6*noise(x,z,132))
 h+=crest*(.15*x+1.6*cos(x*.17))
 # Fault blocks cut by oblique gullies. A sharp asymmetric cross section
 # forms a steep scarp facing the valley and a long dip slope behind it.
 def ramp(v): return np.clip(v,0,1)
 cut=noise(x,z,17)*3+noise(x,z,7)*1.6+noise(x,z,3)*.8
 fault=x+.27*z+noise(x,z,90)*17+cut
 ribs=abs(noise(fault,z*.34,13))
 crestline=abs(q)+.21*z+noise(x,z,78)*14+cut-132
 belt=np.maximum(0,np.minimum(1+crestline/31,1-crestline/105))
 high=np.maximum(0,1-abs(z-213)/99)
 west=ramp(-x/60)
 # Strata exposed on the left, a closer broken buttress to starboard.
 mass=belt*(west*(49+16*sin(z*.024)+11*noise(x,z,44))+
            (1-west)*(119*high+29*ramp((-z-260)/200)))
 mass+=ramp((a-165)/90+(-z-585)/180)*(28+20*noise(x,z,102)+9*noise(x,z,32))
 mass+=ramp((-z-480)/145)*ramp((-x+120)/240)*34
 # Tie the stone bridge into abutments well outside the flight corridor.
 for edge,peak in [(-57,42),(133,50)]:
  mass+=peak*ramp(1-abs(x-edge+.27*(z+135)+cut)/51-abs(z+135)/73)
 mask=ramp(mass/16)
 spine=mass-mask*(12*np.minimum(1.6,ribs)+abs(cut)*.81)
 plane=h+spine+.16*x-.075*z
 ledge=2.35*np.arctan(3.9*sin(plane*.36+.13*cut))
 h+=mask*(spine+ledge+cut*.42)
 rock=np.maximum(rock,mask)
 # Notches in the eastern wall expose selected dune crests to dawn.
 channel=z+x*(.57/.82)
 windows=np.minimum(abs(channel-64),abs(channel+234))
 h-=ramp((x-53)/35)*ramp((68-windows)/21)*np.maximum(0,h-.081*x+2)
 # Keep the saddle behind the bridge open and stretch distant beds
 # across the skyline. Eroded spurs step down into the valley.
 far=ramp((-z-220)/195)
 saddle=exp(-((x-64)/232)**2)*far
 h=h*(1-.29*far-.41*saddle)
 spur=ramp(1-abs(x+.49*z+46+cut*.6)/53)*ramp(1-abs(z-137)/165)
 h+=spur*(29+4*noise(x,z,15)+2.4*ledge)
 rock=np.maximum(rock,ramp(spur*3))
 return np.minimum(h,193),rock

# Packed vertices (X,Y,Z,rock fraction). Arch follows a corrugated elliptical centreline.
t=np.linspace(-900,900,769)
x,z=np.meshgrid(t,t)
h,k=land(x,z)
# Feet of the scarps. The donor is a single cliff with its exposed face toward +Z.
# Linked geometry keeps Cycles and the instanced draw on identical transforms.
import json
bpy.ops.import_scene.gltf(filepath=str(out/'scans/cliff/model.glb'))
source=next(obj for obj in bpy.context.selected_objects if obj.type=='MESH')
coords=np.array([tuple(source.matrix_world@v.co) for v in source.data.vertices])
print('scan bounds',coords.min(0),coords.max(0),flush=True)
assert np.allclose(source.matrix_world,np.eye(4),atol=1e-4)
# Average reflectance of the darkened desert stone, for secondary rays.
source.data.materials.clear()
stone=bpy.data.materials.new('Iron basalt')
stone.use_nodes=True
stone.node_tree.nodes['Principled BSDF'].inputs[0].default_value=(.115,.076,.061,1)
source.data.materials.append(stone)
placements=[]
rng=np.random.default_rng(23)
def outcrop(x,z,width,angle,burial):
 scale=width/8.279
 if width>20: scale*=.62
 sy=scale*rng.uniform(.84,1.15)
 sz=scale*rng.uniform(1.1,1.65)
 y=(20 if z>250 else 0)+float(land(np.array(float(x)),np.array(float(z)))[0])-burial*sy
 # Move the exposed side to the selected point, keeping the deep side uphill.
 obj=source.copy()
 s.collection.objects.link(obj)
 obj.location=(x,-z,y)
 obj.rotation_euler=(0,0,angle)
 obj.scale=(scale,sz,sy)
 placements.append([x,y,z,angle,scale,sy,sz])
for side in [-1,1]:
 for x,z,w in [(34,269,36),(54,225,43),(82,185,48),(68,121,50),(112,43,75),(120,-40,68),(101,-177,48),(73,-284,52)]:
  outcrop(x*side+rng.uniform(-5,5),z+rng.uniform(-8,8),w,-side*rng.uniform(.72,1.55),rng.uniform(1.5,2.7))
 for i in range(11):
  z=rng.uniform(-345,239)
  x=side*rng.uniform(23,84)
  if abs(z+135)<38:continue
  outcrop(x,z,rng.uniform(5,18),rng.uniform(-1.6,1.6),rng.uniform(2.1,2.85))
bpy.data.objects.remove(source,do_unlink=True)
(out/'outcrops.json').write_text(json.dumps(placements,indent=1)+'\n')
print('Outcrops',len(placements),flush=True)


# Build the underlying talus from each scan's real footprint. Close gaps on
# steep dunes by spreading a slope-limited apron out from its upper surface.
x,z=np.meshgrid(t,t)
foot=np.full_like(h,-1e3)
for cx,cy,cz,angle,sx,sy,sz in placements:
 u,w,e=coords.T*np.array([sx,-sz,sy])[:,None]
 col=np.rint((cx+u*cos(angle)+w*sin(angle)+900)*768/1800).astype(int)
 row=np.rint((cz+w*cos(angle)-u*sin(angle)+900)*768/1800).astype(int)
 np.maximum.at(foot,(row,col),cy+e-min(2.7,.75*sy))
for i in range(18):
 foot=np.maximum.reduce([foot,*[np.roll(foot,d,axis)-1.83 for d in [-1,1] for axis in [0,1]]])
foot+=.54*noise(x,z,3)
k=np.maximum(k,np.clip((foot-h+1)*.38,0,1))
h=np.maximum(h,foot)
ground=np.stack([x,h,z,k],-1)
u,v=np.meshgrid(np.linspace(0,2*pi,97),np.linspace(-.32,pi+.32,241))
r=11+3*sin(5*v+.5)+1.6*sin(13*v)+noise(19*cos(u),115*v,5)+.83*noise(22*sin(u),91*v,2)+.52*noise(28*cos(u),82*v,1)
r+=20*np.clip(1-1.9*sin(v),0,1)
r+=1.45*np.arctan(3*sin(19*v+1.6*sin(u)))+3*cos(3*v)
r+=np.maximum(0,cos(u))*(8*sin(v)**8+5*sin(v*7))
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
 mat.node_tree.nodes['Principled BSDF'].inputs[0].default_value=(.098,.081,.083,1)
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
 assert rgb.max()<6, 'Atlas overflow'
 np.save('/tmp/ferro-'+ob.name+'.npy',rgb)
 np.round(np.sqrt(np.clip(rgb/6,0,1))*255).astype('u1').tofile(out/(ob.name+'.bin'))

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
def surface_y(x,z):
 col=np.rint((x+900)*768/1800).astype(int)
 row=np.rint((z+900)*768/1800).astype(int)
 return ground[row,col,1]
inside=(points[:,1] < surface_y(points[:,0],points[:,2])+2).reshape(37,6,37)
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
o.location=(0,-317,land(np.array(0.),np.array(317.))[0]+10)
o.rotation_euler=(pi/2,0,0)
s.render.resolution_percentage=100
s.render.resolution_x,s.render.resolution_y=512,256
s.render.image_settings.file_format='HDR'
s.render.filepath=str(out/'sky.hdr')
s.cycles.samples=16
bpy.ops.render.render(write_still=True)
