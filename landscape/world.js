import * as T from 'three/webgpu'
import {storage,Fn,wgslFn,vec3,vec4,positionGeometry,instanceIndex,cameraProjectionMatrix,cameraViewMatrix,cameraWorldMatrix,cameraPosition,varying,uv,normalWorld,positionWorld,texture,texture3D} from 'three/tsl'
import {count,radius} from './physics.js'
import panorama from './chamber.bin'
import irradiance from './probes.bin'
import plate from './tray.bin'

// Decode linear radiance before mip filtering.
const hdrLut=new Uint16Array(256)
for(let b=0;b<256;b++)hdrLut[b]=T.DataUtils.toHalfFloat((2**(12*b/255)-1)/64)
const halfOne=T.DataUtils.toHalfFloat(1)
function hdr(bytes,w,h){
 const n=w*h,data=new Uint16Array(n*4)
 for(let i=0,s=0,d=0;i<n;i++){
  data[d++]=hdrLut[bytes[s++]]
  data[d++]=hdrLut[bytes[s++]]
  data[d++]=hdrLut[bytes[s++]]
  data[d++]=halfOne
 }
 const tex=new T.DataTexture(data,w,h,T.RGBAFormat,T.HalfFloatType)
 tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter
 tex.wrapS=T.RepeatWrapping;tex.generateMipmaps=true;tex.needsUpdate=true
 return tex
}
const env=hdr(panorama,1024,512)
const coordinates=wgslFn(`fn panoUV(r:vec3f)->vec2f{
 return vec2f(.5+atan2(r.x,-r.z)*.15915494,.5+asin(clamp(r.y,-1.,1.))*.31830989);
}`)
const radiance=(dir,lod)=>texture(env,coordinates(dir)).level(lod).rgb
// 3x3x3 spatial cells per signed axis. Sample within texel centers to
// keep trilinear filtering inside each directional slab.
const lobes=new Float32Array(irradiance.slice().buffer)
const volume=new Uint16Array(27*6*4)
for(let k=0;k<6;k++)for(let i=0;i<27;i++)for(let j=0;j<3;j++)
 volume[(k*27+i)*4+j]=T.DataUtils.toHalfFloat(lobes[(i*6+k)*3+j])
