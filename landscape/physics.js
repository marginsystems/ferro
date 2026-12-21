import * as T from 'three/webgpu'
import {Fn,Loop,If,Break,instanceIndex as id,uniform,uint,float,vec3,vec4,instancedArray,atomicFunc,atomicStore,atomicLoad,atomicMax,wgslFn} from 'three/tsl'

export const count=2**21, radius=1.5, step=0.00005
const cells=512*512*16
// mm, s and tesla. For a high permeability sphere M approaches 3B/mu0.
// Convert accelerations from B²/(mu0 rho mm) to mm/s².
const units=1e6/(4*Math.PI*1e-7*7870)
const seedPoint=wgslFn(`fn deposit(i:u32)->vec4f{
 let x=f32(i%1024u);
 let z=f32((i/1024u)%1024u);
 let layer=f32(i/1048576u);
 var k=i;
 k=(k^(k>>16u))*0x7feb352du;
 k=(k^(k>>15u))*0x846ca68bu;
 let h=f32((k^(k>>16u))>>8u)/16777216.;
 let parity=f32(((i>>10u)^i)&1u);
 // Break up the initial lattice without moving particles after deposition.
 let noise=vec2f(h,fract(h*132.71))-.5;
 return vec4f((x-511.5)*.039+noise.x*.011,.019+.071*layer+.031*parity+.004*h,(z-511.5)*.039+noise.y*.011,1.);
}`)
// Hash y periodically. Differences are always measured in actual space.
const cell=wgslFn(`fn binAt(p:vec3f,i:u32)->u32{
 let offset=vec3u(i%3u,i/9u,(i/3u)%3u);
 let b=vec3u(vec3i(floor(p*12.8)))+offset-vec3u(1u);
 return (b.x&511u)+512u*((b.z&511u)+512u*(b.y&15u));
}`)
const project=wgslFn(`fn solar(p:vec3f)->vec2u{
 let u=vec2u(clamp(vec2f(p.x+.72*p.z+35.,p.y+.34*p.z+10.)*vec2f(28.,34.),vec2f(0.),vec2f(2047.,1023.)));
 return vec2u(u.x+2048u*u.y,u32((21.-p.z)*10000.));
}`)
// drive = center.xyz, signed polar surface field (T).
export const field=wgslFn(`fn magnetB(p:vec3f,drive:vec4f)->vec3f{
 let d=p-drive.xyz;
 let r=max(length(d),${radius});
 let n=d/r;
 let k=${radius}/r;
 return .5*drive.w*k*k*k*(3.*n.y*n-vec3f(0.,1.,0.));
}`)
const gradient=wgslFn(`fn bodyForce(p:vec3f,drive:vec4f,m:vec3f)->vec3f{
 let d=p-drive.xyz;
 let r=max(length(d),${radius});
 let n=d/r;
 let k=${radius}/r;
 let b=.5*drive.w*k*k*k;
 // Apply the Jacobian of the source field to the updated moment.
 let mn=dot(m,n);
 return ${9*units}*b/r*(mn*vec3f(0.,1.,0.)+m.y*n+n.y*m-5.*mn*n.y*n)-vec3f(0.,800.,0.);
}`)
export const body=(p,d)=>gradient(p,d,field(p,d))
// Store B-equivalent moments m = mu0 * magnetic moment / (3 V).
// Each sweep reads only the previous complete snapshot.
export const response=wgslFn(`fn neighborField(d:vec3f,m:vec3f)->vec3f{
 let r=sqrt(max(dot(d,d),1.e-14));
 let n=d/r;
 let k=.019/max(.038,r);
 return k*k*k*(1.-smoothstep(.062,.076,r))*(3.*dot(n,m)*n-m);
}`)
// Dipole gradient with two distinct induced moments. Soft contact and
// dissipative normal and Coulomb-limited tangential forces only on overlap.
export const pair=wgslFn(`fn interaction(d:vec3f,dv:vec3f,a:vec3f,b:vec3f)->vec4f{
 let r=sqrt(max(dot(d,d),1e-14));
 let n=d/r;
 let c=dot(a,n);
 let e=dot(b,n);
 let inv=1./max(.038,r);
 let magnetic=(c*b+e*a+(dot(a,b)-5.*c*e)*n)*(${1.125*units*.038**3}*inv*inv*inv*inv)*(1.-smoothstep(.062,.076,r));
 var f=magnetic;
 if(r<.038){
  let vn=dot(dv,n);
  let vt=dv-vn*n;
  let normal=max(0.,55000000.*(.038-r)-3800.*vn);
  f+=normal*n-min(1800.,.32*normal/max(.00001,length(vt)))*vt;
 }
 return vec4f(f,1.);
}`)
const advance=wgslFn(`fn boundary(p:vec3f,v:vec3f,drive:vec4f,shift:vec3f)->vec3f{
 let dt=${step};
 var travel=dt*v;
 var q=p+travel;
 let d=q-drive.xyz;
 let r=length(d);
 if(r<1.519){
  let n=d/max(.000001,r);
  let rel=travel-shift;
  let tangent=rel-dot(rel,n)*n;
  travel+=n*(1.519-r)-tangent*min(.85,.3*(1.519-r)/max(length(tangent),1.e-9));
 }
 q=p+travel;
 if(q.y<.019){
  let slip=travel.xz;
  let xz=slip-slip*min(1.,.38*(.019-q.y)/max(1.e-9,length(slip)));
  travel=vec3f(xz.x,.019-p.y,xz.y);
 }
 return clamp(travel,vec3f(-19.981,.019,-19.981)-p,vec3f(19.981,40.,19.981)-p)/dt;
}`)
export function simulation(){
 const pos=instancedArray(count,'vec4'),vel=instancedArray(count,'vec4')
 const moments=instancedArray(count,'vec4'),forces=instancedArray(count,'vec4')
 const intermediate=instancedArray(count,'vec4')
 const heads=instancedArray(cells,'uint').toAtomic(),next=instancedArray(count,'uint')
 const depth=instancedArray(count,'uint').toAtomic()
 const drive=uniform(new T.Vector4(0,2,0,.004)),shift=uniform(new T.Vector3())
 const seed=Fn(()=>{
  pos.element(id).assign(seedPoint(id))
  vel.element(id).assign(vec4(0))
 })().compute(count,[128]).setName('Deposit')
 const clear=Fn(()=>{atomicStore(heads.element(id),uint(0))})().compute(cells,[128]).setName('Clear bins')
 const clearDepth=Fn(()=>{atomicStore(depth.element(id),uint(0))})().compute(count,[128]).setName('Clear sun map')
 const bin=Fn(()=>{
  const p=pos.element(id).xyz.toVar()
  moments.element(id).assign(vec4(field(p,drive),0))
  next.element(id).assign(atomicFunc('atomicExchange',heads.element(cell(p,uint(13))),id.add(uint(1))))
  const sun=project(p).toVar()
  atomicMax(depth.element(sun.x),sun.y)
 })().compute(count,[128]).setName('Induction, bins and solar depth')
 function neighbors(p,visit){
  Loop(27,({i})=>{
   const cursor=atomicLoad(heads.element(cell(p,uint(i)))).toVar()
   Loop({start:0,end:128,name:'j'},()=>{
    If(cursor.equal(uint(0)),()=>{Break()})
    const idx=cursor.sub(uint(1)).toVar()
    const d=p.sub(pos.element(idx).xyz).toVar()
    If(idx.notEqual(id).and(d.dot(d).lessThan(.076**2)),()=>{
     visit(d,idx)
    })
    cursor.assign(next.element(idx))
   })
  })
 }
 function relax(input,output){
  return Fn(()=>{
   const p=pos.element(id).xyz.toVar()
   const other=vec3(0).toVar()
   neighbors(p,(d,j)=>other.addAssign(response(d,input.element(j).xyz)))
   const old=input.element(id).xyz
   const target=field(p,drive).add(other)
   output.element(id).assign(vec4(old.add(target.sub(old).mul(.72)),0))
  })().compute(count,[128]).setName('Mutual induction')
 }
 const solve=Fn(()=>{
  const p=pos.element(id).xyz.toVar(),v=vel.element(id).xyz.toVar()
  const a=moments.element(id).xyz.toVar()
  const sum=vec4(gradient(p,drive,a),0).toVar()
  neighbors(p,(d,j)=>sum.addAssign(pair(d,v.sub(vel.element(j).xyz),a,moments.element(j).xyz)))
  forces.element(id).assign(sum)
 })().compute(count,[128]).setName('Contacts and dipoles')
 const move=Fn(()=>{
  const p=pos.element(id).xyz.toVar()
  const sun=project(p).toVar()
  const shadow=float(atomicLoad(depth.element(sun.x))).sub(float(sun.y)).div(2300).sub(.29).clamp(0,1)
  const f=forces.element(id).toVar()
  const v=vel.element(id).xyz.add(f.xyz.mul(step)).toVar()
  const resolved=advance(p,v,drive,shift).toVar()
  vel.element(id).assign(vec4(resolved,f.w))
  pos.element(id).assign(vec4(p.add(resolved.mul(step)),float(1).sub(shadow)))
 })().compute(count,[128]).setName('Advance')
 const direct=[clear,clearDepth,bin,solve,move]
 const passes=[clear,clearDepth,bin,relax(moments,intermediate),relax(intermediate,moments),solve,move]
 return {direct,pos,vel,forces,moments,seed,passes,drive,shift}
}
