import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import placements from './outcrops.json'
import sandColor from './scans/sand/Diffuse.jpg'
import sandNormal from './scans/sand/nor_gl.jpg'
import sandArm from './scans/sand/arm.jpg'
import wallColor from './scans/wall/Diffuse.jpg'
import wallNormal from './scans/wall/nor_gl.jpg'
import wallArm from './scans/wall/arm.jpg'

// A conservative top envelope for the flight assist, in metre cells.
// Only the central valley contains scanned geometry.
const span = 768
let tops = new Float32Array(span * span).fill(-Infinity)
function cell(x, z) {
  return Math.floor(x) + span / 2 + (Math.floor(z) + span / 2) * span
}
export function clearance(x, z) {
  if (Math.max(Math.abs(x), Math.abs(z)) >= span / 2 - 5) return -Infinity
  return tops[cell(x, z)]
}

const bitmapKeys = new Map()
const texUploadKey = (t) =>
  `${t.colorSpace}|${t.format}|${t.type}|${t.flipY}|${t.generateMipmaps}|${t.wrapS}|${t.wrapT}|${t.magFilter}|${t.minFilter}`
export function releaseOnUpload(tex) {
  if (!tex || tex.userData._rel) return
  tex.userData._rel = true
  const img = tex.image
  const key = texUploadKey(tex)
  if (img && typeof img.close === 'function') {
    let set = bitmapKeys.get(img)
    if (!set) bitmapKeys.set(img, (set = new Set()))
    set.add(key)
  }
  const prev = tex.onUpdate
  tex.onUpdate = (t) => {
    prev?.(t)
    t.onUpdate = null
    const cur = t.image
    if (cur && typeof cur.close === 'function') {
      const set = bitmapKeys.get(cur)
      if (set) {
        set.delete(key)
        if (set.size === 0) {
          bitmapKeys.delete(cur)
          cur.close()
        }
      } else {
        cur.close()
      }
    } else if (cur && cur.data && ArrayBuffer.isView(cur.data)) {
      cur.data = null
    }
  }
}
export function releaseMaterialTextures(m, trackTexture) {
  if (!m) return
  for (const key of [
    'map',
    'normalMap',
    'roughnessMap',
    'metalnessMap',
    'aoMap',
    'emissiveMap',
  ]) {
    const t = m[key]
    if (t) {
      releaseOnUpload(t)
      trackTexture?.(t)
    }
  }
}
export function releaseGeometry(geo) {
  if (!geo) return
  const idx = geo.index
  if (idx && !idx._rel) {
    idx._rel = true
    idx.onUpload(function () {
      this.array = null
    })
  }
  for (const attr of Object.values(geo.attributes)) {
    const buf = attr.isInterleavedBufferAttribute ? attr.data : attr
    if (buf && !buf._rel) {
      buf._rel = true
      buf.onUpload(function () {
        this.array = null
      })
    }
  }
}
export async function loadBitmapTexture(url, srgb = false) {
  let tex
  if (typeof createImageBitmap === 'function') {
    try {
      const blob = await (await fetch(url)).blob()
      const bitmap = await createImageBitmap(blob, {
        imageOrientation: 'flipY',
      })
      tex = new T.Texture(bitmap)
      tex.flipY = false
      tex.needsUpdate = true
    } catch {
      tex = await new T.TextureLoader().loadAsync(url)
      tex.flipY = true
    }
  } else {
    tex = await new T.TextureLoader().loadAsync(url)
    tex.flipY = true
  }
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.anisotropy = 16
  if (srgb) tex.colorSpace = T.SRGBColorSpace
  releaseOnUpload(tex)
  return tex
}

function dilateTops() {
  const dilated = new Float32Array(span * span).fill(-Infinity)
  for (let sz = 0; sz < span; sz++) {
    const row = sz * span
    for (let sx = 0; sx < span; sx++) {
      const y = tops[row + sx]
      if (y === -Infinity) continue
      const kMin = Math.max(-4, -sz),
        kMax = Math.min(4, span - 1 - sz)
      const jMin = Math.max(-4, -sx),
        jMax = Math.min(4, span - 1 - sx)
      for (let k = kMin; k <= kMax; k++) {
        const dRow = (sz + k) * span + sx
        const kk = k * k
        for (let j = jMin; j <= jMax; j++) {
          if (kk + j * j <= 17 && y > dilated[dRow + j]) dilated[dRow + j] = y
        }
      }
    }
  }
  tops = dilated
}

