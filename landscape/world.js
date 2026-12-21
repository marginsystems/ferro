import * as T from 'three/webgpu'
import {storage,Fn,wgslFn,vec4,positionGeometry,instanceIndex,cameraProjectionMatrix,cameraViewMatrix,cameraPosition,varying,uv,normalWorld,positionWorld,Discard} from 'three/tsl'
import {count,radius} from './physics.js'
import relief from '../physics/lunar.bin'

const hash=wgslFn(`fn noise21(p:vec2f)->f32{
 var q=fract(vec3f(p.xyx)*.1031);
 q+=dot(q,q.yzx+33.33);
 return fract((q.x+q.y)*q.z);
}`)
const noise=wgslFn(`fn dust(p:vec2f)->f32{
 let i=floor(p);let r=fract(p);let f=r*r*(3.-2.*r);
 return mix(mix(noise21(i),noise21(i+vec2f(1.,0.)),f.x),mix(noise21(i+vec2f(0.,1.)),noise21(i+1.),f.x),f.y);
}`,[hash])
const eclipse=wgslFn(`fn corona(d:vec3f)->vec3f{
 let sun=normalize(vec3f(.365,.22,-1.));
 let sep=length(d-sun);
 let a=atan2(d.y-sun.y,d.x-sun.x);
 let rim=sep-.123;
 let fleck=noise21(floor(d.xy*1580.));
 let haze=vec3f(.42,.15,.054)*exp(-abs(d.y)*8.4);
 let gas=dust(d.xy*9.+dust(d.xy*20.))*.52+dust(d.xy*32.)*.22+dust(d.xy*110.)*.12;
 var c=mix(vec3f(.001,.003,.011),vec3f(.021,.089,.18),pow(1.-max(0.,d.y),4.))*gas;
 c+=pow(fleck,460.)*(.22+gas)*smoothstep(.05,.35,d.y);
 let ray=dust(vec2f(a*42.,sep*4.))*.42+dust(vec2f(a*190.,sep*15.))*.15;
 let fire=vec3f(1.,.47,.16);
 c+=fire*(.38+ray)*exp(-abs(rim)*8.)+vec3f(1.,.78,.52)*3.*exp(-abs(rim)*130.);
 let edge=vec3f(.002,.003,.006)+vec3f(.063,.028,.021)*pow(clamp(sep/.123,0.,1.),4.);
 c=mix(edge,c,smoothstep(-.00085,.00035,rim));
 c+=vec3f(6.,4.,2.)*exp(-abs(rim)*700.);
 let jewel=length(d-normalize(sun+vec3f(-.094,-.071,-.045)));
 c+=vec3f(8.,5.,2.)*exp(-jewel*94.);
 return c+haze*(.38+gas*.75)*smoothstep(.116,.124,sep);
}`,[noise,hash])

export function makeWorld(scene){
 const sky=new T.MeshBasicNodeMaterial({side:T.BackSide,depthWrite:false})
 sky.colorNode=eclipse(positionWorld.sub(cameraPosition).normalize())
 const dome=new T.Mesh(new T.SphereGeometry(420,40,24),sky)
 dome.renderOrder=4;scene.add(dome)
 const {sin,cos,abs}=Math
 const raw=new Uint16Array(relief.buffer,relief.byteOffset,512*512)
 const geo=new T.PlaneGeometry(40,40).rotateX(-Math.PI/2)
 const ore=new T.MeshStandardNodeMaterial({color:0x171922,roughness:.6,metalness:.5})
 scene.add(new T.Mesh(geo,ore))
 const light=new T.DirectionalLight(0xffc390,3);light.position.set(12,5,-19)
 scene.add(light,new T.HemisphereLight(0xaacfff,0x352115,.85))
 // Distant ridgelines resample the south-polar LOLA window.
 for(let k=0;k<4;k++){
  const g=new T.PlaneGeometry(1,1,1024,48)
  const v=g.attributes.position
  for(let i=0;i<v.count;i++){
   const a=(i%1025)*Math.PI/512,t=(i/1025|0)/48,r=19+k*22+t*26
   const x=r*sin(a),z=r*cos(a)
   const u=240+Math.round(x*2),b=223+Math.round(z*2)
   const index=u+b*512
   const ridges=abs(raw[index]-raw[index+14+512*11])*.003
   const y=sin(t*Math.PI)*(1.7+k*.98+ridges+.61*sin(x*.46+z*.35)+.28*sin(3*x+z*2.))-1.3
   v.setXYZ(i,x,y,z)
  }
  g.computeVertexNormals()
  const m=new T.MeshBasicNodeMaterial({side:T.DoubleSide})
  const shade=wgslFn(`fn rock(n:vec3f,p:vec3f)->vec3f{
   let key=abs(dot(n,normalize(vec3f(.68,.35,-1.))));
   let mist=exp(-max(0.,p.y)*.35);
   return mix(vec3f(.006,.009,.018),vec3f(.36,.18,.095),${(.06+k*.105).toFixed(3)}+key*.12+mist*.19);
  }`)
  m.colorNode=shade(normalWorld,positionWorld)
  scene.add(new T.Mesh(g,m))
 }

}

