// A small block of noise that repeats, made once in the browser. The veins of the stone and the plaster read it.
import * as THREE from 'three'

export function noiseBlock(size = 48, seed = 7) {
  let s = seed
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  const data = new Uint8Array(size ** 3 * 4),
    add = (cells, gain, ch, out) => {
      const g = new Float32Array(cells ** 3)
      for (let i = 0; i < g.length; i++) g[i] = rnd() * 2 - 1
      const at = (x, y, z) =>
          g[((x + cells) % cells) + ((y + cells) % cells) * cells + ((z + cells) % cells) * cells * cells],
        f = (t) => t * t * t * (t * (t * 6 - 15) + 10),
        k = cells / size
      let i = 0
      for (let z = 0; z < size; z++)
        for (let y = 0; y < size; y++)
          for (let x = 0; x < size; x++, i++) {
            const X = x * k,
              Y = y * k,
              Z = z * k,
              x0 = Math.floor(X),
              y0 = Math.floor(Y),
              z0 = Math.floor(Z),
              u = f(X - x0),
              v = f(Y - y0),
              w = f(Z - z0),
              l = (a, b, t) => a + (b - a) * t
            out[i * 4 + ch] +=
              gain *
              l(
                l(l(at(x0, y0, z0), at(x0 + 1, y0, z0), u), l(at(x0, y0 + 1, z0), at(x0 + 1, y0 + 1, z0), u), v),
                l(
                  l(at(x0, y0, z0 + 1), at(x0 + 1, y0, z0 + 1), u),
                  l(at(x0, y0 + 1, z0 + 1), at(x0 + 1, y0 + 1, z0 + 1), u),
                  v,
                ),
                w,
              )
          }
    }
  const f = new Float32Array(size ** 3 * 4)
  for (let ch = 0; ch < 3; ch++)
    for (const [c, g] of [
      [4, 0.5],
      [8, 0.28],
      [16, 0.16],
    ])
      add(c, g, ch, f)
  for (const [c, g] of [
    [12, 0.4],
    [24, 0.6],
  ])
    add(c, g, 3, f)
  for (let i = 0; i < f.length; i++) data[i] = Math.max(0, Math.min(255, Math.round((f[i] * 0.9 + 0.5) * 255)))
  const t = new THREE.Data3DTexture(data, size, size, size)
  t.format = THREE.RGBAFormat
  t.type = THREE.UnsignedByteType
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true
  t.unpackAlignment = 1
  t.needsUpdate = true
  return t
}
