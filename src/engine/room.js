// The studio: a round wooden turntable on a dusty floor, and a plaster wall with the light of a window on it.
import * as THREE from 'three'
import { woodMaterial, floorMaterial, wallMaterial, depthMaterial } from './materials.js'

const load = (name) =>
  new Promise((ok, no) =>
    new THREE.TextureLoader().load(
      `${import.meta.env.BASE_URL}assets/${name}.webp`,
      (t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping
        t.anisotropy = 8
        t.generateMipmaps = true
        t.minFilter = THREE.LinearMipmapLinearFilter
        t.colorSpace = THREE.NoColorSpace
        ok(t)
      },
      undefined,
      no,
    ),
  )
export const TABLE = { radius: 0.86, thick: 0.115, floor: -0.42 }

/** The years that the page cuts into the wall, and after them what is left to do. 0 is the plain wall. */
export const YEARS = [
  '',
  '2006',
  '2016',
  '2022',
  '2023',
  '2024',
  '2025',
  '2026',
  'Say it',
  'Take away',
  'Look',
  'Stop',
  'Undo',
]
const A = new THREE.Vector3(),
  B = new THREE.Vector3(),
  GLYPHS = 0.92 // the words fill this share of their picture
function yearPicture(text) {
  const c = document.createElement('canvas'),
    set = (px) => {
      g.font = `600 ${px}px 'Eczar Variable', Georgia, serif`
    }
  c.width = 1024
  c.height = 512
  const g = c.getContext('2d')
  g.fillStyle = '#000'
  g.fillRect(0, 0, 1024, 512)
  g.fillStyle = '#fff'
  g.textAlign = 'left'
  g.textBaseline = 'alphabetic'
  set(430)
  const word = !/\d/.test(text),
    px = Math.min(word ? 350 : 430, (430 * 1024 * GLYPHS) / g.measureText(text).width)
  set(px)
  g.fillText(text, 512 * (1 - GLYPHS), 401 - (word ? px * 0.17 : 0))
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.NoColorSpace
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.anisotropy = 4
  return t
}

export class Room extends THREE.Group {
  /** The title needs only the wall. The wood and the floor are plain until furnish() has loaded them. */
  static async make(light) {
    const plain = (v) => {
        const t = new THREE.DataTexture(new Uint8Array([v, v, v, 255]), 1, 1)
        t.wrapS = t.wrapT = THREE.RepeatWrapping
        t.needsUpdate = true
        return t
      },
      [map, bump] = await Promise.all([load('plaster'), load('plaster-n')])
    return new Room(light, {
      wood: { map: plain(90), bump: plain(128) },
      plaster: { map, bump },
      floor: { map: plain(110), bump: plain(128) },
    })
  }
  async furnish() {
    await Promise.all(
      [
        ['wood', this.wood],
        ['floor', this.ground.material],
      ].map(async ([name, material]) => {
        const [map, bump] = await Promise.all([load(name), load(`${name}-n`)])
        material.uniforms.uMap.value = map
        material.uniforms.uBump.value = bump
      }),
    )
  }
  constructor(light, tex) {
    super()
    const { radius: r, thick: t, floor } = TABLE,
      e = 0.014,
      pts = [
        [0, 0],
        [r - e, 0],
        [r - e * 0.3, -e * 0.3],
        [r, -e],
        [r, -t * 0.47],
        [r - 0.006, -t * 0.5],
        [r, -t * 0.53],
        [r, -t + e],
        [r - e, -t],
        [0, -t],
      ].map((v) => new THREE.Vector2(...v))
    const flat = (v) => {
      const g = new THREE.LatheGeometry(v, 128).toNonIndexed()
      const i = g.attributes.position
      const n = g.attributes.normal
      const a = new THREE.Vector3(),
        b = new THREE.Vector3(),
        c = new THREE.Vector3()
      for (let k = 0; k < i.count; k += 3) {
        a.fromBufferAttribute(i, k)
        b.fromBufferAttribute(i, k + 1)
        c.fromBufferAttribute(i, k + 2)
        const m = b.clone().sub(a).cross(c.clone().sub(a)).normalize()
        for (let j = 0; j < 3; j++) {
          if (Math.abs(m.y) > 0.9) n.setXYZ(k + j, 0, Math.sign(m.y), 0)
        }
      }
      return g
    }
    pts.reverse()
    this.wood = woodMaterial(light, tex.wood)
    this.top = new THREE.Mesh(flat(pts), this.wood)
    this.top.userData.depth = depthMaterial(this.top.geometry)
    this.add(this.top)
    light.add(this.top)
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.34, -floor - t, 40), this.wood)
    foot.position.y = (-t + floor) / 2
    foot.userData.depth = depthMaterial(foot.geometry)
    this.add(foot)
    light.add(foot)
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(48, 12).rotateX(-Math.PI / 2), floorMaterial(light, tex.floor))
    this.ground.position.set(0, floor, 2.6)
    this.add(this.ground)
    this.wall = new THREE.Mesh(new THREE.PlaneGeometry(48, 9), wallMaterial(light, tex.plaster))
    this.wall.position.set(0, floor + 4.5, -2.6)
    this.add(this.wall)
    const skirt = new THREE.Mesh(
      new THREE.BoxGeometry(48, 0.17, 0.05),
      wallMaterial(light, tex.plaster, { uTint: { value: new THREE.Color(1.05, 1.03, 0.98) } }),
    )
    skirt.position.set(0, floor + 0.085, -2.575)
    this.add(skirt)
    for (const o of this.children) o.frustumCulled = false
  }
  /**
   * Cuts word k of YEARS into the wall, `on` from 0 to 1. It stands above the words
   * of the page, wherever the camera is.
   */
  year(k, on, camera, place) {
    const u = this.wall.material.uniforms
    u.uYearOn.value = YEARS[k] ? on * on * (3 - 2 * on) : 0
    if (!YEARS[k]) return
    u.uYear.value = (this.pictures ??= {})[k] ??= yearPicture(YEARS[k])
    const [l, r, y] = place,
      wide = (k > 7 ? 1.18 : 1) * (r - l),
      a = this.hit(camera, l, y, A),
      b = this.hit(camera, l + wide, y, B),
      w = (b.x - a.x) / 2 / GLYPHS
    u.uYearBox.value.set((a.x + b.x) / 2, (a.y + b.y) / 2, w, w / 2)
  }
  /** The point of the wall behind a place in the window (x and y from 0 to 1, from the top left). */
  hit(camera, x, y, out) {
    out
      .set(x * 2 - 1, 1 - y * 2, 0.5)
      .unproject(camera)
      .sub(camera.position)
    return out.multiplyScalar((this.wall.position.z - camera.position.z) / out.z).add(camera.position)
  }
  /** 0 = a clean room, 1 = the end of a long day of carving. */
  set dust(v) {
    this.wood.uniforms.uDust.value = v
    this.ground.material.uniforms.uDust.value = v
  }
}
