// How big a piece could you ask for? Stones of the true size, beside a chalk outline of the cat that never changes.
// The shapes come from tools/parts.py. The whole cat is the finished one, before it is polished.
import * as THREE from 'three'
import { loadPack, toGeometry } from '../engine/assets.js'
import { unpackGLSL } from '../engine/light.js'
import { marbleMaterial } from '../engine/marble.js'
import { depthMaterial } from '../engine/materials.js'

const BRICK = { at: [0.72, 0.0202, 0.14], turn: 0.5 } // where the brick lies on the table
const CHALK = 2.3 // the most that the line is wide in a window of common height, in points
// how far the stones are worked, as uFinish of marble.js says: a calm face and chest,
// and tool marks on the back and the legs
const WORKED = { head: 2.3, rest: 0.8, front: [0, 0.35, 0.94, 0.14] }
const clamp = (v) => Math.min(1, Math.max(0, v ?? 0)),
  soft = (a, b, v) => {
    const t = clamp((v - a) / (b - a))
    return t * t * (3 - 2 * t)
  }

/** Puts new mains around a material: the old main becomes stone(), and the new code decides when to call it. */
function wrap(material, uniforms, vertex, fragment) {
  Object.assign(material.uniforms, uniforms)
  material.vertexShader = material.vertexShader.replace(/void main\s*\(\)/, 'void stone()') + vertex
  material.fragmentShader = material.fragmentShader.replace(/void main\s*\(\)/, 'void stone()') + fragment
  return material
}

// A broken face: flat blows, sugary grain, and a little dust that lies where the face looks up.
const brokenGLSL = /* glsl */ `
  uniform float uRough;
  vec3 broken(vec3 q, vec3 at, vec3 N, float open, float thin) {
    float vein;
    vec3 base = marble(q, vein);
    vec4 a = texture(uNoise, q * 4.1) - .5,
      b = texture(uNoise, q * 11.3 + .3) - .5,
      c = texture(uNoise, q * 31. + .7) - .5;
    vec3 n = normalize(N + (a.xyz * .12 + b.xyz * .12 + c.xyz * .26) * uRough);
    float pit = smoothstep(-.12, -.42, b.w);
    base *= mix(vec3(.99, .985, .97), vec3(.80, .79, .765), uRough) * (1. + c.w * .16) * (1. - pit * .10 * uRough);
    base = mix(base, vec3(.80, .785, .75), smoothstep(.3, .9, n.y) * .3);
    Surface s;
    s.p = at;
    s.n = n;
    s.v = normalize(cameraPosition - at);
    s.base = base;
    s.rough = .82;
    s.shine = .25;
    s.open = open * (1. - .1 * pit);
    s.thin = 1. + thin;
    s.wrap = .3;
    return finish(lit(s), gl_FragCoord.xy);
  }
`

/** Marble with rough faces where `side` is 1. uShow fades the whole piece in. */
function pieceMaterial(light, geometry) {
  return wrap(
    marbleMaterial(light, geometry),
    { uShow: { value: 1 }, uRough: { value: 1 } },
    /* glsl */ `
      \nin float side;
      out vec3 pRest;
      out vec3 pAt;
      out vec3 pNormal;
      out vec3 pSide;
      void main() {
        stone();
        vec3 p = position * uBox.w + uBox.xyz;
        pRest = p;
        pAt = (modelMatrix * vec4(p, 1.)).xyz;
        pNormal = mat3(modelMatrix) * unpackNormal(normal.xy);
        pSide = vec3(side, shade);
      }
    `,
    /* glsl */ `
      \nin vec3 pRest;
      in vec3 pAt;
      in vec3 pNormal;
      in vec3 pSide;
      uniform float uShow;
      ${brokenGLSL} void main() {
        if (pSide.x > .5) outColor = vec4(broken(pRest, pAt, normalize(pNormal), pSide.y, pSide.z), 1.);
        else stone();
        outColor.a = uShow;
      }
    `,
  )
}

/** The whole cat. It fades in over the 3 stones that it is made of, a hair in front of them. */
function wholeMaterial(light, geometry) {
  const m = wrap(
    marbleMaterial(light, geometry),
    { uShow: { value: 0 } },
    '\nvoid main() { stone(); }',
    '\nuniform float uShow; void main() { stone(); outColor.a = uShow; }',
  )
  Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 })
  return m
}

