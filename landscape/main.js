import * as T from 'three/webgpu'
import {pass} from 'three/tsl'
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
 renderer.toneMappingExposure=1.23
 const el=renderer.domElement
 document.body.prepend(el)
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(53,1,.032,600)
 const controls=new OrbitControls(cam,el)
 controls.enablePan=false;controls.enableDamping=true;controls.dampingFactor=.11
 controls.minDistance=1;controls.maxDistance=32;controls.maxPolarAngle=1.57
 controls.mouseButtons={LEFT:T.MOUSE.ROTATE,MIDDLE:T.MOUSE.DOLLY,RIGHT:T.MOUSE.ROTATE}
 function frame(close=false){
  controls.target.set(...(close?[0,.25,0]:[0,1.15,0]))
  cam.position.set(...(close?[.24,.18,1.95]:[1.3,1.2,5.2]))
  controls.update()
 }
 frame()
 function resize(){
  renderer.setPixelRatio(devicePixelRatio);renderer.setSize(innerWidth,innerHeight)
  cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix()
 }
 window.addEventListener('resize',resize);resize()
 makeWorld(scene)
 const sim=simulation()
 const sphere=grains(scene,sim)
 const pipeline=new T.RenderPipeline(renderer)
 const beauty=pass(scene,cam).getTextureNode('output')
 pipeline.outputNode=beauty.add(bloom(beauty,.35,.6,1.05))
 let time=0,on=true,paused=false,close=false,gap=.5
 const focus=new T.Vector2()
 function move(e){
  // Map the viewport to the basin even when the horizon fills the frame.
  const a=controls.getAzimuthalAngle(),x=(e.clientX/innerWidth-.5)*5,z=(e.clientY/innerHeight-.5)*4
  focus.set(x*Math.cos(a)+z*Math.sin(a),-x*Math.sin(a)+z*Math.cos(a)).clampScalar(-11,11)
 }
 el.addEventListener('pointermove',e=>{if(!e.buttons)move(e)})
 el.addEventListener("pointerdown",e=>{if(e.pointerType==="touch")move(e)})
 function toggle(){on=!on;$('field').textContent=on?'Field on':'Field off'}
 $('field').onclick=toggle
 function reset(){frame();on=true;paused=false;close=false;focus.set(0,0);time=0;gap=.5;sim.drive.value.set(0,2,0,.004);renderer.compute(sim.seed);$('field').textContent='Field on'}
 window.addEventListener('keydown',e=>{
  if(e.repeat)return
  if(e.code==='Space'){e.preventDefault();toggle()}
  if(e.code==='KeyQ')gap=Math.max(.16,gap-.1)
  if(e.code==='KeyE')gap=Math.min(2,gap+.1)
  if(e.code==='KeyP')paused=!paused
  if(e.code==='KeyH')document.body.classList.toggle('hide')
  if(e.code==='KeyF')frame(close=!close)
  if(e.code==='KeyR')reset()
 })
 renderer.compute(sim.seed)
 function animate(){
  controls.update()
  const d=sim.drive.value
  if(!paused){
   const delta=sim.shift.value.set(focus.x-d.x,radius+gap-d.y,focus.y-d.z).clampLength(0,.003)
   d.set(d.x+delta.x,d.y+delta.y,d.z+delta.z,on ? .004 : 0)
   renderer.compute(sim.passes)
   time+=step
  }
  sphere.position.set(d.x,d.y,d.z)
  if(close){
   const follow=new T.Vector3(d.x,.25,d.z).sub(controls.target)
   cam.position.add(follow)
   controls.target.add(follow)
  }
  const offset=cam.position.clone().sub(sphere.position)
  if(offset.length()<radius+.05){
   if(offset.lengthSq()<1e-9)offset.set(0,0,1)
   cam.position.copy(sphere.position).add(offset.setLength(radius+.05))
   cam.lookAt(controls.target)
  }
  $('readout').textContent=(paused?'Paused   /   ':'')+(time*1000).toFixed(2)+' ms   /   '+(d.y-radius).toFixed(2)+' mm gap'
  pipeline.render()
  $('loading').hidden=true
 }
 renderer.setAnimationLoop(animate)
}
start().catch(e=>{console.error(e);$('loading').textContent=e.message})
