import { Steering } from './vector/drive.mjs'
import rig from './vector/rig.json'
import * as T from 'three'
import { Octree } from 'three/addons/math/Octree.js'
import { height, sun, create } from './world.js'
const V = T.Vector3,
  { clamp, damp } = T.MathUtils
const renderer = new T.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
})
const canvas = renderer.domElement
document.body.append(canvas)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = T.PCFShadowMap
renderer.toneMapping = T.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.18
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(54, 1, 0.19, 4900)
function resize() {
  renderer.setPixelRatio(devicePixelRatio)
  renderer.setSize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
resize()
addEventListener('resize', resize)
const key = new T.DirectionalLight(new T.Color(1, 0.565, 0.238), 12.5)
key.castShadow = true
key.shadow.mapSize.set(4096, 4096)
Object.assign(key.shadow.camera, {
  left: -108,
  right: 108,
  top: 108,
  bottom: -108,
  near: 0.1,
  far: 980,
})
key.shadow.camera.updateProjectionMatrix()
key.shadow.normalBias = 0.07
key.shadow.bias = -0.000042
key.shadow.radius = 2
scene.add(key, key.target)
const ship = new T.Group(),
  p = ship.position,
  v = new V(),
  cmd = new V()
const jets = []
for (const side of [-1, 1]) {
  const jet = new T.Group()
  jet.position.set(side * 3.04, -0.46, 2.39)
  ship.add(jet)
  jet.add(
    new T.Mesh(
      new T.CircleGeometry(0.475, 48),
      new T.MeshBasicMaterial({ color: new T.Color(2, 5, 11) })
    )
  )
  const plume = new T.Mesh(
    new T.CylinderGeometry(0.28, 0.33, 1, 32, 1, true)
      .rotateX(Math.PI / 2)
      .translate(0, 0, 0.5),
    new T.ShaderMaterial({
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      vertexShader:
        'varying float t;varying float rim;void main(){t=position.z;rim=abs(dot(normalMatrix*normal,normalize((modelViewMatrix*vec4(position,1.)).xyz)));gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        'varying float t;varying float rim;void main(){gl_FragColor=vec4(.35,.61,1.,pow(1.-t,3.)*smoothstep(.0,.68,rim)*.62);}',
    })
  )
  jet.add(plume)
  const flare = new T.Mesh(
    new T.PlaneGeometry(3.8, 3.8),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader:
        'varying vec2 st;void main(){st=uv-.5;vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.);p.xy+=position.xy;gl_Position=projectionMatrix*p;}',
      fragmentShader:
        'varying vec2 st;void main(){gl_FragColor=vec4(.25,.55,1.,exp(-dot(st,st)*26.)*.9);}',
    })
  )
  flare.position.z = 0.36
  jet.add(flare)
  jets.push(plume)
}
const held = new Set()
const info = document.querySelector('#info'),
  start = document.querySelector('#start')
let skim,
  yaw,
  pitch,
  roll,
  speed,
  look,
  lift,
  zoom,
  running,
  drag = false,
  paused = false,
  illuminate,
  archTree,
  planet
const body = new T.Sphere(p, 4.1)
const steering = new Steering()
const rotation = new T.Euler()
const tip = new T.Sphere(new V(), Math.hypot(rig.radius, rig.nozzle))
const mode = document.querySelector('#mode')
function reset() {
  steering.reset()
  p.set(0, height(0, 317) + 3.6, 317)
  v.setScalar(0)
  yaw = pitch = roll = speed = look = lift = 0
  zoom = 21.8
  running = paused = false
  skim = true
  start.hidden = true
  held.clear()
}
function input(e) {
  if (e.altKey || e.metaKey || e.ctrlKey || e.target.tagName === 'A') return
  if (e.code === 'Space') {
    e.preventDefault()
    if (!e.repeat && !paused) steering.enabled = !steering.enabled
    return
  }
  if (e.code.startsWith('Arrow')) e.preventDefault()
  if (e.repeat) return
  if (e.code === 'KeyR') return reset()
  if (e.code === 'KeyH') document.body.classList.toggle('clean')
  if (e.code === 'KeyP' && running) {
    paused = !paused
    start.hidden = !paused
    start.textContent = 'PAUSED'
  }
  if (e.code === 'KeyC') {
    look = lift = 0
    zoom = 21.8
  }
  if (e.code === 'KeyW' && !running) {
    running = true
    speed = 32
  }
  held.add(e.code)
}
function suspend() {
  held.clear()
  drag = false
  if (running) {
    paused = true
    start.hidden = false
    start.textContent = 'P TO RESUME'
  }
}
const axis = (...codes) => Number(codes.some((k) => held.has(k)))
function resolveArch(collider) {
  const hit = archTree.sphereIntersect(collider)
  if (!hit) return
  p.addScaledVector(hit.normal, hit.depth)
  v.addScaledVector(hit.normal, -1.3 * Math.min(v.dot(hit.normal), 0))
  speed = Math.max(12, speed * 0.95)
}
function step(dt) {
  const turn = axis('KeyA', 'ArrowLeft') - axis('KeyD', 'ArrowRight')
  const climb = axis('ArrowUp') - axis('ArrowDown')
  if (climb > 0) skim = false
  if (climb < 0 && p.y - height(p.x, p.z) < 9) skim = true
  roll = damp(roll, turn * 0.87, 5, dt)
  pitch = damp(pitch, climb * 0.78, 4.8, dt)
  const boost = axis('ShiftLeft', 'ShiftRight')
  steering.step(dt, roll / 0.87, boost)
  yaw += (roll * 1.32 + steering.rate) * dt
  speed = clamp(speed + dt * (axis('KeyW') * 31 - axis('KeyS') * 49), 12, 82)
  const thrust = steering.target(speed, boost)
  cmd
    .set(
      -Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      -Math.cos(yaw) * Math.cos(pitch)
    )
    .multiplyScalar(thrust)
  // Flight computer commands lateral thrust and offsets gravity. Bound thrust per tick.
  cmd.sub(v).multiplyScalar(4.8)
  let floor = -Infinity
  for (let i = 0; i < 6; i++) {
    const t = i * 0.071
    floor = Math.max(
      floor,
      height(p.x + v.x * t, p.z + v.z * t) + 4.2 - i * 0.45
    )
  }
  cmd.y +=
    1.6 + Math.max(skim && !climb ? -97 : 0, (floor - p.y) * 38 - v.y * 6)
  v.addScaledVector(cmd.clampLength(0, 125), dt)
  v.y -= 1.6 * dt
  p.addScaledVector(v, dt)
  const ground = height(p.x, p.z)
  if (p.y < ground + 3.2) {
    p.y = ground + 3.2
    v.y = Math.max(0, v.y)
  }
  if (p.y > 210) {
    p.y = 210
    v.y = Math.min(0, v.y)
  }
  const nearArch = Math.abs(p.z + 135) < 52 && Math.abs(p.x - 40) < 134
  if (nearArch) resolveArch(body)
  rotation.set(pitch, yaw, roll, 'YXZ')
  for (const side of [-1, 1]) {
    const c = tip.center
      .set(side * steering.x, steering.y, rig.pivot[2])
      .applyEuler(rotation)
      .add(p)
    const overlap = height(c.x, c.z) + tip.radius - c.y
    if (overlap > 0) {
      p.y += overlap
      c.y += overlap
      v.y = Math.max(0, v.y)
    }
    if (nearArch) resolveArch(tip)
  }
  if (Math.max(Math.abs(p.x), Math.abs(p.z)) > 690) {
    const delta = Math.atan2(p.x, p.z) - yaw
    yaw += clamp(
      Math.atan2(Math.sin(delta), Math.cos(delta)),
      -1.9 * dt,
      1.9 * dt
    )
  }
  for (const k of ['x', 'z'])
    if (Math.abs(p[k]) > 837) {
      p[k] = Math.sign(p[k]) * 837
      v[k] = 0
    }
}
const arm = new V(),
  ray = new T.Ray(),
  q = new V()
