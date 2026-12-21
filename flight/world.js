import * as T from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import stoneURL from './stone.jpg'
import basin from './basin.bin'
import sand from './sand.bin'
import bridge from './bridge.bin'
import probes from './field.bin'
import sky from './sky.hdr'
import model from './kestrel.glb'

const data = new Float32Array(basin.buffer),
  N = 769
export const sun = new T.Vector3(0.88, 0.24, -0.49).normalize()
export function height(x, z) {
  const u = T.MathUtils.clamp(((x + 900) * 768) / 1800, 0, 767.999)
  const v = T.MathUtils.clamp(((z + 900) * 768) / 1800, 0, 767.999)
  const i = (Math.floor(v) * N + Math.floor(u)) * 4 + 1
  const a = u % 1,
    b = v % 1
  const h = data[i],
    r = data[i + 4],
    d = data[i + 4 * N],
    e = data[i + 4 * N + 4]
  return a + b <= 1
    ? h + (r - h) * a + (d - h) * b
    : e + (d - e) * (1 - a) + (r - e) * (1 - b)
}
const terrainShader = `
vec2 coord=vec2(worldP.x+.63*worldP.y,worldP.z+.77*worldP.y);
vec3 grain=texture2D(stone,coord*.017).rgb-.5;
float grit=texture2D(stone,coord*.13).g-.5;
float phase=coord.y*31.+coord.x*6.+grain.r*16.;
float wind=sin(phase+5.*sin(coord.x*.57+coord.y*.42))*(1.-smoothstep(.45,3.,fwidth(phase)));
float layer=worldP.y*3.2+coord.x*.16+grain.r*10.;
float strata=sin(layer)*(1.-smoothstep(1.,4.,fwidth(layer)));
float crag=smoothstep(.04,.37,rock+grain.r*.58*min(rock*6.,1.));
vec3 base=mix(vec3(.064,.066,.083)*(1.+grain.r*.47+wind*.077+grit*.97),
 vec3(.106,.064,.052)*max(.18,1.+1.85*grain.r+.23*strata+1.18*grain.g+grit*1.6),crag);
vec3 bakedLight=texture2D(baked,atlas).rgb;
bakedLight*=bakedLight*4.;
// Static shadows already live in the atlas. Restrict the moving mask to
// the projected spacecraft footprint on sunlit texels.
vec3 offset=worldP-shipPos;
float radiusFromAxis=length(offset-key*dot(offset,key));
float shadow=mix(1.,getShadowMask(),(1.-smoothstep(4.,6.,radiusFromAxis))*smoothstep(.18,.47,bakedLight.r));
float occlusion=exp(-dot(worldP-shipPos,worldP-shipPos)*.069);
vec3 viewDir=normalize(cameraPosition-worldP);
vec3 n=inverseTransformDirection(normal,viewMatrix);
vec3 halfDir=normalize(viewDir+key);
vec3 facet=normalize(cross(dFdx(worldP),dFdy(worldP)));
n=normalize(mix(n,facet,.84*crag));
float facing=dot(n,key);
float rough=texture2D(stone,coord*.08+grain.r*.012).r-.5;
bakedLight*=mix(1.,clamp(.87+1.1*(facing-.13)+rough*1.2,.28,1.75),crag);
float glint=pow(max(dot(n,halfDir),0.),23.)*max(.0,.13+grain.g*.31+grit*.39+wind*.05);
outgoingLight=(base+glint*vec3(1.,.68,.4))*bakedLight*(.26+.74*shadow)*(1.-.67*occlusion);
float dist=length(cameraPosition-worldP);
float haze=1.-exp(-dist*.00024);
outgoingLight=mix(outgoingLight,vec3(.206,.175,.185)+vec3(.58,.31,.18)*pow(max(dot(-viewDir,key),0.),6.),haze);
`
function surface(cols, rows, start, bytes, size, stone, pos) {
  const g = new T.BufferGeometry(),
    uv = [],
    indices = []
  const attr = new T.InterleavedBuffer(
    data.subarray(start * 4, (start + cols * rows) * 4),
    4
  )
  g.setAttribute('position', new T.InterleavedBufferAttribute(attr, 3, 0))
  g.setAttribute('rockness', new T.InterleavedBufferAttribute(attr, 1, 3))
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      uv.push(x / (cols - 1), y / (rows - 1))
      const i = x + y * cols
      if (y && x)
        indices.push(i - cols - 1, i - 1, i - cols, i - cols, i - 1, i)
    }
  g.setIndex(indices)
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.computeVertexNormals()
  const rgba = new Uint8Array(size * size * 4)
  for (let i = 0, j = 0; i < bytes.length; ) {
    rgba[j++] = bytes[i++]
    rgba[j++] = bytes[i++]
    rgba[j++] = bytes[i++]
    rgba[j++] = 255
  }
  const baked = new T.DataTexture(rgba, size, size)
  baked.generateMipmaps = true
  baked.magFilter = T.LinearFilter
  baked.minFilter = T.LinearMipMapLinearFilter
  baked.anisotropy = 16
  baked.needsUpdate = true
  const mat = new T.MeshLambertMaterial()
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      stone: { value: stone },
      baked: { value: baked },
      shipPos: { value: pos },
      key: { value: sun },
    })
    const vary =
      'varying vec3 worldP; varying vec2 atlas; varying float rock;\n'
    s.vertexShader =
      vary +
      'attribute float rockness;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nworldP=(modelMatrix*vec4(position,1.)).xyz; atlas=uv; rock=rockness;'
      )
    s.fragmentShader =
      vary +
      'uniform vec3 shipPos,key;uniform sampler2D stone,baked;\n' +
      s.fragmentShader
        .replace(
          'void main() {',
          '#include <shadowmask_pars_fragment>\nvoid main() {'
        )
        .replace(
          '#include <opaque_fragment>',
          terrainShader + '\n#include <opaque_fragment>'
        )
  }
  const mesh = new T.Mesh(g, mat)
  mesh.receiveShadow = true
  return mesh
}