/** A shadow that comes and goes with its stone: it thins out in small dots, which the soft light smears together. */
function shadowMaterial(geometry, uShow) {
  const m = depthMaterial(geometry)
  m.uniforms.uShow = uShow
  m.fragmentShader = `
      precision highp float;
      uniform float uShow;
      out vec4 c;
      void main() {
        if (uShow < 1. && fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))) >= uShow) discard;
        c = vec4(1.);
      }
    `
  return m
}

// Where a line inside the figure ends, it thins out like the stroke of a hand, and does not stop in the air. 1 =
// drawn, 0 = not drawn. These ends are the 2 lines between the front legs, the fold of the tail, the hind foot behind
// the tail, the small gap between the tail and the leg, and the right side of the chest, which melts into the back
// when the reader stands further than 23 degrees to the right.
const STROKES = {
  sit: `
    float legs = smoothstep(.30, .22, q.y) + smoothstep(.045, .06, abs(q.x - .07)) + smoothstep(.45, .5, q.y);
    float flank = smoothstep(.38, .47, cameraPosition.x / length(cameraPosition.xz)) * smoothstep(.32, .42, q.y) *
        smoothstep(.72, .64, q.y) * smoothstep(.10, .12, q.x) * smoothstep(.02, .05, q.z);
    return min(legs, 1.) * (1. - flank) * smoothstep(.03, .075, distance(q, vec3(-.122, .072, .100))) *
        smoothstep(.045, .065, distance(q, vec3(-.065, .035, .03))) *
        smoothstep(.040, .060, distance(q, vec3(-.025, .085, .155)));
  `,
}
const hullVertex = /* glsl */ `
  uniform vec4 uBox;
  uniform vec2 uSize;
  uniform float uWide, uNear, uHide;
  uniform highp sampler3D uNoise;
  out vec3 pRest;
  out vec3 pAt;
  ${unpackGLSL} void main() {
    pRest = position * uBox.w + uBox.xyz;
    vec4 w = modelMatrix * vec4(pRest, 1.);
    pAt = w.xyz;
    vec4 p = projectionMatrix * viewMatrix * w;
    vec4 n = projectionMatrix * viewMatrix * vec4(mat3(modelMatrix) * unpackNormal(normal.xy), 0.);
    // the pressure of the hand
    vec2 way = (n.xy - p.xy / p.w * n.w) * uSize;
    float hand = mix(.6, 1.35, smoothstep(.28, .72, textureLod(uNoise, pRest * .9 + .3, 0.).x));
    // nearer at the foot, or the table hides the line
    vec4 near = projectionMatrix *
        (viewMatrix * w + vec4(0., 0., .035 * smoothstep(.03, .0, pRest.y) + uNear + uHide *
        (1. + 6. * smoothstep(.58, .68, pRest.y) + 5. * smoothstep(.10, .06, pRest.y)), 0.));
    p.z = near.z / near.w * p.w;
    p.xy += way / max(length(way), 1e-6) * uWide * hand * 2. / uSize * p.w;
    gl_Position = p;
  }
`
const hullFragment = (strokes) => /* glsl */ `
  precision highp float;
  precision highp sampler3D;
  uniform sampler3D uNoise;
  uniform float uShow, uGrain, uOver;
  uniform vec4 uInk;
  in vec3 pRest;
  in vec3 pAt;
  out vec4 c;
  float drawn(vec3 q) {
    ${strokes}
  }
  void main() {
    float slow = texture(uNoise, pRest * 1.1 + .4).y,
      there = smoothstep(.27, .42, slow),
      come = smoothstep(0., .35, uShow * 1.3 + .12 - texture(uNoise, pRest * .9).x);
    float dust = smoothstep(.40, .62, texture(uNoise, pRest * 5.3 + .1).w * .5 + texture(uNoise, pRest * 14.7).w *
        .5),
      a = mix(.35, 1., there) * come * drawn(pRest) * mix(1., dust, uGrain);
    vec3 ray = pAt - cameraPosition, foot = cameraPosition - ray * cameraPosition.y / min(ray.y, -1e-4);
    float table = ray.y < 0. ? smoothstep(.88, .80, length(foot.xz)) : 0.;
    c = vec4(uInk.rgb, a * mix(uInk.a, 1., uInk.r < .5 ? max(table, uOver) * .30 : 0.));
  }
`

