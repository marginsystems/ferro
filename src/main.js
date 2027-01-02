const fieldTable='FIELD_BASE64'
const shader = `/*WGSL*/`
const $=id=>document.getElementById(id)
const canvas=document.querySelector('canvas'), field=$('field'), gap=$('gap'), focus=$('focus'), statsEl=$('stats')
const fail=e=>{console.error(e);$('error').textContent=String(e.message||e)}
const dense=!location.hash.includes('thin')
let overhead=location.hash.includes('top')
let wakeLoop=()=>{}
function view(top){
 overhead=top
 $('sideTab').setAttribute('aria-current',String(!top))
 $('topTab').setAttribute('aria-current',String(top))
 $('legend').hidden=!top
 $('focus').value=top?Math.min(10,+gap.value/2).toFixed(1):6
 $('focus').previousElementSibling.value=(focus.value*.64).toFixed(1)+' mm'
 wakeLoop()
}
$('sideTab').onclick=e=>{e.preventDefault();view(false)}
$('topTab').onclick=e=>{e.preventDefault();view(true)}
view(overhead)
$('sample').textContent=dense?'Deep bed':'Thin bed'
$('sample').onclick=()=>{location.hash=(dense?'thin':'deep')+(overhead?'-top':'');location.reload()}
let active=true,paused=false,x=0,zoom=1,restart=true
function labels(){
 for(const [el,label] of [[field,field.value+'%'],[gap,(gap.value*.64).toFixed(1)+' mm'],[focus,(focus.value*.64).toFixed(1)+' mm']])el.previousElementSibling.value=label
 $('power').textContent=active?'Field on':'Field off'
 $('power').setAttribute('aria-pressed',active)
 $('pause').textContent=paused?'Resume':'Pause'
 wakeLoop()
}
$('power').onclick=()=>{active=!active;labels()}
$('pause').onclick=()=>{paused=!paused;labels()}
$('reset').onclick=()=>{active=restart=true;paused=false;x=0;zoom=1;field.value=90;gap.value=8;view(overhead);labels()}
document.addEventListener("pointerup",e=>{if(e.target.matches("button"))e.target.blur()});document.oninput=labels;labels()
document.onkeydown=e=>{
 if(e.key===" "&&!e.target.matches("button:focus-visible")){e.preventDefault();if(!e.repeat)$('power').click()}
 if(e.key.toLowerCase()==='h')document.body.classList.toggle('hide')
}
canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId)
canvas.onpointermove=e=>{
 if(!canvas.hasPointerCapture(e.pointerId))return
 const s=19/zoom/innerHeight
 x=Math.max(-20,Math.min(20,x+e.movementX*s))
 gap.value=Number(gap.value)-e.movementY*s;labels()
}
canvas.onwheel=e=>{zoom=Math.min(2.5,Math.max(.92,zoom*Math.exp(-e.deltaY*.001)));wakeLoop()}
function randomSource(){
 let n=90210;return ()=>((n=Math.imul(1664525,n)+1013904223>>>0)/4294967296)
}
function seed(){
 const r=randomSource(),data=[]
 for(let y=0;y<(dense?7:5);y++)for(let z=0;z<(dense?19:3);z++)for(let i=0;i<69;i++){
 const angle=r()*Math.PI*2, tilt=r()-.5
 const length=.22+r()*.265, radius=Math.sqrt(.185/(Math.PI*(2*length+.32)))
 data.push(i*1.03-35+r()*.07,.54+y*1.04+r()*.05,z*1.03-(dense?9.3:1.05)+r()*.09,radius,0,0,0,0,
 Math.cos(angle)*Math.cos(tilt),Math.sin(tilt),Math.sin(angle)*Math.cos(tilt),length,0,0,0,0)
 }
 return new Float32Array(data)
}
function geometry(){
 const verts=[],r=randomSource()
 const norm=a=>a.map(x=>x/Math.hypot(...a))
 const sub=(a,b)=>a.map((x,i)=>x-b[i])

 function tri(a,b,c,k=0){
 const [x,y,z]=sub(b,a),[l,m,n]=sub(c,a)
 let normal=norm([y*n-z*m,z*l-x*n,x*m-y*l])
 if(!k&&normal.reduce((s,v,i)=>s+a[i]*v,0)<0){normal=normal.map(v=>-v);[b,c]=[c,b]}
 for(const p of [a,b,c])verts.push(...p,...normal.map((v,i)=>k?v:.92*v+.08*p[i]),k)
 }
 // Broken wedge ends and uneven longitudinal ridges, in local coordinates.
 const ring=(x,width)=>Array.from({length:7},(_,i)=>{
 const a=(i+.29*r())*Math.PI*2/7
 return [x+.18*(r()-.5),Math.cos(a)*width*(.73+.38*r()),Math.sin(a)*width*(.73+.38*r())]
 })
 const bands=[ring(-.91,.36),ring(-.52,1),ring(.37,.98),ring(.83,.52)]
 for(let i=0;i<7;i++){
 const j=(i+1)%7
 for(let k=1;k<bands.length;k++){
 const a=bands[k-1],b=bands[k]
 tri(a[i],a[j],b[i]);tri(b[i],b[j],a[j])
 }
 tri([-1,.11,.15],bands[0][i],bands[0][j])
 tri([1,-.2,.12],bands[3][i],bands[3][j])
 }
 const ball=verts.length/7
 function box(lo,hi,k){
 for(let i=0;i<3;i++)for(let s=0;s<2;s++){
 const p=(a,b)=>[0,1,2].map(j=>[lo,hi][j===i?s:j===(i+1)%3?a:b][j])
 const [a,b,c,d]=[p(0,0),p(1,0),p(1,1),p(0,1)]
 if(s){tri(a,b,c,k);tri(c,d,a,k)}else{tri(c,b,a,k);tri(a,d,c,k)}
 }
 }
 box([-65,0,-12],[65,1.35,8],1)
 box([-65,1.4,-12],[65,12,8.25],2)
 for(let i=-50;i<=50;i+=14)box([i,1.42,8.25],[i+.054,12,8.28],1)
 box([-42,-2,-18],[42,0,18],4)
 // Rough sintered substrate outside the mobile grain channel.
 const start=verts.length/7
 for(let i=0;i<(dense?0:38000);i++){
 const x=r()*76-38,z=3.15+r()*11
 const y=1.44+.68*Math.sin(x*.32+z*.14)+.15*Math.sin(x*1.7)+-.38*(z-3)+r()*.6
 const a=.09+r()*.23
 const points=[[a,0,0],[0,0,-a],[-a,0,0],[0,0,a]].map(([dx,_,dz])=>[x+dx,y,z+dz])
 for(let j=0;j<4;j++)tri(points[j],points[(j+1)%4],[x+a*(r()-.5),y+a*(.6+r()),z],5)
 }
 return {ball,start,data:new Float32Array(verts)}
}
async function run(){
 gap.min=dense?4.6:3.2
 const adapter=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'})
 if(!adapter)throw Error('WebGPU unavailable. Open in desktop Chrome with hardware acceleration enabled.')
 const d=await adapter.requestDevice(),q=d.queue
 let destroyed=false
 d.onuncapturederror=e=>fail(e.error);d.lost.then(e=>{if(!destroyed)fail('Device lost. Reload the lab. '+e.message)})
 const ctx=canvas.getContext('webgpu'),format=navigator.gpu.getPreferredCanvasFormat()
 ctx.configure({device:d,format})
 const module=d.createShaderModule({code:shader})
 const errors=(await module.getCompilationInfo()).messages.filter(m=>m.type==='error')
 if(errors.length)throw Error(errors.map(m=>m.lineNum+' '+m.message).join('\n'))
 const U=GPUBufferUsage,T=GPUTextureUsage
 function buffer(size,usage){return d.createBuffer({size,usage:usage|U.COPY_DST})}
 const init=seed(),count=init.length/16,wg=Math.ceil(count/128),uni=buffer(48,U.UNIFORM)
 // Keep g[0] as the very first COPY_SRC buffer (test.cjs invariant).
 const g=[0,1].map(()=>buffer(init.byteLength,U.STORAGE|U.COPY_SRC))
 const cells=52*22*18
 const heads=buffer((cells+1)*4,U.STORAGE|U.COPY_SRC),links=buffer(count*12,U.STORAGE)
 const activity=d.createBuffer({size:4,usage:U.COPY_DST|U.MAP_READ})
 let resting=false,lastStrength=-1,dirty=true,shadowDirty=true
 let ball,start,vertCount,mesh
 {
 const geo=geometry()
 ball=geo.ball;start=geo.start;vertCount=geo.data.length/7
 mesh=buffer(geo.data.byteLength,U.VERTEX);q.writeBuffer(mesh,0,geo.data)
 }
 const tex=(width,height,format,sampleCount=1,usage=T.COPY_DST|T.RENDER_ATTACHMENT|T.TEXTURE_BINDING)=>d.createTexture({sampleCount,size:[width,height],format,usage})
 const sm=tex(4096,4096,'depth32float',1,T.RENDER_ATTACHMENT|T.TEXTURE_BINDING).createView()
 const map=tex(289,73,'rgba16float')
 q.writeTexture({texture:map},Uint8Array.from(atob(fieldTable),v=>v.charCodeAt(0)),{bytesPerRow:289*8},[289,73])
 const bindings=[uni,g[0],g[1],heads,links,sm,d.createSampler({compare:'less-equal',minFilter:'linear',magFilter:'linear'}),null,d.createSampler({minFilter:'linear',magFilter:'linear'})]
 bindings.push(map.createView(),d.createSampler({minFilter:'linear',magFilter:'linear'}),buffer(count*48,U.STORAGE),buffer(count*32,U.STORAGE))
 const limit=80, stride=Math.max(256,d.limits.minUniformBufferOffsetAlignment), strideF32=stride/4, params=buffer(limit*stride,U.UNIFORM)
 const values=new Float32Array(limit*strideF32), uniData=new Float32Array(12)
 function group(pipe,ids,step=-1){
 return d.createBindGroup({layout:pipe.getBindGroupLayout(0),entries:ids.map(binding=>({binding,resource:binding===0&&step>=0?{buffer:params,offset:stride*step,size:48}:binding<5||binding>=11?{buffer:bindings[binding]}:bindings[binding]}))})
 }
 const compute=entryPoint=>d.createComputePipeline({layout:'auto',compute:{module,entryPoint}})
 const bin=compute('bin'),solve=compute('solve')
 const buffers=[{arrayStride:28,attributes:['float32x3','float32x3','float32'].map((format,i)=>({shaderLocation:i,format,offset:12*i}))}]
 function render(vertex,fragment,target){
 return d.createRenderPipeline({layout:'auto',multisample:{count:vertex==='camera'?4:1},vertex:{module,entryPoint:vertex,buffers:vertex==='screen'?[]:buffers},
 ...(vertex!=='screen'&&{primitive:{cullMode:'back',frontFace:vertex==='depth'?'cw':'ccw'}}),
 ...(fragment&&{fragment:{module,entryPoint:fragment,targets:[{format:target}]}}),
 ...(vertex!=='screen'&&{depthStencil:{format:'depth32float',depthWriteEnabled:true,depthCompare:'less'}})})
 }
 const shadow=render('depth'),scene=render('camera','shade','rgba16float'),film=render('screen','film',format)
 const sceneGroup=group(scene,[0,1,5,6]),shadowGroup=group(shadow,[0,1])
 const steps=Array.from({length:limit},(_,step)=>{
 const i=step%2
 bindings[1]=g[i];bindings[2]=g[1-i]
 return [group(bin,[0,1,3,4,9,10,11],step),group(solve,[0,1,2,3,4,11,12],step)]
 })
 let elapsedTicks=0,lastView="",lastStats=""
 let targets=[],depthView=null,msaaView=null,post,prev=performance.now(),since=prev,frames=0,sx=0,sy=dense?7:5,carry=0
 let rafId=0,inFlight=false,pendingWake=false
 const depthAttachment=(view,depthStoreOp='store')=>({view,depthLoadOp:'clear',depthStoreOp,depthClearValue:1})
 const color=view=>({view,loadOp:'clear',storeOp:'store',clearValue:[.002,.0017,.0015,-20]})
 function schedule(){
 if(destroyed||document.hidden||rafId||inFlight)return
 prev=performance.now()
 rafId=requestAnimationFrame(frame)
 }
 wakeLoop=()=>{pendingWake=true;schedule()}
 window.addEventListener('resize',wakeLoop)
 document.addEventListener('visibilitychange',()=>{
 if(document.hidden){if(rafId){cancelAnimationFrame(rafId);rafId=0}}
 else wakeLoop()
 })
 window.addEventListener('pagehide',e=>{
 if(e.persisted)return
 destroyed=true
 if(rafId){cancelAnimationFrame(rafId);rafId=0}
 targets.forEach(t=>t.destroy())
 d.destroy()
 })
 const approach=(a,b,max)=>a+Math.max(-max,Math.min(max,b-a))
 const halfDepth=dense?9.9:1.88
 const tick=1/2600
 function frame(now){
 rafId=0;pendingWake=false
 if(destroyed||document.hidden)return
 const dt=Math.max(0,Math.min(limit/2600,(now-prev)/1000));prev=now
 const scale=Math.min(devicePixelRatio,d.limits.maxTextureDimension2D/innerWidth,d.limits.maxTextureDimension2D/innerHeight)
 const w=Math.max(1,Math.floor(innerWidth*scale)),h=Math.max(1,Math.floor(innerHeight*scale))
 if(!post||canvas.width!==w||canvas.height!==h){
 canvas.width=w;canvas.height=h;targets.forEach(t=>t.destroy())
 targets=[tex(w,h,'rgba16float',1,T.RENDER_ATTACHMENT|T.TEXTURE_BINDING),tex(w,h,'depth32float',4,T.RENDER_ATTACHMENT),tex(w,h,'rgba16float',4,T.RENDER_ATTACHMENT)]
 bindings[7]=targets[0].createView();depthView=targets[1].createView();msaaView=targets[2].createView();post=group(film,[0,7,8])
 }
 const strength=active?field.value/100:0
 const initial=restart
 const wake=initial||strength!==lastStrength||sx!==x||sy!==+gap.value
 if(wake){resting=false;dirty=true}
 const lens=[w,h,overhead,zoom,focus.value,paused,resting].join(':')
 if(!initial && (resting||paused) && lens===lastView)return
 lastView=lens
 if(restart){carry=0;q.writeBuffer(g[0],0,init);restart=false;shadowDirty=true;sx=0;sy=dense?7:5}
 carry+=paused||resting?0:initial?2:dt*2600
 const n=Math.min(limit,Math.floor(carry/2)*2);carry-=n
 for(let i=0;i<n;i++){
 const dx=approach(0,x-sx,.027),dy=approach(0,+gap.value-sy,.012)
 sx+=dx;sy+=dy
 const base=i*strideF32
 values[base]=sx;values[base+1]=sy;values[base+2]=strength;values[base+3]=dx/tick
 values[base+4]=dy/tick;values[base+5]=i&1;values[base+6]=dx!==0||dy!==0?1:0;values[base+7]=i===n-1?1:0
 values[base+8]=w;values[base+9]=h;values[base+10]=halfDepth;values[base+11]=tick
 }
 if(n){q.writeBuffer(params,0,values,0,n*strideF32);shadowDirty=true}
 const height=Math.min(overhead?(dense?26:13):Math.max(14,sy+6),65*h/w)/zoom
 uniData[0]=sx;uniData[1]=sy;uniData[2]=strength;uniData[3]=overhead?1:0
 uniData[4]=height*w/h;uniData[5]=height;uniData[6]=+focus.value;uniData[7]=sy*.5
 uniData[8]=w;uniData[9]=h;uniData[10]=halfDepth;uniData[11]=tick
 q.writeBuffer(uni,0,uniData)
 const e=d.createCommandEncoder()
 if(n&&dirty){e.clearBuffer(links);e.clearBuffer(bindings[12]);dirty=false;lastStrength=strength}
 for(let i=0;i<n;i++){
 e.clearBuffer(heads)
 const pass=e.beginComputePass()
 const pair=steps[i]
 pass.setPipeline(bin);pass.setBindGroup(0,pair[0]);pass.dispatchWorkgroups(wg)
 pass.setPipeline(solve);pass.setBindGroup(0,pair[1]);pass.dispatchWorkgroups(wg)
 pass.end()
 }
 if(n)e.copyBufferToBuffer(heads,cells*4,activity,0,4)
 function draw(pipe,bg,z,depthStoreOp,colors){
 const pass=e.beginRenderPass({colorAttachments:colors,depthStencilAttachment:depthAttachment(z,depthStoreOp)})
 pass.setPipeline(pipe);pass.setBindGroup(0,bg);pass.setVertexBuffer(0,mesh)
 pass.draw(ball,count);if(!dense&&!colors.length)pass.draw(vertCount-start,1,start);if(colors.length)pass.draw(vertCount-ball,1,ball)
 pass.end()
 }
 if(shadowDirty){draw(shadow,shadowGroup,sm,'store',[]);shadowDirty=false}
 draw(scene,sceneGroup,depthView,'discard',[{...color(msaaView),resolveTarget:bindings[7],storeOp:'discard'}])
 const pass=e.beginRenderPass({colorAttachments:[color(ctx.getCurrentTexture().createView())]})
 pass.setPipeline(film);pass.setBindGroup(0,post);pass.draw(3);pass.end()
 q.submit([e.finish()])
 elapsedTicks+=n;frames++;if(now-since>700||resting||paused){const nextStats=count.toLocaleString()+' filings  /  '+(paused?'Paused':resting?'Settled':(elapsedTicks*tick*1000/(now-since)).toFixed(2)+'× time  /  '+Math.round(frames*1000/(now-since))+' FPS');if(nextStats!==lastStats)statsEl.textContent=lastStats=nextStats;elapsedTicks=0;frames=0;since=now}
 // Keep one GPU frame in flight. In particular, never accumulate stale drag commands.
 inFlight=true
 const ready=n?activity.mapAsync(GPUMapMode.READ).then(()=>{
 const awake=new Uint32Array(activity.getMappedRange())[0]
 activity.unmap()
 resting=awake===0
 }):Promise.resolve()
 Promise.all([ready,q.onSubmittedWorkDone()]).then(()=>{
 inFlight=false
 if(destroyed||document.hidden)return
 const curLens=[w,h,overhead,zoom,focus.value,paused,resting].join(':')
 if(pendingWake||(!resting&&!paused)||curLens!==lastView){
 rafId=requestAnimationFrame(frame)
 }
 },err=>{inFlight=false;if(!destroyed)fail(err)})
 }
 if(!document.hidden)rafId=requestAnimationFrame(frame)
}
run().catch(fail)
