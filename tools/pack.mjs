// The last step of every shape. Packs work/raw/<name>.json and .bin small, with meshoptimizer.
// The file: 'BTA1', the length of the JSON as 4 bytes, the JSON padded to 4 bytes, then the packed parts.
//
// Usage:  node tools/pack.mjs <name>...
// Reads:  work/raw/<name>.*
// Writes: public/assets/<name>.bin
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { MeshoptEncoder } from 'meshoptimizer'
const root = fileURLToPath(new URL('..', import.meta.url))
await MeshoptEncoder.ready
const bytes = { pos16: 2, oct8: 1, unorm8: 1, u8: 1, u16: 2, u32: 4, f16: 2, f32: 4 }
for (const name of process.argv.slice(2)) {
  const doc = JSON.parse(readFileSync(`${root}work/raw/${name}.json`))
  const raw = readFileSync(`${root}work/raw/${name}.bin`)
  const parts = []
  let at = 0,
    plain = 0
  const put = (b) => {
    parts.push(b, Buffer.alloc((4 - (b.length % 4)) % 4))
    const o = at
    at += b.length + ((4 - (b.length % 4)) % 4)
    return o
  }
  for (const m of Object.values(doc.meshes)) {
    const attrs = Object.entries(m.attributes)
    let remap = null,
      count = attrs[0]?.[1].count ?? 0
    if (m.index) {
      let index = new Uint32Array(
        raw.buffer.slice(raw.byteOffset + m.index.at, raw.byteOffset + m.index.at + m.index.count * 4),
      )
      const [r, unique] = MeshoptEncoder.reorderMesh(index, true, true)
      remap = r
      count = unique
      const b = Buffer.from(MeshoptEncoder.encodeIndexBuffer(new Uint8Array(index.buffer), index.length, 4))
      m.index = { at: put(b), bytes: b.length, count: index.length }
      plain += index.length * 4
    }
    for (const [, a] of attrs) {
      const stride = bytes[a.kind] * a.size,
        src = raw.subarray(a.at, a.at + a.count * stride)
      let v = new Uint8Array(src)
      if (remap) {
        v = new Uint8Array(count * stride)
        for (let i = 0; i < a.count; i++)
          if (remap[i] !== 0xffffffff) v.set(src.subarray(i * stride, (i + 1) * stride), remap[i] * stride)
      }
      const b = Buffer.from(MeshoptEncoder.encodeVertexBuffer(v, v.length / stride, stride))
      a.count = v.length / stride
      a.at = put(b)
      a.bytes = b.length
      plain += v.length
    }
  }
  let head = Buffer.from(JSON.stringify(doc))
  head = Buffer.concat([head, Buffer.alloc((4 - (head.length % 4)) % 4, 32)])
  const len = Buffer.alloc(4)
  len.writeUInt32LE(head.length)
  mkdirSync(`${root}public/assets`, { recursive: true })
  const out = Buffer.concat([Buffer.from('BTA1'), len, head, ...parts])
  writeFileSync(`${root}public/assets/${name}.bin`, out)
  console.log(
    name,
    (out.length / 1024).toFixed(0),
    'KB packed,',
    (plain / 1024).toFixed(0),
    'KB plain,',
    Object.entries(doc.meshes)
      .map(
        ([k, m]) =>
          `${k} ${m.index ? m.index.count / 3 + ' faces ' : ''}${Object.values(m.attributes)[0]?.count} points`,
      )
      .join('; '),
  )
}
