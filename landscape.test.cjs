const assert=require('node:assert/strict')
module.exports=async(browser,url)=>{
 const p=await browser.newPage()
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.on('console',m=>{if(m.type()==='error'||/validation error/i.test(m.text()))errors.push(m.text())})
 await p.addInitScript(()=>{
  const original=GPUDevice.prototype.createTexture
  window.msaa=[]
  GPUDevice.prototype.createTexture=function(descriptor){
   const t=original.call(this,descriptor)
   if(t.sampleCount===4&&t.width===innerWidth*devicePixelRatio&&t.height===innerHeight*devicePixelRatio)
    window.msaa.push(t.format)
   return t
  }
 })
 await p.goto(url)
 await p.locator('#loading').waitFor({state:'hidden'})
 const samples=await p.evaluate(()=>window.msaa)
 console.log('Full-size 4x attachments',samples)
 assert(samples.includes('rgba16float')&&samples.some(x=>x.startsWith('depth')))
 await p.keyboard.press('i')
 assert.equal(await p.innerText('#mode'),'Source only')
 await p.keyboard.press('i')
 assert.equal(await p.innerText('#mode'),'Mutual induction')
 await p.mouse.move(360,500)
 await p.keyboard.press('Space')
 assert.equal(await p.innerText('#field'),'Field off')
 await p.click('#field')
 assert.equal(await p.innerText('#field'),'Field on')
 for(const key of ['p','f','h','h','r'])await p.keyboard.press(key)
 await p.click('#sideTab')
 await p.waitForURL(/lab.html$/)
 // Load a separate solver on a blank page of the same secure file origin.
 await p.route('**/landscape.html',r=>r.fulfill({contentType:'text/html',body:'<body></body>'}))
 await p.goto(url)
 const result=await require('esbuild').build({stdin:{resolveDir:__dirname,contents:`
 import * as T from 'three/webgpu'
 import {simulation,body,field,pair,response} from './landscape/physics.js'
 import {Fn,instancedArray,vec3,vec4} from 'three/tsl'
 window.compare=async()=>{
  const renderer=new T.WebGPURenderer()
  await renderer.init()
  const read=async buffer=>new Float32Array(await renderer.getArrayBufferAsync(buffer.value))
  const probes=instancedArray(10,'vec4')
  const probe=Fn(()=>{
   const d=vec4(0,2,0,.004),p=vec3(0,0,0),b=vec3(0,.001,0)
   probes.element(0).assign(vec4(field(p,d),0))
   probes.element(1).assign(vec4(body(p,d),0))
   probes.element(2).assign(vec4(body(p,vec4(0,2,0,-.004)),0))
   probes.element(3).assign(vec4(body(p,vec4(0,2,0,0)),0))
   probes.element(4).assign(pair(vec3(.05,0,0),p,b,b))
   probes.element(5).assign(pair(vec3(0,.05,0),p,b,b))
   probes.element(6).assign(pair(vec3(0,-.05,0),p,b,b))
   probes.element(7).assign(vec4(body(vec3(1,0,0),d),0))
   probes.element(8).assign(vec4(response(vec3(0,.05,0),b),0))
   probes.element(9).assign(vec4(response(vec3(.05,0,0),b),0))
  })().compute(1,[1])
  renderer.compute(probe)
  const values=Array.from(await read(probes))
  const sim=simulation()
  renderer.compute(sim.seed)
  async function measure(steps,power){
   sim.drive.value.w=power
   for(let i=0;i<steps;i++){
    renderer.compute(sim.passes)
    if(i%32===31)await renderer.backend.device.queue.onSubmittedWorkDone()
   }
   const p=await read(sim.pos),v=await read(sim.vel)
   let high=0,near=0,neighbors=0,maxY=0,minR=Infinity
   for(let i=0;i<p.length;i+=4){
    const r=Math.hypot(p[i],p[i+1]-2,p[i+2])
    if(p[i+1]>.25)high++
    if(r<1.521)near++
    if(v[i+3]>0)neighbors++
    maxY=Math.max(maxY,p[i+1])
    minR=Math.min(minR,r)
   }
   return {high,near,neighbors,maxY,minR,count:p.length/4,finite:p.every(Number.isFinite)&&v.every(Number.isFinite)}
  }
  const zero=await measure(1,0)
  renderer.compute(sim.seed)
  sim.drive.value.w=.004
  renderer.compute(sim.direct)
  const base=await read(sim.moments)
  const baseForce=await read(sim.forces)
  renderer.compute(sim.seed)
  renderer.compute(sim.passes)
  const coupled=await read(sim.moments)
  const newForce=await read(sim.forces)
  let changed=0,forceChanged=0
  for(let i=0;i<base.length;i+=4){
   if(Math.abs(base[i+1]-coupled[i+1])>1e-10)changed++
   if(Math.abs(baseForce[i+1]-newForce[i+1])>.001)forceChanged++
  }
  renderer.compute(sim.seed)
  const on=await measure(420,.004)
  const off=await measure(1000,0)
  renderer.dispose()
  return {values,zero,on,off,changed,forceChanged}
 }`},loader:{'.bin':'binary'},bundle:true,write:false})
 await p.addScriptTag({content:result.outputFiles[0].text})
 const {values:v,zero,on,off,changed,forceChanged}=await p.evaluate(()=>window.compare())
 console.log('GPU field checks',v,zero,on,off,changed,forceChanged)
 const close=(a,b)=>assert(Math.abs(a-b)<1e-4*Math.max(1,Math.abs(b)),a+' vs '+b)
 const B=.004*(1.5/2)**3,muRho=4*Math.PI*1e-7*7870
 close(v[1]*1e6,B*1e6)
 close(v[5],9*B*B/(.002*muRho)*1000-800)
 close(v[9],v[5])
 close(v[13],-800)
 close(v[16],1.125*.038**3/(muRho*.05**4))
 close(v[21],-2*v[16])
 close(v[33]*1e6,2000*(.019/.05)**3)
 close(v[37]*1e6,-1000*(.019/.05)**3)
 assert(changed>1e6&&forceChanged>1000)
 close(v[25],-v[21])
 // Independent gradient from finite differences of magnetic energy per mass.
 const energy=(x,y)=>{const r=Math.hypot(x,y-2);return 1.5e6/muRho*(.002*(1.5/r)**3)**2*(1+3*((y-2)/r)**2)}
 const h=.00001
 close(v[28],(energy(1+h,0)-energy(1-h,0))/(2*h))
 close(v[29],(energy(1,h)-energy(1,-h))/(2*h)-800)
 for(const data of [zero,on,off])assert(data.count===2097152&&data.finite&&data.neighbors>1e6&&data.minR>=1.5189)
 assert(zero.high===0&&on.near>0&&on.high>100&&off.high<on.high*.1)
 assert.deepEqual(errors,[])
 await p.close()
}
