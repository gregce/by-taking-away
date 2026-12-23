// Loads the packed shapes that tools/pack.mjs writes.
import { BufferGeometry, BufferAttribute } from 'three'
import { MeshoptDecoder } from 'meshoptimizer/decoder'

const kinds = {
  pos16: [Uint16Array, true],
  oct8: [Int8Array, true],
  unorm8: [Uint8Array, true],
  u8: [Uint8Array, false],
  u16: [Uint16Array, false],
  u32: [Uint32Array, false],
  f16: [Uint16Array, false],
  f32: [Float32Array, false],
}
const files = new Map()

/** Loads public/assets/<name>.bin once. Returns { meta, meshes: { name: { index, attributes } } } with plain arrays. */
export function loadPack(name) {
  if (!files.has(name))
    files.set(
      name,
      read(name).catch((e) => {
        files.delete(name)
        throw e
      }),
    )
  return files.get(name)
}

async function read(name) {
  const [res] = await Promise.all([fetch(`${import.meta.env.BASE_URL}assets/${name}.bin`), MeshoptDecoder.ready])
  if (!res.ok) throw new Error(`${name} did not load (${res.status})`)
  const buf = await res.arrayBuffer(),
    head = new DataView(buf)
  if (head.getUint32(0) !== 0x42544131) throw new Error(`${name} is not a shape file`)
  const len = head.getUint32(4, true),
    doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, len))),
    base = 8 + len
  const src = (p) => new Uint8Array(buf, base + p.at, p.bytes)
  for (const m of Object.values(doc.meshes)) {
    if (m.index) {
      const out = new Uint32Array(m.index.count)
      MeshoptDecoder.decodeIndexBuffer(new Uint8Array(out.buffer), m.index.count, 4, src(m.index))
      m.index = out
    }
    for (const a of Object.values(m.attributes)) {
      const [Type, norm] = kinds[a.kind],
        stride = Type.BYTES_PER_ELEMENT * a.size,
        out = new Uint8Array(a.count * stride)
      MeshoptDecoder.decodeVertexBuffer(out, a.count, stride, src(a))
      a.array = new Type(out.buffer)
      a.normalized = norm
    }
  }
  return doc
}

/**
 * Makes a BufferGeometry of 1 mesh of a pack. `position` comes as 0 to 1 over the mesh's box, so the materials read
 * `uBox` (offset in xyz, scale in w), which is at geometry.userData.box. `normal` comes as 2 numbers (octahedral).
 */
export function toGeometry(mesh) {
  const g = new BufferGeometry()
  for (const [key, a] of Object.entries(mesh.attributes)) {
    g.setAttribute(key, new BufferAttribute(a.array, a.size, a.normalized))
    if (a.kind === 'pos16') {
      g.userData.box = [...a.offset, a.scale]
    }
  }
  if (mesh.index) g.setIndex(new BufferAttribute(mesh.index, 1))
  return g
}
