import { attachArms, loadArms } from './vector/arms.js'
import * as T from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Octree } from 'three/addons/math/Octree.js'
import {
  weathering,
  geology,
  clearance,
  surfaceInputs,
  strata,
  loadBitmapTexture,
  releaseOnUpload,
  releaseGeometry,
  releaseMaterialTextures,
} from './geology.js'
import stoneURL from './stone.jpg'
import basin from './basin.bin'
import sand from './sand.bin'
import bridge from './bridge.bin'
import probes from './field.bin'
import panorama from './sky/syferfontein_6d_clear_puresky_4k.hdr'
import sky from './sky.hdr'
import model from './kestrel.glb'

const N = 769
const groundY = new Float32Array(N * N)
{
  const src = new Float32Array(basin.buffer, basin.byteOffset, N * N * 4)
  for (let i = 0; i < N * N; i++) groundY[i] = src[i * 4 + 1]
}
export const sun = new T.Vector3(0.82, 0.102, -0.57).normalize()
export function height(x, z) {
  const u = T.MathUtils.clamp(((x + 900) * 768) / 1800, 0, 767.999)
  const v = T.MathUtils.clamp(((z + 900) * 768) / 1800, 0, 767.999)
  const i = Math.floor(v) * N + Math.floor(u)
  const a = u % 1,
    b = v % 1
  const h = groundY[i],
    r = groundY[i + 1],
    d = groundY[i + N],
    e = groundY[i + N + 1]
  return Math.max(
    clearance(x, z),
    a + b <= 1
      ? h + (r - h) * a + (d - h) * b
      : e + (d - e) * (1 - a) + (r - e) * (1 - b)
  )
}
function detachBuffer(arr) {
  if (
    arr &&
    arr.buffer &&
    arr.byteOffset === 0 &&
    arr.byteLength === arr.buffer.byteLength &&
    arr.buffer.transfer
  ) {
    try {
      arr.buffer.transfer(0)
    } catch {}
  }
}
function buildSurface(
  cols,
  rows,
  start,
  bytes,
  size,
  pos,
  sharedUniforms,
  disposables,
  tiled
) {
  const g = new T.BufferGeometry()
  const vertCount = cols * rows
  const raw = new Float32Array(
    basin.buffer,
    basin.byteOffset + start * 16,
    vertCount * 4
  )
  const attr = new T.InterleavedBuffer(raw, 4)
  g.setAttribute('position', new T.InterleavedBufferAttribute(attr, 3, 0))
  g.setAttribute('rockness', new T.InterleavedBufferAttribute(attr, 1, 3))
  const uv = new Float32Array(vertCount * 2)
  const quadCount = (cols - 1) * (rows - 1)
  const fullIndices =
    vertCount <= 65535
      ? new Uint16Array(quadCount * 6)
      : new Uint32Array(quadCount * 6)
  const invX = 1 / (cols - 1),
    invY = 1 / (rows - 1)
  let ui = 0,
    ii = 0
  for (let y = 0; y < rows; y++) {
    const ty = y * invY
    for (let x = 0; x < cols; x++) {
      uv[ui++] = x * invX
      uv[ui++] = ty
      const i = x + y * cols
      if (y && x) {
        fullIndices[ii++] = i - cols - 1
        fullIndices[ii++] = i - 1
        fullIndices[ii++] = i - cols
        fullIndices[ii++] = i - cols
        fullIndices[ii++] = i - 1
        fullIndices[ii++] = i
      }
    }
  }
  g.setIndex(new T.BufferAttribute(fullIndices, 1))
  g.setAttribute('uv', new T.BufferAttribute(uv, 2))
  g.computeVertexNormals()
  // Signed height curvature. The arch uses its normal map alone.
  const crests = new Float32Array(vertCount)
  if (!start) {
    for (let row = 1; row < rows - 1; row++) {
      const rOff = row * cols
      for (let x = 1; x < cols - 1; x++) {
        const i = rOff + x
        crests[i] = T.MathUtils.clamp(
          4 * groundY[i] -
            groundY[i - 1] -
            groundY[i + 1] -
            groundY[i - cols] -
            groundY[i + cols],
          0,
          1
        )
      }
    }
  }
  g.setAttribute('convexity', new T.BufferAttribute(crests, 1))
  const rgba = new Uint8Array(size * size * 4)
  for (let i = 0, j = 0; i < bytes.length; ) {
    rgba[j++] = bytes[i++]
    rgba[j++] = bytes[i++]
    rgba[j++] = bytes[i++]
    rgba[j++] = 255
  }
  detachBuffer(bytes)
  const baked = new T.DataTexture(rgba, size, size)
  baked.generateMipmaps = true
  baked.magFilter = T.LinearFilter
  baked.minFilter = T.LinearMipMapLinearFilter
  baked.anisotropy = 16
  baked.needsUpdate = true
  releaseOnUpload(baked)
  disposables.textures.add(baked)
  const mat = new T.MeshLambertMaterial()
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, sharedUniforms, {
      baked: { value: baked },
      shipPos: { value: pos },
      key: { value: sun },
    })
    const vary =
      'varying vec3 worldP; varying vec2 atlas; varying float rock,crest;\n'
    s.vertexShader =
      vary +
      'attribute float rockness,convexity;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nworldP=(modelMatrix*vec4(position,1.)).xyz; atlas=uv; rock=rockness; crest=convexity;'
      )
    s.fragmentShader =
      vary +
      'uniform vec3 shipPos,key;uniform sampler2D baked;\n' +
      s.fragmentShader
        .replace(
          'void main() {',
          surfaceInputs + '#include <shadowmask_pars_fragment>\nvoid main() {'
        )
        .replace(
          /#include <lights_lambert_fragment>[\s\S]*?#include <envmap_fragment>/,
          'vec3 outgoingLight;\n' + strata
        )
  }
  disposables.materials.add(mat)
  if (!tiled) {
    g.computeBoundingSphere()
    disposables.geometries.add(g)
    const mesh = new T.Mesh(g, mat)
    mesh.receiveShadow = true
    return { object: mesh, geometry: g, material: mat, interleaved: attr }
  }
  // Split ground indices into 12x12 static tiles (64x64 quads each) sharing full-grid attributes.
  g.setIndex(null)
  const group = new T.Group()
  const tiles = 12,
    tileQuads = 64
  for (let ty = 0; ty < tiles; ty++) {
    const y0 = ty * tileQuads
    for (let tx = 0; tx < tiles; tx++) {
      const x0 = tx * tileQuads
      const idx = new Uint32Array(tileQuads * tileQuads * 6)
      let k = 0
      for (let y = y0 + 1; y <= y0 + tileQuads; y++) {
        for (let x = x0 + 1; x <= x0 + tileQuads; x++) {
          const i = x + y * cols
          idx[k++] = i - cols - 1
          idx[k++] = i - 1
          idx[k++] = i - cols
          idx[k++] = i - cols
          idx[k++] = i - 1
          idx[k++] = i
        }
      }
      let minX = Infinity,
        minY = Infinity,
        minZ = Infinity
      let maxX = -Infinity,
        maxY = -Infinity,
        maxZ = -Infinity
      for (let y = y0; y <= y0 + tileQuads; y++) {
        for (let x = x0; x <= x0 + tileQuads; x++) {
          const o = (x + y * cols) * 4
          const px = raw[o],
            py = raw[o + 1],
            pz = raw[o + 2]
          if (px < minX) minX = px
          if (py < minY) minY = py
          if (pz < minZ) minZ = pz
          if (px > maxX) maxX = px
          if (py > maxY) maxY = py
          if (pz > maxZ) maxZ = pz
        }
      }
      const cx = (minX + maxX) * 0.5,
        cy = (minY + maxY) * 0.5,
        cz = (minZ + maxZ) * 0.5
      let maxR2 = 0
      for (let y = y0; y <= y0 + tileQuads; y++) {
        for (let x = x0; x <= x0 + tileQuads; x++) {
          const o = (x + y * cols) * 4
          const dx = raw[o] - cx,
            dy = raw[o + 1] - cy,
            dz = raw[o + 2] - cz
          const r2 = dx * dx + dy * dy + dz * dz
          if (r2 > maxR2) maxR2 = r2
        }
      }
      const tg = new T.BufferGeometry()
      for (const [key, a] of Object.entries(g.attributes))
        tg.setAttribute(key, a)
      tg.setIndex(new T.BufferAttribute(idx, 1))
      tg.boundingBox = new T.Box3(
        new T.Vector3(minX, minY, minZ),
        new T.Vector3(maxX, maxY, maxZ)
      )
      tg.boundingSphere = new T.Sphere(
        new T.Vector3(cx, cy, cz),
        Math.sqrt(maxR2)
      )
      disposables.geometries.add(tg)
      const tile = new T.Mesh(tg, mat)
      tile.castShadow = tile.receiveShadow = true
      tile.updateMatrix()
      tile.updateMatrixWorld(true)
      tile.matrixAutoUpdate = tile.matrixWorldAutoUpdate = false
      group.add(tile)
    }
  }
  group.updateMatrix()
  group.updateMatrixWorld(true)
  group.matrixAutoUpdate = group.matrixWorldAutoUpdate = false
  return {
    object: group,
    geometry: g,
    material: mat,
    interleaved: attr,
    tiles: group.children,
  }
}