function follow() {
  const angle = clamp(0.415 + lift - pitch * 0.68, -1.2, 1.45)
  arm.set(
    Math.sin(yaw + look) * Math.cos(angle),
    Math.sin(angle),
    Math.cos(yaw + look) * Math.cos(angle)
  )
  let distance = zoom * (1 - 0.115 * steering.authority)
  if (Math.abs(p.z + 135) < zoom + 50) {
    const hit = archTree.rayIntersect(ray.set(p, arm))
    if (hit) distance = Math.min(distance, Math.max(1, hit.distance - 0.65))
  }
  for (let i = 1; i <= distance; i++) {
    q.copy(p).addScaledVector(arm, i)
    if (q.y < height(q.x, q.z) + 0.63) {
      distance = Math.max(1, i - 1)
      break
    }
  }
  camera.position.copy(p).addScaledVector(arm, distance)
  camera.rotation.set(-angle + 0.222 - 0.082 * roll * roll, yaw + look, roll * 0.17, 'YXZ')
  planet.position.copy(camera.position)
}
let last
function draw(now) {
  let dt = Math.min(0.1, (now - last) / 1000)
  last = now
  if (!running) steering.step(dt, 0)
  if (running && !paused)
    while (dt > 0) {
      step(Math.min(dt, 1 / 120))
      dt -= 1 / 120
    }
  ship.rotation.set(pitch, yaw, roll, 'YXZ')
  key.target.position.copy(p)
  key.position.copy(p).addScaledVector(sun, 710)
  for (const jet of jets) jet.scale.z = 5.3 + v.length() * 0.055
  illuminate(v.length(), steering)
  mode.textContent = steering.enabled
    ? steering.travel === 1
      ? 'VECTOR · TIGHT TURN'
      : 'DEPLOYING'
    : steering.boost > 0
      ? 'BOOST'
      : steering.travel === 0
        ? 'CRUISE'
        : 'FOLDING'
  follow()
  info.textContent =
    Math.round(v.length()) +
    ' M/S   ·   ' +
    Math.round(p.y - height(p.x, p.z)) +
    ' M AGL'
  renderer.render(scene, camera)
  requestAnimationFrame(draw)
}
async function boot() {
  const world = await create(scene, ship)
  illuminate = world.illuminate
  planet = world.planet
  archTree = new Octree().fromGraphNode(world.arch)
  reset()
  addEventListener('keydown', input)
  addEventListener('keyup', (e) => held.delete(e.code))
  addEventListener('blur', suspend)
  canvas.onpointerdown = (e) => {
    drag = true
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onlostpointercapture = () => (drag = false)
  canvas.onpointermove = (e) => {
    if (drag) {
      look -= e.movementX * 0.006
      lift = clamp(lift + e.movementY * 0.005, -1.37, 1)
    }
  }
  canvas.onwheel = (e) =>
    (zoom = clamp(zoom * Math.exp(e.deltaY * 0.001), 10, 52))
  last = performance.now()
  draw(last)
}
boot().catch((e) => {
  console.error(e)
  start.hidden = false
  start.textContent = 'Flight unavailable · Reload to retry'
})
