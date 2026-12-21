import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import cliff from './scans/cliff/model.glb'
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

export async function geology(scene, finish) {
  const { scene: source } = await new GLTFLoader().parseAsync(cliff.buffer, '')
  const { geometry, material } = source.children[0]
  material.color.setRGB(0.49, 0.46, 0.47)
  material.normalScale.setScalar(1.08)
  material.roughness = 0.99
  finish(material)
  const patches = new Map(),
    o = new T.Object3D(),
    v = new T.Vector3()
  const vertices = geometry.attributes.position
  for (const [x, y, z, angle, sx, sy, sz] of placements) {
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

export const surfaceInputs = `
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
vec3 block=uvw*.157+vein*.32;
vec3 fracture=vec3(0.),tint=vec3(0.);
vec2 coarseAR=vec2(0.);
stratum(block.zy,Z,Y,w.x,tint,fracture,coarseAR);
stratum(block.xz,X,Z,w.y,tint,fracture,coarseAR);
stratum(block.xy,X,Y,w.z,tint,fracture,coarseAR);
wall=mix(wall,tint,.42);
bump+=fracture*.85;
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
vec3 sandBase=vec3(.061,.066,.086)*(.53+dot(sandRGB,vec3(.52))+.14*vein+.09*micro+.58*grit);
vec3 rockBase=(vec3(.012,.012,.016)+wall*vec3(.28,.34,.41))*(.89+.53*vein+.06*layer);
vec3 base=mix(sandBase,rockBase,crag)*mix(.77,1.,ar.x);
vec3 detail=mix(vec3(ripple.x+.025*micro,0.,ripple.y+.022*micro)*.34,bump*.72,crag);
vec3 mapped=normalize(n+detail-n*dot(detail,n));
vec3 bakedLight=texture2D(baked,atlas).rgb;
bakedLight*=bakedLight*6.;
vec3 offset=worldP-shipPos;
float radiusFromAxis=length(offset-key*dot(offset,key));
float shadow=mix(1.,getShadowMask(),(1.-smoothstep(4.,6.,radiusFromAxis))*smoothstep(.18,.47,bakedLight.r));
float occlusion=exp(-dot(offset,offset)*.069);
vec3 viewDir=normalize(cameraPosition-worldP);
vec3 halfDir=normalize(viewDir+key);
float rough=clamp(ar.y,.25,1.);
float facing=max(.0,dot(n,key));
float lit=max(.0,dot(mapped,key));
float visibility=smoothstep(.19,.54,bakedLight.r);
// Only modulate the existing direct light. Keep sky and bounced light in shadow.
bakedLight*=1.+visibility*clamp((lit-facing)/(.16+facing),-.82,1.4);
float sheen=pow(max(dot(mapped,halfDir),0.),mix(115.,24.,rough));
float grazing=pow(1.-clamp(dot(viewDir,mapped),.0,1.),3.);
vec3 glint=vec3(1.,.71,.37)*sheen*(.24+1.32*grazing)*(.97-.54*rough)*visibility;
// Forward scattering from dry grains on convex sunlit lips. Reuse
// irradiance and the ship mask, so occluded crests do not glow.
float forwardLight=pow(max(dot(-viewDir,key),0.),3.);
float rim=crest*visibility*forwardLight*grazing;
glint+=vec3(.78,.66,.38)*rim*(1.0-.56*crag);
outgoingLight=(base+glint)*bakedLight*(.29+.71*shadow)*(1.-.67*occlusion);
// Lift shaded rock detail according to the baked sky and indirect irradiance.
outgoingLight+=base*bakedLight*(1.-visibility)*crag*(.68+.52*dot(mapped,Y));
float dist=length(cameraPosition-worldP);
float haze=1.-exp(-dist*.00031);
outgoingLight=mix(outgoingLight,vec3(.154,.141,.153)+vec3(.38,.24,.15)*pow(max(dot(-viewDir,key),0.),9.),haze);
`
