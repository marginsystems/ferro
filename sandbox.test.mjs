import assert from 'node:assert/strict'
import {Bed,Crawler} from './drive/dynamics.js'
const bed=new Bed(()=>0),rover=new Crawler(bed)
function run(ticks,throttle=0,turn=0,lock=false){
 for(let i=0;i<ticks;i++)rover.tick(throttle,turn,lock)
 assert([rover.x,rover.z,rover.y,rover.spin].every(Number.isFinite))
 return Math.hypot(rover.x,rover.z-10)
}
function material(){
 let total=rover.stock
 for(let i=1;i<bed.data.length;i+=4)total+=bed.data[i]
 return total
}
const start=material()
const drive=run(240,1)
assert(bed.flow.size>0)
assert(Math.abs(material()-start)<.01)
const z=rover.z
run(12)
assert(rover.z<z)
rover.reset();rover.power=false
const slip=run(240,1)
assert(drive>slip*2)
rover.reset();run(180,-1);assert(rover.z>10)
rover.reset();run(120,0,1);assert(rover.yaw>.25)
rover.reset();rover.active=true
const drift=run(480)
rover.reset();rover.active=true
const held=run(480,0,0,true)
assert(held<drift*.25 && rover.stock>0)
assert(Math.abs(material()-start)<.01)
run(1)
assert(rover.stock<1 && rover.burst>.9)
assert(Math.abs(material()-start)<.01)
assert(bed.data.some((v,i)=>i%4===0&&v>.15))
rover.active=false;run(840)
assert(rover.transfer<.01)
rover.reset()
assert.equal(material(),start)
assert(bed.flow.size===0 && !rover.active && rover.power)
console.log('Distance in metres',{drive,slip,drift,held})