const glitter=wgslFn(`fn shine(sampleP:vec4f,eye:vec3f,seed:f32)->vec3f{
 let p=sampleP.xyz;
 let v=normalize(eye-p);
 let l=normalize(vec3f(.72,.34,-1.));
 let a=seed*13.7;
 let n=normalize(vec3f(cos(a),.53+.44*sin(a*6.71),sin(a)));
 let glint=pow(max(0.,dot(normalize(l+v),n)),24.);
 let spec=pow(fract(seed*1731.),13.);
 let key=max(0.,dot(l,n));
 let h=smoothstep(.05,4.,p.y);
 let rim=pow(1.-abs(dot(n,v)),4.);
 let cool=vec3f(.13,.46,.91);
 let hot=vec3f(1.,.51,.18);
 var c=cool*(.009+.09*rim+.04*spec);
 c+=mix(cool,hot,sampleP.w)*(.04+.96*sampleP.w)*(key*(.07+spec*.26)+glint*4.+rim*.21);
 c+=hot*spec*h*.47+cool*h*(1.-sampleP.w)*(.16+glint*5.);
 return mix(c,vec3f(.32,.148,.08),smoothstep(13.,48.,length(eye-p))*.52);
}`)
export function grains(scene,sim){
 const metal=new T.MeshStandardNodeMaterial({color:0x3a4250,metalness:.56,roughness:.27})
 const finish=wgslFn(`fn finish(n:vec3f,p:vec3f,eye:vec3f)->vec3f{
  let v=normalize(eye-p);
  let r=reflect(-v,n);
  let sky=vec3f(.19,.34,.56)*(.08+.42*smoothstep(.1,1.,r.y));
  let bed=vec3f(.23,.115,.066)*smoothstep(0.,.55,-r.y);
  let strip=exp(-abs(r.y-.055)*42.);
  return (sky+bed+vec3f(.3,.51,.88)*strip)*(.38+pow(1.-abs(dot(n,v)),3.));
 }`)
 metal.emissiveNode=finish(normalWorld,positionWorld,cameraPosition)
 const sphere=new T.Mesh(new T.SphereGeometry(radius,128,80),metal)
 scene.add(sphere)
 const copper=new T.MeshStandardNodeMaterial({emissive:0x7b3618,color:0xb55929,roughness:.32,metalness:.46})
 for(const y of [-.12,0,.12]){
  const ring=new T.Mesh(new T.TorusGeometry(Math.sqrt(radius*radius-y*y),.009,8,192),copper)
  ring.rotation.x=Math.PI/2;ring.position.y=y;sphere.add(ring)
 }
 const g=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(2,2))
 g.instanceCount=count
 const m=new T.MeshBasicNodeMaterial()
 const p=storage(sim.pos.value,"vec4",count).toReadOnly().element(instanceIndex)
 const rand=wgslFn(`fn rand(i:u32)->f32{return f32((i*2654435769u) >> 8u)/16777216.;}`)
 const random=rand(instanceIndex)
 const magnetic=storage(sim.moments.value,"vec4",count).toReadOnly().element(instanceIndex)
 const orient=wgslFn(`fn orient(q:vec2f,b:vec3f,r:f32)->vec2f{
  let a=select(6.28*r,atan2(-b.x,b.y+1.e-12),length(b)>.00001);
  return vec2f(q.x*cos(a)-q.y*sin(a),q.x*sin(a)+q.y*cos(a));
 }`)
 m.vertexNode=Fn(()=>{
  const q=cameraViewMatrix.mul(vec4(p.xyz,1)).toVar()
  const scale=random.mul(.007).add(.019)
  q.xy.addAssign(orient(positionGeometry.xy,cameraViewMatrix.mul(vec4(magnetic.xyz,0)).xyz,random).mul(scale))
  return cameraProjectionMatrix.mul(q)
 })()
 const slope=varying(random)
 const lit=varying(glitter(p,cameraPosition,random))
 m.fragmentNode=Fn(()=>{
  const xy=uv().mul(2).sub(1)
  const dx=xy.x.add(xy.y.mul(slope.sub(.5)).mul(.7)).abs()
  const r=dx.mul(2.53).add(xy.y.abs().mul(.48))
  Discard(r.greaterThan(1))
  const facet=xy.x.mul(.44).add(xy.y.mul(.82)).add(.84).max(.08)
  return vec4(lit.mul(facet).mul(r.mul(-.32).add(1)),1)
 })()
 const mesh=new T.Mesh(g,m);mesh.frustumCulled=false;scene.add(mesh)
 return sphere
}
