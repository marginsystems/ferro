// Build a self-contained glTF with one mesh and one primitive per finish.
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { readFileSync, writeFileSync } from 'node:fs'
const pi = Math.PI,
  V = T.Vector3
const finishes = [
  ['Ceramic', 0xffedd1, 0.23, 0.83],
  ['Vermilion', 0xf46424, 0.36, 0.68],
  ['Graphite', 0x28292c, 0.63, 0.75],
  ['Titanium', 0xb0a89c, 0.92, 0.54],
  ['Copper', 0xff955a, 0.9, 0.55],
  ['Glass', 0x223043, 0.62, 0.22],
  ['Foil', 0xe5aa45, 0.78, 0.67],
]
const parts = finishes.map(() => [])
function add(m, g, x = 0, y = 0, z = 0, rot = 0) {
  g.rotateZ(rot).translate(x, y, z)
  parts[m].push(g.index ? g.toNonIndexed() : g)
}
function panel(m, x, y, z, w, h, l, r = 0.03, rot = 0) {
  add(m, new RoundedBoxGeometry(w, h, l, 1, r), x, y, z, rot)
}
function shell(m, x, y, z, a, b, c) {
  add(m, new T.SphereGeometry(1, 48, 24).scale(a, b, c), x, y, z)
}
function barrel(m, x, y, z, r, end, l) {
  add(
    m,
    new T.CylinderGeometry(end, r, l, 64, 1, true).rotateX(pi / 2),
    x,
    y,
    z
  )
}
function rim(m, x, y, z, r, w) {
  add(m, new T.TorusGeometry(r, w, 8, 64), x, y, z)
}
function rod(m, a, b, r) {
  const d = new V(...b).sub(new V(...a))
  const g = new T.CylinderGeometry(r, r, d.length(), 10)
  g.applyQuaternion(
    new T.Quaternion().setFromUnitVectors(new V(0, 1, 0), d.normalize())
  )
  add(m, g, ...a.map((x, i) => (x + b[i]) / 2))
}
shell(2, 0, 0, -0.45, 1.28, 0.69, 2.8)
shell(0, 0, 0.27, -0.78, 1.21, 0.65, 2.7)
shell(3, 0, 0.7, -0.97, 0.79, 0.62, 1.49)
shell(5, 0, 0.78, -0.95, 0.74, 0.63, 1.42)
panel(2, 0, 0.05, 1.48, 2.54, 1, 0.74, 0.32)
panel(0, 0, 0.49, 1.29, 2.13, 0.27, 0.93, 0.13)
panel(2, 0, 0.07, 1.91, 1.79, 0.37, 0.22, 0.09)
for (let i = -5; i <= 5; i++) panel(3, i * 0.13, 0.04, 2.03, 0.035, 0.23, 0.035)
for (let i = 0; i < 6; i++) {
  const path = new T.CurvePath()
  path.add(new T.LineCurve3(new V(-0.66, 0.34, 0), new V(0.66, 0.34, 0)))
  for (const s of [1, -1]) {
    for (let j = 0; j < 24; j++) {
      const p = (k) =>
        new V(
          s * (0.66 + 0.34 * Math.sin((k * pi) / 24)),
          s * 0.34 * Math.cos((k * pi) / 24),
          0
        )
      path.add(new T.LineCurve3(p(j), p(j + 1)))
    }
    if (s === 1)
      path.add(new T.LineCurve3(new V(0.66, -0.34, 0), new V(-0.66, -0.34, 0)))
  }
  add(
    4,
    new T.TubeGeometry(path, 112, 0.048, 10, true),
    0,
    0.05,
    1.89 + 0.087 * i
  )
}
for (const s of [-1, 1]) {
  const x = s * 3.04,
    y = -0.46
  for (const i of [-1, 1]) {
    panel(3, 0.65 * s, 0.05 + 0.34 * i, 2.09, 0.095, 0.13, 0.62)
    for (const z of [-0.84, 1.08]) {
      const a = [s, 0.28 * i, z],
        b = [x * 0.9, y + 0.25 * i, z + 0.43]
      rod(2, a, b, 0.16)
      rod(3, [s, 0.36 * i, z + 0.12], [x * 0.9, y + 0.33 * i, z + 0.55], 0.094)
      rod(6, [s, 0.39 * i, z + 0.23], [x * 0.9, y + 0.36 * i, z + 0.66], 0.038)
      rod(3, a, [x * 0.9, y - 0.26 * i, z + 0.43], 0.063)
      panel(
        3,
        s * 1.42,
        0.25 * i - 0.1,
        z + 0.12,
        0.26,
        0.38,
        0.49,
        0.08,
        -s * 0.33
      )
    }
  }
  rod(3, [s * 1.35, 0.24, 1.13], [x, 0.06, -0.97], 0.083)
  rod(4, [s * 1.14, -0.1, 1.58], [x, -0.6, 1.93], 0.056)
  panel(0, s * 0.89, 0.57, 0.26, 0.32, 0.23, 1.38, 0.09)
  for (let i = 0; i < 9; i++)
    panel(2, s * 0.89, 0.69, 0.87 - i * 0.14, 0.23, 0.025, 0.067, 0.01)
  rod(6, [s, 0.49, -0.14], [1.36 * s, 0.84, 0.28], 0.029)
  rod(6, [1.36 * s, 0.84, 0.28], [1.36 * s, 0.84, 1.25], 0.029)
  rod(6, [1.36 * s, 0.84, 1.25], [s, 0.33, 1.63], 0.029)
  shell(2, x, y, 0.26, 0.78, 0.78, 2.31)
  barrel(0, x, y, -1.28, 0.39, 0.78, 1.12)
  barrel(3, x, y, -0.5, 0.78, 0.81, 0.45)
  barrel(1, x, y, 0.59, 0.81, 0.82, 1.75)
  barrel(2, x, y, 1.69, 0.81, 0.72, 0.47)
  barrel(3, x, y, 2, 0.74, 0.58, 0.37)
  barrel(2, x, y, 2.17, 0.58, 0.51, 0.33)
  for (const [z, r, m] of [
    [-1.73, 0.44, 3],
    [-0.73, 0.77, 2],
    [-0.35, 0.8, 3],
    [-0.27, 0.81, 2],
    [0.15, 0.813, 1],
    [1.37, 0.816, 3],
    [1.45, 0.81, 2],
    [1.87, 0.75, 3],
    [2.13, 0.62, 2],
    [2.31, 0.53, 3],
  ])
    rim(m, x, y, z, r, 0.037)
  for (let j = 0; j < 32; j++) {
    const a = (j * pi) / 16
    const tab = (m, r, z, w, h, l) =>
      panel(m, x - r * Math.sin(a), y + r * Math.cos(a), z, w, h, l, 0.012, a)
    tab(j % 2 ? 2 : 3, 0.745, 1.77, 0.095, 0.1, 0.49)
    tab(2, 0.592, 2.16, 0.101, 0.067, 0.28)
    if (j % 4 === 0) {
      tab(3, 0.81, -0.38, 0.092, 0.092, 0.55)
      tab(2, 0.82, 0.73, 0.027, 0.018, 1.22)
      tab(0, 0.82, 1.19, 0.06, 0.02, 0.17)
    }
  }
  panel(2, x, 0.37, 0.42, 0.25, 0.09, 0.84)
  panel(3, x, 0.41, 0.19, 0.16, 0.042, 0.32)
  panel(2, x + s * 0.81, y, 0.21, 0.17, 0.31, 1.28)
  panel(0, x + s * 0.87, y, 0.24, 0.14, 0.21, 0.74)
}
const chunks = [],
  json = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'Kestrel', mesh: 0 }],
    meshes: [{ primitives: [] }],
    materials: [],
    images: [],
    textures: [],
    accessors: [],
    bufferViews: [],
  }
