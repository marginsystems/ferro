import {Vector3} from 'three'
export function orbit(canvas,cam,elevation){
 let macro=false,az=0,tilt=.195,range=7.15,drag=null
 const target=new Vector3()
 function reset(){macro=false;az=0;tilt=.195;range=7.15;drag=null}
 canvas.style.touchAction='none'
 canvas.onpointerdown=e=>{
  if(e.button!==0)return
  canvas.setPointerCapture(e.pointerId)
  drag=e
 }
 canvas.onpointermove=e=>{
  if(drag?.pointerId!==e.pointerId)return
  az-=(e.clientX-drag.clientX)*.006
  tilt=Math.max(-.18,Math.min(1.51,tilt+(e.clientY-drag.clientY)*.006))
  drag=e
 }
 canvas.onlostpointercapture=()=>{drag=null}
 canvas.ondblclick=reset
 canvas.onwheel=e=>{
  e.preventDefault()
  range=Math.min(38,Math.max(macro?.46:2.24,range*Math.exp(Math.max(-.36,Math.min(.36,e.deltaY*(e.deltaMode?.035:.0016))))))
 }
 return {reset,inspect(){
  if(macro)return reset()
  macro=true;range=1.42;az=1.08;tilt=.024;drag=null
 },update(p,speed,shoe){
  const r=range*Math.cos(tilt)
  target.copy(p);target.y+=Math.min(.94,.09+range*.11)
  if(macro)target.set(0,-.211,0).applyMatrix4(shoe.matrixWorld)
  cam.position.set(target.x+Math.sin(az)*r,target.y+range*Math.sin(tilt),target.z+Math.cos(az)*r)
  cam.position.y=Math.max(cam.position.y,elevation(cam.position.x,-cam.position.z)+.045)
  cam.lookAt(target);cam.fov=54+speed*.13;cam.updateProjectionMatrix()
 }}
}
