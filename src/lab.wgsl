struct Settings {
  shoe: vec4f, // x, underside y, excitation, horizontal speed
  view: vec4f, // width, height, focus, center y
  size: vec4f, // pixels, half depth, dt
}
struct Grain { p: vec4f, v: vec4f }
@group(0) @binding(0) var<uniform> u: Settings;
@group(0) @binding(1) var<storage, read> grains: array<Grain>;
@group(0) @binding(2) var<storage, read_write> dst: array<Grain>;
@group(0) @binding(3) var<storage, read_write> heads: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> links: array<u32>;
fn cell(p:vec3f)->vec3i {return vec3i(floor((p+vec3f(42,4,15))/2.4));}
fn key(c:vec3i)->u32{return u32(c.x+36*(c.y+16*c.z));}
@compute @workgroup_size(128)
fn bin(@builtin(global_invocation_id) id:vec3u){
 if(id.x>=arrayLength(&grains)){return;}
 links[id.x]=atomicExchange(&heads[key(cell(grains[id.x].p.xyz))],id.x+1u);
}
// Saturating local alignment. External gradient uses a buried pole plus bias.
fn pole(p:vec3f)->vec3f{return vec3f(u.shoe.x+7,u.shoe.y+10,0)-p;}
// Harmonic pole array under the shoe. Curl-free and divergence-free in the gap.
fn stripe(p:vec3f)->vec3f{
 let phase=.42*(p.x-u.shoe.x);
 return vec3f(-sin(phase),cos(phase),0.)*.71*exp(.42*(p.y-u.shoe.y));
}
fn moment(p:vec3f)->vec3f{
 let r=pole(p); let q=dot(r,r);
 let b=vec3f(.41,.52,0)+r*(45.0/(q*sqrt(q)));
 let h=(b+stripe(p))*u.shoe.z;
 return h*inverseSqrt(0.28+dot(h,h));
}
fn contact(n:vec3f, overlap:f32, v:vec3f)->vec3f{
 let vn=dot(n,v);
 let slip=v-n*vn;
 let fnorm=max(0.,overlap*1350000.-vn*710.);
 return n*fnorm-slip*min(310.,0.48*fnorm/max(length(slip),0.001));
}
@compute @workgroup_size(128)
fn solve(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;if(i>=arrayLength(&grains)){return;}
 let a=grains[i];let p=a.p.xyz;let v=a.v.xyz;let radius=a.p.w;
 let m=moment(p);let r=pole(p);let q=dot(r,r);
 let gradientForce=(3.*r*dot(m,r)/q-m)*(45.*u.shoe.z/(q*sqrt(q)));
 let f0=stripe(p);
 let ds=.42*vec3f(m.y*f0.x-m.x*f0.y,dot(m,f0),0);
 var acc=vec3f(0,-1250,0)+(gradientForce+ds*u.shoe.z)*40300.;
 let c=cell(p);
 for(var z=-1;z<=1;z++){
 for(var y=-1;y<=1;y++){
 for(var x=-1;x<=1;x++){
 var j=atomicLoad(&heads[key(c+vec3i(x,y,z))]);
 while(j!=0u){
 let k=j-1u;j=links[k]; if(k==i){continue;}
 let b=grains[k];let d=p-b.p.xyz;let dd=dot(d,d);if(dd>5.76){continue;}
 let dist=sqrt(max(dd,0.000001));let n=d/dist;
 let diameter=radius+b.p.w;
 if(dist<diameter){acc+=contact(n,diameter-dist,v-b.v.xyz);}
 // Force between locally aligned dipoles, softened inside the contact shell.
 let mb=moment(b.p.xyz);let an=dot(m,n);let bn=dot(mb,n);
 let f=an*mb+bn*m+(dot(m,mb)-5.*an*bn)*n;
 let inv=1./max(dd,diameter*diameter);
 acc+=f*(35300.*inv*inv*(1.-smoothstep(1.8,2.4,dist)));
 }
 }}}
 if(p.y<radius){acc+=contact(vec3f(0,1,0),radius-p.y,v);}
 if(p.y>u.shoe.y-radius){acc+=contact(vec3f(0,-1,0),p.y+radius-u.shoe.y,v-vec3f(u.shoe.w,0,0));}
 let dt=u.size.w;
 var vel=v+acc*dt;
 vel*=min(1.,280./max(0.001,length(vel)));
 var pos=p+vel*dt;
 let bounds=vec3f(36,u.shoe.y,u.size.z)-radius;
 for(var l=0;l<3;l+=2){
 if(abs(pos[l])>bounds[l]){pos[l]=sign(pos[l])*bounds[l];vel[l]*= -0.25;}
 }
 pos.y=clamp(pos.y,radius-0.14,bounds.y+0.14);
 dst[i]=Grain(vec4f(pos,radius),vec4f(vel,0));
}