function firmament(stone) {
  return new T.Mesh(
    new T.SphereGeometry(3800, 64, 32),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { stone: { value: stone }, key: { value: sun } },
      vertexShader: `varying vec3 ray;
   void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 ray;
   uniform vec3 key;uniform sampler2D stone;
   float f(vec2 p){return texture2D(stone,p+.5).r-.5;}
   void main(){
    vec3 d=normalize(ray);
    float glow=pow(max(0.,dot(d,key)),12.);
    vec3 c=vec3(.004,.005,.009)+vec3(.22,.15,.14)*exp(-max(0.,d.y)*17.)+
     glow*vec3(1.,.54,.29)*.45;
    vec3 center=normalize(vec3(-.61,-.115,-1.));
    vec3 pole=normalize(vec3(.14,1.,-.462));
    float t=dot(center,d);
    float radius=.405;
    float disc=radius*radius+t*t-1.;
    bool hit=t>0.&&disc>0.;
    if(hit){
     vec3 n=normalize(d*(t-sqrt(disc))-center);
     float h=dot(n,pole);
     vec2 p=vec2(dot(n,normalize(cross(center,pole)))*.24,h);
     float v=h+.21*f(p*1.19)+.023*f(p*vec2(2.,5.))+.007*f(p*9.);
     float cloud=.31+.31*sin(v*20.+1.2)+.14*sin(v*117.)+.62*f(vec2(p.x*.33,v*5.))+.13*sin(v*330.);
     vec3 band=mix(vec3(.027,.148,.18),vec3(.73,.59,.39),smoothstep(.13,1.1,cloud));
     c=band*(.21+1.15*max(0.,dot(n,key)))+vec3(.14,.44,.64)*pow(clamp(1.-dot(n,-d),0.,1.),4.);
    }
    float ring=dot(center,pole)/max(.0001,dot(d,pole));
    float r=length(d*ring-center)/radius;
    if(ring>0.&&(!hit||ring<t-sqrt(max(0.,disc)))&&r>1.075&&r<1.39){
     c=mix(c,vec3(.81,.75,.71),(.032+.38*exp(-pow(abs(r-1.165)*95.,2.))+.29*exp(-pow(abs(r-1.205)*130.,2.)))*(1.-smoothstep(1.23,1.39,r)));
    }
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`,
    })
  )
}

