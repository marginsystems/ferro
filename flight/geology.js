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
const span = 768,
  tops = new Float32Array(span * span).fill(-Infinity)
function cell(x, z) {
  return Math.floor(x) + span / 2 + (Math.floor(z) + span / 2) * span
}
export function clearance(x, z) {
  if (Math.max(Math.abs(x), Math.abs(z)) >= span / 2 - 5) return -Infinity
  const i = cell(x, z)
  let y = -Infinity
  for (let k = -4; k <= 4; k++)
    for (let j = -4; j <= 4; j++) {
      if (k * k + j * j <= 17) y = Math.max(y, tops[i + k * span + j])
    }
  return y
}

async function addScan(scene, finish, bytes, id) {
  const { scene: source } = await new GLTFLoader().parseAsync(bytes.buffer, '')
  const { geometry, material } = source.children[0]
  material.color.setRGB(0.58, 0.63, 0.76)
  material.metalness = 0
  material.normalScale.setScalar(1.08)
  material.roughness = 0.99
  finish(material, true)
  const patches = new Map(),
    o = new T.Object3D(),
    v = new T.Vector3()
  const vertices = geometry.attributes.position
  for (const [scan, x, y, z, angle, sx, sy, sz] of placements) {
    if (scan !== id) continue
    o.position.set(x, y, z)
    o.rotation.y = angle
    o.scale.set(sx, sy, sz)
    o.updateMatrix()
    const patch = [Math.floor(x / 120), Math.floor(z / 150)].join('/')
    if (!patches.has(patch)) patches.set(patch, [])
    patches.get(patch).push(o.matrix.clone())
    for (let j = 0; j < vertices.count; j++) {
      v.fromBufferAttribute(vertices, j).applyMatrix4(o.matrix)
      if (Math.max(Math.abs(v.x), Math.abs(v.z)) >= span / 2)
        throw Error('Scan exceeds clearance grid')
      const i = cell(v.x, v.z)
      tops[i] = Math.max(tops[i], v.y)
    }
  }
  for (const instances of patches.values()) {
    const mesh = new T.InstancedMesh(geometry, material, instances.length)
    instances.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
    mesh.castShadow = mesh.receiveShadow = true
    scene.add(mesh)
  }
}