@group(0) @binding(5) var shadowMap:texture_depth_2d;
@group(0) @binding(6) var shadowSampler:sampler_comparison;
const light=vec3f(.84,.35,.415);
fn hash(t:f32)->f32{return fract(sin(t*73.213)*4382.37);}
fn turn(p:vec3f,a:f32,b:f32)->vec3f{
 let q=vec3f(cos(a)*p.x-sin(a)*p.y,sin(a)*p.x+cos(a)*p.y,p.z);
 return vec3f(q.x,q.y*cos(b)-q.z*sin(b),q.y*sin(b)+q.z*cos(b));
}
struct Attribute {@location(0) p:vec3f,@location(1) n:vec3f,@location(2) kind:f32}
struct Vary {@builtin(position) pos:vec4f,@location(0) p:vec3f,@location(1) n:vec3f,@location(2) info:vec2f}
fn sun(p:vec3f)->vec3f{
 let a=normalize(cross(light,vec3f(0,1,0)));
 return vec3f(dot(a,p)/30.,(dot(cross(a,light),p)-9.)/31.,.55-dot(light,p)/95.);
}
fn world(a:Attribute,i:u32)->Vary{
 var p=a.p;var n=a.n;let h=hash(f32(i)+31.);
 if a.kind==0.{
 let g=grains[i].p;
 let b=hash(f32(i)+.5)*6.28;
 p=g.xyz+turn(p*vec3f(1.12,.82,1.)*g.w,h*6.28,b);
 n=turn(n,h*6.28,b);
 }else if a.kind<4. {p+=vec3f(u.shoe.xy,0);}
 return Vary(vec4f(0),p,n,vec2f(a.kind,h));
}
@vertex fn depth(a:Attribute,@builtin(instance_index)i:u32)->@builtin(position) vec4f{
 return vec4f(sun(world(a,i).p),1);
}
@vertex fn camera(a:Attribute,@builtin(instance_index)i:u32)->Vary{
 var w=world(a,i);let p=w.p;
 let view=vec2f(p.x,p.y-u.view.w-.21*p.z);
 w.pos=vec4f(2.*vec2f(view.x,view.y-.14*view.x)/u.view.xy,.55-(p.z+.21*p.y)/65.,1);
 return w;
}
fn noise(p:vec2f)->f32{
 let s=fract(vec3f(p.xyx)*vec3f(.1031,.1030,.0973));
 let t=s+dot(s,s.yzx+33.33);
 return fract((t.x+t.y)*t.z);
}
@fragment fn shade(w:Vary)->@location(0) vec4f{
 let p=w.p;let k=w.info.x;let h=w.info.y;
 let n=normalize(w.n);let eye=normalize(vec3f(0,.21,1));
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
 let metal=select(.24+.72*h,.66,k==5.);
 col=metal*(cool*(.009+.012*n.y+.21*softbox+.055*rim)*ao+
 warm*(lit*(.091+3.*pow(ndh,140.)+35.*pow(ndh,660.))+.36*edge*ao));
 if(k==5.){col=col*.45+warm*(.006+1.6*pow(ndh,190.));}
 }else{
 let coord=vec2f(p.x-u.shoe.x,p.y-u.shoe.y+p.z*.12);
 let chips=noise(floor(coord*13.));
 let grit=noise(floor(coord*54.));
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
 return vec4f(max(col,vec3f(.001)),select(p.z+.21*(p.y-u.view.w),6.,k==2.||k==1.));
}
@group(0) @binding(7) var hdr:texture_2d<f32>;
@group(0) @binding(8) var samp:sampler;
@vertex fn screen(@builtin(vertex_index)i:u32)->@builtin(position) vec4f{
 return vec4f(vec2f(f32(i&1u),f32(i>>1u))*4.-1.,0.,1.);
}
fn coc(z:f32)->f32{return clamp((abs(z-u.view.z)-2.4)*.95,0.,8.)*u.size.y/900.;}
@fragment fn film(@builtin(position) p:vec4f)->@location(0) vec4f{
 let uv=p.xy/u.size.xy;
 let center=textureSampleLevel(hdr,samp,uv,0.);
 let blur=coc(center.a);
 var sum=center.rgb;var count=1.;
 var dir=vec2f(1.,0.);
 let radius=max(blur,.31);
 for(var i=0;i<80;i++){
 dir=mat2x2f(-.737,.6755,-.6755,-.737)*dir;
 let d=sqrt((f32(i)+.5)/80.)*radius;
 let a=textureSampleLevel(hdr,samp,uv+dir*d/u.size.xy,0.);
 let weight=select(smoothstep(d-1.,d+1.,coc(a.a)),1.,a.a<center.a+.5);
 sum+=a.rgb*weight;count+=weight;
 }
 let x=max(sum/count*(1.25-.7*dot(uv-.5,uv-.5)),vec3f(0));
 let mapped=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14);
 return vec4f(pow(mapped,vec3f(.4545))+(noise(p.xy)-.5)*.012,1);
}
