import {Bed,Crawler} from './dynamics.js'
import {separator} from './transfer.js'
import {basin,elevation} from './basin.js'
import {orbit} from './camera.js'
import * as T from 'three'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {createVehicle} from './vehicle.js'
import {wake} from './wake.js'
import {sky} from './sky.js'
const {max,min}=Math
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
scene.fog=new T.FogExp2(0x453e48,.0016)
const bed=new Bed(elevation),state=new Crawler(bed)
const terrain=basin(scene,bed,state)
const updateTransfer=separator(scene,terrain.map)
const camera=orbit(renderer.domElement,cam,(x,s)=>bed.height(x,-s))
const updateWake=wake(scene,renderer,vehicle.userData.shoes,terrain.map)
const keys=new Set()
let fresh=true,accumulator=0
function reset(){
 state.reset();fresh=true;camera.reset();accumulator=0
}
window.addEventListener('keydown',e=>{
 if(e.code==='Space'||e.code.startsWith('Arrow'))e.preventDefault()
 if(e.repeat)return
 if(e.code==='KeyR')reset()
 if(e.code==='KeyV')camera.above()
 if(e.code==='KeyF')camera.inspect()
 if(e.code==='KeyC')camera.reset()
 if(e.code==='KeyM')state.power=!state.power
 if(e.code==='KeyT')state.active=!state.active
 if(e.code==='KeyH')$('hud').hidden=!$('hud').hidden
 keys.add(e.code)
})
window.addEventListener('keyup',e=>keys.delete(e.code))
window.addEventListener('blur',()=>keys.clear())
const pressed=(a,b)=>Number(keys.has(a)||keys.has(b))
let prev=performance.now()
function animate(now){
 const elapsed=max(0,min(.12,(now-prev)*.001));prev=now
 accumulator+=elapsed
 const forward=pressed('KeyW','ArrowUp')-pressed('KeyS','ArrowDown')
 const steer=pressed('KeyD','ArrowRight')-pressed('KeyA','ArrowLeft')
 let dt=0
 while(accumulator>=1/120){
  state.tick(forward,steer,keys.has('Space'))
  dt+=1/120;accumulator-=1/120
 }
 const {x,y,z,pitch,yaw,roll,power,active,brake}=state
 vehicle.position.set(x,y,z)
 vehicle.rotation.set(pitch,-yaw,roll,'YXZ')
 vehicle.userData.update(state)
 vehicle.updateMatrixWorld()
 terrain.update()
 updateTransfer(state,dt,fresh)
 updateWake?.(dt,vehicle,state.charge,power,fresh,state.transfer,state.burst)
 fresh=false
 camera.update(vehicle.position,Math.hypot(state.vx,state.vz),vehicle.userData.shoes[3],yaw,state.transfer)
 dome.position.copy(cam.position)
 sun.target.position.set(x,y,z)
 sun.position.set(x+59,y+24,z-27)
 $('mag').textContent=power?(brake?'CLAMP '+Math.round(100*state.charge)+'%':'GRIP ON'):(brake?'BRAKE':'FREE SLIP')
 $('transfer').textContent=active?'Stop transfer':'Start transfer'
 $('phase').textContent=active?'TRANSFER':state.transfer>.02?'RELEASING':'STANDBY'
 $('meter').style.transform='scaleX('+Math.min(1,brake?state.charge:state.grip||0)+')'
 $('note').hidden=!!updateWake
 renderer.render(scene,cam)
}
renderer.setAnimationLoop(animate)
