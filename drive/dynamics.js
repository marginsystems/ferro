// SI units. +Z is south. Yaw increases clockwise from north.
const {cos,sin,min,max,hypot,exp,abs}=Math
export const N=513, step=.25, radius=64, collectorZ=-15
export const clamp=(x,a,b)=>max(a,min(b,x))
export const field=(x,z)=>exp(-(x*x+(z-collectorZ)**2)/990)
const cell=(x,z)=>Math.round((x+radius)/step)+N*Math.round((z+radius)/step)
const dt=1/120
export class Bed {
 constructor(elevation){
  this.data=new Float32Array(N*N*4)
  this.base=new Float32Array(N*N)
  this.iron=new Float32Array(N*N)
  this.flow=new Map()
  for(let i=0;i<N*N;i++){
   const x=(i%N)*step-radius,z=(i/N|0)*step-radius
   this.base[i]=elevation(x,-z)
   this.iron[i]=clamp(.71+.34*sin(.19*x+.14*z+sin(z*.42))+.19*cos(.31*z-.27*x),.12,1)
   this.data[i*4+3]=field(x,z)
  }
  this.reset()
 }
 reset(){
  this.flow.clear()
  for(let i=0;i<this.base.length;i++){
   this.data[i*4]=this.base[i];this.data[i*4+1]=this.iron[i];this.data[i*4+2]=0
  }
 }
 height(x,z){
  const u=clamp((x+radius)*4,0,N-1.001),v=clamp((z+radius)*4,0,N-1.001)
  const a=u|0,b=v|0,i=4*(a+b*N),f=u-a,g=v-b,d=this.data
  return f+g<1?d[i]*(1-f-g)+d[i+4]*f+d[i+4*N]*g:d[i+4*(N+1)]*(f+g-1)+d[i+4]*(1-g)+d[i+4*N]*(1-f)
 }
 // A small active set stores momentum in the loose bed. Friction transfers
 // momentum to the substrate between passes. Mass moved sideways stays put.
 react(i,fx,fz){
  let patch=this.flow.get(i)
  if(!patch){patch={x:0,z:0};this.flow.set(i,patch)}
  const mass=55+105*this.data[4*i+1]
  patch.x-=fx*dt/mass;patch.z-=fz*dt/mass
 }
 settle(){
  for(const [i,v] of this.flow){
   v.x*=.957;v.z*=.957
   if(abs(v.x)+abs(v.z)<.002)this.flow.delete(i)
  }
 }
 move(i,j,amount){
  const d=this.data
  const q=min(amount,d[i*4+1],max(0,2.6-d[j*4+1]))
  for(const k of [i,j]){
   d[4*k+1]+=k===i?-q:q
   d[4*k]=this.base[k]+.127*(d[4*k+1]-this.iron[k])
  }
 }
}
export class Crawler{
 constructor(bed){
  this.bed=bed
  this.feet=[-1,1].flatMap(side=>[-.997,1.08].map(z=>({side,z})))
  this.reset()
 }
 reset(){
  this.bed.reset()
  this.x=this.vx=this.vz=this.yaw=this.spin=this.transfer=this.dip=this.slip=this.clock=0
  this.z=10;this.charge=0;this.burst=0;this.stock=0;this.grip=0;this.power=true;this.active=false;this.brake=false
  for(const foot of this.feet)Object.assign(foot,{belt:0,travel:0,load:1})
  this.pose(true)
 }
 pose(initial=false){
  const r=cos(this.yaw),s=sin(this.yaw)
  let y=0,pitch=0,roll=0
  for(const t of this.feet){
   t.xw=this.x+r*t.side*1.089-s*t.z
   t.zw=this.z+s*t.side*1.089+r*t.z
   const contact=offset=>{
    const x=t.xw+s*offset,z=t.zw-r*offset
    return .5*this.bed.height(x,z)+.25*(this.bed.height(x+.18*r,z+.18*s)+this.bed.height(x-.18*r,z-.18*s))
   }
   const front=contact(.5),rear=contact(-.5)
   t.h=(front+rear+contact(0))/3;t.slope=clamp(Math.atan(front-rear),-.35,.35)
   y+=t.h*.25;pitch-=Math.sign(t.z)*t.h/4.154;roll+=t.side*t.h/4.356
  }
  const target=y+.347-this.dip
  if(initial){
   this.y=target;this.pitch=pitch;this.roll=roll
   this.vy=this.vroll=this.vpitch=0
  }
  // Damped heave and attitude on independent ground-following bogies.
  for(const [key,v,goal] of [['y','vy',target],['pitch','vpitch',pitch],['roll','vroll',roll]]){
   this[v]+=dt*(380*(goal-this[key])-30*this[v])
   this[key]+=this[v]*dt
  }
  this.y=clamp(this.y,target-.09,target+.09)
  for(const t of this.feet){
   t.compression=t.h+.347-this.y+this.pitch*t.z-this.roll*t.side*1.089
   t.load=clamp(1+4*t.compression,.15,1.7)
  }
 }
 tick(throttle,turn,brake){
  this.clock+=dt
  this.burst=max(0,this.burst-dt*1.65)
  if(brake&&this.power){
   this.charge=min(1,this.charge+dt*.77)
   // The intake has a fixed capacity. Collect the upper layer in concentric bands.
   const b=this.bed
   for(let n=0;n<36;n++){
    const angle=n*2.39996+this.clock*6
    const d=1.85+this.charge*3.1
    const i=cell(this.x+d*sin(angle),this.z+d*cos(angle))
    const amount=min(b.data[4*i+1],.095,max(0,270-this.stock))
    this.stock+=amount;b.data[4*i+1]-=amount
    b.data[4*i]=b.base[i]+.127*(b.data[4*i+1]-b.iron[i])
   }
  }else if(this.charge>0){
   this.burst=this.charge
   // Throw the stored feed into a persistent annular windrow, without
   // imparting a vertical impulse to the chassis.
   const b=this.bed
   for(let n=0;n<2400&&this.stock>0;n++){
    const angle=n*2.39996,d=2.3+this.charge*2.9+sin(n*73.2)*.42
    const i=cell(this.x+d*sin(angle),this.z+d*cos(angle))
    const q=min(this.stock,max(0,4-b.data[4*i+1]),.64)
    this.stock-=q;b.data[4*i+1]+=q
    b.data[4*i]=b.base[i]+.127*(b.data[4*i+1]-b.iron[i])
   }
   this.charge=0
  }
  this.brake=brake
  this.transfer+=((this.active?1:0)-this.transfer)*(this.active?.014:.009)
  this.dip+=((brake&&this.power?.061:0)-this.dip)*.09
  const b=this.bed,r=cos(this.yaw),s=sin(this.yaw)
  const mass=620, gravity=.8,inertia=1160
  const pull=this.transfer*field(this.x,this.z)
  // Inward shear on the magnetized load under the collector.
  const tug=pull*(this.power? .39:.085)
  let ax=-this.x*tug,az=-(this.z-collectorZ)*tug,torque=0,slip=0,grip=0
  for(const t of this.feet){
   const i=cell(t.xw,t.zw),flow=b.flow.get(i)
   const rx=t.xw-this.x,rz=t.zw-this.z
   const ux=this.vx-this.spin*rz-(flow?.x||0),uz=this.vz+this.spin*rx-(flow?.z||0)
   const along=ux*s-uz*r,cross=ux*r+uz*s
   const amount=b.data[4*i+1]
   const iron=min(1,amount)*(1-.94*pull)
   const motor=brake?0:clamp(throttle*(12-6*abs(turn))-t.side*((3.9+abs(throttle)*2.6)*turn-1.5*this.spin),-16,16)
   t.belt+=(motor-t.belt)*(brake?.45:.075)
   t.travel+=t.belt*dt
   const error=t.belt-along
   const rolling=brake?35:throttle||turn?5:.59
   const f=error*rolling,l=-cross*(brake?24:5.2)
   const magnetic=this.power?(brake?90:19)*iron:0
   const limit=min(brake?36:8,.82*(gravity*t.load+magnetic))
   const scale=min(1,limit/max(.001,hypot(f,l)))*.25
   const fx=(s*f+r*l)*scale,fz=(-r*f+s*l)*scale
   ax+=fx;az+=fz;torque+=mass*(rx*fz-rz*fx)
   slip+=abs(error)*.25;grip+=iron*.25
   b.react(i,fx*mass,fz*mass)
   // Cut a pair of furrows. Clamping draws ore back from both shoulders.
   const w=roundCell(t.xw,t.zw,r,s)
   if(brake&&this.power){
    for(const j of [w,-w])b.move(i+j,i,.019)
   }else if(abs(along)+abs(cross)>.08){
    const cut=min(.075,.004*(abs(along)+abs(cross)+.4*abs(error)))
    for(const j of [w,-w])b.move(i,i+j,cut)
    b.data[i*4+2]=1
   }
  }
  this.grip=grip;this.slip=slip
  // Static track locks can balance the residual field shear up to breakaway.
  if(brake&&this.power){
   const hold=grip*42
   const need=hypot(ax+this.vx*28,az+this.vz*28)
   const ratio=min(1,hold/max(.001,need))
   const dx=-(ax+this.vx*28)*ratio,dz=-(az+this.vz*28)*ratio
   ax+=dx;az+=dz
   for(const t of this.feet)b.react(cell(t.xw,t.zw),dx*mass*.25,dz*mass*.25)
  }
  b.settle()
  ax-=gravity*(b.height(this.x+.5,this.z)-b.height(this.x-.5,this.z))
  az-=gravity*(b.height(this.x,this.z+.5)-b.height(this.x,this.z-.5))
  // The retaining berm applies a normal spring and dissipates impacts.
  const d=hypot(this.x,this.z)
  if(d>48){
   const normal=95*(d-48)+15*max(0,(this.x*this.vx+this.z*this.vz)/d)
   ax-=normal*this.x/d;az-=normal*this.z/d
  }
  this.vx+=dt*ax;this.vz+=dt*az
  this.spin+=dt*torque/inertia
  this.x+=dt*this.vx;this.z+=dt*this.vz;this.yaw+=dt*this.spin
  this.pose()
 }
}
function roundCell(x,z,r,s){
 return cell(x+.51*r,z+.51*s)-cell(x,z)
}
