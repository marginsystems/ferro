struct Settings {
  shoe: vec4f, // x, underside y, excitation, horizontal speed
  view: vec4f, // width, height, focus, center y (compute uses x for plate vertical speed)
  size: vec4f, // pixels, half depth, dt
}
// p.w radius, axis.w spine half length, v.w and omega.w previous induced Bxy.
struct Grain { p: vec4f, v: vec4f, axis: vec4f, omega: vec4f }
@group(0) @binding(0) var<uniform> u: Settings;
@group(0) @binding(1) var<storage, read> grains: array<Grain>;
@group(0) @binding(2) var<storage, read_write> dst: array<Grain>;
@group(0) @binding(3) var<storage, read_write> heads: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> links: array<u32>;
fn cell(p:vec3f)->vec3i {return vec3i(floor((p+vec3f(42,4,15))/1.65));}
fn key(c:vec3i)->u32{return u32(c.x+52*(c.y+22*c.z));}
struct Magnetic { m:vec3f, force:vec3f, torque:vec3f }
@group(0) @binding(9) var poles:texture_2d<f32>;
@group(0) @binding(10) var poleFilter:sampler;
@group(0) @binding(11) var<storage,read_write> fields:array<Magnetic>;
const unit=0.00064; // metres
const rho=7870.;
const mu0=1.25663706e-6;
const invI=7.5; // transverse inverse inertia, equal mass model
@compute @workgroup_size(128)
fn bin(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;if(i>=arrayLength(&grains)){return;}
 let a=grains[i];let p=a.p.xyz;
 links[i]=atomicExchange(&heads[key(cell(p))],i+1u);
 // Magnetostatic map in the midplane of long bars. In the gap curl B = div B = 0.
 let mm=vec2f(p.x-u.shoe.x,u.shoe.y-p.y)*.64;
 let uv=((mm+vec2f(36,0))*4.+.5)/vec2f(289,73);
 let f=textureSampleLevel(poles,poleFilter,uv,0.)*u.shoe.z;
 let B=vec3f(f.xy*.001,0.);
 let axis=a.axis.xyz;
 // Effective shape susceptibilities. Soft iron, instantaneous induced moment.
 // One lagged neighbor-field update. Clear it immediately on power cut.
 let induced=vec3f(a.v.w,a.omega.w,0.);
 let local=B+induced*min(1.,.25*length(B)/max(length(induced),1e-9));
 let M=(2.3*local+4.4*dot(local,axis)*axis)/mu0;
 let force=vec3f(dot(M.xy,f.zw),dot(M.xy,vec2f(f.w,-f.z)),0.)/(rho*unit);
 fields[i]=Magnetic(M,force,cross(M,local)/(rho*unit*unit));
}
// Sleep ages live after the linked list in two disjoint ping-pong regions.
const sleepTicks=52u;
// Each invocation owns one anchor. An anchored contact can sleep even when
// micro-impulses chatter about zero without moving its pose appreciably.
struct Anchor {p:vec4f,axis:vec4f}
@group(0) @binding(12) var<storage,read_write> anchors:array<Anchor>;
fn contact(n:vec3f, overlap:f32, v:vec3f)->vec3f{
 let vn=dot(n,v);let slip=v-n*vn;
 let normal=max(0.,overlap*720000.-vn*350.);
 return n*normal-slip*min(175.,.56*normal/max(length(slip),.0001));
}
@compute @workgroup_size(128)
fn solve(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;if(i>=arrayLength(&grains)){return;}
 let a=grains[i];let p=a.p.xyz;let v=a.v.xyz;let radius=a.p.w;
 let axis=a.axis.xyz;let halfA=a.axis.w;let spin=a.omega.xyz;
 let m=fields[i].m;
 var acc=vec3f(0,-1250,0)+fields[i].force;
 var torque=fields[i].torque;
 let count=arrayLength(&grains);
 let readBase=count*(1u+u32(u.view.y));
 let writeBase=count*(2u-u32(u.view.y));
 let age=links[readBase+i];

 var supported=false;
 var impact=false;
 var contacts=0.;
 var neighborB=vec2f(0);
 let c=cell(p);
 for(var z=-1;z<=1;z++){
 for(var y=-1;y<=1;y++){
 for(var x=-1;x<=1;x++){
 var j=atomicLoad(&heads[key(c+vec3i(x,y,z))]);
 while(j!=0u){
 let k=j-1u;j=links[k]; if(k==i){continue;}
 let b=grains[k];let d=p-b.p.xyz;let dd=dot(d,d);if(dd>2.7225){continue;}
 let dist=sqrt(max(dd,0.000001));let n=d/dist;
 let diameter=radius+b.p.w;
 let other=b.axis.xyz;let halfB=b.axis.w;
 if(dist<diameter+halfA+halfB+.012){
 // Closest points between two finite capsule spines.
 let ab=dot(axis,other);let ad=dot(axis,d);let bd=dot(other,d);
 let initial=clamp((ab*bd-ad)/max(1.-ab*ab,1e-6),-halfA,halfA);
 let t=clamp(bd+initial*ab,-halfB,halfB);
 let s=clamp(ab*t-ad,-halfA,halfA);
 let sep=d+axis*s-other*t;
 let gap=length(sep);
 if(gap<diameter+.012 && links[readBase+k]>=sleepTicks){supported=true;}
 if(gap<diameter){
 contacts+=1.;

 impact=impact||dot(b.v.xyz,b.v.xyz)>625.;
 let normal=select(n,sep/max(gap,.00001),gap>.00001);
 let arm=axis*s-normal*radius;
 let relative=v+cross(spin,arm)-b.v.xyz-cross(b.omega.xyz,other*t+normal*b.p.w);
 let load=contact(normal,diameter-gap,relative);
 acc+=load;torque+=cross(arm,load)-9.*(spin-b.omega.xyz);
 }}
 // Dipole force divided by mass for equal representative volumes of 0.185 unit³.
 // Regularize inside one filing length, where point dipoles cease to be accurate.
 let mb=fields[k].m;let an=dot(m,n);let bn=dot(mb,n);
 let f=an*mb+bn*m+(dot(m,mb)-5.*an*bn)*n;
 let inv=1./max(dd,1.);
 neighborB+=(3.*bn*n-mb).xy*(1e-7*.185*inv*sqrt(inv)*(1.-smoothstep(1.36,1.65,dist)));
 acc+=f*(3e-7*.185/(rho*unit*unit)*inv*inv*(1.-smoothstep(1.36,1.65,dist)));
 }
 }}}
 // Both tips can touch a plate. Tangential friction acts in its moving frame.
 for(var side=-1;side<=1;side+=2){
 let arm=axis*halfA*f32(side);
 let h=p.y+arm.y;
 let top=h>u.shoe.y*.5;
 let normal=select(vec3f(0,1,0),vec3f(0,-1,0),top);
 let penetration=radius-select(h,u.shoe.y-h,top);
 if(penetration>-.012 && (!top||u.shoe.z>0.)){supported=true;}
 if(penetration>0.){
 contacts+=1.;
 let lever=arm-normal*radius;
 let wall=select(vec3f(0),vec3f(u.shoe.w,u.view.x,0),top);
 let load=contact(normal,penetration,v+cross(spin,lever)-wall);
 acc+=.5*load;torque+=.5*cross(lever,load)-38.*spin;
 }}
 // A static contact can balance a small residual impulse without creeping.
 // Never arrest a free filing. Moving boundaries reset both age buffers.
 let quiet=dot(v,v)<400. && dot(spin,spin)<8100.;
 var ticks=0u;
 // A contact island can still slide or fall as a whole. Keep a short
 // history of contact and require local stationarity before it can sleep.
 let anchor=anchors[i];
 let near=length(p-anchor.p.xyz)+.32*length(axis-anchor.axis.xyz)<.048;
 let steady=select(0.,anchor.p.w+1.,near && u.view.z==0.);
 let bearing=select(0.,anchor.axis.w+1.,near && contacts==0.);
 if(steady==0.){anchors[i]=Anchor(vec4f(p,0),vec4f(axis,0));}
 else{anchors[i]=Anchor(vec4f(anchor.p.xyz,steady),vec4f(anchor.axis.xyz,bearing));}
 if(u.view.z==0. && !impact){
   if(supported && (age>=sleepTicks || quiet)){ticks=min(sleepTicks,age+1u);}
   if(steady>=256. && bearing<8. && (supported || contacts>0.)){ticks=sleepTicks;}
 }
 links[writeBase+i]=ticks;
 if(ticks==sleepTicks){
   dst[i]=Grain(a.p,vec4f(0.,0.,0.,a.v.w),a.axis,vec4f(0.,0.,0.,a.omega.w));
   return;
 }
 if(u.view.w>0.){atomicAdd(&heads[arrayLength(&heads)-1u],1u);}
 let dt=u.size.w;
 // Bound the summed penalty correction in tightly packed, multi-contact
 // configurations. Multiple explicit dampers can otherwise reverse spin
 // on every tick. A single impact and free flight use the full increment.
 let correction=1./max(1.,contacts*.38);
 var omega=spin+torque*(dt*invI*correction);
 omega-=axis*dot(axis,omega);
 // Dissipate low-speed rolling and slip at loaded contacts only.
 let braced=contacts>0. && u.view.z==0.;
 if(braced){omega*=max(0.,1.-dt*900./max(length(omega),.0001));}
 omega*=min(1.,440./max(.001,length(omega)));
 let dir=normalize(axis+cross(omega,axis)*dt);
 var vel=v+acc*(dt*correction);
 if(braced){vel*=max(0.,1.-dt*240./max(length(vel),.0001));}
 vel*=min(1.,440./max(.001,length(vel)));
 var pos=p+vel*dt;
 let extent=radius+halfA*abs(dir);
 let bounds=vec3f(36,u.shoe.y,u.size.z)-extent;
 for(var l=0;l<3;l+=2){
 if(abs(pos[l])>bounds[l]){
 pos[l]=sign(pos[l])*bounds[l];
 if(vel[l]*pos[l]>0.){vel[l]*= -.25;}
 }}
 // A hard stop must remove inward momentum as well as correct penetration.
 if(pos.y<extent.y-.025){pos.y=extent.y-.025;vel.y=max(0.,vel.y);}
 if(pos.y>bounds.y+.025){pos.y=bounds.y+.025;vel.y=min(u.view.x,vel.y);}
 dst[i]=Grain(vec4f(pos,radius),vec4f(vel,neighborB.x),vec4f(dir,halfA),vec4f(omega,neighborB.y));
}
@group(0) @binding(5) var shadowMap:texture_depth_2d;
@group(0) @binding(6) var shadowSampler:sampler_comparison;
const light=vec3f(.84,.35,.415);
fn hash(t:f32)->f32{return fract(sin(t*73.213)*4382.37);}
struct Attribute {@location(0) p:vec3f,@location(1) n:vec3f,@location(2) kind:f32}
struct Vary {@builtin(position) pos:vec4f,@location(0) p:vec3f,@location(1) n:vec3f,@location(2) info:vec2f}
fn sun(p:vec3f)->vec3f{
 let a=normalize(cross(light,vec3f(0,1,0)));
 return vec3f(dot(a,p)/30.,(dot(cross(a,light),p)-9.)/31.,.55-dot(light,p)/95.);
}
fn world(a:Attribute,i:u32)->Vary{
 var p=a.p;var n=a.n;let h=hash(f32(i)+31.);
 if a.kind==0.{
 let grain=grains[i];
 let axis=grain.axis.xyz;
 let side=normalize(cross(axis,select(vec3f(0,0,1),vec3f(1,0,0),abs(axis.z)>.9999)));
 let up=cross(axis,side);
 let basis=mat3x3f(axis,side,up);
 let scale=vec3f(grain.axis.w+grain.p.w,grain.p.w,grain.p.w*(.34+.54*h));
 let chipped=vec3f(p.x+.12*(h-.5)*p.z,p.y+.14*(h-.5)*p.x,p.z+.12*(h-.5)*p.y);
 p=grain.p.xyz+basis*(chipped*scale);
 n=normalize(basis*(n/scale));
 }else if a.kind<4. {p+=vec3f(u.shoe.xy,0);}
 return Vary(vec4f(0),p,n,vec2f(a.kind,h));
}
@vertex fn depth(a:Attribute,@builtin(instance_index)i:u32)->@builtin(position) vec4f{
 return vec4f(sun(world(a,i).p),1);
}
@vertex fn camera(a:Attribute,@builtin(instance_index)i:u32)->Vary{
 var w=world(a,i);let p=w.p;
 let view=vec2f(p.x,p.y-u.view.w-.105*p.z);
 w.pos=vec4f(2.*vec2f(view.x,view.y-.078*view.x)/u.view.xy,.55-(p.z+.105*p.y)/65.,1);
 if(u.shoe.w>0.){
   w.pos=vec4f(2.*vec2f(p.x,-p.z)/u.view.xy,.9-p.y/36.,1);
   if(a.kind>0. && a.kind!=4.){w.pos=vec4f(0,0,2,1);}
   if(a.kind==0.){
     let g=grains[i];
     w.info.y=select(w.info.y,2.+w.info.y,g.p.y+g.p.w+abs(g.axis.y)*g.axis.w>=u.shoe.y-.012);
   }
 }
 return w;
}
fn noise(p:vec2f)->f32{
 let s=fract(vec3f(p.xyx)*vec3f(.1031,.1030,.0973));
 let t=s+dot(s,s.yzx+33.33);
 return fract((t.x+t.y)*t.z);
}
@fragment fn shade(w:Vary)->@location(0) vec4f{
 let p=w.p;let k=w.info.x;let h=fract(w.info.y);
 let n=normalize(w.n);let eye=select(normalize(vec3f(0,.105,1)),vec3f(0,1,0),u.shoe.w>0.);
 let refl=reflect(-eye,n);
 let s=sun(p);
 let vis=textureSampleCompare(shadowMap,shadowSampler,s.xy*vec2f(.5,-.5)+.5,s.z-.00065);
 let lit=max(dot(n,light),0.)*vis;
 let rim=pow(1.-max(0.,dot(n,eye)),4.);
 let ndh=max(dot(n,normalize(eye+light)),0.);
 let warm=vec3f(1,.69,.44);
 let cool=vec3f(.77,.82,.94);
 let ao=smoothstep(-1.,5.,p.y)*.6+.4;
 let softbox=pow(max(dot(refl,normalize(vec3f(-.65,.5,.55))),0.),18.);
 let edge=pow(max(dot(refl,normalize(vec3f(.65,.5,-.6))),0.),32.);
 var col=vec3f(.012);
 if(k==0.||k==5.){
 let metal=select(.35+.81*h,.66,k==5.);
 col=metal*(cool*(.009+.012*n.y+.21*softbox+.055*rim)*ao+
 warm*(lit*(.091+3.*pow(ndh,140.)+35.*pow(ndh,660.))+.36*edge*ao));
 if(k==5.){col=col*.45+warm*(.006+1.6*pow(ndh,190.));}
 }else{
 let coord=vec2f(p.x-u.shoe.x,p.y-u.shoe.y+p.z*.12);
 let chips=noise(floor(coord*49.));
 let grit=noise(floor(coord*101.));
 var albedo=vec3f(.085,.077,.072);
 if(k==2.){
 albedo=select(vec3f(.85,.77,.63),vec3f(.86,.114,.016),abs(coord.x-13.)<3.4);
 if(chips+.36*grit>1.18 || (p.y-u.shoe.y<1.92 && chips>.66)){albedo=vec3f(.13,.1,.08);}
 }
 if(k==3.){albedo=vec3f(.19,.16,.12);}
 col=albedo*(.7+grit*.38)*(warm*(lit*1.25+.04)+cool*.18)+warm*lit*pow(ndh,45.)+cool*softbox*.12;
 if(k==2.){col*=.45+.55*smoothstep(1.4,1.65,p.y-u.shoe.y);}
 if(k==4.){col*=.14;}
 }
 if(u.shoe.w>0.){
   let dx=abs(fract((p.x-u.shoe.x)*.64/9.+.5)-.5)*9.;
   let line=1.-smoothstep(.015,.045,abs(dx-2.5));
   if(w.info.y>=2.){col=col*vec3f(1.3,.68,.36)+vec3f(.22,.049,.01);}
   col+=vec3f(1.,.25,.045)*line*.64;
   return vec4f(max(col,vec3f(.001)),p.y-u.view.w);
 }
 return vec4f(max(col,vec3f(.001)),select(p.z+.105*(p.y-u.view.w),6.,k==2.||k==1.));
}
@group(0) @binding(7) var hdr:texture_2d<f32>;
@group(0) @binding(8) var samp:sampler;
@vertex fn screen(@builtin(vertex_index)i:u32)->@builtin(position) vec4f{
 return vec4f(vec2f(f32(i&1u),f32(i>>1u))*4.-1.,0.,1.);
}
fn coc(z:f32)->f32{return clamp((abs(z-u.view.z)-2.4)*.95,0.,8.)*u.size.y/900.;}
@fragment fn film(@builtin(position) p:vec4f)->@location(0) vec4f{
 let invSize=1./u.size.xy;
 let uv=p.xy*invSize;
 let center=textureSampleLevel(hdr,samp,uv,0.);
 let blur=coc(center.a);
 var sum=center.rgb;var count=1.;
 var dir=vec2f(1.,0.);
 let radius=max(blur,.31);
 for(var i=0;i<80;i++){
 dir=mat2x2f(-.737,.6755,-.6755,-.737)*dir;
 let d=sqrt((f32(i)+.5)/80.)*radius;
 let a=textureSampleLevel(hdr,samp,uv+dir*d*invSize,0.);
 let weight=select(smoothstep(d-1.,d+1.,coc(a.a)),1.,a.a<center.a+.5);
 sum+=a.rgb*weight;count+=weight;
 }
 let x=max(sum/count*(1.25-.7*dot(uv-.5,uv-.5)),vec3f(0));
 let mapped=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14);
 return vec4f(pow(mapped,vec3f(.4545))+(noise(p.xy)-.5)*.012,1);
}
