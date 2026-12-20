import * as T from 'three'
import {collectorZ} from './dynamics.js'

// A suspended magnetic separator. Four lattice booms carry the torus from
// foundations on the rim so the entire basin underneath stays traversable.
export function separator(scene,terrain){
 const part=new T.Object3D(),v=new T.Vector3(),up=new T.Vector3(0,1,0)
 const frame=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:.52,metalness:.59}),4800)
 frame.count=0;frame.receiveShadow=true;scene.add(frame)
 const dark=0x3c3940,steel=0x888281,shell=0xe3d6bb,hot=0xe35c25
 function emit(color){
  part.updateMatrix()
  frame.setMatrixAt(frame.count,part.matrix)
  frame.setColorAt(frame.count++,new T.Color(color))
 }
 function beam(a,b,w,color){
  v.subVectors(b,a)
  part.position.lerpVectors(a,b,.5);part.scale.set(w,v.length(),w)
  part.quaternion.setFromUnitVectors(up,v.normalize());emit(color)
 }
 const ring=(a,r,y)=>new T.Vector3(Math.sin(a)*r,y,collectorZ+Math.cos(a)*r)
 for(let i=0;i<144;i++){
  const a=i*Math.PI/72
  function plate(r,y,w,h,l,col){
   part.position.copy(ring(a,r,y));part.rotation.set(0,a,0);part.scale.set(w,h,l);emit(col)
  }
  plate(16,15,.73,2.5,3.6,dark)
  plate(17.8,15,.7,1.86,.37,i%18<4?hot:shell)
  plate(14.2,15,.61,1.7,.24,steel)
  plate(16,13.69,.62,.21,3.3,i%6?steel:hot)
  for(const r of [14.6,17.4]){
   plate(r,13.38,.47,.5,.61,dark)
   plate(r,13.12,.43,.06,.57,steel)
  }
  if(i%3===0)plate(16,16.38,.25,.34,4.2,shell)
 }
 for(const a of [.98,-.98,2.25,-2.25]){
  const left=ring(a-.085,17,16),right=ring(a+.085,17,16)
  const end=ring(a,66,-4)
  const top=ring(a,55,22)
  for(const anchor of [left,right]){
   beam(anchor,top,.86,steel);beam(anchor,end,.62,dark)
   for(let j=1;j<=14;j++){
    const p=anchor.clone().lerp(top,j/14)
    const q=anchor.clone().lerp(end,j/14)
    beam(p,q,.24,dark)
    beam(q,anchor.clone().lerp(top,(j-1)/14),.29,j%5?steel:hot)
   }
  }
  beam(top,end,2.3,shell)
 }
 const copper=new T.MeshStandardMaterial({color:0xbd652e,metalness:.84,roughness:.41,emissive:0xff5b18})
 for(const r of [14,15,16,17,18]){
  const coil=new T.Mesh(new T.TorusGeometry(r,.095,8,192),copper)
  coil.position.set(0,13.58,collectorZ);coil.rotation.x=Math.PI/2;scene.add(coil)
 }
 // Each band has a finite acceleration and a different response delay.
 // Removing excitation lets gravity reverse its motion from its current speed.
 const bands=96,states=new Float32Array(bands*4)
 const motion=new T.DataTexture(states,bands,1,T.RGBAFormat,T.FloatType)
 const points=new T.BufferGeometry()
 let seed=42
 points.setAttribute('position',new T.Float32BufferAttribute(Float32Array.from({length:260000*3},()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)),3))
 const mat=new T.ShaderMaterial({
  uniforms:{terrain:{value:terrain},motion:{value:motion},clock:{value:0}},
  vertexShader:`
   uniform sampler2D terrain,motion;
   uniform float clock;
   varying vec3 ore;
   void main(){
    float id=floor(position.x*96.);
    vec2 band=texelFetch(motion,ivec2(int(id),0),0).xy;
    float j=fract(position.x*96.);
    float side=id<48.?-1.:1.;
    float group=floor(mod(id,48.)/4.);
    float family=mod(id,4.);
    float fringe=fract(position.y*734.42);
    float depth=group*2.75-15.1;
    float width=(j-.5)*(.22+1.6*pow(fringe,5.));
    vec2 origin=vec2(side*(15.+family*3.8+position.z*3.),-15.+depth+width);
    vec4 cell=texelFetch(terrain,ivec2(round(origin*4.+256.)),0);
    float t=band.x*position.y;
    float spread=sin(3.14159*t);
    vec2 end=vec2(side*sqrt(256.-depth*depth),depth-15.);
    vec2 path=mix(origin,end,t)+vec2(side*(1.5+family*.44)*spread,spread*(.54*sin(5.*t+group)+.12*sin(t*17.+clock)));
    path.x+=width*.52;
    path.y+=width*.47;
    vec3 p=vec3(path.x,mix(cell.x,13.35,sin(t*1.57)),path.y);
    float shine=pow(fract(position.z*937.+floor(position.x*12000.)*.07+clock*.16),17.);
    float edge=smoothstep(.26,.5,abs(j-.5));
    ore=vec3(.018,.022,.028)+vec3(1.,.85,.62)*(shine*2.4+edge*.26+.07*position.z);
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    gl_PointSize=clamp((35.+shine*44.)/max(.1,gl_Position.w),1.,5.)*smoothstep(.15,1.7,distance(p,cameraPosition));
    if(t<.001||fract(j*394.)>.3+cell.y)gl_Position=vec4(2.,2.,2.,1.);
   }`,
  fragmentShader:`varying vec3 ore;void main(){
    if(length(gl_PointCoord-.5)>.5)discard;
    gl_FragColor=vec4(ore,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`
 })
 const columns=new T.Points(points,mat)
 columns.frustumCulled=false;scene.add(columns)
 return (state,dt,fresh)=>{
  if(fresh)states.fill(0)
  let high=0
  for(let i=0;i<bands;i++){
   const k=i*4
   const drive=state.transfer*(.46+.19*Math.sin(i*71.3)+.07*Math.cos(state.clock*3+i))
   states[k+1]+=dt*(drive-.8/13.5)
   states[k]+=dt*states[k+1]
   if(states[k]>=1){states[k]=1;states[k+1]=0}
   if(states[k]<=0){states[k]=0;states[k+1]=0}
   high=Math.max(high,states[k])
  }
  columns.visible=high>0;motion.needsUpdate=true
  mat.uniforms.clock.value=state.clock
  copper.emissiveIntensity=state.transfer*2.9
 }
}
