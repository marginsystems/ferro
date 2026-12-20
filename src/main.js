const shader = `/*WGSL*/`
const $=id=>document.getElementById(id)
const canvas=document.querySelector('canvas'), field=$('field'), gap=$('gap'), focus=$('focus')
const fail=e=>{console.error(e);$('error').textContent=String(e.message||e)}
const dense=location.hash!=='#thin'
$('sample').textContent=dense?'Deep bed':'Thin bed'
$('sample').onclick=()=>{location.hash=dense?'thin':'deep';location.reload()}
let active=true,paused=false,x=0,zoom=1,restart=true
function labels(){
 for(const [el,label] of [[field,field.value+'%'],[gap,(gap.value*.64).toFixed(1)+' mm'],[focus,(focus.value*.64).toFixed(1)+' mm']])el.previousElementSibling.value=label
 $('power').textContent=active?'Field on':'Field off'
 $('power').setAttribute('aria-pressed',active)
 $('pause').textContent=paused?'Resume':'Pause'
}
$('power').onclick=()=>{active=!active;labels()}
$('pause').onclick=()=>{paused=!paused;labels()}
$('reset').onclick=()=>{active=restart=true;paused=false;x=0;zoom=1;field.value=90;gap.value=17;focus.value=6;labels()}
document.addEventListener("pointerup",e=>{if(e.target.matches("button"))e.target.blur()});document.oninput=labels;labels()
document.onkeydown=e=>{
 if(e.key===" "&&!e.target.matches("button:focus-visible")){e.preventDefault();if(!e.repeat)$('power').click()}
 if(e.key.toLowerCase()==='h')document.body.classList.toggle('hide')
}
canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId)
canvas.onpointermove=e=>{
 if(!canvas.hasPointerCapture(e.pointerId))return
 const s=35/zoom/innerHeight
 x=Math.max(-20,Math.min(20,x+e.movementX*s))
 gap.value=Number(gap.value)-e.movementY*s;labels()
}
canvas.onwheel=e=>zoom=Math.min(2.5,Math.max(.92,zoom*Math.exp(-e.deltaY*.001)))
function randomSource(){
 let n=90210;return ()=>((n=Math.imul(1664525,n)+1013904223>>>0)/4294967296)
}
function seed(){
 const r=randomSource(),data=[]
 for(let y=0;y<(dense?7:5);y++)for(let z=0;z<(dense?19:3);z++)for(let i=0;i<69;i++){
 data.push(i*1.03-35+r()*.07,.54+y*1.04+r()*.05,z*1.03-(dense?9.3:1.05)+r()*.09,.372+r()*.14,0,0,0,0)
 }
 return new Float32Array(data)
}
function geometry(){
 const verts=[],r=randomSource()
 const norm=a=>a.map(x=>x/Math.hypot(...a))
 const sub=(a,b)=>a.map((x,i)=>x-b[i])
 const mid=(a,b)=>norm(a.map((x,i)=>x+b[i]))
 function tri(a,b,c,k=0){
 const [x,y,z]=sub(b,a),[l,m,n]=sub(c,a)
 let normal=norm([y*n-z*m,z*l-x*n,x*m-y*l])
 if(!k&&normal.reduce((s,v,i)=>s+a[i]*v,0)<0)normal=normal.map(v=>-v)
 for(const p of [a,b,c])verts.push(...p,...normal.map((v,i)=>k?v:.92*v+.08*p[i]),k)
 }
 function split(a,b,c,d){
 if(!d){
 const chip=p=>p.map(v=>v*(.954+.13*Math.sin(p[0]*39+p[1]*41+p[2]*73)))
 tri(chip(a),chip(b),chip(c));return
 }
 const u=mid(a,b),v=mid(b,c),w=mid(c,a)
 for(const t of [[a,u,w],[b,v,u],[c,w,v],[u,v,w]])split(...t,d-1)
 }
 for(const i of [-1,1])for(const j of [-1,1])for(const k of [-1,1])split([i,0,0],[0,j,0],[0,0,k],2)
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
 if(dense)gap.min=7;
 const adapter=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'})
 if(!adapter)throw Error('WebGPU unavailable. Open in desktop Chrome with hardware acceleration enabled.')
 const d=await adapter.requestDevice(),q=d.queue
 d.onuncapturederror=e=>fail(e.error);d.lost.then(e=>fail('Device lost. Reload the lab. '+e.message))
 const ctx=canvas.getContext('webgpu'),format=navigator.gpu.getPreferredCanvasFormat()
 ctx.configure({device:d,format})
 const module=d.createShaderModule({code:shader})
 const errors=(await module.getCompilationInfo()).messages.filter(m=>m.type==='error')
 if(errors.length)throw Error(errors.map(m=>m.lineNum+' '+m.message).join('\n'))
 const U=GPUBufferUsage,T=GPUTextureUsage
 function buffer(size,usage){return d.createBuffer({size,usage:usage|U.COPY_DST})}
 const init=seed(),count=init.length/8,uni=buffer(48,U.UNIFORM)
 const g=[0,1].map(()=>buffer(init.byteLength,U.STORAGE|U.COPY_SRC))
 const heads=buffer(36*16*14*4,U.STORAGE),links=buffer(count*4,U.STORAGE)
 const {ball,start,data}=geometry(),mesh=buffer(data.byteLength,U.VERTEX);q.writeBuffer(mesh,0,data)
 const tex=(width,height,format,sampleCount=1)=>d.createTexture({sampleCount,size:[width,height],format,usage:T.RENDER_ATTACHMENT|T.TEXTURE_BINDING})
 const sm=tex(4096,4096,'depth32float').createView()
 const bindings=[uni,g[0],g[1],heads,links,sm,d.createSampler({compare:'less-equal',minFilter:'linear',magFilter:'linear'}),null,d.createSampler({minFilter:'linear',magFilter:'linear'})]
 function group(pipe,ids){
 return d.createBindGroup({layout:pipe.getBindGroupLayout(0),entries:ids.map(binding=>({binding,resource:binding<5?{buffer:bindings[binding]}:bindings[binding]}))})
 }
 const compute=entryPoint=>d.createComputePipeline({layout:'auto',compute:{module,entryPoint}})
 const bin=compute('bin'),solve=compute('solve')
 const buffers=[{arrayStride:28,attributes:['float32x3','float32x3','float32'].map((format,i)=>({shaderLocation:i,format,offset:12*i}))}]
 function render(vertex,fragment,target){
 return d.createRenderPipeline({layout:'auto',multisample:{count:vertex==='camera'?4:1},vertex:{module,entryPoint:vertex,buffers:vertex==='screen'?[]:buffers},
 ...(fragment&&{fragment:{module,entryPoint:fragment,targets:[{format:target}]}}),
 ...(vertex!=='screen'&&{depthStencil:{format:'depth32float',depthWriteEnabled:true,depthCompare:'less'}})})
 }
 const shadow=render('depth'),scene=render('camera','shade','rgba16float'),film=render('screen','film',format)
 const sceneGroup=group(scene,[0,1,5,6]),shadowGroup=group(shadow,[0,1])
 const steps=[0,1].map(i=>{
 bindings[1]=g[i];bindings[2]=g[1-i]
 return [group(bin,[1,3,4]),group(solve,[0,1,2,3,4])]
 })
 let targets=[],post,prev=performance.now(),since=prev,frames=0,sx=0,sy=dense?8:5.5,carry=0
 const depthAttachment=view=>({view,depthLoadOp:'clear',depthStoreOp:'store',depthClearValue:1})
 const color=view=>({view,loadOp:'clear',storeOp:'store',clearValue:[.002,.0017,.0015,-20]})
 function frame(now){
 const dt=Math.max(0,Math.min(1/30,(now-prev)/1000));prev=now
 const scale=Math.min(devicePixelRatio,d.limits.maxTextureDimension2D/innerWidth,d.limits.maxTextureDimension2D/innerHeight)
 const w=Math.max(1,Math.floor(innerWidth*scale)),h=Math.max(1,Math.floor(innerHeight*scale))
 if(!post||canvas.width!==w||canvas.height!==h){
 canvas.width=w;canvas.height=h;targets.forEach(t=>t.destroy())
 targets=[tex(w,h,'rgba16float'),tex(w,h,'depth32float',4),tex(w,h,'rgba16float',4)]
 bindings[7]=targets[0].createView();post=group(film,[0,7,8])
 }
 if(restart){q.writeBuffer(g[0],0,init);restart=false;sx=0;sy=dense?8:5.5}
 carry+=paused?0:dt*480
 const n=Math.min(16,Math.floor(carry/2)*2);carry-=n
 const approach=(a,b)=>a+Math.max(-.045*n,Math.min(.045*n,b-a))
 const old=sx;sx=approach(sx,x);sy=Math.min(sy+.007*n,approach(sy,+gap.value))
 const height=Math.min(Math.max(25,sy+7),65*h/w)/zoom
 q.writeBuffer(uni,0,new Float32Array([sx,sy,active?field.value/100:0,n?(sx-old)/(n*.00032):0,height*w/h,height,+focus.value,sy*.5,w,h,dense?9.9:1.88,.00032]))
 const e=d.createCommandEncoder()
 for(let i=0;i<n;i++){
 e.clearBuffer(heads)
 const pass=e.beginComputePass()
 for(const [k,p] of [bin,solve].entries()){
 pass.setPipeline(p);pass.setBindGroup(0,steps[i%2][k]);pass.dispatchWorkgroups(Math.ceil(count/128))
 }
 pass.end()
 }
 function draw(pipe,bg,z,colors){
 const pass=e.beginRenderPass({colorAttachments:colors,depthStencilAttachment:depthAttachment(z)})
 pass.setPipeline(pipe);pass.setBindGroup(0,bg);pass.setVertexBuffer(0,mesh)
 pass.draw(ball,count);if(!dense&&!colors.length)pass.draw(data.length/7-start,1,start);if(colors.length)pass.draw(data.length/7-ball,1,ball)
 pass.end()
 }
 draw(shadow,shadowGroup,sm,[]);draw(scene,sceneGroup,targets[1].createView(),[{...color(targets[2].createView()),resolveTarget:bindings[7],storeOp:'discard'}])
 const pass=e.beginRenderPass({colorAttachments:[color(ctx.getCurrentTexture().createView())]})
 pass.setPipeline(film);pass.setBindGroup(0,post);pass.draw(3);pass.end()
 q.submit([e.finish()])
 frames++;if(now-since>700){$('stats').textContent=count.toLocaleString()+' grains   /   '+Math.round(frames*1000/(now-since))+' FPS';frames=0;since=now}
 requestAnimationFrame(frame)
 }
 requestAnimationFrame(frame)
}
run().catch(fail)
