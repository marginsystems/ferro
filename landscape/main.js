import * as T from 'three/webgpu'
import {dof} from 'three/addons/tsl/display/DepthOfFieldNode.js'
import {pass,uniform} from 'three/tsl'
import {bloom} from 'three/addons/tsl/display/BloomNode.js'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {simulation,step,radius} from './physics.js'
import {makeWorld,grains} from './world.js'
const $=id=>document.getElementById(id)
async function start(){
 if(!navigator.gpu)throw Error('Enable WebGPU and hardware acceleration in desktop Chrome.')
 const renderer=new T.WebGPURenderer({antialias:false})
 await renderer.init()
 if(!renderer.backend.isWebGPUBackend)throw Error('This experiment needs a WebGPU adapter.')
 renderer.toneMapping=T.ACESFilmicToneMapping
 renderer.toneMappingExposure=.86
 const el=renderer.domElement
 document.body.prepend(el)
 const fieldEl=$('field'),modeEl=$('mode'),readoutEl=$('readout'),loadingEl=$('loading')
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(53,1,.032,600)
 const controls=new OrbitControls(cam,el)
 controls.enablePan=false;controls.enableDamping=true;controls.dampingFactor=.11
 controls.minDistance=1;controls.maxDistance=32;controls.maxPolarAngle=1.57
 controls.mouseButtons={LEFT:T.MOUSE.ROTATE,MIDDLE:T.MOUSE.DOLLY,RIGHT:T.MOUSE.ROTATE}
 function frame(close=false){
  controls.target.set(0,.27,0)
  cam.position.set(...(close?[.22,.27,1.18]:[.39,.285,1.96]))
  controls.update()
 }
 frame()
 function resize(){
  renderer.setPixelRatio(devicePixelRatio);renderer.setSize(innerWidth,innerHeight)
  cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix()
 }
 window.addEventListener('resize',resize);resize()
 const sim=simulation()
 makeWorld(scene,sim)
 const sphere=grains(scene,sim)
 const pipeline=new T.RenderPipeline(renderer)
 const scenePass=pass(scene,cam,{samples:4})
 const focal=uniform(2.5)
 const beauty=dof(scenePass.getTextureNode('output'),scenePass.getViewZNode(),focal,1.05,3.3)
 pipeline.outputNode=beauty.add(bloom(beauty,.075,.4,1.3))
 let mutual=true,time=0,on=true,paused=false,close=false,gap=.5,lastReadout='',loaded=false
 const focus=new T.Vector2()
 const followScratch=new T.Vector3(),offsetScratch=new T.Vector3()
 function move(e){
  // Map the viewport to the basin even when the horizon fills the frame.
  const a=controls.getAzimuthalAngle(),x=(e.clientX/innerWidth-.5)*5,z=(e.clientY/innerHeight-.5)*4
  focus.set(x*Math.cos(a)+z*Math.sin(a),-x*Math.sin(a)+z*Math.cos(a)).clampScalar(-11,11)
 }
 el.addEventListener('pointermove',e=>{if(!e.buttons)move(e)})
 el.addEventListener("pointerdown",e=>{if(e.pointerType==="touch")move(e)})
 function toggle(){on=!on;fieldEl.textContent=on?'Field on':'Field off'}
 fieldEl.onclick=toggle
 function reset(){frame();on=true;paused=false;close=false;focus.set(0,0);time=0;gap=.5;sim.drive.value.set(0,2,0,.004);renderer.compute(sim.seed);fieldEl.textContent='Field on'}
 window.addEventListener('keydown',e=>{
  if(e.repeat)return
  if(e.code==='Space'){e.preventDefault();toggle()}
  if(e.code==='KeyQ')gap=Math.max(.16,gap-.1)
  if(e.code==='KeyE')gap=Math.min(2,gap+.1)
  if(e.code==='KeyI'){
   mutual=!mutual
   modeEl.textContent=mutual?'Mutual induction':'Source only'
   reset()
  }
  if(e.code==='KeyP')paused=!paused
  if(e.code==='KeyH')document.body.classList.toggle('hide')
  if(e.code==='KeyF')frame(close=!close)
  if(e.code==='KeyR')reset()
 })
 renderer.compute(sim.seed)
 const rMin=radius+.05,rMinSq=rMin*rMin
 function animate(){
  controls.update()
  const d=sim.drive.value
  if(!paused){
   const delta=sim.shift.value.set(focus.x-d.x,radius+gap-d.y,focus.y-d.z).clampLength(0,.003)
   d.set(d.x+delta.x,d.y+delta.y,d.z+delta.z,on ? .004 : 0)
   renderer.compute(mutual&&on ? sim.passes : sim.direct)
   time+=step
  }
  sphere.position.set(d.x,d.y,d.z)
  followScratch.set(d.x,.27,d.z).sub(controls.target)
  cam.position.add(followScratch)
  controls.target.add(followScratch)
  offsetScratch.copy(cam.position).sub(sphere.position)
  const distSq=offsetScratch.lengthSq()
  if(distSq<rMinSq){
   if(distSq<1e-9)offsetScratch.set(0,0,1)
   cam.position.copy(sphere.position).add(offsetScratch.setLength(rMin))
   cam.lookAt(controls.target)
  }
  const nextReadout=(paused?'Paused   /   ':'')+(time*1000).toFixed(2)+' ms   /   '+(d.y-radius).toFixed(2)+' mm gap'
  if(nextReadout!==lastReadout)readoutEl.textContent=lastReadout=nextReadout
  focal.value=controls.getDistance()-(close ? .39 : .42)
  pipeline.render()
  if(!loaded){loadingEl.hidden=true;loaded=true}
 }
 document.addEventListener('visibilitychange',()=>{
  renderer.setAnimationLoop(document.hidden?null:animate)
 })
 window.addEventListener('pagehide',e=>{
  if(e.persisted)return
  renderer.setAnimationLoop(null)
  renderer.dispose()
 })
 if(!document.hidden)renderer.setAnimationLoop(animate)
}
start().catch(e=>{console.error(e);$('loading').textContent=e.message})
