import * as T from 'three'
import data from '../physics/shoe.bin'

// Each texel is one representative flake. Keep positions in world coordinates
// and replenish only the edges of a moving patch of regolith.
export function wake(scene,renderer,shoes,heightMap){
 const size=256
 if(!renderer.extensions.has('EXT_color_buffer_float')){
  return null
 }
 const field=new T.Data3DTexture(new Uint16Array(data.buffer,data.byteOffset,data.length/2),41,41,61)
 field.type=T.HalfFloatType;field.format=T.RGBAFormat
 field.minFilter=field.magFilter=T.LinearFilter;field.needsUpdate=true
 const targets=[0,1].map(()=>new T.WebGLRenderTarget(size,size,{
  count:2,type:T.FloatType,minFilter:T.NearestFilter,magFilter:T.NearestFilter,depthBuffer:false
 }))
 const vectors=()=>shoes.map(()=>new T.Vector3())
 const u={
  pos:{value:null},vel:{value:null},terrain:{value:heightMap},mapB:{value:field},origin:{value:new T.Vector3()},
  face:{value:vectors()},lastFace:{value:vectors()},rotation:{value:shoes.map(()=>new T.Matrix3())},
  pulse:{value:0},wave:{value:0},dt:{value:0},power:{value:1},fresh:{value:true}
 }
 const kernel=new T.ShaderMaterial({
  glslVersion:T.GLSL3,uniforms:u,
  vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader:`
   precision highp sampler3D;
   uniform sampler2D pos,vel;
   uniform sampler3D mapB;
   uniform sampler2D terrain;
   uniform vec3 face[4],lastFace[4],origin;
   uniform mat3 rotation[4];
   uniform float dt,power,wave,pulse;
   uniform bool fresh;
   layout(location=0) out vec4 nextP;
   layout(location=1) out vec4 nextV;
   float ground(vec3 p){
    // PlaneGeometry runs from negative to positive Z.
    vec2 uv=clamp(p.xz*4.+256.,vec2(0.),vec2(511.999));
    ivec2 i=ivec2(uv);
    vec2 f=fract(uv);
    float a=texelFetch(terrain,i,0).r;
    float b=texelFetch(terrain,i+ivec2(1,1),0).r;
    // Three millimetres from contact to the centre of a resting flake.
    float east=texelFetch(terrain,i+ivec2(1,0),0).r;
    float south=texelFetch(terrain,i+ivec2(0,1),0).r;
    float h=f.x+f.y<1.?a*(1.-f.x-f.y)+east*f.x+south*f.y:b*(f.x+f.y-1.)+east*(1.-f.y)+south*(1.-f.x);
    return h+.003;
   }
   vec2 hash(vec2 p){
    vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));q+=dot(q,q.yzx+33.33);
    return fract((q.xx+q.yz)*q.zy);
   }
   void main(){
    ivec2 id=ivec2(gl_FragCoord.xy);
    vec3 p=texelFetch(pos,id,0).xyz,v=texelFetch(vel,id,0).xyz;
    vec2 salt=hash(gl_FragCoord.xy);
    vec2 span=vec2(10.,10.);
    vec2 center=origin.xz;
    if(fresh||any(greaterThan(abs(p.xz-center),span*.5))){
     p.xz=center+mod((gl_FragCoord.xy+salt-.5)/256.*span-center,span)-span*.5;
     p.y=ground(p);v=vec3(0.);
    }
    float stepT=dt/12.,lift=0.;
    for(int k=1;k<=12;k++){
     vec2 radial=p.xz+vec2(0.,15.);
     float pull=wave*exp(-dot(radial,radial)/990.);
     vec3 a=vec3(-radial.x*.07*pull,-.8+pull*(.1+pow(salt.y,6.)*2.6),-radial.y*.07*pull);
     vec2 offset=p.xz-origin.xz;
     float dist=length(offset);
     float front=smoothstep(.0,.45,dist)*(1.-smoothstep(.12,.72,abs(dist-4.*(1.-pulse))));
     a.xz+=pulse*front*offset*75./max(.05,dist);
     a.y+=pulse*front*9.*salt.x;
     if(p.y>13.){p.y=13.;v.y=min(0.,v.y);}
     for(int i=0;i<4;i++){
      vec3 c=mix(lastFace[i],face[i],float(k)/12.);
      vec3 r=transpose(rotation[i])*(p-c);
      if(any(greaterThan(abs(r),vec3(.8,.8,1.2)))||r.y>.025)continue;
      vec3 f=texture(mapB,(abs(r)*50.+.5)/vec3(41.,41.,61.)).xyz;
      f*=vec3(sign(r.x),1.,sign(r.z))*power;
      a+=rotation[i]*f*min(1.,600./max(length(f),.001));
      if(abs(r.x)<.196&&abs(r.z)<.685&&r.y>-.012){
       vec3 n=rotation[i][1],sv=(face[i]-lastFace[i])/max(.0001,dt);
       p-=n*(r.y+.012);
       vec3 slip=v-sv;
       slip-=n*dot(slip,n);
       v=sv+slip*max(0.,1.-.48*max(f.y,0.)*stepT/max(length(slip),.001));
      }
     }
     v+=a*stepT;
     p+=v*stepT;
     // Resolve the predicted position too. A strongly attracted flake can
     // traverse more than its own length in a single step.
     for(int i=0;i<4;i++){
      vec3 c=mix(lastFace[i],face[i],float(k)/12.);
      vec3 r=transpose(rotation[i])*(p-c);
      if(abs(r.x)<.202&&abs(r.z)<.697&&r.y>-.012&&r.y<.18){
       vec3 n=rotation[i][1],sv=(face[i]-lastFace[i])/max(.0001,dt);
       p-=n*(r.y+.012);
       v-=n*max(0.,dot(v-sv,n));
      }
     }
     float y=ground(p);
     if(p.y<=y){
      p.y=y;v.y=0.;
      v.xz*=max(0.,1.-max(.08,-a.y*.65)*stepT/max(length(v.xz),.001));
     }
     lift=max(0.,p.y-y);
    }
    nextP=vec4(p,lift);nextV=vec4(v,salt.x);
   }`
 })
 const pass=new T.Mesh(new T.PlaneGeometry(2,2),kernel),camera=new T.Camera()
 pass.frustumCulled=false
 const grains=new T.InstancedBufferGeometry()
 const shape=new T.CylinderGeometry(.52,.96,2,4,1,false,.18)
 grains.setIndex(shape.index)
 grains.setAttribute('position',shape.attributes.position)
 grains.setAttribute('normal',shape.attributes.normal)
 grains.instanceCount=size*size
 const display=new T.ShaderMaterial({
  uniforms:u,vertexShader:`
   uniform sampler2D pos,vel;
   uniform vec3 origin;
   varying vec3 tint;
   void main(){
    ivec2 id=ivec2(gl_InstanceID%256,gl_InstanceID/256);
    vec4 p=texelFetch(pos,id,0),v=texelFetch(vel,id,0);
    float t=v.w*63.,up=smoothstep(.0,.045,p.w);
    vec3 axis=normalize(mix(vec3(cos(t),.07,sin(t)),vec3(.31*cos(t),1.,.31*sin(t))+smoothstep(.18,.55,p.w)*vec3(cos(5.*t+p.w),-.7,sin(13.*t)),up));
    vec3 u=normalize(cross(axis,vec3(.0,.0,1.))),w=cross(u,axis);
    mat3 basis=mat3(u,axis,w);
    vec3 n=normalize(basis*(normal*vec3(1.,.31,1.25)));
    float spec=pow(max(0.,dot(n,normalize(normalize(cameraPosition-p.xyz)+normalize(vec3(1.,.48,-.45))))),10.);
    tint=(.022+pow(v.w,3.)*.24+spec*.53)*vec3(.93,.94,1.)*(.42+up*.66);
    vec2 d=abs(p.xz-origin.xz);
    float fade=1.-smoothstep(.42,1.,length(d/vec2(5.)));
    vec3 scale=vec3(.0031,.011,.0021)*(1.+v.w*.51)*fade*smoothstep(.15,.56,length(cameraPosition-p.xyz));
    gl_Position=projectionMatrix*viewMatrix*vec4(p.xyz+basis*(scale*position),1.);
   }`,fragmentShader:`varying vec3 tint;void main(){
    gl_FragColor=vec4(tint,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
 })
 const cloud=new T.Mesh(grains,display);cloud.frustumCulled=false;scene.add(cloud)
 let index=0
 return (dt,vehicle,charge,on,fresh,wave,pulse)=>{
  u.pulse.value=pulse
  u.wave.value=wave
  vehicle.updateMatrixWorld()
  shoes.forEach((shoe,i)=>{
   const c=u.face.value[i],prev=u.lastFace.value[i]
   prev.copy(c);c.set(0,-.39,0).applyMatrix4(shoe.matrixWorld)
   if(fresh)prev.copy(c)
   u.rotation.value[i].setFromMatrix4(shoe.matrixWorld)
  })
  u.origin.value.copy(vehicle.position)
  u.power.value=on?(1+charge*.35)**2:0
  u.dt.value=dt;u.fresh.value=fresh
  ;[u.pos.value,u.vel.value]=targets[index].textures
  index=1-index
  renderer.setRenderTarget(targets[index]);renderer.render(pass,camera);renderer.setRenderTarget(null)
  ;[u.pos.value,u.vel.value]=targets[index].textures
 }
}
