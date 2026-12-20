const {chromium}=require('playwright-core');
(async()=>{
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio','--enable-automation']})
try{
const p=await browser.newPage({viewport:{width:1440,height:810}})
const session=await p.context().newCDPSession(p)
if(!(await session.send('Browser.getBrowserCommandLine')).arguments.includes('--mute-audio'))throw Error('mute')
p.on('console',m=>console.log(m.text().slice(0,400)));p.on('pageerror',console.log)
const url='file://'+require('path').resolve(__dirname,'dist/lab.html')
await p.addInitScript(()=>{
 // Inspect one simulation step on request without adding a production debug path.
 const gl=WebGL2RenderingContext.prototype,bind=gl.bindFramebuffer
 gl.bindFramebuffer=function(target,buffer){
  if(window.measure && !buffer && this.getParameter(this.FRAMEBUFFER_BINDING) && this.getParameter(this.VIEWPORT)[2]===256){
   const f=new Float32Array(256*256*4)
   this.readPixels(0,0,256,256,this.RGBA,this.FLOAT,f)
   const h=f.filter((_,i)=>i%4===3)
   window.measure([h.filter(y=>y>.045).length,Math.max(...h),f.every(Number.isFinite),h.filter(y=>y>.28).length])
   window.measure=null
  }
  return bind.call(this,target,buffer)
 }
 const original=GPUDevice.prototype.createBuffer
 GPUDevice.prototype.createBuffer=function(o){const b=original.call(this,o); if(o.usage&GPUBufferUsage.COPY_SRC&&!window.read){
 window.read=async()=>{
 const r=original.call(this,{size:b.size,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ})
 const e=this.createCommandEncoder();e.copyBufferToBuffer(b,0,r,0,b.size);this.queue.submit([e.finish()])
 await r.mapAsync(GPUMapMode.READ);const a=new Float32Array(r.getMappedRange())
 const y=a.filter((v,i)=>i%16===1)
 let touching=0, axisError=0, carried=0
 for(let i=0;i<a.length;i+=16){
 const top=a[i+1]+a[i+3]+Math.abs(a[i+9])*a[i+11]
 if(top>=7.98)touching++
 axisError=Math.max(axisError, Math.abs(Math.hypot(a[i+8],a[i+9],a[i+10])-1))
 if(window.last && a[i+1]>6 && window.last[i+1]>6 && a[i]-window.last[i]>1)carried++
 }
 let changed=0
 if(window.last)for(let i=0;i<a.length;i++)if(window.last[i]!==a[i])changed++
 window.last=a.slice()
 const stats=[y.length,Math.max(...y),touching,y.filter(v=>v>4).length,a.every(Number.isFinite),axisError,carried,changed]
 r.unmap();r.destroy();return stats}
 }return b}
})
async function stat(name,ms){
 await p.waitForTimeout(ms)
 const stats=await p.evaluate(()=>window.read())
 console.log(name,await p.locator('#stats').innerText(),stats)
 const assert=require('node:assert/strict')
 assert.equal(stats[0],name==='thin'?1035:9177)
 assert(stats[4] && stats[5]<.0001)
 if(name==='still')assert.equal(stats[7],0)
 if(name==='off')assert(stats[1]<4)
 if(['on','recapture','thin'].includes(name))assert(stats[2]>0)
 if(name==='drag')assert(stats[6]>10)
 if(name==='pause'){if(stat.prev)assert.deepEqual(stats.slice(0,6),stat.prev.slice(0,6));stat.prev=stats}
 if(await p.locator('#error').innerText())throw Error(await p.locator('#error').innerText())
}
await import('./sandbox.test.mjs')
await p.goto(url.replace('lab.html','index.html'))
const assert=require('node:assert/strict')
await p.waitForSelector('canvas')
async function readDrive(){
 return p.evaluate(()=>new Promise((resolve,reject)=>{
  window.measure=resolve
  setTimeout(()=>reject(Error('No Drive particle readback')),5000)
 }))
}
await p.keyboard.press('f')
await p.mouse.move(730,340);await p.mouse.down();await p.mouse.move(630,350);await p.mouse.up()
await p.mouse.wheel(0,-170)
await p.waitForTimeout(1600)
const on=await readDrive()
console.log("Pickup",on)
// Isolated flakes can escape the contact patch. Check the lifted population.
assert(on[0]>100 && on[3]<on[0]*.01 && on[2])
await p.keyboard.press('m')
await p.locator('#mag').filter({hasText:'FREE SLIP'}).waitFor({timeout:4000})
await p.waitForTimeout(2200)
const off=await readDrive()
assert(off[0]<on[0]*.15 && off[2])
console.log('Drive pickup / release',on,off)
await p.keyboard.press('m');await p.keyboard.press('c')
await p.keyboard.press('v')
await p.keyboard.down('w')
await p.waitForTimeout(1400)
const moving=await readDrive()
assert(moving[2])
await p.keyboard.up('w')
await p.keyboard.press('t')
await p.locator('#phase').filter({hasText:'TRANSFER'}).waitFor()
await p.keyboard.down('Space')
await p.locator('#mag').filter({hasText:'CLAMP 100%'}).waitFor({timeout:15000})
await p.keyboard.up('Space')
await p.keyboard.press('t')
await p.locator('#phase').filter({hasText:'RELEASING'}).waitFor()
await p.keyboard.press('r')
await p.locator('#phase').filter({hasText:'STANDBY'}).waitFor()
await p.keyboard.down('Space')
await p.locator('#mag').filter({hasText:'CLAMP'}).waitFor()
await p.keyboard.press('r')
await p.locator('#mag').filter({hasText:'CLAMP 100%'}).waitFor({timeout:12000})
await p.keyboard.up('Space')
await p.click('#sideTab')
await p.locator('#stats').filter({hasText:'Settled'}).waitFor({timeout:20000})
await stat('on',100)
await p.click('#topTab')
await stat('still',600)
if(process.env.TOP)await p.screenshot({path:process.env.TOP})
await p.click('#sideTab')
if(process.env.PREVIEW){await p.keyboard.press('h');await p.screenshot({path:process.env.PREVIEW,quality:98});await p.keyboard.press('h')}
await p.mouse.move(600,280);await p.mouse.down();await p.mouse.move(780,280,{steps:12});await p.mouse.up()
await stat('drag',800)
await p.keyboard.press('Space');await stat('off',2300)
await p.click('#power')
await p.mouse.move(600,280);await p.mouse.down();await p.mouse.move(680,590,{steps:15});await p.mouse.up()
await stat('pickup',1200)
await p.locator('#gap').fill('8')
await stat('recapture',3700)
await p.click('#pause');await stat('pause',300);await stat('pause',400)
await p.mouse.wheel(0,-150);await p.keyboard.press('h');await p.waitForTimeout(200);await p.keyboard.press('h')
await p.click('#reset');await stat('reset',1000)
await p.click('#sample')
await p.locator('#stats').filter({hasText:'1,035 filings  /  Settled'}).waitFor({timeout:20000})
await stat('thin',100)
await p.click('#topTab')
await p.locator('#focus').fill('7')
await p.click('#reset')
if(await p.inputValue('#focus')!=='4')throw Error('top reset focus')
for(const halfDepth of [9.9,1.88])await require('./vacuum.cjs')(p,halfDepth)
}finally{await browser.close()}
})()