/**
 * The outline of a cat: first only its depth, then its pushed out back in chalk. What is left to see
 * is a thin line around it. The line has a firm middle and a dusty rim, and a faint dark edge that
 * keeps it readable on white dust and on white stone.
 */
function outline(geometry, noise, strokes) {
  const u = {
      uBox: { value: new THREE.Vector4(...geometry.userData.box) },
      uSize: { value: new THREE.Vector2(1, 1) },
      uNoise: { value: noise },
      uShow: { value: 0 },
      uNear: { value: 0 },
      uOver: { value: 0 },
    },
    wide = [0, 0, 0].map((value) => ({ value }))
  const draw = (order, side, more, o) => {
    const m = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: hullVertex,
        fragmentShader: hullFragment(strokes),
        side,
        transparent: true,
        uniforms: { ...u, uWide: { value: 0 }, uHide: { value: 0 }, uGrain: { value: 0 }, ...more },
        ...o,
      }),
    )
    m.renderOrder = order
    m.frustumCulled = false
    return m
  }
  const ink = (r, g, b, a) => ({ value: new THREE.Vector4(r, g, b, a) }),
    body = draw(
      20,
      THREE.FrontSide,
      { uHide: { value: 0.01 } },
      { colorWrite: false, fragmentShader: 'precision highp float; out vec4 c; void main() { c = vec4(0.); }' },
    )
  const dark = draw(21, THREE.BackSide, { uWide: wide[0], uInk: ink(0.1, 0.085, 0.07, 0.26) }, { depthWrite: false }),
    rim = draw(
      22,
      THREE.BackSide,
      { uWide: wide[1], uGrain: { value: 1 }, uInk: ink(0.97, 0.96, 0.93, 0.75) },
      { depthWrite: false },
    ),
    line = draw(23, THREE.BackSide, { uWide: wide[2], uInk: ink(0.97, 0.96, 0.93, 0.92) })
  body.onBeforeRender = (renderer, scene, camera) => {
    // a small cat gets a finer line, and a very big window a stronger one
    renderer.getDrawingBufferSize(u.uSize.value)
    const ratio = renderer.getPixelRatio(),
      tall = (camera.projectionMatrix.elements[5] * u.uSize.value.y) / 2 / ratio / camera.position.length(),
      w = Math.min(CHALK * Math.max(1, u.uSize.value.y / ratio / 850), Math.max(1.6, tall * 0.009)) * ratio
    wide[0].value = w * (1.9 + 0.3 * u.uOver.value)
    wide[1].value = w * 1.25
    wide[2].value = w * 0.72
  }
  const g = new THREE.Group()
  g.add(body, dark, rim, line)
  g.set = (v, front, over) => {
    g.visible = v > 0
    u.uShow.value = v
    u.uNear.value = front ? 0.75 : 0
    u.uOver.value = over
  }
  return g
}

/** A stone that comes down from a little above, turns, and settles where it belongs. */
class Piece extends THREE.Group {
  constructor(light, geometry, { high, back = 0, turn, lean, home = [0, 0, 0], yaw = 0, off = [0, 0, 0] }) {
    super()
    this.light = light
    this.off = off
    this.was = 0
    const [x, y, z, s] = geometry.userData.box
    geometry.computeBoundingBox()
    const b = geometry.boundingBox,
      mid = b.min
        .clone()
        .add(b.max)
        .multiplyScalar(s / 2)
        .add(new THREE.Vector3(x, y, z))
    const show = (this.show = { value: 1 })
    this.high = high
    this.back = back
    this.turnBy = turn
    this.lean = lean
    this.yaw = yaw
    this.home = mid.clone().add(new THREE.Vector3(...home))
    this.value = null
    this.mesh = new THREE.Mesh(geometry, pieceMaterial(light, geometry))
    this.mesh.material.uniforms.uShow = show
    this.mesh.position.copy(mid).negate()
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 2
    this.mesh.userData.depth = shadowMaterial(geometry, show)
    const m = this.mesh.material
    this.first = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        uniforms: m.uniforms,
        defines: m.defines,
        vertexShader: m.vertexShader,
        fragmentShader: 'precision highp float; out vec4 c; void main() { c = vec4(0.); }',
        colorWrite: false,
        transparent: true,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 2,
      }),
    )
    this.first.position.copy(this.mesh.position)
    this.first.frustumCulled = false
    this.first.renderOrder = 1
    this.add(this.first, this.mesh)
    light.add(this.mesh)
  }
  /**
   * `aside`: 1 = it lies beside the place where it belongs, 0 = it has been put in. On the way it
   * is lifted a little. `over`: 1 = upside down.
   */
  set(v, hidden = false, aside = 0, over = 0) {
    const key = hidden ? 0 : v
    if (key === this.value && aside === this.was && over === this.wasOver) return
    this.value = key
    this.was = aside
    this.wasOver = over
    this.light.dirty = true
    this.visible = key > 0
    if (!this.visible) return
    const rest = (1 - v) ** 3,
      a = (this.show.value = soft(0, 0.42, v))
    this.first.visible = this.mesh.material.transparent = a < 1
    this.position.copy(this.home)
    const s = aside * aside * (3 - 2 * aside)
    this.position.x += s * this.off[0]
    this.position.z += s * this.off[1]
    this.position.y += this.high * rest + s * (1 - s) * 0.16
    this.position.z -= this.back * rest
    this.rotation.set(
      this.lean[0] * rest,
      this.yaw + this.turnBy * rest + s * this.off[2],
      this.lean[1] * rest + over * over * (3 - 2 * over) * 2.93,
      'YXZ',
    )
  }
}

