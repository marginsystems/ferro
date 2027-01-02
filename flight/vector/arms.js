import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { releaseGeometry, releaseMaterialTextures } from '../geology.js'
import geometry from './jets.glb'
import spec from './rig.json'

export function loadArms() {
  return new GLTFLoader().parseAsync(geometry.buffer, '').then((gltf) => {
    if (
      geometry.byteOffset === 0 &&
      geometry.byteLength === geometry.buffer.byteLength &&
      geometry.buffer.transfer
    ) {
      try {
        geometry.buffer.transfer(0)
      } catch {}
    }
    return gltf
  })
}

export async function attachArms(
  ship,
  finish,
  sharedMaterials,
  disposables,
  parsedPromise
) {
  const { scene } = await (parsedPromise || loadArms())
  const disposedMats = new Set()
  const disposedTex = new Set()
  const disposedBitmaps = new Set()
  scene.traverse((o) => {
    if (!o.isMesh) return
    o.geometry.computeBoundingSphere()
    releaseGeometry(o.geometry)
    disposables?.geometries.add(o.geometry)
    const oldMat = o.material
    const shared = sharedMaterials?.get(oldMat.name)
    if (shared) {
      o.material = shared
      if (!disposedMats.has(oldMat)) {
        disposedMats.add(oldMat)
        for (const key of [
          'map',
          'normalMap',
          'roughnessMap',
          'metalnessMap',
          'aoMap',
          'emissiveMap',
        ]) {
          const t = oldMat[key]
          if (t && !disposedTex.has(t)) {
            disposedTex.add(t)
            const img = t.image
            if (
              img &&
              typeof img.close === 'function' &&
              !disposedBitmaps.has(img)
            ) {
              disposedBitmaps.add(img)
              img.close()
            }
            t.dispose()
          }
        }
        oldMat.dispose()
      }
    } else {
      finish(oldMat)
      releaseMaterialTextures(oldMat, (t) => disposables?.textures.add(t))
      disposables?.materials.add(oldMat)
    }
    o.castShadow = o.receiveShadow = true
  })
  const coreGeo = new T.CircleGeometry(0.22, 32)
  const flameGeo = new T.CylinderGeometry(0.13, 0.21, 1, 28, 1, true)
    .rotateX(Math.PI / 2)
    .translate(0, 0, 0.5)
  const haloGeo = new T.PlaneGeometry(2.25, 2.25)
  for (const g of [coreGeo, flameGeo, haloGeo]) {
    g.computeBoundingSphere()
    releaseGeometry(g)
    disposables?.geometries.add(g)
  }
  const sides = [-1, 1].map((side) => {
    const mount = new T.Group(),
      arm = new T.Group()
    mount.position.fromArray(spec.pivot)
    mount.position.x *= side
    mount.scale.x = side
    mount.updateMatrix()
    mount.matrixAutoUpdate = false
    ship.add(mount)
    mount.add(arm)
    for (const part of scene.children) {
      const cloned = part.clone()
      cloned.traverse((c) => {
        c.updateMatrix()
        c.matrixAutoUpdate = false
      })
      ;(part.name.startsWith('Wing_') ? arm : mount).add(cloned)
    }
    const outlets = [-1, 1].map((sign) => {
      const bell = new T.Group()
      bell.position.set(spec.span, 0, sign * spec.nozzle)
      bell.rotation.y = sign < 0 ? Math.PI : 0
      bell.updateMatrix()
      bell.matrixAutoUpdate = false
      arm.add(bell)
      const coreMat = new T.MeshBasicMaterial()
      const core = new T.Mesh(coreGeo, coreMat)
      core.position.z = -0.055
      core.updateMatrix()
      core.matrixAutoUpdate = false
      const flameMat = new T.ShaderMaterial({
        uniforms: { power: { value: 0 } },
        vertexShader: `varying float t,edge;
          void main(){
            vec4 p=modelViewMatrix*vec4(position,1.);
            t=position.z;
            edge=abs(dot(normalize(normalMatrix*normal),normalize(p.xyz)));
            gl_Position=projectionMatrix*p;
          }`,
        fragmentShader: `varying float t,edge;uniform float power;
          void main(){gl_FragColor=vec4(.18,.58,1.,power*pow(max(0.,1.-t),2.)*smoothstep(0.,.54,edge));}`,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
      })
      const flame = new T.Mesh(flameGeo, flameMat)
      const haloMat = new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        uniforms: { power: { value: 0 } },
        vertexShader: `varying vec2 st;
          void main(){st=uv-.5;vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.);
            p.xy+=position.xy;gl_Position=projectionMatrix*p;}`,
        fragmentShader: `varying vec2 st; uniform float power;
          void main(){gl_FragColor=vec4(.12,.62,1.,exp(-dot(st,st)*29.)*power);}`,
      })
      const halo = new T.Mesh(haloGeo, haloMat)
      halo.position.z = 0.18
      halo.updateMatrix()
      halo.matrixAutoUpdate = false
      const spill = new T.PointLight(0x66caff, 0, 3)
      spill.position.z = 0.37
      spill.updateMatrix()
      spill.matrixAutoUpdate = false
      disposables?.materials.add(coreMat)
      disposables?.materials.add(flameMat)
      disposables?.materials.add(haloMat)
      bell.add(core, flame, halo, spill)
      return { sign, core, flame, halo, spill }
    })
    return { side, arm, outlets }
  })
  return (drive) => {
    for (const { side, arm, outlets } of sides) {
      arm.rotation.z = drive.angle
      for (const { sign, core, flame, halo, spill } of outlets) {
        const burn = Math.max(0, sign * (side * drive.power + drive.boost))
        core.material.color.setRGB(
          0.014 + burn * 3,
          0.02 + burn * 6,
          0.024 + burn * 10
        )
        const active = burn > 0
        flame.visible = active
        halo.visible = active
        if (active) {
          flame.scale.z = 0.01 + burn * 3.4
          flame.material.uniforms.power.value = burn * 0.83
          halo.material.uniforms.power.value = Math.sqrt(burn)
        }
        spill.intensity = burn * 4
      }
    }
  }
}
