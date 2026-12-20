import * as T from 'three/webgpu'
import {pass} from 'three/tsl'
import {bloom} from 'three/addons/tsl/display/BloomNode.js'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {simulation} from './physics.js'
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
 controls.minDistance=1;controls.maxDistance=32;controls.maxPolarAngle=1.6
 controls.mouseButtons={LEFT:T.MOUSE.ROTATE,MIDDLE:T.MOUSE.DOLLY,RIGHT:T.MOUSE.ROTATE}
 function frame(close=false){
  controls.target.set(...(close?[3.2,2.8,-2]:[0,3.65,-2]))
  cam.position.set(...(close?[3.42,1.51,3.52]:[3.25,3.92,13.35]))
  controls.update()
 }
 frame()
 function resize(){
  renderer.setPixelRatio(devicePixelRatio);renderer.setSize(innerWidth,innerHeight)
  cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix()
 }
 window.addEventListener('resize',resize);resize()
 const sim=simulation(makeWorld(scene))
 grains(scene,sim)
 const pipeline=new T.RenderPipeline(renderer)
 const beauty=pass(scene,cam).getTextureNode('output')
 pipeline.outputNode=beauty.add(bloom(beauty,.35,.6,1.05))
 let time=0,on=true,paused=false,close=false,last=performance.now(),serial=0
 const focus=new T.Vector2(0,-2)
 function move(e){
  // Map the viewport to the basin even when the horizon fills the frame.
  const a=controls.getAzimuthalAngle(),x=(e.clientX/innerWidth-.5)*21,z=(e.clientY/innerHeight-.5)*16
  focus.set(x*Math.cos(a)+z*Math.sin(a),-2-x*Math.sin(a)+z*Math.cos(a)).clampScalar(-11,11)
 }
 el.addEventListener('pointermove',e=>{if(!e.buttons)move(e)})
 el.addEventListener("pointerdown",e=>{if(e.pointerType==="touch")move(e)})
 function toggle(){on=!on;$('field').textContent=on?'Field on':'Field off'}
 $('field').onclick=toggle
 function reset(){frame();on=true;paused=false;close=false;focus.set(0,-2);time=0;serial=0;sim.drive.value.set(0,-2,1,0);renderer.compute(sim.seed);$('field').textContent='Field on'}
 window.addEventListener('keydown',e=>{
  if(e.repeat)return
  if(e.code==='Space'){e.preventDefault();toggle()}
  if(e.code==='KeyP')paused=!paused
  if(e.code==='KeyH')document.body.classList.toggle('hide')
  if(e.code==='KeyF')frame(close=!close)
  if(e.code==='KeyR')reset()
 })
 renderer.compute(sim.seed)
 function animate(){
  const now=performance.now(),dt=Math.min(.035,(now-last)/1000);last=now
  controls.update()
  if(!paused){
   time+=dt;serial++
   const d=sim.drive.value,f=1-Math.exp(-dt*4)
   d.x+=(focus.x-d.x)*f;d.y+=(focus.y-d.y)*f;d.z+=(Number(on)-d.z)*f
   sim.clock.value.set(time,dt,1,0)
   sim.jitter.value.set((serial*.678)%1,(serial*.414)%1,(serial*.873)%1)
   renderer.compute(sim.passes)
  }
  pipeline.render()
  $('loading').hidden=true
 }
 renderer.setAnimationLoop(animate)
}
start().catch(e=>{console.error(e);$('loading').textContent=e.message})