export async function geology(scene, finish) {
  const scans = globalThis.ferroScans
  if (!scans || placements.some(([id]) => !scans[id]))
    throw Error('Missing cliff scan')
  await Promise.all(scans.map((bytes, id) => addScan(scene, finish, bytes, id)))
  delete globalThis.ferroScans
  const maps = {
    sandColor,
    sandNormal,
    sandArm,
    wallColor,
    wallNormal,
    wallArm,
  }
  await Promise.all(
    Object.entries(maps).map(async ([name, url]) => {
      const t = await new T.TextureLoader().loadAsync(url)
      t.wrapS = t.wrapT = T.RepeatWrapping
      t.anisotropy = 16
      if (name.endsWith('Color')) t.colorSpace = T.SRGBColorSpace
      maps[name] = { value: t }
    })
  )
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
void stratum(vec2 uv,vec3 tangent,vec3 bitangent,float weight,
 inout vec3 color,inout vec3 perturb,inout vec2 arm){
  color+=texture2D(wallColor,uv).rgb*weight;
  vec2 xy=texture2D(wallNormal,uv).rg*2.-1.;
  perturb+=(xy.x*tangent+xy.y*bitangent)*weight;
  arm+=texture2D(wallArm,uv).rg*weight;
}
`
export const strata = `
vec3 n=inverseTransformDirection(normal,viewMatrix);
// Keep the scanned fracture detail stronger than the regular grid diagonals.
vec3 planeNormal=normalize(cross(dFdx(worldP),dFdy(worldP)));
n=normalize(mix(n,planeNormal,.14*smoothstep(.36,.98,rock)));
vec3 w=pow(abs(n),vec3(4.));
w/=w.x+w.y+w.z;
vec3 wall=vec3(0.),bump=vec3(0.);
vec2 stoneAR=vec2(0.);
const vec3 X=vec3(1,0,0),Y=vec3(0,1,0),Z=vec3(0,0,1);
vec3 uvw=worldP/1.83;
stratum(uvw.zy,Z,Y,w.x,wall,bump,stoneAR);
stratum(uvw.xz,X,Z,w.y,wall,bump,stoneAR);
stratum(uvw.xy,X,Y,w.z,wall,bump,stoneAR);
float vein=texture2D(stone,worldP.xz*.008+worldP.yy*.009).r-.5;
// Broader fracture detail remains visible after the metre-scale maps mip out.
// Offset layers along the local bedding so a repeating texture cannot
// draw a continuous straight stripe down a tall wall.
vec3 block=uvw*.127+vein*.46;
block.y+=.19*block.x-.14*block.z;
vec3 fracture=vec3(0.),tint=vec3(0.);
vec2 coarseAR=vec2(0.);
stratum(block.zy,Z,Y,w.x,tint,fracture,coarseAR);
stratum(block.xz,X,Z,w.y,tint,fracture,coarseAR);
stratum(block.xy,X,Y,w.z,tint,fracture,coarseAR);
wall=mix(wall,tint,.57);
bump=.64*bump+fracture*.94;
stoneAR=mix(stoneAR,coarseAR,.32);
float crag=smoothstep(.035,.33,rock*(1.+vein)+max(.0,.79-n.y));
vec2 uvSand=worldP.xz/30.;
vec3 sandRGB=texture2D(sandColor,uvSand).rgb;
vec2 sandAR=texture2D(sandArm,uvSand).rg;
vec2 ripple=texture2D(sandNormal,uvSand).rg*2.-1.;
vec2 ar=mix(sandAR,stoneAR,crag);
float wind=dot(worldP.xz,vec2(.68,1.))+.58*sin(worldP.x*.9)+.9*vein;
float phase=wind*34.;
float micro=sin(phase)*(1.-smoothstep(.4,3.,fwidth(phase)));
float grit=texture2D(stone,worldP.xz*.16).g-.5;
float layer=sin(worldP.y*.83+.078*worldP.x+vein*14.+2.*sin(worldP.z*.09));
vec3 sandBase=duneColor*(.53+dot(sandRGB,vec3(.52))+.14*vein+.09*micro+.58*grit);
vec3 rockBase=(vec3(.012,.012,.016)+mix(wall,vec3(.19,.11,.075),.29)*vec3(.19,.32,.46))*(.89+.53*vein+.06*layer);

float faults=texture2D(stone,worldP.xy*.041+worldP.zy*.032).g-.5;
float iron=oxide(worldP);
float fractureLight=clamp(.45+2.*(tint.r-.24)+.48*faults,.0,1.);
rockBase*=stain(iron);
vec3 base=mix(sandBase,rockBase,crag)*mix(.77,1.,ar.x);
vec3 detail=mix(vec3(ripple.x+.025*micro,0.,ripple.y+.022*micro)*.34,bump*.58,crag);
vec3 mapped=normalize(n+detail-n*dot(detail,n));
vec3 bakedLight=texture2D(baked,atlas).rgb;
bakedLight*=bakedLight*6.;
vec3 offset=worldP-shipPos;
float radiusFromAxis=length(offset-key*dot(offset,key));
float shadow=mix(1.,getShadowMask(),(1.-smoothstep(4.,6.,radiusFromAxis))*smoothstep(.18,.47,bakedLight.r));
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
float edge=smoothstep(.35,1.,crest)*(.18+.82*iron)*pow(1.-clamp(dot(viewDir,n),0.,1.),2.);
glint+=fractureLight*.56*crag*visibility*vec3(.74,.52,.27)*edge*(.06+sheen)*(.6+iron);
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
