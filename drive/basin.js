import * as T from 'three'
import raw from '../physics/lunar.bin'
const dem=new Uint16Array(raw.buffer,raw.byteOffset,512*512)
const {sin,cos,abs,min,max}=Math
const mix=(a,b,f)=>a+(b-a)*f
function lunar(u,v){
 u=min(510,max(0,u));v=min(510,max(0,v))
 const i=Math.floor(u),j=Math.floor(v),k=i+j*512
 return mix(mix(dem[k],dem[k+1],u-i),mix(dem[k+512],dem[k+513],u-i),v-j)*.1
}
export function elevation(x,s){
 const d=Math.hypot(x,s)
 const a=max(0,d-45)
 const base=.54*sin(s*.145)+.38*cos(x*.18+s*.081)+.09*sin(.48*x+.13*s)*cos(s*.4)
 const roll=lunar(255+x*.21,327-s*.14)-lunar(255,327)
 const fold=abs(lunar(173+x*.48,355-s*.17)-lunar(173,355))
 const rib=sin(x*.21+s*.036+2*sin(s*.06))+.45*sin(x*.57+s*.21)+.22*cos(x*.93-s*.42)
 return base+min(1,a*.046)*(.128*roll+.105*fold+min(115,a*.22)+min(5,a*.09)*rib)+min(8,a*a*.08)
}
export function basin(scene,bed,state){
 const map=new T.DataTexture(bed.data,513,513,T.RGBAFormat,T.FloatType)
 map.needsUpdate=true
 const wave={value:0},pose={value:new T.Vector4()}
 let seed=71277
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 // Tileable mineral breakup, with the same frequency on outcrops and scree.
 const N=512,texels=new Uint8Array(N*N)
 for(let n=4;n<=512;n*=2){
  const noise=Float32Array.from({length:n*n},rand)
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){
   const u=i*n/N,v=j*n/N,x=u|0,y=v|0,a=(x+1)%n,b=(y+1)%n
   const f=mix(mix(noise[y*n+x],noise[y*n+a],u-x),mix(noise[b*n+x],noise[b*n+a],u-x),v-y)
   texels[j*N+i]+=Math.floor(31*f)
  }
 }
 const stone=new T.DataTexture(texels,N,N,T.RedFormat)
 stone.wrapS=stone.wrapT=T.RepeatWrapping;stone.magFilter=T.LinearFilter
 stone.generateMipmaps=true;stone.minFilter=T.LinearMipmapLinearFilter;stone.needsUpdate=true
 // Horizon pass at half-metre spacing. Trace uphill towards the fixed sun.
 const reliefMap=new Float32Array(1024*4096)
 for(let j=0;j<4096;j+=4)for(let i=0;i<1024;i+=4){
  const y=elevation(i*.5-256,1800-j*.5)
  for(let b=0;b<4;b++)reliefMap.fill(y,(j+b)*1024+i,(j+b)*1024+i+4)
 }
 const shade=new Uint8Array(1024*4096).fill(255)
 const ao=new T.DataTexture(shade,1024,4096,T.RedFormat)
 ao.magFilter=ao.minFilter=T.LinearFilter
 function surface(rock,inside=false){
  const mat=new T.MeshStandardMaterial({color:0x91857d,roughness:.84,metalness:.18,flatShading:rock})
  mat.onBeforeCompile=q=>{
   q.uniforms.bedMap={value:map};q.uniforms.wave=wave;q.uniforms.pose=pose
   q.uniforms.strata={value:stone};q.uniforms.baked={value:ao}
   if(inside)q.vertexShader='uniform sampler2D bedMap;uniform float wave;varying vec3 sediment;\n'+q.vertexShader.replace('#include <begin_vertex>',`
     vec4 cell=texture2D(bedMap,(position.xz*4.+256.5)/513.);
     vec3 transformed=vec3(position.x,cell.x,position.z);
     sediment=cell.yzw;
   `)
   q.vertexShader='varying vec3 wp;\n'+q.vertexShader.replace('#include <project_vertex>',`
    vec4 w=vec4(transformed,1.);
    #ifdef USE_INSTANCING
      w=instanceMatrix*w;
    #endif
    wp=w.xyz;
    #include <project_vertex>`)
   q.fragmentShader='varying vec3 wp; uniform sampler2D strata,baked;\n'+q.fragmentShader
    .replace('#include <color_fragment>',`
     vec2 uvRock=wp.xz+wp.y*vec2(.58,-.78);
     float n=texture2D(strata,uvRock*.059).r;
     float dust=texture2D(strata,uvRock*.45).r;
     float fine=texture2D(strata,uvRock*2.4).r;
     float bed=texture2D(strata,vec2(wp.x*.012+wp.z*.008,wp.y*.22+n*.18)).r;
     float contact=texture2D(baked,(wp.xz+vec2(256.,1800.))/vec2(512.,2048.)).r;
     float tint=smoothstep(.37,.62,n+.4*(bed-.5));
     diffuseColor.rgb*=mix(vec3(.32,.38,.48),vec3(1.12,.91,.72),tint);
     diffuseColor.rgb*=clamp(.9+2.6*(dust-.5)+2.*(fine-.5)+1.6*(bed-.5),.22,1.8)*${rock?'(.64+.36*contact)':'contact'};
    `).replace('#include <normal_fragment_maps>',`
     vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
     vec3 tx=cross(dy,normal),ty=cross(normal,dx);
     float det=dot(dx,tx);
     float relief=.023*dust+.005*fine+.057*n+.026*bed;
     normal=normalize(max(abs(det),1.e-10)*normal-sign(det)*(dFdx(relief)*tx+dFdy(relief)*ty));
    `)
   if(inside)q.fragmentShader='uniform vec4 pose;uniform float wave;varying vec3 sediment;\n'+q.fragmentShader.replace('#include <roughnessmap_fragment>',`
    float ore=clamp(sediment.x*(1.-.94*wave*sediment.z),0.,1.);
    diffuseColor.rgb*=mix(vec3(1.24,.98,.82),vec3(.21,.25,.34),ore);
    diffuseColor.rgb*=1.-.85*sediment.y;
    diffuseColor.rgb+=vec3(.25,.22,.21)*smoothstep(1.,2.,sediment.x);
    #include <roughnessmap_fragment>
    roughnessFactor=mix(.86,.36,ore);
   `).replace('#include <opaque_fragment>',`
     vec2 rel=wp.xz-pose.xy;
     vec2 local=abs(vec2(dot(rel,pose.zw),dot(rel,vec2(-pose.w,pose.z))));
     float trackAO=1.-smoothstep(.13,.42,length(max(abs(local-vec2(1.089,1.04))-vec2(.04,.47),0.)));
     float chassisAO=1.-smoothstep(.55,1.56,length(local*vec2(1.,.61)));
     outgoingLight+=vec3(.81,.88,1.)*ore*smoothstep(.652,.743,fine)*1.6;
     outgoingLight*=1.-max(.93*trackAO,.58*chassisAO);
     #include <opaque_fragment>
   `)
  }
  mat.customProgramCacheKey=()=>String(rock)+String(inside)
  return mat
 }
 const sand=surface(false),basalt=surface(true)
 function patch(x,z,w,h,n,m,inside=false){
  const g=new T.PlaneGeometry(w,h,n,m).rotateX(-Math.PI/2).translate(x,0,z)
  const p=g.attributes.position
  for(let i=0;i<p.count;i++)p.setY(i,elevation(p.getX(i),-p.getZ(i)))
  g.computeVertexNormals()
  const mesh=new T.Mesh(g,inside?surface(false,true):sand)
  mesh.receiveShadow=true;scene.add(mesh)
 }
 patch(0,0,128,128,512,512,true)
 for(const side of [-1,1]){
  patch(side*160,0,192,128,128,512)
  patch(0,side*160,512,192,512,160)
  patch(0,side*540,1640,568,360,120)
  patch(side*538,0,564,512,120,160)
 }
 const types=[],dummy=new T.Object3D()
 for(let k=0;k<12;k++){
  const g=new T.IcosahedronGeometry(1,k<6?4:1),p=g.attributes.position
  const cut=.45+rand()*.37
  for(let i=0;i<p.count;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
   const scale=1+.13*sin(x*5+y*3+k)*cos(4*z-k)+.062*sin(z*13+x*8+k)+.042*cos(y*24-x*13)
   const h=min(y*scale,cut+x*.17-z*.14,1.1-x*.75)
   p.setXYZ(i,x*scale+.24*h,h+.034*sin(x*17+z*4),z*scale+.18*x)
  }
  g.computeVertexNormals()
  const m=new T.InstancedMesh(g,basalt,5600);m.count=0;m.receiveShadow=m.castShadow=true
  types.push(m)
 }
 function embed(x,s,r){
  if(Math.hypot(x,s)<52+r*1.7)return
  const m=types[(r>2?0:6)+Math.floor(rand()*6)]
  if(m.count>=m.instanceMatrix.count)return
  const h=r*(.55+rand()*.85)
  dummy.position.set(x,elevation(x,s)-.17*h,-s)
  dummy.scale.set(r,h,r*(.61+rand()*.59));dummy.rotation.set(rand()*.44,rand()*6.28,rand()*.37)
  dummy.updateMatrix();m.setMatrixAt(m.count,dummy.matrix)
  const value=.49+.58*rand()
  m.setColorAt(m.count++,new T.Color(value,value,value*1.04))
  const u=512+2*x,v=3600-2*s,R=3.6*r+.35
  for(let j=max(1,Math.floor(v-R));j<min(4095,v+R);j++)
   for(let i=max(1,Math.floor(u-R));i<min(1023,u+R);i++){
    const f=max(0,1-((i-u)**2+(j-v)**2)/(R*R))
    if(r>1)reliefMap[j*1024+i]=max(reliefMap[j*1024+i],dummy.position.y+h*(1.55*f-.98))
    shade[j*1024+i]=min(shade[j*1024+i],255-212*f*f)
   }
 }
 for(let i=0;i<1950;i++){
  const d=52+rand()**2*320,a=rand()*6.283,s=sin(a)*d,x=cos(a)*d
  const r=.42+rand()**2*min(32,(d-22)*.32)
  embed(x,s,r)
  for(let j=0;j<12;j++)embed(x+(rand()-.5)*r*5,s+(rand()-.5)*r*5,r*(.018+.52*rand()**4))
 }
 for(let j=4094;j>=1;j--)for(let i=1022;i>=1;i--){
  const a=j*1024+i
  const horizon=.373*reliefMap[a+1]+.627*reliefMap[a+1025]-.203
  const shadow=Math.min(1,Math.max(0,horizon-reliefMap[a]-.25))
  shade[a]*=1-.68*shadow
  reliefMap[a]=Math.max(horizon,reliefMap[a])
 }
 // Group by district so the camera and shadow pass can cull distant batches.
 for(const source of types){
  const groups=new Map(),colour=new T.Color()
  for(let i=0;i<source.count;i++){
   source.getMatrixAt(i,dummy.matrix)
   const e=dummy.matrix.elements,key=Math.floor(e[12]/240)+32*Math.floor(e[14]/360)
   if(!groups.has(key))groups.set(key,[])
   groups.get(key).push(i)
  }
  for(const ids of groups.values()){
   const m=new T.InstancedMesh(source.geometry,basalt,ids.length)
   ids.forEach((i,j)=>{
    source.getMatrixAt(i,dummy.matrix);source.getColorAt(i,colour)
    m.setMatrixAt(j,dummy.matrix);m.setColorAt(j,colour)
   })
   m.computeBoundingSphere()
   m.castShadow=m.receiveShadow=true;scene.add(m)
  }
 }
 ao.needsUpdate=true
 return {map,update(){pose.value.set(state.x,state.z,cos(state.yaw),sin(state.yaw));wave.value=state.transfer;map.needsUpdate=true}}
}
