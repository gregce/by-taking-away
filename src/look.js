// The workbench: the light, the stone or 1 prop by itself. The build leaves it out. See "Looking at it" in
// docs/HOW-THE-PAGE-WORKS.md.
import * as THREE from 'three'
import { loadPack, toGeometry } from './engine/assets.js'
import { Light } from './engine/light.js'
import { depthMaterial } from './engine/materials.js'
import { marbleMaterial } from './engine/marble.js'
import { Room } from './engine/room.js'
import { Stone } from './engine/stone.js'
import { Fall } from './engine/fall.js'
const q = new URLSearchParams(location.search),
  renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  })
renderer.outputColorSpace = THREE.LinearSRGBColorSpace
renderer.setPixelRatio(+(q.get('dpr') ?? 1.5))
renderer.setSize(innerWidth, innerHeight)
document.body.append(renderer.domElement)
const scene = new THREE.Scene(),
  cam = new THREE.PerspectiveCamera(+(q.get('fov') ?? 24), innerWidth / innerHeight, 0.05, 40),
  light = new Light(q.get('q') ?? 'high')
const ang = (+(q.get('a') ?? 20) * Math.PI) / 180,
  dist = +(q.get('d') ?? 4.4)
cam.position.set(Math.sin(ang) * dist, +(q.get('h') ?? 0.95), Math.cos(ang) * dist)
cam.lookAt(0, +(q.get('y') ?? 0.52), 0)
cam.setViewOffset(innerWidth, innerHeight, -innerWidth * +(q.get('s') ?? 0.14), 0, innerWidth, innerHeight)
const u = light.uniforms,
  tone = {
    morning: ['#e6ecf2', 2.0, '#a9b3bd', 0.62, '#8d7f70', 0.34],
    noon: ['#fff3e2', 2.6, '#b4b8bb', 0.6, '#9a8a78', 0.36],
    gold: ['#ffc98a', 2.9, '#8d93a0', 0.5, '#9a7350', 0.36],
  }[q.get('t') ?? 'morning']
u.uSun.value.set(tone[0]).multiplyScalar(tone[1])
u.uSky.value.set(tone[2]).multiplyScalar(tone[3])
u.uBounce.value.set(tone[4]).multiplyScalar(tone[5])
u.uExposure.value = +(q.get('e') ?? 1)
const g = toGeometry((await loadPack(q.get('m') ?? 'sit')).meshes.high),
  cat = new THREE.Mesh(g, marbleMaterial(light, g))
cat.frustumCulled = false
cat.userData.depth = depthMaterial(g)
cat.rotation.y = (+(q.get('r') ?? 0) * Math.PI) / 180
scene.add(cat)
light.add(cat)
const room = await Room.make(light)
await room.furnish()
room.dust = +(q.get('dust') ?? 0.2)
scene.add(room)
light.aim(new THREE.Vector3(0.1, 0.28, 0.1), 1.5)
const props = import.meta.glob('./props/*.js')
if (q.has('prop'))
  for (const n of q.get('prop').split(',')) {
    const { default: Prop } = await props[`./props/${n}.js`]()
    const prop = await Prop.make({ light, renderer, camera: cam, room, scene })
    scene.add(prop.group ?? prop)
    prop.set(Object.fromEntries([...q].map(([k, v]) => [k, isNaN(+v) || v === '' ? v : +v])))
    window.prop = prop
  }
if (q.get('cat') === '0') cat.visible = false
if (q.has('stone')) {
  const pk = await loadPack((q.get('m') ?? 'sit') + '-stone'),
    st = new Stone(light, pk, toGeometry(pk.meshes.pieces))
  scene.add(st)
  light.add(st)
  st.rotation.y = cat.rotation.y
  const [cut, cut1, cut2] = q.get('stone').split(',').map(Number),
    lean = +(q.get('lean') ?? 0)
  for (let i = 0; i < st.count; i++) {
    const [k, x, y, z] = st.info[i]
    if (y - z * lean + Math.sin(i * 91.7) * 0.03 > [cut, cut1 ?? cut + 0.1, cut2 ?? cut + 0.2][k])
      st.put(i, null, null, 0)
  }
  st.update()
  if (q.has('time')) {
    const fall = new Fall(st, await loadPack((q.get('m') ?? 'sit') + '-fall'))
    const t = +q.get('time')
    fall.set({ t, own: fall.own(t) })
    window.fall = fall
  }
}
light.render(renderer)
renderer.render(scene, cam)
const t = performance.now()
const px = new Uint8Array(4),
  gl = renderer.getContext()
for (let i = 0; i < 20; i++) {
  light.dirty = true
  light.render(renderer)
  renderer.render(scene, cam)
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
}
window.lookMs = (performance.now() - t) / 20
document.title = 'ready'
window.info = renderer.info.render
