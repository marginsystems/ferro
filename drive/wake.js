import * as T from 'three'
export function wake(scene) {
  const count=3600
  const geometry=new T.BufferGeometry()
  const positions=new T.BufferAttribute(new Float32Array(count*3),3)
  const colors=new T.BufferAttribute(new Float32Array(count*3),3)
  const salt=new Float32Array(count*3)
  for(let i=0;i<count;i++){
    const lum=Math.random()**4*2+.02
    colors.setXYZ(i,lum,lum*.82,lum*.63)
    salt.set([Math.random(),Math.random(),Math.random()],3*i)
  }
  geometry.setAttribute('position',positions)
  geometry.setAttribute('color',colors)
  const cloud=new T.Points(geometry,new T.PointsMaterial({size:.025,vertexColors:true}))
  cloud.frustumCulled=false
  scene.add(cloud)
  return function update(t,p,speed,lateral,charge,height){
    cloud.visible=speed>1&&height<.25
    if(!cloud.visible)return
    for(let i=0;i<count;i++){
      const side=i%2===0?1:-1
      const life=(salt[3*i]+t*1.5)%1
      const a=salt[3*i+1],b=salt[3*i+2]
      const x=side*(.87+b*.25+life*a*1.7)
      const y=life*(1-life)*b*(1.65+charge*4+Math.abs(lateral)*.09)
      const z=1.33+life*(.4+speed*.3)*(.6+.5*b)
      positions.setXYZ(i,p.x+x-life*lateral*.18,p.y-.3+y,p.z+z)
    }
    positions.needsUpdate=true
  }
}