let size = 0
function pack(b) {
  const index =
    json.bufferViews.push({
      buffer: 0,
      byteOffset: size,
      byteLength: b.length,
    }) - 1
  chunks.push(b, Buffer.alloc(-b.length & 3))
  size += (b.length + 3) & ~3
  return index
}
for (const name of ['coat', 'orm', 'normal']) {
  json.textures.push({ source: json.images.length })
  json.images.push({
    mimeType: 'image/jpeg',
    bufferView: pack(readFileSync('flight/' + name + '.jpg')),
  })
}
parts.forEach((group, material) => {
  const [name, c, metallicFactor, roughnessFactor] = finishes[material]
  json.materials.push({
    name,
    pbrMetallicRoughness: {
      metallicFactor,
      roughnessFactor,
      baseColorFactor: [...new T.Color(c).toArray(), 1],
      baseColorTexture: { index: 0 },
      metallicRoughnessTexture: { index: 1 },
    },
    normalTexture: { index: 2, scale: 0.52 },
  })
  const attributes = {}
  for (const [key, semantic] of Object.entries({
    position: 'POSITION',
    normal: 'NORMAL',
    uv: 'TEXCOORD_0',
  })) {
    const a = group.map((g) => g.attributes[key])
    const attr = {
      type: key === 'uv' ? 'VEC2' : 'VEC3',
      componentType: 5126,
      count: a.reduce((n, x) => n + x.count, 0),
      bufferView: pack(
        Buffer.concat(a.map((x) => Buffer.from(x.array.buffer)))
      ),
    }
    if (key === 'position') {
      const box = new T.Box3()
      group.forEach((g) => {
        g.computeBoundingBox()
        box.union(g.boundingBox)
      })
      attr.min = box.min.toArray()
      attr.max = box.max.toArray()
    }
    attributes[semantic] = json.accessors.push(attr) - 1
  }
  json.meshes[0].primitives.push({ material, attributes })
})
json.buffers = [{ byteLength: size }]
let str = JSON.stringify(json)
const meta = Buffer.from(str.padEnd((str.length + 3) & ~3))
const words = (...a) => Buffer.from(new Uint32Array(a).buffer)
writeFileSync(
  'flight/kestrel.glb',
  Buffer.concat([
    words(0x46546c67, 2, 28 + meta.length + size, meta.length, 0x4e4f534a),
    meta,
    words(size, 0x004e4942),
    ...chunks,
  ])
)
