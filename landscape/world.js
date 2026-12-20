import * as T from 'three/webgpu'
import {storage,Fn,wgslFn,vec4,positionGeometry,instanceIndex,cameraProjectionMatrix,cameraViewMatrix,cameraPosition,varying,uv,normalWorld,positionWorld,Discard} from 'three/tsl'
import {count} from './physics.js'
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
 const data=new Float32Array(1024*1024*4)
 const {sin,cos,abs,exp,pow}=Math
 const raw=new Uint16Array(relief.buffer,relief.byteOffset,512*512)
 function h(x,z){
  const r=Math.hypot(x,z)
  const dunes=.49*sin(.64*z+.7*sin(x*.53))+.24*sin(x*1.1+z*.48)+.16*sin(x*.8+z*1.48)
  const ripple=.043*sin(z*8.3+sin(x*.8)*4.+2.*sin(z*.85+x*.3))+.013*cos(x*15.-z*11.)
  const edge=Math.max(0,r-13)
  return dunes+ripple+Math.min(2.9,.035*edge*edge)*(1+.5*sin(x*.48-z*.54))
 }
 for(let i=0;i<1024**2;i++){
  const x=(i%1024+.5)/25.6-20,z=((i>>10)+.5)/25.6-20
  const ph=x*.74+.66*sin(z*.49)
  const stria=sin(13.*x+5*sin(z*1.6)+sin(x*4.))*sin(12.*z+1.8*sin(x*3.))
  data[4*i]=h(x,z)
  data[4*i+1]=(.085+.52*pow(abs(stria),4))*(1+.76*sin(ph*3.+z*1.6))
  data[4*i+2]=ph
  data[4*i+3]=sin(x*1.19+z*1.41)
 }
 const terrain=new T.DataTexture(data,1024,1024,T.RGBAFormat,T.FloatType)
 terrain.needsUpdate=true
 const geo=new T.PlaneGeometry(40,40,384,384).rotateX(-Math.PI/2)
 const p=geo.attributes.position
 for(let i=0;i<p.count;i++)p.setY(i,h(p.getX(i),p.getZ(i))-.065)
 geo.computeVertexNormals()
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
 return terrain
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
 const g=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(2,2))
 g.instanceCount=count
 const m=new T.MeshBasicNodeMaterial()
 const p=storage(sim.pos.value,"vec4",count).toReadOnly().element(instanceIndex)
 const rand=wgslFn(`fn rand(i:u32)->f32{return f32((i*2654435769u) >> 8u)/16777216.;}`)
 const random=rand(instanceIndex)
 const orient=wgslFn(`fn orient(q:vec2f,p:vec3f,dx:f32,r:f32)->vec2f{
  let a=(r-.5)*1.5+atan2(p.y,dx);
  return vec2f(q.x*cos(a)-q.y*sin(a),q.x*sin(a)+q.y*cos(a));
 }`)
 m.vertexNode=Fn(()=>{
  const q=cameraViewMatrix.mul(vec4(p.xyz,1)).toVar()
  const scale=random.mul(.032).add(.023)
  q.xy.addAssign(orient(positionGeometry.xy,p.xyz,p.x.sub(sim.drive.x),random).mul(scale))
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
}