function volume(i) {
  const n = 37 * 6 * 37 * 4
  const t = new T.Data3DTexture(
    new Uint16Array(probes.buffer, 2 * n * i, n),
    37,
    6,
    37
  )
  t.type = T.HalfFloatType
  t.magFilter = t.minFilter = T.LinearFilter
  t.needsUpdate = true
  return t
}
const direction = volume(0),
  light = volume(1)
function finish(m) {
  for (const t of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap])
    t.anisotropy = 16
  m.envMapIntensity = 0.65
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      directionVolume: { value: direction },
      lightVolume: { value: light },
    })
    s.vertexShader =
      'varying vec3 probePoint;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nprobePoint=(modelMatrix*vec4(position,1.)).xyz;'
      )
    s.fragmentShader =
      'varying vec3 probePoint; uniform highp sampler3D directionVolume,lightVolume;\n' +
      s.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `
   #include <lights_fragment_end>
   vec3 coord=((probePoint+vec3(900.,25.,900.))/50.+.5)/vec3(37.,6.,37.);
   vec4 a=texture(directionVolume,coord), b=texture(lightVolume,coord);
   float facing=max(0.,dot(inverseTransformDirection(normal,viewMatrix),a.rgb));
   vec3 tint=b.rgb/max(.015,dot(b.rgb,vec3(.2126,.7152,.0722)));
   vec3 diffuseProbe=vec3(b.a)+tint*facing*a.a*.24;
   reflectedLight.indirectDiffuse=reflectedLight.indirectDiffuse*.36+material.diffuseColor*diffuseProbe;
   reflectedLight.directDiffuse*=.76;
  `
      )
  }
}

export async function create(scene, craft) {
  const [stone, glb] = await Promise.all([
    new T.TextureLoader().loadAsync(stoneURL),
    new GLTFLoader().parseAsync(model.buffer, ''),
  ])
  stone.wrapS = stone.wrapT = T.RepeatWrapping
  stone.anisotropy = 16
  const hdr = new HDRLoader().parse(sky.buffer)
  const env = new T.DataTexture(
    hdr.data,
    hdr.width,
    hdr.height,
    T.RGBAFormat,
    hdr.type
  )
  env.mapping = T.EquirectangularReflectionMapping
  env.magFilter = env.minFilter = T.LinearFilter
  env.flipY = true
  env.needsUpdate = true
  scene.environment = env
  glb.scene.traverse((o) => {
    if (o.isMesh) {
      o.receiveShadow = o.castShadow = true
      finish(o.material)
    }
  })
  craft.add(glb.scene)
  const planet = firmament(stone)
  planet.renderOrder = 2
  const ground = surface(N, N, 0, sand, 1536, stone, craft.position)
  const arch = surface(97, 241, N * N, bridge, 512, stone, craft.position)
  ground.castShadow = arch.castShadow = true
  scene.add(planet, ground, arch, craft)
  const outer = new T.BufferGeometry()
  for (const [key, attr] of Object.entries(ground.geometry.attributes))
    outer.setAttribute(key, attr)
  // Leave the common edge at full resolution, decimate the interior.
  const farIndices = []
  for (let z = 0; z < N - 1; z += 6)
    for (let x = 0; x < N - 1; x += 6) {
      const i = z * N + x,
        c = i + 3 * N + 3
      for (const [a, d, edge] of [
        [i, N, x === 0],
        [i + 6 * N, 1, z === N - 7],
        [i + 6 * N + 6, -N, x === N - 7],
        [i + 6, -1, z === 0],
      ]) {
        const step = edge ? 1 : 6
        for (let k = 0; k < 6; k += step)
          farIndices.push(c, a + d * k, a + d * (k + step))
      }
    }
  outer.setIndex(farIndices)
  for (let x = -1; x <= 1; x++)
    for (let z = -1; z <= 1; z++)
      if (x || z) {
        const ridge = new T.Mesh(outer, ground.material)
        ridge.position.set(1800 * x, 0, 1800 * z)
        ridge.scale.set(x ? -1 : 1, 1, z ? -1 : 1)
        scene.add(ridge)
      }
  return { planet, arch }
}