async function addScan(scene, finish, scans, id, disposables) {
  const bytes = scans[id]
  const { scene: source } = await new GLTFLoader().parseAsync(bytes.buffer, '')
  scans[id] = null
  if (
    bytes.byteOffset === 0 &&
    bytes.byteLength === bytes.buffer.byteLength &&
    bytes.buffer.transfer
  ) {
    try {
      bytes.buffer.transfer(0)
    } catch {}
  }
  const { geometry, material } = source.children[0]
  material.color.setRGB(0.58, 0.63, 0.76)
  material.metalness = 0
  material.normalScale.setScalar(1.08)
  material.roughness = 0.99
  finish(material, true)
  releaseMaterialTextures(material, (t) => disposables.textures.add(t))
  geometry.computeBoundingSphere()
  disposables.geometries.add(geometry)
  disposables.materials.add(material)
  const v = new T.Vector3()
  const vertices = geometry.attributes.position
  for (const [scan, x, y, z, angle, sx, sy, sz] of placements) {
    if (scan !== id) continue
    const mesh = new T.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.rotation.y = angle
    mesh.scale.set(sx, sy, sz)
    mesh.updateMatrix()
    mesh.updateMatrixWorld(true)
    mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = false
    mesh.castShadow = mesh.receiveShadow = true
    scene.add(mesh)
    for (let j = 0; j < vertices.count; j++) {
      v.fromBufferAttribute(vertices, j).applyMatrix4(mesh.matrix)
      if (Math.max(Math.abs(v.x), Math.abs(v.z)) >= span / 2)
        throw Error('Scan exceeds clearance grid')
      const i = cell(v.x, v.z)
      tops[i] = Math.max(tops[i], v.y)
    }
  }
  releaseGeometry(geometry)
}

export async function geology(scene, finish, disposables) {
  const scans = globalThis.ferroScans
  if (!scans || placements.some(([id]) => !scans[id]))
    throw Error('Missing cliff scan')
  const mapUrls = {
    sandColor,
    sandNormal,
    sandArm,
    wallColor,
    wallNormal,
    wallArm,
  }
  const maps = {}
  const scanPromise = Promise.all(
    scans.map((_, id) => addScan(scene, finish, scans, id, disposables))
  ).then(() => {
    delete globalThis.ferroScans
    dilateTops()
  })
  const mapPromise = Promise.all(
    Object.entries(mapUrls).map(async ([name, url]) => {
      const t = await loadBitmapTexture(url, name.endsWith('Color'))
      disposables.textures.add(t)
      maps[name] = { value: t }
    })
  )
  await Promise.all([scanPromise, mapPromise])
  return maps
}

