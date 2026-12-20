import * as T from 'three'

// The upper return run is tucked under the ceramic fairing.
export function track(shoe,side){
 const drum=new T.MeshStandardMaterial({color:0x363339,metalness:.69,roughness:.57})
 const link=new T.MeshStandardMaterial({color:0x514947,metalness:.72,roughness:.52})
 const rim=new T.MeshStandardMaterial({color:0xcabca8,metalness:.74,roughness:.48})
 const bronze=new T.MeshStandardMaterial({color:0xb75b28,metalness:.7,roughness:.45})
 const rollers=[]
 for(let i=-2;i<=2;i++){
  const rotor=new T.Group()
  rotor.position.set(0,-.32,i*.257);shoe.add(rotor)
  const wheel=(x,rad,width,m,n=24)=>{
   const g=new T.CylinderGeometry(rad,rad,width,n).rotateZ(Math.PI/2)
   const mesh=new T.Mesh(g,m)
   mesh.position.x=x*side;rotor.add(mesh);mesh.castShadow=mesh.receiveShadow=true
  }
  wheel(0,.139,.34,drum);wheel(.17,.108,.024,rim);wheel(.185,.084,.012,drum)
  wheel(.202,.049,.034,i===2?bronze:rim,6)
  rollers.push(rotor)
 }
 const count=38,rad=.157,flat=1.028,bend=Math.PI*rad,loop=2*(flat+bend)
 const plates=new T.InstancedMesh(new T.BoxGeometry(.422,.039,.076),link,count)
 const ribs=new T.InstancedMesh(new T.BoxGeometry(.41,.022,.022),rim,count)
 const pins=new T.InstancedMesh(new T.CylinderGeometry(.022,.022,.447,7).rotateZ(1.571),drum,count)
 for(const m of [plates,ribs,pins]){
  m.frustumCulled=false;m.receiveShadow=m.castShadow=true;shoe.add(m)
 }
 const d=new T.Object3D()
 return distance=>{
  for(const r of rollers)r.rotation.x=-distance/rad
  for(let i=0;i<count;i++){
   const u=T.MathUtils.euclideanModulo(distance+i*loop/count,loop)
   const half=u%(flat+bend),dir=u<flat+bend?1:-1
   const a=Math.max(0,(half-flat)/rad)
   const z=dir*(Math.min(flat,half)-flat/2+rad*Math.sin(a))
   d.rotation.x=dir===1?-a:Math.PI-a
   d.position.set(0,-.32-dir*rad*Math.cos(a),z)
   d.updateMatrix();plates.setMatrixAt(i,d.matrix);pins.setMatrixAt(i,d.matrix)
   d.translateY(-.026);d.updateMatrix();ribs.setMatrixAt(i,d.matrix)
  }
  for(const m of [plates,ribs,pins])m.instanceMatrix.needsUpdate=true
 }
}
