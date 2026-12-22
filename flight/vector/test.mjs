import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Steering } from './drive.mjs'
import rig from './rig.json' with { type: 'json' }
import { Vector3, Matrix4 } from 'three'

const data = readFileSync(new URL('./jets.glb', import.meta.url))
const model = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)))
const nozzle = model.nodes.find((n) => n.name === 'Wing_Titanium')
assert(
  !nozzle.translation && !nozzle.rotation && !nozzle.scale && !nozzle.matrix
)
const vertices = model.meshes[nozzle.mesh].primitives[0].attributes.POSITION
const { min, max } = model.accessors[vertices]
const attr = model.accessors[vertices]
const view = model.bufferViews[attr.bufferView]
const start =
  28 + data.readUInt32LE(12) + (view.byteOffset || 0) + (attr.byteOffset || 0)
let left = Infinity,
  right = -Infinity
for (let i = 0; i < attr.count; i++) {
  const offset = start + i * (view.byteStride || 12)
  if (Math.abs(data.readFloatLE(offset + 8) - max[2]) > 0.00001) continue
  left = Math.min(left, data.readFloatLE(offset))
  right = Math.max(right, data.readFloatLE(offset))
}
const tip = new Vector3((left + right) / 2, 0, max[2])
assert(
  Math.abs(tip.x - rig.span) < 0.001 && Math.abs(max[2] - rig.nozzle) < 0.001
)
assert(Math.abs(min[2] + rig.nozzle) < 0.001)
let drift = 0
for (const sign of [-1, 1]) {
  const d = new Steering()
  assert.equal(d.target(82, false), 82)
  d.enabled = true
  for (let i = 0; i < 240; i++) {
    d.step(1 / 120, sign)
    const pose = new Matrix4().makeRotationZ(d.angle)
    const world = tip
      .clone()
      .applyMatrix4(pose)
      .add(new Vector3(...rig.pivot))
    world.x *= sign
    drift = Math.max(
      drift,
      world.distanceTo(new Vector3(sign * d.x, d.y, rig.pivot[2] + rig.nozzle))
    )
    assert(Math.abs(d.power) <= 1)
  }
  assert.equal(d.travel, 1)
  assert.equal(d.target(82, true), 42)
  assert(d.rate * sign > 1.14)
  for (let i = 0; i < 180; i++) d.step(1 / 120, -sign)
  assert(d.rate * sign < -1.1)
  d.enabled = false
  for (let i = 0; i < 240; i++) {
    d.step(1 / 120, 0, true)
    assert(Math.abs(d.power) + d.boost <= 1.00001)
  }
  assert(Math.abs(d.target(82, true) - 115) < 0.1)
  assert.equal(d.travel, 0.46)
  d.reset()
  assert.equal(d.rate + d.travel + d.power + d.boost, 0)
}
console.log('maximum nozzle anchor drift (mm)', drift * 1000)
assert(drift < 0.001)

const low = new Steering()
assert.equal(low.target(12, true), 12)
low.step(1 / 120, 0, true)
assert(low.target(12, true) < 13)
low.enabled = true
for (let i = 0; i < 120; i++) low.step(1 / 120, 1, true)
assert.equal(low.target(12, true), 12)
