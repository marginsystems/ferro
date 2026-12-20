const assert=require('node:assert/strict')
module.exports=async(browser,url)=>{
 const p=await browser.newPage()
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.on('console',m=>{if(m.type()==='error'||/validation error/i.test(m.text()))errors.push(m.text())})
 await p.goto(url)
 await p.locator('#loading').waitFor({state:'hidden'})
 await p.mouse.move(360,500)
 await p.keyboard.press('Space')
 assert.equal(await p.innerText('#field'),'Field off')
 await p.click('#field')
 assert.equal(await p.innerText('#field'),'Field on')
 for(const key of ['p','f','h','h','r'])await p.keyboard.press(key)
 await p.click('#sideTab')
 await p.waitForURL(/lab.html$/)
 // Load a separate solver on a blank page of the same secure file origin.
 await p.route('**/index.html',r=>r.fulfill({contentType:'text/html',body:'<body></body>'}))
 await p.goto(url)
 const result=await require('esbuild').build({stdin:{resolveDir:__dirname,contents:`
 import * as T from 'three/webgpu'
 import {simulation,count} from './landscape/physics.js'
 import {makeWorld} from './landscape/world.js'
 window.compare=async()=>{
  const renderer=new T.WebGPURenderer()
  await renderer.init()
  const sim=simulation(makeWorld(new T.Scene()))
  async function step(k){
   renderer.compute(sim.seed)
   sim.clock.value.set(.02,.02,k,0)
   renderer.compute(sim.passes)
   return new Float32Array(await renderer.getArrayBufferAsync(sim.vel.value))
  }
  const a=await step(0),b=await step(1)
  let neighbors=0,changed=0
  for(let i=0;i<b.length;i+=4){
   if(b[i+3]>0)neighbors++
   if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>1e-5)changed++
  }
  renderer.dispose()
  return {count:b.length/4,neighbors,changed,finite:a.every(Number.isFinite)&&b.every(Number.isFinite)}
 }`},loader:{'.bin':'binary'},bundle:true,write:false})
 await p.addScriptTag({content:result.outputFiles[0].text})
 const data=await p.evaluate(()=>window.compare())
 console.log('Pair forces off vs on',data)
 assert(data.count===2097152&&data.finite&&data.neighbors>1e6&&data.changed>1e6)
 assert.deepEqual(errors,[])
 await p.close()
}
