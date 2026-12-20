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
await p.goto(url.replace('lab.html','index.html'))
const assert=require('node:assert/strict')
await p.waitForSelector('canvas')
await p.keyboard.down('w')
await p.keyboard.down('Space')
await p.waitForFunction(()=>Number(document.getElementById('velocity').textContent)>65)
await p.keyboard.up('Space')
await p.waitForFunction(()=>document.getElementById('height').textContent.includes('ALT'))
await p.keyboard.up('w')
await p.keyboard.press('r')
await p.waitForFunction(()=>document.getElementById('velocity').textContent==='0')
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