// Both the captured rock and the sculpted substrate share one mineral
// field in metres. No texture restarts at the edge of a scan.
export const weathering = `
uniform sampler2D veinNoise;
const vec3 duneColor=vec3(.068,.069,.075);
float oxide(vec3 point){
  vec2 plane=vec2(point.x+.57*point.z,point.y+.13*point.x-.09*point.z);
  float seam=texture2D(veinNoise,plane*vec2(.008,.048)).g;
  float chip=texture2D(veinNoise,plane*.127+point.zy*.044).r;
  return smoothstep(.49,.69,.76*seam+.24*chip);
}
vec3 stain(float amount){
  return mix(vec3(.78,.91,1.1),vec3(1.44,.83,.61),amount);
}
vec3 aerial(vec3 color,vec3 offset,vec3 sunDirection){
  float haze=1.-exp(-length(offset)*.00033);
  float scatter=pow(max(dot(normalize(offset),sunDirection),0.),9.);
  return mix(color,vec3(.151,.151,.161)+vec3(.27,.19,.14)*scatter,haze);
}
`
export const surfaceInputs = `
${weathering}
uniform vec3 exhaustA,exhaustB;
uniform float exhaustPower;
uniform sampler2D sandColor,sandNormal,sandArm,wallColor,wallNormal,wallArm;
// Project sediment on each plane. Transform tangent detail to its world
// basis before blending so a flat normal leaves the landform unchanged.
void stratumGrad(vec2 uv,vec2 dx,vec2 dy,vec3 tangent,vec3 bitangent,float weight,
 inout vec3 color,inout vec3 perturb,inout vec2 arm){
  color+=textureGrad(wallColor,uv,dx,dy).rgb*weight;
  vec2 xy=textureGrad(wallNormal,uv,dx,dy).rg*2.-1.;
  perturb+=(xy.x*tangent+xy.y*bitangent)*weight;
  arm+=textureGrad(wallArm,uv,dx,dy).rg*weight;
}
`
export const strata = `
vec3 n=inverseTransformDirection(normal,viewMatrix);
// Keep the scanned fracture detail stronger than the regular grid diagonals.
vec3 planeNormal=normalize(cross(dFdx(worldP),dFdy(worldP)));
n=normalize(mix(n,planeNormal,.14*smoothstep(.36,.98,rock)));
const vec3 X=vec3(1,0,0),Y=vec3(0,1,0),Z=vec3(0,0,1);
float vein=texture2D(veinNoise,worldP.xz*.008+worldP.yy*.009).r-.5;
float crag=smoothstep(.035,.33,rock*(1.+vein)+max(.0,.79-n.y));
// Compute screen-space gradients outside branches for bit-identical quad filtering.
vec3 uvw=worldP/1.83;
vec3 duvwX=dFdx(uvw),duvwY=dFdy(uvw);
vec3 block=uvw*.127+vein*.46;
block.y+=.19*block.x-.14*block.z;
vec3 dblkX=dFdx(block),dblkY=dFdy(block);
vec2 uvFaults=worldP.xy*.041+worldP.zy*.032;
vec2 dFaultsX=dFdx(uvFaults),dFaultsY=dFdy(uvFaults);
vec2 oxPlane=vec2(worldP.x+.57*worldP.z,worldP.y+.13*worldP.x-.09*worldP.z);
vec2 uvSeam=oxPlane*vec2(.008,.048);
vec2 dSeamX=dFdx(uvSeam),dSeamY=dFdy(uvSeam);
vec2 uvChip=oxPlane*.127+worldP.zy*.044;
vec2 dChipX=dFdx(uvChip),dChipY=dFdy(uvChip);
vec2 uvSand=worldP.xz/30.;
vec2 dSandX=dFdx(uvSand),dSandY=dFdy(uvSand);
vec2 uvGrit=worldP.xz*.16;
vec2 dGritX=dFdx(uvGrit),dGritY=dFdy(uvGrit);
float wind=dot(worldP.xz,vec2(.68,1.))+.58*sin(worldP.x*.9)+.9*vein;
float phase=wind*34.;
float micro=sin(phase)*(1.-smoothstep(.4,3.,fwidth(phase)));
vec3 rockBase=vec3(0.),bump=vec3(0.);
vec2 stoneAR=vec2(0.);
float iron=0.,fractureLight=0.;
if(crag>0.){
  vec3 w=pow(abs(n),vec3(4.));
  w/=w.x+w.y+w.z;
  vec3 wall=vec3(0.);
  stratumGrad(uvw.zy,duvwX.zy,duvwY.zy,Z,Y,w.x,wall,bump,stoneAR);
  stratumGrad(uvw.xz,duvwX.xz,duvwY.xz,X,Z,w.y,wall,bump,stoneAR);
  stratumGrad(uvw.xy,duvwX.xy,duvwY.xy,X,Y,w.z,wall,bump,stoneAR);
  // Broader fracture detail remains visible after the metre-scale maps mip out.
  // Offset layers along the local bedding so a repeating texture cannot
  // draw a continuous straight stripe down a tall wall.
  vec3 fracture=vec3(0.),tint=vec3(0.);
  vec2 coarseAR=vec2(0.);
  stratumGrad(block.zy,dblkX.zy,dblkY.zy,Z,Y,w.x,tint,fracture,coarseAR);
  stratumGrad(block.xz,dblkX.xz,dblkY.xz,X,Z,w.y,tint,fracture,coarseAR);
  stratumGrad(block.xy,dblkX.xy,dblkY.xy,X,Y,w.z,tint,fracture,coarseAR);
  wall=mix(wall,tint,.57);
  bump=.64*bump+fracture*.94;
  stoneAR=mix(stoneAR,coarseAR,.32);
  float layer=sin(worldP.y*.83+.078*worldP.x+vein*14.+2.*sin(worldP.z*.09));
  float faults=textureGrad(veinNoise,uvFaults,dFaultsX,dFaultsY).g-.5;
  float seam=textureGrad(veinNoise,uvSeam,dSeamX,dSeamY).g;
  float chip=textureGrad(veinNoise,uvChip,dChipX,dChipY).r;
  iron=smoothstep(.49,.69,.76*seam+.24*chip);
  fractureLight=clamp(.45+2.*(tint.r-.24)+.48*faults,.0,1.);
  rockBase=(vec3(.012,.012,.016)+mix(wall,vec3(.19,.11,.075),.29)*vec3(.19,.32,.46))*(.89+.53*vein+.06*layer)*stain(iron);
}
vec3 sandBase=vec3(0.);
vec2 sandAR=vec2(0.),ripple=vec2(0.);
if(crag<1.){
  vec3 sandRGB=textureGrad(sandColor,uvSand,dSandX,dSandY).rgb;
  sandAR=textureGrad(sandArm,uvSand,dSandX,dSandY).rg;
  ripple=textureGrad(sandNormal,uvSand,dSandX,dSandY).rg*2.-1.;
  float grit=textureGrad(veinNoise,uvGrit,dGritX,dGritY).g-.5;
  sandBase=duneColor*(.53+dot(sandRGB,vec3(.52))+.14*vein+.09*micro+.58*grit);
}
vec2 ar=mix(sandAR,stoneAR,crag);
vec3 base=mix(sandBase,rockBase,crag)*mix(.77,1.,ar.x);
vec3 detail=mix(vec3(ripple.x+.025*micro,0.,ripple.y+.022*micro)*.34,bump*.58,crag);
vec3 mapped=normalize(n+detail-n*dot(detail,n));
vec3 bakedLight=texture2D(baked,atlas).rgb;
bakedLight*=bakedLight*6.;
vec3 offset=worldP-shipPos;
float radiusFromAxis=length(offset-key*dot(offset,key));
float sw=(1.-smoothstep(4.,6.,radiusFromAxis))*smoothstep(.18,.47,bakedLight.r);
float shadow=sw>0.?mix(1.,getShadowMask(),sw):1.;
float occlusion=exp(-dot(offset,offset)*.069);
vec3 viewDir=normalize(cameraPosition-worldP);
vec3 halfDir=normalize(viewDir+key);
float rough=mix(clamp(ar.y,.25,1.),clamp(.84-.42*fractureLight+.16*(ar.y-.7),.35,.8),crag);
float facing=max(.0,dot(n,key));
float lit=max(.0,dot(mapped,key));
float visibility=smoothstep(.16,.43,bakedLight.r);
float fill=dot(bakedLight,vec3(.2126,.7152,.0722));
bakedLight=mix(bakedLight,mix(bakedLight,vec3(fill),.6)*1.37,1.-visibility);
// Only modulate the existing direct light. Keep sky and bounced light in shadow.
bakedLight*=1.+visibility*clamp((lit-facing)/(.16+facing),-.82,1.4);
float sheen=pow(max(dot(mapped,halfDir),0.),mix(115.,24.,rough));
float grazing=pow(1.-clamp(dot(viewDir,mapped),.0,1.),3.);
vec3 glint=vec3(1.,.71,.37)*sheen*(.24+1.32*grazing)*(.97-.54*rough)*visibility;
// Forward scattering from dry grains on convex sunlit lips. Reuse
// irradiance and the ship mask, so occluded crests do not glow.
float forwardLight=pow(max(dot(-viewDir,key),0.),3.);
float rim=crest*visibility*sqrt(forwardLight)*grazing;
glint+=vec3(1.,.87,.55)*rim*(1.0-.56*crag);
if(crag>0.){
  float edge=smoothstep(.35,1.,crest)*(.18+.82*iron)*pow(1.-clamp(dot(viewDir,n),0.,1.),2.);
  glint+=fractureLight*.56*crag*visibility*vec3(.74,.52,.27)*edge*(.06+sheen)*(.6+iron);
}
outgoingLight=(base+glint)*bakedLight*(.29+.71*shadow)*(1.-.67*occlusion);
// Lift shaded rock detail according to the baked sky and indirect irradiance.
outgoingLight+=base*bakedLight*(1.-visibility)*(.43+crag*(.66+.32*dot(mapped,Y)));
// Direct plume irradiance and a softer first bounce on adjacent rock.
vec3 toA=exhaustA-worldP,toB=exhaustB-worldP;
float a2=dot(toA,toA), b2=dot(toB,toB);
float spill=max(dot(mapped,toA),0.)*inversesqrt(a2+.1)/(2.+a2)
           +max(dot(mapped,toB),0.)*inversesqrt(b2+.1)/(2.+b2);
float bounce=.16*exp(-.022*min(a2,b2));
outgoingLight+=base*vec3(.16,.43,1.)*exhaustPower*(spill+bounce);
outgoingLight=aerial(outgoingLight,worldP-cameraPosition,key);
`