const probeMap=new T.Data3DTexture(volume,3,3,18)
probeMap.type=T.HalfFloatType;probeMap.format=T.RGBAFormat
probeMap.minFilter=probeMap.magFilter=T.LinearFilter;probeMap.needsUpdate=true
const sample=wgslFn(`fn probeUV(p:vec3f,k:f32)->vec3f{
 let h=select((p.y-.05)/1.95,1.+(p.y-2.)/3.,p.y>2.);
 return (clamp(vec3f(p.x/19.+1.,p.z/19.+1.,h),vec3f(0.),vec3f(2.))+vec3f(.5,.5,.5+3.*k))/vec3f(3.,3.,18.);
}`)
const probe=(p,k)=>texture3D(probeMap,sample(p,k)).level(0).rgb
const diffuse=Fn(([p,n])=>{
 const w=n.max(0).pow(2),u=n.negate().max(0).pow(2)
 return probe(p,0).mul(w.x).add(probe(p,1).mul(w.y)).add(probe(p,2).mul(w.z))
  .add(probe(p,3).mul(u.x)).add(probe(p,4).mul(u.y)).add(probe(p,5).mul(u.z))
})
const shadow=wgslFn(`fn visibility(p:vec3f,c:vec3f)->f32{
 let d=p-c;
 let l=normalize(vec3f(.72,.34,-1.));
 let t=max(0.,-dot(d,l));
 let key=smoothstep(1.28,1.73+t*.25,length(d+t*l));
 let ao=1.-.81*pow(clamp(1.5/max(1.5,length(d)),0.,1.),3.);
 return ao*(.42+.58*key);
}`)
export function makeWorld(scene,sim){
 const wall=new T.MeshBasicNodeMaterial({side:T.BackSide,depthWrite:false})
 wall.colorNode=radiance(positionWorld.sub(cameraPosition).normalize(),3.2).mul(.089)
 const dome=new T.Mesh(new T.SphereGeometry(80,64,32),wall)
 dome.renderOrder=5
 dome.updateMatrix();dome.updateMatrixWorld(true)
 dome.matrixAutoUpdate=dome.matrixWorldAutoUpdate=false
 const tray=new T.MeshBasicNodeMaterial()
 tray.colorNode=texture(hdr(plate,512,512)).rgb.mul(shadow(positionWorld,sim.drive.xyz))
 const trayMesh=new T.Mesh(new T.PlaneGeometry(40,40).rotateX(-Math.PI/2),tray)
 trayMesh.updateMatrix();trayMesh.updateMatrixWorld(true)
 trayMesh.matrixAutoUpdate=trayMesh.matrixWorldAutoUpdate=false
 scene.add(dome,trayMesh)
}
// Brushed pole face, with fine machining lines anchored to the part.
const finish=wgslFn(`fn finish(p:vec3f,n:vec3f,v:vec3f)->vec4f{
 let a=atan2(p.z,p.x);
 let cut=p.y*590.+.33*sin(19.*a)+.2*sin(37.*a+p.y*23.);
 let grain=sin(cut)*.5+.25*sin(cut*2.34)+.25*cos(cut*4.7);
 let filterWidth=fwidth(cut);
 let brush=grain*(1.-smoothstep(.3,3.,filterWidth));
 let tangent=vec3f(-sin(a),0.,cos(a));
 let normal=normalize(n+.008*brush*cross(n,tangent));
 return vec4f(reflect(-v,normal),brush);
}`)
function assembly(scene,sim){
 const pole=new T.MeshBasicNodeMaterial()
 const p=positionWorld.sub(sim.drive.xyz),v=cameraPosition.sub(positionWorld).normalize()
 const reflection=finish(p,normalWorld,v)
 const steel=radiance(reflection.xyz,3.65).mul(.28).add(radiance(reflection.xyz,5.2).mul(.34))
 pole.colorNode=steel.mul(vec3(.78,.83,.89)).add(diffuse(positionWorld,normalWorld).mul(.12)).mul(reflection.w.mul(.13).add(.87))
 const head=new T.Mesh(new T.SphereGeometry(radius,192,128),pole)
 const part=(r,y,height,color,roughness)=>{
  const m=new T.MeshBasicNodeMaterial()
  m.colorNode=diffuse(positionWorld,normalWorld).mul(color).add(radiance(v.negate().reflect(normalWorld),roughness).mul(.14))
  const o=new T.Mesh(new T.CylinderGeometry(r,r,height,128),m)
  o.position.y=y;o.updateMatrix();o.matrixAutoUpdate=false;head.add(o)
 }
 part(.64,1.54,.46,vec3(.08,.09,.105),4)
 part(.6,1.8,.09,vec3(.62,.27,.10),3)
 part(.47,4.8,6,vec3(.34,.36,.4),4)
 scene.add(head)
 return head
}
// A projected chipped grain. Round facet transitions over a pixel and
// broaden the reflected light as the projected footprint shrinks.
const crystal=wgslFn(`fn crystal(q:vec2f,id:f32)->vec4f{
 let a=37.*id;
 let t=vec2f(cos(a),sin(a));
 let v=vec2f(dot(q,t),dot(q,vec2f(-t.y,t.x)));
 let u=v*vec2f(1.26+.23*sin(97.*id),.94);
 let width=max(.015,length(fwidth(q))*.67);
 let sides=vec3f(dot(u,vec2f(.87,.5)),dot(u,vec2f(-.14,.99)),dot(u,vec2f(-.91,.41)));
 let d=max(max(abs(sides.x+.08),abs(sides.y-.025)),abs(sides.z))-.85;
 let coverage=1.-smoothstep(-.5*width,.5*width,d);
 let h=vec3f(.9,.78,.94)-abs(sides);
 let k=exp(-h*min(17.,1.6/width));
 let signD=sign(sides);
 let tangent=vec2f(dot(k*signD,vec3f(.87,-.14,-.91)),dot(k*signD,vec3f(.5,.99,.41)))/(.06+dot(k,vec3f(1.)));
 let n=.32*u+.8*tangent+vec2f(.23*sin(733.*id),.3*cos(119.*id));
 return vec4f(normalize(vec3f(t*n.x+vec2f(-t.y,t.x)*n.y,.78)),coverage);
}`)
const grain=wgslFn(`fn powder(n:vec3f,light:vec3f,occlusion:f32,id:f32,spec:vec3f)->vec3f{
 let l=normalize(vec3f(.72,.34,-1.));
 let wrap=max(0.,dot(n,l));
 let diffuse=light*(.012+.014*max(n.y,0.));
 let c=diffuse+vec3f(.006,.009,.016)+vec3f(1.,.63,.35)*occlusion*.05*wrap;
 return (c+spec*(.022+.105*occlusion))*(.48+.52*id);
}`)
export function grains(scene,sim){
 const g=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(2,2))
 g.instanceCount=count
 const m=new T.MeshBasicNodeMaterial({alphaToCoverage:true})
 const p=storage(sim.pos.value,'vec4',count).toReadOnly().element(instanceIndex)
 const rand=wgslFn(`fn rand(i:u32)->f32{return f32((i*2654435769u) >> 8u)/16777216.;}`)
 m.vertexNode=Fn(()=>{
  const q=cameraViewMatrix.mul(vec4(p.xyz,1)).toVar()
  q.xy.addAssign(positionGeometry.xy.mul(.026))
  return cameraProjectionMatrix.mul(q)
 })()
 const lit=varying(probe(p.xyz,1)),occ=varying(shadow(p.xyz,sim.drive.xyz).mul(p.w.mul(.65).add(.35)))
 const eye=varying(cameraPosition.sub(p.xyz))
 const seed=varying(rand(instanceIndex))
 m.fragmentNode=Fn(()=>{
  const q=uv().mul(2).sub(1).mul(1.12)
  const face=crystal(q,seed).toVar()
  const n=cameraWorldMatrix.mul(vec4(face.xyz,0)).xyz.toVar()
  const spec=radiance(eye.normalize().negate().reflect(n),seed.mul(1.25).add(5.15))
  return vec4(grain(n,lit,occ,seed,spec),face.w)
 })()
 const mesh=new T.Mesh(g,m);mesh.frustumCulled=false
 mesh.updateMatrix();mesh.updateMatrixWorld(true)
 mesh.matrixAutoUpdate=mesh.matrixWorldAutoUpdate=false
 scene.add(mesh)
 return assembly(scene,sim)
}
