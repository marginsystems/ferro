import * as T from 'three'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {createVehicle} from './vehicle.js'
import {wake} from './wake.js'
import {sky} from './sky.js'
const {sin,cos,PI,abs,max,min}=Math
const $=id=>document.getElementById(id)
const renderer=new T.WebGLRenderer({antialias:true})
renderer.toneMapping=T.ACESFilmicToneMapping
renderer.shadowMap.enabled=true
renderer.shadowMap.type=T.PCFShadowMap
document.body.append(renderer.domElement)
const scene=new T.Scene(),cam=new T.PerspectiveCamera(56,1,.1,2200),dome=sky()
function resize(){
 renderer.setPixelRatio(devicePixelRatio);renderer.setSize(innerWidth,innerHeight)
 cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix()
}
onresize=resize;resize()
const room=new RoomEnvironment(),prefilter=new T.PMREMGenerator(renderer)
scene.environment=prefilter.fromScene(room).texture
scene.environmentIntensity=.24;room.dispose();prefilter.dispose()
const sun=new T.DirectionalLight(0xffdbaf,4.5)
Object.assign(sun.shadow.camera,{left:-34,right:34,top:34,bottom:-34,near:.5,far:170})
sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.023;sun.shadow.bias=-.0002;sun.castShadow=true
const vehicle=createVehicle()
scene.add(dome,sun,sun.target,new T.HemisphereLight(0xc0d3ff,0x716451,.46),vehicle)
scene.fog=new T.FogExp2(0x231f21,.0018)
let seed=12345
const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
const center=s=>15*sin(s*.013)-7*sin(s*.023)
const floor=(x,s)=>.83*sin(s*.035)+1.3*cos(s*.019)+.2*sin(.19*x+.07*s)
function elevation(x,s){
 const a=max(0,abs(x-center(s))-8)
 return floor(x,s)+min(1,a*.04)*(.16*sin(x*.52+s*.23)+min(44,a*.14)*(1+.46*cos(x*.15+s*.047)+.27*sin(x*.4-s*.09)+.17*sin(x*.6+s*.42)))
}
const sand=new T.PlaneGeometry(720,2250,360,1125).rotateX(-PI/2).translate(0,0,-1025)
const p=sand.attributes.position
for(let i=0;i<p.count;i++)p.setY(i,elevation(p.getX(i),-p.getZ(i)))
sand.computeVertexNormals()
const grit=new T.MeshStandardMaterial({color:0x565359,roughness:.76,metalness:.53,flatShading:true})
grit.onBeforeCompile=shader=>{
 shader.vertexShader='varying vec3 point;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n point=position;')
 shader.fragmentShader='varying vec3 point;\nfloat grain(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}\n'+shader.fragmentShader.replace('#include <color_fragment>',`
 float v=grain(floor(point.xz*22.));
 float f=1.-smoothstep(8.,58.,length(vViewPosition));
 diffuseColor.rgb*=.7+.55*grain(floor(point.xz*2.))+(v-.5)*f;
 `).replace('#include <opaque_fragment>',`outgoingLight+=f*pow(v,85.)*vec3(1.7,1.3,1.);\n#include <opaque_fragment>`)
}
const ground=new T.Mesh(sand,grit);ground.receiveShadow=true;scene.add(ground)
const updateWake=wake(scene)
const dummy=new T.Object3D()
const blocks=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({metalness:.35,roughness:.58}),15000)
blocks.count=0;blocks.receiveShadow=blocks.castShadow=true;scene.add(blocks)
const paint=0xe4d5bf,orange=0xff5914,iron=0x474347
function box(x,y,s,w,h,l,color,rot=0,yaw=0,pitch=0){
 dummy.position.set(x,y,-s);dummy.rotation.set(pitch,yaw,rot);dummy.scale.set(w,h,l);dummy.updateMatrix()
 blocks.setMatrixAt(blocks.count,dummy.matrix);blocks.setColorAt(blocks.count++,new T.Color(color))
}
for(let s=-50;s<1850;s+=3){
 const x=center(s),yaw=Math.atan((center(s-1)-center(s+1))*.5)
 for(let d of [-1,1]){
 const a=x+d*5.8
 box(a,floor(a,s)+.04,s,.31,.07,3.4,s%30===10?orange:paint,0,yaw,(floor(a,s+1)-floor(a,s-1))/2)
 }
 if(s%15===10)box(x,floor(x,s)+.075,s,.16,.02,2,orange,0,yaw)
}
const gates=Array.from({length:8},(_,i)=>90+200*i)
for(const s of gates){
 for(let d of [-1,1]){
 const x=center(s)+d*8,y=floor(x,s)
 box(x,y+3,s,1.3,10,1.6,iron,-d*.1)
 box(x-d*.18,y+4.8,s,1.5,5,1.74,orange,-d*.1)
 for(let h=0;h<4;h++)box(x+d*.37,y+h*.5,s,2,.28,2,paint)
 box(x-d*.32,y+7.5,s,1.6,.48,1.83,paint,-d*.1)
 }
}
for(const s of [220,840,1630]){
 const x=center(s),y=floor(x,s)+53
 for(const d of [-1,1])for(let i=0;i<65;i++){
 const a=-1.43+i*.038
 const xx=x+d*66*cos(a),yy=y+66*sin(a)
 box(xx,yy,s,9,2.64,32,iron,a*d)
 box(xx,yy,s-17,8,2.44,2,i%19<4?orange:paint,a*d)
 box(xx-d*6*cos(a),yy-6*sin(a),s,3,1.2,40,iron,a*d)
 box(xx,yy,s-18,3,.22,1,0x867765,a*d)
 }
}
const rocks=new T.InstancedMesh(new T.DodecahedronGeometry(1),new T.MeshStandardMaterial({flatShading:true,color:0x534d49}),12000)
for(let i=0;i<rocks.count;i++){
 const s=rand()*1950-40,x=center(s)+(rand()>.5?1:-1)*(27+rand()**2*310)
 const r=.05+rand()**5*abs(x-center(s))*.14
 dummy.position.set(x,elevation(x,s),-s);dummy.scale.set(r,r*(.5+rand()),r*1.3);dummy.rotation.set(rand(),rand(),rand());dummy.updateMatrix()
 rocks.setMatrixAt(i,dummy.matrix)
}
rocks.castShadow=rocks.receiveShadow=true;scene.add(rocks)
// Ballistic transfer curtains. Launch sites lie outside the central driving channel.
const spray=new T.BufferGeometry(),seeds=[]
for(let i=0;i<95000;i++)seeds.push(rand(),rand(),rand())
spray.setAttribute('position',new T.Float32BufferAttribute(seeds,3))
const clock={value:0}
const arcs=new T.Points(spray,new T.ShaderMaterial({
 uniforms:{clock},transparent:true,depthWrite:false,
 vertexShader:`uniform float clock; varying float glow;
 void main(){
 float t=fract(position.x+clock*.048);
 float side=position.y<.5?-1.:1.;
 float s=140.+floor(fract(position.y*2.)*10.)*13.+(position.z-.5)*2.+t*72.;
 float x=side*(50.-t*28.+5.*position.z);
 float y=4.*t*(1.-t)*(36.+position.z*19.+sin(position.y*3400.));
 glow=fract(position.x*3492.);
 gl_Position=projectionMatrix*modelViewMatrix*vec4(x,y,-s,1.);
 gl_PointSize=clamp(90./gl_Position.w,.9,4.);
 }`,
 fragmentShader:`varying float glow;void main(){gl_FragColor=vec4(vec3(1.,.85,.63)*(.22+glow),.7);}`
}))
arcs.frustumCulled=false;scene.add(arcs)
const keys=new Set()
let s,x,speed,lateral,h,vy,charge,bank,time,score,index,message,expiry,finished
function reset(){
 s=x=lateral=h=vy=charge=bank=time=score=index=0
 speed=0;finished=false;message='THREAD THE ORANGE GATES';expiry=4
}
reset()
function launch(){
 if(!finished&&charge>0&&h<=0){vy=.95+charge*2.05;speed+=charge*8}
 charge=0
}
window.addEventListener('keydown',e=>{
 if(e.repeat)return
 if(e.code.startsWith("Arrow"))e.preventDefault()
 if(e.code==='KeyR')reset()
 if(e.code==='KeyH')$('hud').hidden=!$('hud').hidden
 if(e.code==='Space')e.preventDefault()
 keys.add(e.code)
})
window.addEventListener('keyup',e=>{keys.delete(e.code);if(e.code==='Space')launch()})
window.addEventListener('blur',()=>{keys.clear();charge=0})
const pressed=(a,b)=>Number(keys.has(a)||keys.has(b))
function step(dt){
 if(finished)return
 if(speed>0||keys.has("KeyW")||keys.has("ArrowUp")||keys.has("Space"))time+=dt
 const steer=pressed('KeyD','ArrowRight')-pressed('KeyA','ArrowLeft')
 const accel=pressed('KeyW','ArrowUp'),brake=pressed('KeyS','ArrowDown')
 speed+=dt*(accel*18-brake*28-.008*speed*speed)
 speed=max(0,min(56,speed))
 if(h<=0&&keys.has('Space'))charge=min(1,charge+dt*.8)
 bank+=(steer-bank)*(1-Math.exp(-dt*7))
 lateral+=(steer*min(19,speed*.46+1.5)-lateral)*(1-Math.exp(-dt*(h>0?.52:6)))
 const oldGround=elevation(x,s)
 x+=lateral*dt;s+=speed*dt
 const dx=x-center(s)
 if(abs(dx)>21){
 x=center(s)+Math.sign(dx)*21
 lateral=-Math.sign(dx)*Math.max(3,speed*.32)
 }
 if(h>0||vy>0){
 vy-=.8*dt;h+=vy*dt+oldGround-elevation(x,s)
 if(h<0){h=0;vy=0}
 }
 if(index<gates.length&&s>=gates[index]-3&&h<8&&abs(abs(dx)-8)<2.25){
 const edge=abs(dx)<8?5.75:10.25
 x=center(s)+Math.sign(dx)*edge
 lateral*=.3
 speed*=Math.exp(-1.8*dt)
 }
 if(index<gates.length&&s>=gates[index]){
 index++;const ok=abs(x-center(s))<7
 if(ok)score++
 message=ok?'GATE '+index+'  /  CLEAR':'GATE '+index+'  /  MISSED';expiry=time+1.5
 }
 if(s>=1660){
 finished=true;speed=0;message='RUN COMPLETE  ·  '+score+'/8  ·  '+time.toFixed(1)+' S  ·  R TO RESTART';expiry=Infinity
 }
}
let prev=performance.now()
function animate(now){
 const dt=max(0,min(.12,(now-prev)*.001));prev=now
 for(let i=0;i<8;i++)step(dt/8)
 clock.value=now*.001
 arcs.position.z=s<450?0:s<1100?-620:-1330
 const y=elevation(x,s)+h+.38-charge*.19
 vehicle.position.set(x,y,-s)
 updateWake(clock.value,vehicle.position,speed,lateral,charge,h)
 vehicle.rotation.set(h>0?vy*.044:(floor(x,s+1)-floor(x,s-1))*.5,-Math.atan2(lateral,speed+10),-bank*.21)
 vehicle.userData.update?.(dt,bank,charge,clock.value)
 cam.position.set(x-lateral*.065,y+1.91+speed*.009,7.15-s)
 cam.lookAt(x+lateral*.05,y+.92-1.7*min(1,h/6),-s-11)
 cam.fov=54+speed*.13;cam.updateProjectionMatrix()
 dome.position.copy(cam.position)
 sun.target.position.set(x,y,-s-10)
 sun.position.set(x+59,y+28,-s-37)
 $('gates').textContent=String(score).padStart(2,'0')+' / 08'
 $('signal').textContent=time<expiry?message:''
 $('velocity').textContent=Math.round(speed*3.6)
 $('height').textContent=h>0?h.toFixed(1)+' M ALT':'LAUNCH'
 $('energy').style.transform='scaleX('+charge+')'
 renderer.render(scene,cam)
}
renderer.setAnimationLoop(animate)
