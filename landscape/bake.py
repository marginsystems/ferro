"""Blender --background --factory-startup --python landscape/bake.py"""
import bpy, math, numpy as np
from pathlib import Path
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene
s.render.engine='CYCLES'
s.cycles.samples=32
s.cycles.max_bounces=5
s.cycles.use_denoising=True
s.render.resolution_percentage=100
s.render.image_settings.file_format='OPEN_EXR'
s.world=bpy.data.worlds.new('Darkroom')
s.world.color=(.006,.009,.015)
def material(name,rgb,power=0,metal=0):
 m=bpy.data.materials.new(name)
 m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF')
 p.inputs['Base Color'].default_value=(*rgb,1)
 p.inputs['Metallic'].default_value=metal
 p.inputs['Roughness'].default_value=.34
 if power:
  p.inputs['Emission Color'].default_value=(*rgb,1)
  p.inputs['Emission Strength'].default_value=power
 return m
def box(xyz,size,m,angle=0):
 bpy.ops.mesh.primitive_cube_add(size=1,location=xyz)
 o=bpy.context.object
 o.dimensions=size
 bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
 o.rotation_euler.z=angle
 o.data.materials.append(m)
 b=o.modifiers.new('Machined arris','BEVEL')
 b.width=min(.1,min(size)*.18)
 b.segments=3
carbon=material('Carbon',(.024,.029,.035),metal=.6)
tray=material('Graphite',(.055,.061,.073),metal=.45)
steel=material('Nickel',(.28,.29,.31),metal=.84)
warm=material('Tungsten',(1,.48,.19),13)
white=material('Softbox',(1,.93,.82),11)
ice=material('Cold rim',(.35,.62,1),9)
box((0,0,-1),(65,65,2),tray)
box((0,0,26),(70,70,1),carbon)
for i in range(32):
 a=i*math.pi/16
 def panel(dx,z,w,h,m,r=29):
  box((r*math.sin(a)+dx*math.cos(a),r*math.cos(a)-dx*math.sin(a),z),(w,.4,h),m,-a)
 panel(0,12,5.83,27,carbon,30)
 panel(-2.55,10,.28,21,steel)
 panel(0,2,4.6,.14,steel)
 if i in [2,3,4,11,22,29]: panel(0,9,4.5,16,warm if i<5 else ice)
 if i in [6,13,14,15,24,25]: panel(0,14,5,9,white)
 if i%4==0:
  for j in range(4):panel(1.5,4+j*.55,.42,.16,warm)
box((-10,-5,22),(9,23,.4),white)
box((11,11,20),(14,4,.4),warm)
box((18,-6,24),(4,15,.4),ice)
bpy.ops.object.camera_add()
cam=s.camera=bpy.context.object
cam.data.clip_start=.001
out=Path(__file__).parent
def render(w,h):
 s.render.resolution_x=w
 s.render.resolution_y=h
 import tempfile
 with tempfile.TemporaryDirectory() as d:
  s.render.filepath=d+'/image.exr'
  bpy.ops.render.render(write_still=True)
  im=bpy.data.images.load(s.render.filepath,check_existing=False)
  data=np.empty(w*h*4,dtype=np.float32)
  im.pixels.foreach_get(data)
  bpy.data.images.remove(im)
  return np.maximum(0,data.reshape(h,w,4)[:,:,:3])
def save(name,im):
 np.rint(np.clip(np.log2(1+im*64)/12,0,1)*255).astype('uint8').tofile(out/name)
cam.data.type='PANO'
cam.data.panorama_type='EQUIRECTANGULAR'
cam.rotation_euler=(math.pi/2,0,0)
cam.location=(0,0,1.5)
save('chamber.bin',render(1024,512))
# Six cosine-weighted lobes per cell in runtime coordinates (+X,+Y,+Z,-X,-Y,-Z).
u,v=np.meshgrid((np.arange(128)+.5)/128,(np.arange(64)+.5)/64)
a=(u-.5)*2*math.pi
b=(v-.5)*math.pi
xyz=np.stack((np.sin(a)*np.cos(b),np.sin(b),-np.cos(a)*np.cos(b)),axis=-1)
w=np.maximum(0,np.concatenate((xyz,-xyz),axis=-1))*np.cos(b[:,:,None])
probes=[]
for y in [.05,2,5]:
 for z in [-19,0,19]:
  for x in [-19,0,19]:
   cam.location=(x,-z,y)
   image=render(128,64)
   probes.append(np.einsum('ijk,ijl->kl',w,image)/w.sum((0,1))[:,None])
np.array(probes,dtype='<f4').tofile(out/'probes.bin')
cam.data.type='ORTHO'
cam.data.ortho_scale=40
cam.location=(0,0,16)
cam.rotation_euler=(0,0,0)
save('tray.bin',render(512,512))
print('Cycles bake complete')
