import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import geometry from './jets.glb'
import spec from './rig.json'

export async function attachArms(ship, finish) {
  const { scene } = await new GLTFLoader().parseAsync(geometry.buffer, '')
  scene.traverse((o) => {
    if (!o.isMesh) return
    finish(o.material)
    o.castShadow = o.receiveShadow = true
  })
  const sides = [-1, 1].map((side) => {
    const mount = new T.Group(),
      arm = new T.Group()
    mount.position.fromArray(spec.pivot)
    mount.position.x *= side
    mount.scale.x = side
    ship.add(mount)
    mount.add(arm)
    for (const part of scene.children)
      (part.name.startsWith('Wing_') ? arm : mount).add(part.clone())
    const outlets = [-1, 1].map((sign) => {
      const bell = new T.Group()
      bell.position.set(spec.span, 0, sign * spec.nozzle)
      bell.rotation.y = sign < 0 ? Math.PI : 0
      arm.add(bell)
      const core = new T.Mesh(
        new T.CircleGeometry(0.22, 32),
        new T.MeshBasicMaterial()
      )
      core.position.z = -0.055
      const flame = new T.Mesh(
        new T.CylinderGeometry(0.13, 0.21, 1, 28, 1, true)
          .rotateX(Math.PI / 2)
          .translate(0, 0, 0.5),
        new T.ShaderMaterial({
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
      )
      const halo = new T.Mesh(
        new T.PlaneGeometry(2.25, 2.25),
        new T.ShaderMaterial({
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
      )
      halo.position.z = 0.18
      const spill = new T.PointLight(0x66caff, 0, 3)
      spill.position.z = 0.37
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
        flame.scale.z = 0.01 + burn * 3.4
        flame.material.uniforms.power.value = burn * 0.83
        halo.material.uniforms.power.value = Math.sqrt(burn)
        spill.intensity = burn * 4
      }
    }
  }
}
