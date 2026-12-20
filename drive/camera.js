import {Vector3} from 'three'
export function orbit(canvas,cam,elevation){
 let overhead=false,macro=false,az=0,tilt=.127,range=7.15,drag=null
 const target=new Vector3()
 function reset(){overhead=false;macro=false;az=0;tilt=.127;range=7.15;drag=null}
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
 return {reset,above(){if(overhead)return reset();reset();overhead=true;tilt=1.41;range=14},inspect(){
  if(macro)return reset()
  overhead=false;macro=true;range=1.42;az=1.08;tilt=.024;drag=null
 },update(p,speed,shoe,yaw,wave){
  const angle=overhead?az:az-yaw
  const r=range*Math.cos(tilt)
  target.copy(p);target.y+=overhead?0:Math.min(2.15,.12+range*(.155+.083*wave))
  if(macro)target.set(0,-.322,0).applyMatrix4(shoe.matrixWorld)
  cam.position.set(target.x+Math.sin(angle)*r,target.y+range*Math.sin(tilt),target.z+Math.cos(angle)*r)
  cam.position.y=Math.max(cam.position.y,elevation(cam.position.x,-cam.position.z)+.045)
  cam.lookAt(target);cam.fov=59+speed*.38;cam.updateProjectionMatrix()
 }}
}
