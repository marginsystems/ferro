import {track} from './tracks.js'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Surveyor F-01. All dimensions in metres. Each suspended corner has its own
// hardpoint frame, twin trailing links and articulated magnetic shoe.
export function createVehicle() {
  const hull = new THREE.Group()
  hull.name = 'F-01'
  const material = (color, metalness, roughness) => new THREE.MeshStandardMaterial({color, metalness, roughness})
  const shell = material(0xf0e5d0,.14,.39)
  const trim = material(0xc5bca9,.22,.4)
  const alloy = material(0x898786,.72,.31)
  const nickel = material(0xe1dace,.85,.19)
  const base = material(0x302e2b,.6,.36)
  const black = material(0x16171a,.27,.56)
  const copper = material(0xdb8047,.71,.27)
  const signal = material(0xed511b,.24,.38)
  const amber = material(0xf88e36,.2,.33)
  amber.emissive.set(0xff5209)
  const V = (x,y,z) => new THREE.Vector3(x,y,z)
  const up = V(0,1,0)
  const sets = new Map()
  const corners = []
  // Bake static assemblies into one mesh per finish and pivot.
  function part(frame, geo, finish) {
    let bins=sets.get(frame)
    if (!bins) sets.set(frame,bins=new Map())
    if (!bins.has(finish)) bins.set(finish,[])
    const g=geo.index ? geo.toNonIndexed() : geo
    g.deleteAttribute('uv')
    bins.get(finish).push(g)
  }
  function block(f,m,x,y,z,w,h,d,r=0) {
    const g=r ? new RoundedBoxGeometry(w,h,d,1,r) : new THREE.BoxGeometry(w,h,d)
    part(f,g.translate(x,y,z),m)
  }
  function rod(f,m,a,b,r,n=12) {
    const p=V(...a), q=V(...b), dir=q.clone().sub(p)
    const g=new THREE.CylinderGeometry(r,r,dir.length(),n)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up,dir.normalize()))
    p.lerp(q,.5)
    part(f,g.translate(p.x,p.y,p.z),m)
  }
  function bolt(f,x,y,z,r=.011){
    rod(f,base,[x,y-.005,z],[x,y+.002,z],r)
    rod(f,alloy,[x,y+.001,z],[x,y+.005,z],r*.68,6)
  }
  function cable(f,m,r,...points) {
    part(f,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(a=>V(...a))),16,r,8,false),m)
  }
  function label(f,x,y,z,w,d,text,ink='#201e1c') {
    const c=document.createElement('canvas')
    c.width=512;c.height=128
    const ctx=c.getContext('2d')
    ctx.font='bold 108px monospace'
    ctx.fillStyle=ink;ctx.textAlign='center'
    ctx.fillText(text,256,101,495)
    const map=new THREE.CanvasTexture(c)
    map.colorSpace=THREE.SRGBColorSpace
    map.anisotropy=8
    const decal=new THREE.Mesh(new THREE.PlaneGeometry(w,d),new THREE.MeshStandardMaterial({map,alphaTest:.45,roughness:.65}))
    decal.rotation.x=-Math.PI/2
    decal.position.set(x,y,z)
    f.add(decal)
  }

  // Tapered, panelized instrument spine. Each station gives z, half-width, roof height.
  const stations=[[-1.9,.12,.31],[-1.47,.156,.382],[-.87,.204,.469],[-.52,.224,.52],[.09,.245,.555],[.46,.253,.551],[1.36,.245,.485],[1.61,.20,.432]]
  function spine(a,b,m,offset) {
    const outline=([z,w,h])=>{
      w+=offset;h+=offset
      const y=.192+Math.max(0,-z-1.25)*.085
      return [[-w+.024,h], [w-.024,h], [w,h-.023],[w,y+.036],[w-.028,y],[-w+.028,y],[-w,y+.036],[-w,h-.023]]
        .map(([x,y])=>[x,y,z])
    }
    const A=outline(a),B=outline(b),v=[]
    for(let i=0;i<8;i++){
      const j=(i+1)%8
      v.push(...A[i],...B[i],...A[j], ...B[i],...B[j],...A[j])
      if(i>0 && i<7)v.push(...A[0],...A[i],...A[j],...B[0],...B[j],...B[i])
    }
    const geo=new THREE.BufferGeometry()
    geo.setAttribute('position',new THREE.Float32BufferAttribute(v,3))
    geo.computeVertexNormals();part(hull,geo,m)
  }
  for(let i=1;i<stations.length;i++){
    const a=stations[i-1],b=stations[i]
    spine(a,b,base,-.008)
    spine([a[0]+.003,a[1],a[2]],[b[0]-.003,b[1],b[2]],shell,0)
    for(const side of [-1,1]) bolt(hull,side*(b[1]-.043),b[2],b[0]-.026,.008)
  }
  block(hull,black,0,.281,-1.903,.19,.041,.015,.007)
  for (const s of [-1,1]) rod(hull,nickel,[s*.064,.28,-1.91],[s*.064,.28,-1.915],.012)
  label(hull,0,.557,.239,.37,.137,'F-01')
  block(hull,base,0,.193,.38,.396,.092,2.45,.03)
  block(hull,copper,0,.549,.962,.12,.087,1.01,.018)
  for(let i=0;i<12;i++)block(hull,alloy,0,.591,.5+i*.08,.122,.011,.011,.004)
  // Paired radiator cassettes with folded fins and exposed coolant headers.
  for(const s of [-1,1]){
    const x=s*.282
    block(hull,base,x,.465,1.055,.442,.119,.969,.028)
    block(hull,black,x,.546,1.055,.412,.082,.952,.009)
    for(let j=-10;j<=10;j++) {
      const xx=x+j*.0195
      block(hull,base,xx,.61,1.055,.006,.135,.93)
      block(hull,alloy,xx,.677,1.055,.005,.003,.928)
    }
    for (const sign of [-1,1]){
      block(hull,alloy,x+sign*.211,.598,1.055,.012,.164,.958,.005)
      for(let j=0;j<5;j++)bolt(hull,x+sign*.21,.681,.61+j*.221,.006)
    }
    for(let j=0;j<4;j++){
      const yy=.495+.025*j
      rod(hull,copper,[x-.18,yy,1.545],[x+.18,yy,1.545],.009)
    }
    block(hull,base,x,.352,1.431,.392,.12,.17,.024)
    block(hull,amber,x,.356,1.517,.223,.015,.006)
    rod(hull,alloy,[s*.273,.356,-.57],[s*.273,.356,1.2],.033)
    cable(hull,copper,.024,[s*.245,.39,.155],[s*.328,.445,.27],[s*.344,.53,.405],[s*.342,.54,.607])
    cable(hull,copper,.018,[s*.24,.369,1.53],[s*.30,.382,1.591],[s*.394,.435,1.59],[s*.42,.485,1.52])
    for(const rear of [false,true]){
      const anchor=new THREE.Group(),shoe=new THREE.Group()
      anchor.position.set(s*.231,.27,rear?1.08:-.997)
      hull.add(anchor)
      shoe.position.set(s*.858,-.12,0)
      anchor.add(shoe)
      corners.push({anchor,shoe,s,rear,run:track(shoe,s)})
      const leftFront=!rear && s<0
      // Sacrificial black ceramic runner and sealed magnet vessel.
      block(shoe,black,0,-.098,0,.392,.104,1.373,.047)
      block(shoe,alloy,0,-.047,0,.4,.029,1.38,.014)
      block(shoe,shell,0,.048,0,.416,.179,1.412,.065)
      block(shoe,leftFront?signal:trim,0,.048,.089,.419,.183,.18,.029)
      for(const z of [-.32,.366]){
        block(shoe,base,0,.137,z,.32,.0025,.005)
        for(const side of [-1,1]){
          for(const dz of [-.028,.028])bolt(shoe,side*.133,.138,z+dz,.008)
        }
      }
      block(shoe,trim,0,.138,-.457,.218,.004,.156,.002)
      for(let i=0;i<6;i++)block(shoe,base,0,.141,-.508+i*.021,.138,.003,.008)
      for(const z of [-.57,.56])for(const sign of [-1,1])bolt(shoe,sign*.128,.138,z)
      if(rear){
        block(shoe,black,0,.051,.704,.227,.052,.01,.005)
        block(shoe,amber,0,.051,.710,.144,.012,.006)
        label(shoe,0,.14,.48,.202,.06,s<0?'03 L':'04 R')
      }
      // Triangulated suspension with machined collars, pins and retracting piston.
      for(const v of [-1,1]){
        for(const h of [-.079,.022]){
          rod(anchor,alloy,[s*.001,h,.33*v],[s*.825,h-.083,.182*v],.034,8)
          rod(anchor,alloy,[s*.004,h,.075*v],[s*.764,h-.076,.186*v],.027,8)
        }
        for(const [xx,zz,yy] of [[.074,.321,0],[.692,.19,-.074]]){
          rod(anchor,base,[s*xx,yy-.145,v*zz],[s*xx,yy+.074,v*zz],.048)
          bolt(anchor,s*xx,yy+.076,v*zz,.034)
        }
        rod(anchor,nickel,[s*.256,.072,.262*v],[s*.78,-.063,.18*v],.033)
        rod(anchor,base,[s*.035,.125,.297*v],[s*.421,.027,.237*v],.062)
        rod(anchor,copper,[s*.106,.106,.286*v],[s*.195,.083,.272*v],.065)
        rod(anchor,alloy,[s*.392,.034,.242*v],[s*.455,.018,.232*v],.069)
        rod(anchor,nickel,[s*.741,-.045,.188*v],[s*.82,-.064,.174*v],.051)
      }
      for(let j=-1;j<=1;j++)cable(anchor,j===1?copper:black,.019,[0,.03,.055*j],[s*.251,.05,.055*j],[s*.53,-.057,.055*j+.04],[s*.789,-.092,.055*j])
    }
  }
  for(const [frame,bins] of sets){
    for(const [finish,pieces] of bins){
      const mesh=new THREE.Mesh(mergeGeometries(pieces),finish)
      mesh.castShadow=mesh.receiveShadow=true
      frame.add(mesh)
      for(const piece of pieces)piece.dispose()
    }
  }
  hull.userData.shoes=corners.map(c=>c.shoe)
  hull.userData.update=state=>{
    corners.forEach(({anchor,shoe,s,run},i)=>{
      const t=state.feet[i]
      anchor.rotation.z=s*Math.asin(Math.max(-.45,Math.min(.45,(t.compression-.002)/.858)))
      shoe.rotation.z=-anchor.rotation.z
      shoe.rotation.x=t.slope-state.pitch
      run(t.travel)
    })
    amber.emissiveIntensity=state.power?(state.brake?4:1):.02
  }
  return hull
}