function firmament(stoneUniform, disposables) {
  const { data, width, height, type } = new HDRLoader().parse(panorama.buffer)
  detachBuffer(panorama)
  if (width !== 4096 || height !== 2048) throw Error('Expected a 4K sky')
  const dome = new T.DataTexture(data, width, height, T.RGBAFormat, type)
  dome.flipY = true
  dome.wrapS = T.RepeatWrapping
  dome.magFilter = dome.minFilter = T.LinearFilter
  dome.needsUpdate = true
  releaseOnUpload(dome)
  disposables.textures.add(dome)
  const yaw = 2 * Math.PI * (2455.5 / width - 0.5) - Math.atan2(sun.z, sun.x)
  const geo = new T.SphereGeometry(3800, 64, 32)
  geo.computeBoundingSphere()
  releaseGeometry(geo)
  const mat = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: {
      stone: stoneUniform,
      key: { value: sun },
      panorama: { value: dome },
      skyYaw: { value: yaw },
    },
    vertexShader: `varying vec3 ray;
   void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 ray;
   uniform vec3 key;uniform sampler2D stone,panorama;uniform float skyYaw;
   float f(vec2 p){return texture2D(stone,p+.5,1.1).r-.5;}
   void main(){
    vec3 d=normalize(ray);
    vec2 uv=vec2(.5+(atan(d.z,d.x)+skyYaw)/6.2831853,.5+asin(clamp(d.y,-1.,1.))/3.14159265);
    vec3 skyLight=texture2D(panorama,uv).rgb;
    // A deep, cool exposure for the blue sky. Preserve the photographic aureole.
    float warmth=smoothstep(.39,1.22,skyLight.r/max(.001,skyLight.b));
    vec3 c=skyLight*mix(vec3(.022,.017,.021),vec3(.061,.045,.053),warmth);
    c*=.16+.84*pow(max(dot(key,d),0.),6.);
    vec3 center=normalize(vec3(-.61,-.115,-1.));
    vec3 pole=normalize(vec3(.06,1.,.225));
    float t=dot(center,d);
    float radius=.405;
    float disc=radius*radius+t*t-1.;
    bool hit=t>0.&&disc>0.;
    if(hit){
     vec3 n=normalize(d*(t-sqrt(disc))-center);
     float h=dot(n,pole);
     vec2 p=vec2(dot(n,normalize(cross(center,pole)))*.24,h);
     float v=h+.21*f(p*1.19)+.023*f(p*vec2(2.,5.))+.007*f(p*9.);
     float cloud=.425+.31*sin(v*20.+1.2)+.14*sin(v*117.)+.62*f(vec2(p.x*.33,v*5.))+.13*sin(v*330.);
     vec3 band=mix(vec3(.036,.20,.246),vec3(.84,.74,.53),smoothstep(.13,1.1,cloud));
     c=.53*c+smoothstep(-.095,.16,d.y)*band*(.34+1.17*max(0.,dot(n,key)))+vec3(.14,.44,.64)*pow(clamp(1.-dot(n,-d),0.,1.),4.);
    }
    float ring=dot(center,pole)/min(-.0001,dot(d,pole));
    float r=length(d*ring-center)/radius;
    float width=clamp(fwidth(r),.008,.16);
    if(ring>0.&&(!hit||ring<t-sqrt(max(0.,disc)))&&r>1.12&&r<3.12){
     float lanes=exp(-pow(abs(r-2.74)/(.019+width),2.))+.36*exp(-pow(abs(r-2.65)/(.03+width),2.));
     c=mix(c,vec3(.81,.75,.71),.39*lanes*.026/(.019+width)+.025*smoothstep(2.41,2.71,r)*(1.-smoothstep(2.76,3.12,r)));
    }
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`,
  })
  disposables.geometries.add(geo)
  disposables.materials.add(mat)
  return new T.Mesh(geo, mat)
}

