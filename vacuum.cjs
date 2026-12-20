// Run the production shader with one isolated filing. No neighbors, contacts or field.
const assert=require('node:assert/strict')
const source=require('node:fs').readFileSync(__dirname+'/src/lab.wgsl','utf8')
module.exports=async page=>{
 const [y,vy,vy0]=await page.evaluate(async shader=>{
 const d=await (await navigator.gpu.requestAdapter()).requestDevice()
 try{
 const U=GPUBufferUsage
 function buffer(size,usage){return d.createBuffer({size,usage})}
 const state=buffer(64,U.STORAGE|U.COPY_DST),out=buffer(64,U.STORAGE|U.COPY_SRC)
 const u=buffer(48,U.UNIFORM|U.COPY_DST),read=buffer(64,U.MAP_READ|U.COPY_DST)
 const dt=1/2600,initial=-25
 d.queue.writeBuffer(u,0,new Float32Array([0,16,0,0,0,0,0,0,0,0,9.9,dt]))
 d.queue.writeBuffer(state,0,new Float32Array([0,8,0,.23,0,initial,0,0,1,0,0,.36,0,0,0,0]))
 const pipe=d.createComputePipeline({layout:'auto',compute:{module:d.createShaderModule({code:shader}),entryPoint:'solve'}})
 const buffers=[u,state,out,buffer(52*22*18*4,U.STORAGE),buffer(4,U.STORAGE)]
 buffers[11]=buffer(48,U.STORAGE)
 const group=d.createBindGroup({layout:pipe.getBindGroupLayout(0),entries:[0,1,2,3,4,11].map(binding=>({binding,resource:{buffer:buffers[binding]}}))})
 const e=d.createCommandEncoder(),pass=e.beginComputePass()
 pass.setPipeline(pipe);pass.setBindGroup(0,group);pass.dispatchWorkgroups(1);pass.end()
 e.copyBufferToBuffer(out,0,read,0,64);d.queue.submit([e.finish()])
 await read.mapAsync(GPUMapMode.READ)
 const a=new Float32Array(read.getMappedRange())
 return [a[1],a[5],initial]
 }finally{d.destroy()}
 },source)
 const acceleration=(vy-vy0)*2600*.00064
 console.log('Free fall, m/s²',acceleration)
 assert(Math.abs(acceleration+.8)<.00001)
 assert(Math.abs(y-(8+vy/2600))<1e-6)
}