export default class Parts {
  static async make({ light }) {
    const [parts, sit] = await Promise.all(['parts', 'sit'].map(loadPack))
    return new Parts(light, parts.meshes, sit.meshes)
  }

  constructor(light, parts, sit) {
    this.light = light
    this.group = new THREE.Group()
    this.brick = new Piece(light, toGeometry(parts.brick), {
      high: 0.16,
      turn: 1.1,
      lean: [0.25, 0.2],
      home: BRICK.at,
      yaw: BRICK.turn,
    })
    this.paw = new Piece(light, toGeometry(parts.paw), {
      high: 0.2,
      turn: 0.9,
      lean: [0.18, -0.12],
      off: [0.4, 0.24, 0.55],
    })
    this.head = new Piece(light, toGeometry(parts.head), { high: 0.24, turn: -0.7, lean: [-0.22, 0.1] })
    this.body = new Piece(light, toGeometry(parts.body), { high: 0.03, back: 0.28, turn: 0.1, lean: [0, 0] })
    this.brick.mesh.material.uniforms.uRough.value = 0.4 // an old brick is worn, a fresh break is not
    const g = toGeometry(light.quality === 'high' ? sit.high : sit.low)
    this.whole = new THREE.Mesh(g, wholeMaterial(light, g))
    this.whole.frustumCulled = false
    this.whole.renderOrder = 3
    this.heal = this.whole.material.uniforms.uShow
    this.heal.value = null
    this.whole.userData.depth = depthMaterial(g)
    light.add(this.whole)
    const noise = this.whole.material.uniforms.uNoise.value
    this.sitting = outline(toGeometry(sit.low), noise, STROKES.sit)
    for (const m of [this.paw.mesh, this.head.mesh, this.body.mesh, this.whole]) {
      const u = m.material.uniforms
      u.uFinish.value = WORKED.head
      u.uFinishBehind.value = WORKED.rest
      u.uFront.value.set(...WORKED.front)
    }
    this.group.add(this.brick, this.paw, this.head, this.body, this.whole, this.sitting)
    this.set({})
  }

  set(values) {
    const whole = clamp(values.whole),
      stone = clamp(values.stone),
      front = values.over === undefined ? stone > 0.5 : values.over > 0.5,
      over = values.over === undefined ? stone : clamp(values.over)
    this.sitting.set(clamp(values.outline), front, over)
    // The body comes from behind and joins the head and the paws. At the end the
    // cracks close, and the 3 stones are 1.
    const heal = soft(0.8, 0.98, whole),
      one = heal >= 1
    this.brick.set(clamp(values.brick))
    this.paw.set(clamp(values.paw), one, clamp(values.carry))
    this.head.set(clamp(values.head), one, 0, clamp(values.headOver))
    this.body.set(soft(0, 0.82, whole), one)
    if (heal !== this.heal.value) {
      this.heal.value = heal
      this.whole.visible = heal > 0
      this.whole.material.transparent = heal < 1
      this.light.dirty = true
    }
  }
}