function makeVolumes(disposables) {
  const n = 37 * 6 * 37 * 4
  let pending = 2
  const make = (i) => {
    const t = new T.Data3DTexture(
      new Uint16Array(probes.buffer, probes.byteOffset + 2 * n * i, n),
      37,
      6,
      37
    )
    t.type = T.HalfFloatType
    t.magFilter = t.minFilter = T.LinearFilter
    t.needsUpdate = true
    t.onUpdate = (tex) => {
      tex.onUpdate = null
      tex.image.data = null
      if (--pending === 0) detachBuffer(probes)
    }
    disposables.textures.add(t)
    return t
  }
  return [make(0), make(1)]
}

function makeFloorMap(disposables) {
  // Sample the same terrain grid as flight clearance, without the scan tops.
  const heights = new Uint16Array(N * N)
  for (let i = 0; i < heights.length; i++)
    heights[i] = T.DataUtils.toHalfFloat(groundY[i])
  const fm = new T.DataTexture(heights, N, N, T.RedFormat, T.HalfFloatType)
  fm.magFilter = fm.minFilter = T.LinearFilter
  fm.needsUpdate = true
  releaseOnUpload(fm)
  disposables.textures.add(fm)
  return fm
}

export async function create(scene, craft, renderer) {
  const disposables = {
    geometries: new Set(),
    materials: new Set(),
    textures: new Set(),
  }
  const veinNoise = { value: null }
  const [direction, light] = makeVolumes(disposables)
  const floorMap = makeFloorMap(disposables)
  function finish(m, rock = false) {
    m.customProgramCacheKey = () => (rock ? 'stone' : 'ship')
    for (const t of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap])
      t.anisotropy = 16
    m.envMapIntensity = 0.65
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, {
        directionVolume: { value: direction },
        lightVolume: { value: light },
      })
      if (rock) {
        s.uniforms.floorMap = { value: floorMap }
        s.uniforms.veinNoise = veinNoise
        s.uniforms.rockSun = { value: sun }
        s.fragmentShader = s.fragmentShader
          .replace('void main() {', weathering + 'void main() {')
          .replace(
            '#include <opaque_fragment>',
            'outgoingLight=aerial(outgoingLight,probePoint-cameraPosition,rockSun);\n#include <opaque_fragment>'
          )
        s.fragmentShader =
          'uniform vec3 rockSun;uniform sampler2D floorMap;\n' +
          s.fragmentShader.replace(
            '#include <color_fragment>',
            `
       #include <color_fragment>
       float separation=probePoint.y-texture2D(floorMap,((probePoint.xz+900.)*(768./1800.)+.5)/769.).r;
       float exposed=smoothstep(-.15,1.65,separation);
       float reflectance=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
       vec3 mineral=(mix(diffuseColor.rgb,vec3(reflectance),.54)*.78+vec3(.009,.009,.011))*stain(oxide(probePoint));
       float upward=max(0.,inverseTransformDirection(normalize(vNormal),viewMatrix).y);
       diffuseColor.rgb=mix(mineral,duneColor,upward*(1.-exposed))*(.63+.37*exposed);
      `
          )
      }
      s.vertexShader =
        'varying vec3 probePoint;\n' +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
        probePoint=(modelMatrix*vec4(position,1.)).xyz;`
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
   vec3 diffuseProbe=vec3(b.a)+tint*facing*a.a*.16;
   reflectedLight.indirectDiffuse=reflectedLight.indirectDiffuse*.36+material.diffuseColor*diffuseProbe;
   float sunlit=smoothstep(.12,1.55,a.a);
   reflectedLight.directDiffuse*=mix(.16,.80,sunlit);
   reflectedLight.directSpecular*=mix(.21,1.,sunlit);
   ${
     rock
       ? `reflectedLight.indirectDiffuse+=material.diffuseColor*vec3(.105,.14,.205)*(.45+.55*upward)*exposed;`
       : ''
   }
  `
        )
    }
  }

  // Kick off all async decodes in parallel before synchronous CPU work.
  const stoneP = loadBitmapTexture(stoneURL, false)
  const kestrelP = new GLTFLoader()
    .parseAsync(model.buffer, '')
    .then((gltf) => {
      detachBuffer(model)
      return gltf
    })
  const jetsP = loadArms()
  const geoP = geology(scene, finish, disposables)

  // Overlap synchronous HDR, PMREM, terrain/arch/outer geometry, and Octree with async decodes.
  const hdr = new HDRLoader().parse(sky.buffer)
  detachBuffer(sky)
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
  const pmrem = new T.PMREMGenerator(renderer)
  const envRT = pmrem.fromEquirectangular(env)
  scene.environment = envRT.texture
  env.dispose()
  env.image.data = null
  pmrem.dispose()
  // The Cycles panorama looks down -Z at u=.5. Three samples +X there.
  scene.environmentRotation.y = Math.PI / 2

  const exhaustA = new T.Vector3(),
    exhaustB = new T.Vector3()
  const exhaustPower = { value: 0 }
  const sharedUniforms = {
    veinNoise,
    exhaustA: { value: exhaustA },
    exhaustB: { value: exhaustB },
    exhaustPower,
  }
  const planet = firmament(veinNoise, disposables)
  planet.renderOrder = 2

  const ground = buildSurface(
    N,
    N,
    0,
    sand,
    1536,
    craft.position,
    sharedUniforms,
    disposables,
    true
  )
  const archSurf = buildSurface(
    97,
    241,
    N * N,
    bridge,
    512,
    craft.position,
    sharedUniforms,
    disposables,
    false
  )
  const arch = archSurf.object
  arch.castShadow = true
  arch.updateMatrix()
  arch.updateMatrixWorld(true)
  arch.matrixAutoUpdate = arch.matrixWorldAutoUpdate = false
  const archTree = new Octree().fromGraphNode(arch)

  const outer = new T.BufferGeometry()
  for (const [key, attr] of Object.entries(ground.geometry.attributes))
    outer.setAttribute(key, attr)
  // Leave the common edge at full resolution, decimate the interior.
  const farIndices = new Uint32Array(204288)
  let fi = 0
  for (let z = 0; z < N - 1; z += 6)
    for (let x = 0; x < N - 1; x += 6) {
      const i = z * N + x,
        c = i + 3 * N + 3
      const sides = [
        [i, N, x === 0],
        [i + 6 * N, 1, z === N - 7],
        [i + 6 * N + 6, -N, x === N - 7],
        [i + 6, -1, z === 0],
      ]
      for (let s = 0; s < 4; s++) {
        const [a, d, edge] = sides[s]
        const step = edge ? 1 : 6
        for (let k = 0; k < 6; k += step) {
          farIndices[fi++] = c
          farIndices[fi++] = a + d * k
          farIndices[fi++] = a + d * (k + step)
        }
      }
    }
  outer.setIndex(new T.BufferAttribute(farIndices, 1))
  outer.computeBoundingSphere()
  disposables.geometries.add(outer)

  // Release basin-backed vertex buffers after GPU upload (Octree is already built).
  let basinPending = 2
  const trackBasin = (ib) => {
    ib._rel = true
    ib.onUpload(function () {
      this.array = null
      if (--basinPending === 0) detachBuffer(basin)
    })
  }
  trackBasin(ground.interleaved)
  trackBasin(archSurf.interleaved)
  releaseGeometry(ground.geometry)
  for (const tile of ground.tiles) releaseGeometry(tile.geometry)
  releaseGeometry(arch.geometry)
  releaseGeometry(outer)

  scene.add(planet, ground.object, arch, craft)
  for (let x = -1; x <= 1; x++)
    for (let z = -1; z <= 1; z++)
      if (x || z) {
        const ridge = new T.Mesh(outer, ground.material)
        ridge.position.set(1800 * x, 0, 1800 * z)
        ridge.scale.set(x ? -1 : 1, 1, z ? -1 : 1)
        ridge.updateMatrix()
        ridge.updateMatrixWorld(true)
        ridge.matrixAutoUpdate = ridge.matrixWorldAutoUpdate = false
        scene.add(ridge)
      }

  const [stone, glb, maps] = await Promise.all([stoneP, kestrelP, geoP])
  disposables.textures.add(stone)
  veinNoise.value = stone
  Object.assign(sharedUniforms, maps)

  const kestrelMaterials = new Map()
  const seenMaterials = new Set()
  glb.scene.traverse((o) => {
    if (o.isMesh) {
      o.receiveShadow = o.castShadow = true
      o.geometry.computeBoundingSphere()
      releaseGeometry(o.geometry)
      disposables.geometries.add(o.geometry)
      if (!seenMaterials.has(o.material)) {
        seenMaterials.add(o.material)
        finish(o.material)
        releaseMaterialTextures(o.material, (t) => disposables.textures.add(t))
        disposables.materials.add(o.material)
        if (o.material.name) kestrelMaterials.set(o.material.name, o.material)
      }
    }
    o.updateMatrix()
    o.matrixAutoUpdate = false
  })
  craft.add(glb.scene)
  const articulate = await attachArms(
    craft,
    finish,
    kestrelMaterials,
    disposables,
    jetsP
  )
  return {
    planet,
    arch,
    archTree,
    illuminate(speed, steering) {
      articulate(steering)
      craft.updateMatrix()
      exhaustA.set(-3.04, -0.46, 3.1).applyMatrix4(craft.matrix)
      exhaustB.set(3.04, -0.46, 3.1).applyMatrix4(craft.matrix)
      exhaustPower.value = 1.1 + speed * 0.035
    },
    dispose() {
      envRT.dispose()
      for (const g of disposables.geometries) g.dispose()
      for (const m of disposables.materials) m.dispose()
      for (const t of disposables.textures) {
        if (t.image && typeof t.image.close === 'function') {
          try {
            t.image.close()
          } catch {}
        }
        t.dispose()
      }
    },
  }
}
