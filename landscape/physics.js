import * as T from 'three/webgpu'
import {Fn, Loop, If, Break, instanceIndex as id, uniform, uint, float, vec4, instancedArray, atomicFunc, atomicStore, atomicLoad, atomicMax, textureLoad, wgslFn} from 'three/tsl'

export const count=2**21
const cells=256*112*256
const hash=wgslFn(`fn scramble(i:u32)->f32 {
 var k=i;
 k=(k^(k>>16u))*0x7feb352du;
 k=(k^(k>>15u))*0x846ca68bu;
 return f32(k^(k>>16u))/4294967296.;
}`)
const home=wgslFn(`fn sourcePoint(i:u32)->vec2f {
 let c=vec2f(f32(i%2048u),f32(i/2048u));
 return (c+vec2f(scramble(i),scramble(i+31245u)))/vec2f(2048.,1024.)*40.-20.;
}`,[hash])
const cell=wgslFn(`fn binAt(p:vec3f,jitter:vec3f)->u32{
 let u=vec3u(clamp(floor((p+vec3f(20.4,1.9,20.4))*6.2+jitter),vec3f(0.),vec3f(255.,111.,255.)));
 return u.x+256u*(u.z+256u*u.y);
}`)
const texel=wgslFn(`fn texelAt(p:vec2f)->vec2i{
 return vec2i(clamp((p+20.)*25.6,vec2f(0.),vec2f(1023.)));
}`)
// Orthographic grain depth in the direction of the low sun.
const project=wgslFn(`fn solar(p:vec3f)->vec2u{
 let u=vec2u(clamp(vec2f(p.x+.72*p.z+35.,p.y+.34*p.z+10.)*vec2f(28.,34.),vec2f(0.),vec2f(2047.,1023.)));
 return vec2u(u.x+2048u*u.y,u32((21.-p.z)*10000.));
}`)
// Equal, parallel dipoles with short distance softening, plus normal contact.
const pair=wgslFn(`fn forcePair(d:vec3f,axis:vec3f,strength:f32)->vec4f{
 let r2=dot(d,d)+1.e-9;
 let r=sqrt(r2);
 let n=d/r;
 let c=dot(axis,n);
 let shape=2.*c*axis+(1.-5.*c*c)*n;
 let taper=1.-smoothstep(.058,.133,r);
 let s=.00145/max(r2,.00145);
 let impact=480.*max(.0,.037-r)*n;
 return vec4f(impact+shape*(1.8*strength*s*s*taper),select(0.,1.,r<.133));
}`)
const axis=wgslFn(`fn polar(p:vec3f,pole:vec2f)->vec3f{
 let d=p.xz-pole;
 return normalize(vec3f(-p.y*sign(d.x),abs(d.x)+.4,-.24*d.y));
}`)
// Effective magnetic potential of a curved pole bank. The restoring force
// acts across the flux sheets. A moving excitation front lifts their roots.
const impulse=wgslFn(`fn accelerate(p:vec3f,v:vec3f,src:vec2f,bed:vec4f,drive:vec4f,clock:vec4f,localForce:vec3f)->vec3f{
 let t=clock.x;
 let dt=clock.y;
 let power=drive.z;
 let offset=p.xz-drive.xy;
 let root=src-drive.xy;
 let grain=bed.w;
 let dist=length(root);
 let field=1.-smoothstep(5.,10.5,dist);
 let u=abs(root.x);
 let foot=smoothstep(1.9,2.4,u)*(1.-smoothstep(7.8,8.4,u))*(1.-smoothstep(3.,3.7,abs(root.y)));
 let phase=.8*t-.46*u+.41*root.y;
 let band=sin(root.y*7.+sin(root.x*.55)+.35*sin(t*.83));
 let flux=foot*power;
 let radius=5.65+1.68*round(sin(root.y*2.+.46*u))+.032*(u-5.)+.084*band+.49*sin(t*.58+root.y*.46+p.y*.67);
 let radial=vec2f(offset.x,p.y);
 let normal=radial/max(.01,length(radial));
 let crossForce=normal*(radius-length(radial))*101.;
 let slide=vec2f(-normal.y,normal.x)*sign(root.x);
 let front=sin(phase+.65*sin(root.y*3.));
 let lift=clamp(.55+.30*front+.29*band+.32*sin(root.y*27.+root.x),.04,1.);
 let drift=slide*(42.*lift-1.*p.y-27.*(1.-normal.x*sign(root.x)));
 let transverse=drive.y+root.y*.55+sin(p.y*.64+t*.45+root.y)*.74+band*.15;
 let arc=vec3f(crossForce+drift,(transverse-p.z)*17.);
 let rel=p.y-bed.x;
 let spike=bed.y*(1.1+.68*sin(phase+grain*2.)+.25*sin(t*2.3+root.x));
 
 let rise=power*(.13+.26*field)*spike;
 let surface=vec3f((src.x-p.x)*11.,(rise-rel)*14.,(src.y-p.z)*11.);
 
 let force=mix(surface,arc,flux)+vec3f(0.,-1.8,0.);
 let a=force+localForce*clock.z;
 let next=(v+a*dt)*exp(-dt*mix(4.8,2.6,flux));
 return next*min(1.,13./max(.001,length(next)));
}`)
export function simulation(terrain){
 const pos=instancedArray(count,'vec4'),vel=instancedArray(count,'vec4')
 const heads=instancedArray(cells,'uint').toAtomic(),next=instancedArray(count,'uint')
 const depth=instancedArray(count,'uint').toAtomic()
 const jitter=uniform(new T.Vector3()),drive=uniform(new T.Vector4(0,-2,1,0)),clock=uniform(new T.Vector4(0,.016,1,0))
 const height=xy=>textureLoad(terrain,texel(xy))
 const seed=Fn(()=>{
  const xz=home(id).toVar()
  pos.element(id).assign(vec4(xz.x,height(xz).x.add(hash(id).mul(.065)),xz.y,1))
  vel.element(id).assign(vec4(0))
 })().compute(count,[128]).setName('Deposit')
 const clear=Fn(()=>{atomicStore(heads.element(id),uint(0))})().compute(cells,[128]).setName('Clear bins')
 const clearDepth=Fn(()=>{atomicStore(depth.element(id),uint(0))})().compute(count,[128]).setName('Clear sun map')
 const bin=Fn(()=>{
  const p=pos.element(id).xyz.toVar()
  const key=cell(p,jitter)
  next.element(id).assign(atomicFunc('atomicExchange',heads.element(key),id.add(uint(1))))
  const sun=project(p).toVar()
  atomicMax(depth.element(sun.x),sun.y)
 })().compute(count,[128]).setName('Spatial bins and solar depth')
 const solve=Fn(()=>{
  const p=pos.element(id).xyz.toVar(),src=home(id).toVar()
  const dir=axis(p,drive.xy).toVar()
  const cursor=atomicLoad(heads.element(cell(p,jitter))).toVar()
  const sum=vec4(0).toVar()
  Loop(12,()=>{
   If(cursor.equal(uint(0)),()=>{Break()})
   const idx=cursor.sub(uint(1)).toVar()
   If(idx.notEqual(id),()=>{sum.addAssign(pair(p.sub(pos.element(idx).xyz),dir,drive.z))})
   cursor.assign(next.element(idx))
  })
  const acceleration=impulse(p,vel.element(id).xyz,src,height(src),drive,clock,sum.xyz)
  vel.element(id).assign(vec4(acceleration,sum.w))
 })().compute(count,[128]).setName('Contacts and dipoles')
 const move=Fn(()=>{
  const p=pos.element(id).xyz.toVar()
  const sun=project(p).toVar()
  const shadow=float(atomicLoad(depth.element(sun.x))).sub(float(sun.y)).div(2300).sub(.29).clamp(0,1)
  const q=p.add(vel.element(id).xyz.mul(clock.y)).toVar()
  q.xz.assign(q.xz.clamp(-19.99,19.99))
  const floor=height(q.xz).x.add(.012)
  If(q.y.lessThan(floor),()=>{q.y.assign(floor);vel.element(id).y.assign(0)})
  pos.element(id).assign(vec4(q,float(1).sub(shadow)))
 })().compute(count,[128]).setName('Advance')
 const passes=[clear,clearDepth,bin,solve,move]
 return {pos,vel,seed,passes,drive,clock,jitter}
}
