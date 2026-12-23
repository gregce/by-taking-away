// White chalk on the plaster wall: the plan of the sitting cat, 1 line around
// the lying cat, and a tally of the days.
import * as THREE from 'three'
import { loadPack } from '../engine/assets.js'
import { surface } from '../engine/materials.js'
import { frame, freeSpace } from '../engine/view.js'

const WALL = -2.6,
  Z = WALL + 0.004
// Where the drawings hang when nobody says it: around and above a cat that is seen from 20 degrees.
const PLACE = { x: -0.86, y: 0.13, scale: 1.08 },
  LYING = { x: -0.86, y: 0.99, scale: 0.68 }
// In the story the drawings find their place by themselves. These are the 2 views in which they must sit well.
const PLAN_VIEW = { turn: 11, lift: 10, x: 0, y: 0.6, z: 0, wide: 2.2, tall: 1.7 },
  LYING_VIEW = { ...PLAN_VIEW, turn: 14 }
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))

/** Turns the packed points into ribbons: 2 corners a point, turned half way between the 2 pieces that meet there. */
function ribbons({ attributes: { point, pen } }) {
  const n = point.count,
    k = point.scale / 65535,
    X = (i, c) => point.array[i * point.size + c] * k + point.offset[c],
    Q = (i, c) => pen.array[i * pen.size + c]
  const at = new Float32Array(n * 6),
    side = new Float32Array(n * 6),
    run = new Float32Array(n * 8),
    kind = new Float32Array(n * 6),
    index = []
  for (let a = 0, b; a < n; a = b) {
    b = a + 1
    while (b < n && !Q(b, 2)) b++
    const s = [0]
    for (let i = a + 1; i < b; i++) s.push(s.at(-1) + Math.hypot(X(i, 0) - X(i - 1, 0), X(i, 1) - X(i - 1, 1)))
    const long = s.at(-1),
      t0 = X(a, 2),
      speed = long / Math.max(X(b - 1, 2) - t0, 1e-5)
    for (let i = a; i < b; i++) {
      const dir = (p, q) => {
        const x = X(q, 0) - X(p, 0),
          y = X(q, 1) - X(p, 1),
          l = Math.hypot(x, y) || 1
        return [x / l, y / l]
      }
      const d0 = dir(Math.max(i - 1, a), Math.max(i, a + 1)),
        d1 = dir(Math.min(i, b - 2), Math.min(i + 1, b - 1)),
        mx = d0[0] + d1[0],
        my = d0[1] + d1[1],
        ml = Math.hypot(mx, my) || 1,
        tx = mx / ml,
        ty = my / ml
      const miter = 1 / Math.max(tx * d0[0] + ty * d0[1], 0.6),
        end = i === a ? -1 : i === b - 1 ? 1 : 0
      for (const w of [0, 1]) {
        const v = i * 2 + w,
          e = w * 2 - 1
        at.set([X(i, 0), X(i, 1), Q(i, 0) / 255], v * 3)
        side.set([-ty * miter * e, tx * miter * e, end], v * 3)
        run.set([s[i - a], long, t0, speed], v * 4)
        kind.set([Q(i, 1), e, Q(i, 3)], v * 3)
      }
      if (i > a) {
        const v = i * 2
        index.push(v - 2, v - 1, v, v, v - 1, v + 1)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setIndex(index)
  for (const [name, list, size] of [
    ['position', at, 3],
    ['side', side, 3],
    ['run', run, 4],
    ['kind', kind, 3],
  ])
    g.setAttribute(name, new THREE.BufferAttribute(list, size))
  return g
}

// The same light as on the wall, so the chalk goes warm and dim with the plaster.
const wallLight = /* glsl */ `
  uniform vec4 uPatch;
  uniform float uPatchGain, uPatchSoft;
  uniform sampler2D uBump, uDustMap;
  uniform vec3 uGrow;
  uniform vec4 uBox;
  vec3 onWall(vec2 p, vec3 n) {
    vec2 q = (p - uPatch.xy) - vec2((p.y - uPatch.y) * .42, 0.), e = abs(q) / uPatch.zw;
    float k = uPatchSoft, pane = smoothstep(1. + k, 1. - k, e.x) * smoothstep(1. + k * .7, 1. - k * .7, e.y);
    vec2 bar = abs(fract(vec2(q.x / uPatch.z + .5, q.y / uPatch.w * 1.5 + .5)) - .5);
    pane *= smoothstep(.02, .03 + k, bar.x) * smoothstep(.02, .03 + k, bar.y);
    float rake = mix(1., max(dot(n, normalize(vec3(-.86, .32, .40))), 0.) / .40, .6),
      left = smoothstep(4.2, -3.4, p.x),
      low = smoothstep(-.4, 2.4, p.y);
    // chalk stays white, also in the last gold
    vec3 l = uSky * (.16 + .16 * left + .06 * low) + uSun * (.034 + .058 * left) * rake + uSun * pane *
        uPatchGain * rake + uBounce * .16;
    return mix(l, vec3(dot(l, vec3(.3, .55, .15))), .38);
  }
  // How far the hand has wiped at a place: broad strokes of the arm from the upper left to the lower right.
  float wiped(vec2 d, float erase) {
    float w = texture(uNoise, vec3(d * .55, .31)).x - .5,
      arm = texture(uNoise, vec3(d.x * .25 + d.y * .3, d.y * 1.7 - d.x * .9, .8)).y - .5;
    float at = clamp((d.x + 1.5) / 3. * .6 + (1.5 - d.y) / 1.7 * .4 + w * .5 + arm * .45, 0., 1.);
    return smoothstep(at * .60, at * .60 + .32, erase);
  }
`

// pen: pressure, half width, size of a pixel, kind (0 the hand, 1 a help line, 2 shade). Each drawing has its own
// place: x, y, scale.
const lineVertex = /* glsl */ `
  in vec3 side;
  in vec4 run;
  in vec3 kind;
  uniform vec3 uGrow, uWipe, uPlace[2];
  uniform float uTall;
  out vec2 vWall;
  out vec2 vDraw;
  out vec4 vRun;
  out vec4 vPen;
  out vec3 vAcross;
  void main() {
    bool lies = kind.x > .5 && kind.x < 1.5;
    vec3 place = lies ? uPlace[1] : uPlace[0];
    float s = place.z, grow = kind.x < .5 ? uGrow.x : lies ? uGrow.y : uGrow.z, w = position.z;
    float half_ = (kind.z < .5 ? .0007 + .0074 * w : .0014 + .0038 * w) * s * (lies ? 1.6 : 1.);
    vec4 p = modelMatrix * vec4(position.xy * s + place.xy, 0., 1.), c = viewMatrix * p;
    // room for the dust and for a soft edge
    float px = -c.z * 2. / (projectionMatrix[1][1] * uTall), pad = half_ * (1.5 + 1.6 * w) + px * 1.5;
    vec2 along = vec2(side.y, -side.x) * kind.y, off = side.xy * pad + along * side.z * pad;
    p.xy += off;
    vWall = p.xy;
    vDraw = position.xy + off / s;
    vRun = vec4(run.x * s + side.z * pad, run.y * s, (grow - run.z) * run.w * s, side.y * kind.y);
    vPen = vec4(w, half_, px, kind.z);
    vAcross = vec3(kind.y * pad, kind.x < .5 ? uWipe.x : lies ? uWipe.y : uWipe.z, step(1.5, kind.x) +
        fract(run.z * 91.7) * .5);
    gl_Position = grow > run.z ? projectionMatrix * viewMatrix * p : vec4(2., 2., 2., 1.);
  }
`

const lineFragment = /* glsl */ `
  float w = vPen.x,
    px = vPen.z,
    hand = step(vPen.w, .5),
    tally = step(1., vAcross.z),
    across = vAcross.x,
    tip = min(vRun.y, vRun.z),
    near = smoothstep(.0050, .0012, px);
  vec3 b = texture(uBump, vWall * .26 + vec2(.1, .35)).xyz * 2. - 1.;
  float big = texture(uNoise, vec3(vWall * 2.3, .15)).x - .5, edge = texture(uNoise, vec3(vWall * 10., .45)).w - .5;
  float dry = texture(uNoise, vec3(vWall * 31., .23)).w,
    fine = texture(uNoise, vec3(vWall * 53., .61)).w,
    drag = texture(uNoise, vec3(vRun.x * 5., across * 42., vAcross.z)).w,
    slow = texture(uNoise, vec3(vRun.x * .9, vAcross.z * 3., .37)).x;
  float half_ = vPen.y * (1. + edge * .34),
    over = max(-vRun.x, vRun.x - tip),
    d = length(vec2(max(over, 0.), across));
  // never thinner than 1 pixel, only paler
  float wide = max(half_, px * .6),
    thin = min(1., half_ / wide * 1.32),
    r = d / wide,
    line = smoothstep(wide + px * .6, wide - px * .6 - half_ * .30, d) * thin;
  // the high points of the plaster take the chalk
  float tooth = .5 + ((dry - .5) * .75 + (fine - .5) * .65 + (drag - .5) * .55 + (b.y - b.x) * .55) *
      mix(.25, 1., near);
  float take = hand > .5 ? smoothstep(.0, .50, tooth * .95 + min(w, .62) * .95 - .62 + big * .22 - r * r * r *
      .22) : smoothstep(-.15, .75, .42 + (tooth - .5) * .55 + (slow - .5) * 1.1 + tally * .22 - r * r * .12);
  float body = line * take *
      (hand > .5 ? mix(.55, 1., smoothstep(.08, .55, w)) : mix(.50, .95, smoothstep(.1, .55, w)));
  float below = mix(1., .35, step(0., across * vRun.w)),
    halo = exp(-pow(d / (vPen.y * 1.9 + px * .4), 2.) * 1.1) * .17 * w * below * (.4 + tooth) *
      smoothstep(tip + vPen.y * 2., tip - vPen.y * 2., vRun.x);
  float e = vAcross.y,
    gone = wiped(vDraw, e),
    ghost = .10 * hand * smoothstep(1., .90, e),
    a = max(min(body, 1.) * .95 * max(smoothstep(0., .5, 1. - gone - (1. - tooth) * gone * .9), ghost), halo *
      (1. - gone));
  if (a < .003) discard;
  outColor = vec4(finish(vec3(.86, .85, .82) * mix(1.9, 2.75, hand * smoothstep(.25, .8, w)) *
      onWall(vWall, normalize(vec3(b.xy * .42, 1.))), gl_FragCoord.xy), a);
`

// Loose chalk: a faint haze around the lines, and long sweeps of the hand that fall and thin out while it wipes.
const dustVertex = /* glsl */ `
  uniform vec3 uPlace;
  out vec2 vWall;
  out vec2 vDraw;
  void main() {
    vec4 w = modelMatrix * vec4(position.xy * uPlace.z + uPlace.xy, 0., 1.);
    vWall = w.xy;
    vDraw = position.xy;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`
const dustFragment = /* glsl */ `
  vec2 d = vDraw;
  float e = uWiped, gone = wiped(d, e), late = smoothstep(.25, .9, e);
  vec3 n1 = texture(uNoise, vec3(d * .5, .1)).xyz - .5,
    n2 = texture(uNoise, vec3(d * 1.7 + n1.xy * .3, .5)).xyz - .5;
  vec2 arm = normalize(vec2(1., -.34 - d.x * .16)),
    over = vec2(-arm.y, arm.x),
    q = d - n1.xy * (.08 + .16 * late) - n2.xy * .05 + vec2(0., .26 * late * late);
  float cloud = 0.;
  for (int i = 0; i < 6; i++) {
    float k = float(i);
    cloud += dustAt(q - arm * k * (.05 + .055 * late)) * (1. - k * .11);
  }
  cloud /= 4.35;
  float u = dot(d, over) + n1.x * .10,
    v = dot(d, arm),
    sweep = texture(uNoise, vec3(u * 1.05, v * .10, .8)).y,
    hair = texture(uNoise, vec3(u * 5.5, v * .22, .35)).w,
    puff = texture(uNoise, vec3(d * 1.5 + n1.xy * .6, .7)).x,
    lanes = smoothstep(.30, .68, sweep) * (.84 + .32 * hair) * (.45 + 1.1 * puff);
  float below = smoothstep(-.50, .02, d.y + n1.y * .2), haze = dustAt(d - n2.xy * .05) * .06 * (1. - gone);
  cloud = (1. - exp(-cloud * 1.9)) * gone * mix(.75 + .5 * n2.z, 1., late) *
      mix(.55 + .75 * lanes, 1.5 * lanes, late) * below * .44 * (1. - smoothstep(.62, 1., e) * .55) *
      smoothstep(1., .90, e);
  vec2 f = (d - uBox.xy) / uBox.zw;
  float rim = smoothstep(.0, .24, f.x + n1.z * .22 + n2.y * .10) * smoothstep(1., .84, f.x + n1.y * .15) *
      smoothstep(1., .90, f.y),
    a = clamp((haze + cloud) * rim * (.82 + .36 * texture(uNoise, vec3(vWall * 12., .3)).w), 0., 1.);
  if (a < .002) discard;
  outColor = vec4(finish(vec3(.80, .79, .765) * 1.5 * onWall(vWall, vec3(0., 0., 1.)), gl_FragCoord.xy), a);
`

const eye = new THREE.PerspectiveCamera(24, 1, 0.1, 40),
  A = new THREE.Vector3(),
  B = new THREE.Vector3(),
  size = new THREE.Vector2()
/** The point of the wall behind a place in the window (from 0 to 1, from the top left), for the camera `eye`. */
const hit = (x, y, out) => {
  out
    .set(x * 2 - 1, 1 - y * 2, 0.5)
    .unproject(eye)
    .sub(eye.position)
  return out.multiplyScalar((WALL - eye.position.z) / out.z).add(eye.position)
}
/** Hangs both drawings for a window of this size. They stand still on the wall while the camera moves. */
function hang(width, height) {
  const f = freeSpace(width, height),
    phone = width < height * 0.85,
    fit = (view, [x0, x1, top, ground], w, h) => {
      frame(eye, width, height, view)
      hit(x0, ground, A)
      hit(x1, ground, B)
      const wide = B.x - A.x,
        x = (A.x + B.x) / 2,
        y = (A.y + B.y) / 2
      hit(x0, top, A)
      hit(x1, top, B)
      return { x, y, scale: Math.min(wide / w, (Math.min(A.y, B.y) - y) / h) }
    }
  const plan = fit(
    PLAN_VIEW,
    phone ? [0.05, 0.95, 0.13, 0.345] : [Math.max(0.445, f.x + f.w * 0.09), f.x + f.w * 0.965, 0.042, 0.5],
    2.46,
    1.34,
  )
  if (phone) return [plan, fit(LYING_VIEW, [0.43, 0.81, 0.025, 0.125], 2.12, 0.95)]
  // Else it lies between the ears of the cat on the table and the tally. Where that is
  // too tight, the hand wipes the tally too.
  frame(eye, width, height, LYING_VIEW)
  A.set(0, 1.03, 0).project(eye)
  hit(A.x / 2 + 0.5, 0.5 - A.y / 2, B)
  const x = B.x,
    y = B.y + 0.06,
    tally = plan.y + 1.075 * plan.scale,
    tight = tally - y < 0.6
  const l = hit(0.43, 0.2, A).x,
    r = hit(0.97, 0.2, A).x,
    up = hit(0.7, 0.055, A).y,
    scale = Math.min(0.95, (r - l) / 2.12, ((tight ? up : tally) - y) / 0.98)
  return [plan, { x: clamp(x, l + 1.06 * scale, r - 1.06 * scale), y, scale }, tight]
}

export default class Chalk {
  static async make({ light, room, renderer }) {
    return new Chalk(light, await loadPack('chalk'), room, renderer)
  }

  constructor(light, pack, room, renderer) {
    // the wall does not turn with the table
    this.renderer = renderer
    this.rides = false
    const [w, h, ...box] = pack.meta.dust,
      map = new THREE.DataTexture(pack.meshes.dust.attributes.grain.array, w, h)
    map.minFilter = map.magFilter = THREE.LinearFilter
    map.needsUpdate = true
    const wall = room?.wall?.material.uniforms ?? {},
      own = (name, value) => wall[name] ?? { value }
    const shared = {
      uPatch: own('uPatch', new THREE.Vector4(1.3, 1.55, 0.62, 0.95)),
      uPatchGain: own('uPatchGain', 0.5),
      uPatchSoft: own('uPatchSoft', 0.1),
      uBump: own('uBump', null),
      uDustMap: { value: map },
      uBox: { value: new THREE.Vector4(...box) },
      uGrow: { value: new THREE.Vector3() },
      uWipe: { value: new THREE.Vector3() },
      uPlace: { value: [new THREE.Vector3(), new THREE.Vector3()] },
      uTall: { value: 1000 },
    }
    const make = (name, vertex, pars, fragment, more) =>
      surface(light, {
        name,
        uniforms: { ...shared, ...more },
        vertex,
        pars: wallLight + pars,
        fragment,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    this.group = new THREE.Group()
    this.uniforms = shared
    const sheet = new THREE.PlaneGeometry(box[2], box[3] + 0.4).translate(
        box[0] + box[2] / 2,
        box[1] + box[3] / 2 - 0.2,
        0,
      ),
      pars = `
        in vec2 vWall;
        in vec2 vDraw;
        uniform float uWiped, uAmount;
        uniform vec3 uLayer;
        float dustAt(vec2 d) {
          vec2 u = (d - uBox.xy) / uBox.zw,
            r = smoothstep(vec2(0.), vec2(.04), u) * smoothstep(vec2(1.), vec2(.96), u);
          return dot(texture(uDustMap, u).rgb, uLayer) * uAmount * r.x * r.y;
        }
      `
    this.dust = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 0.8],
    ].map(
      (layer, i) =>
        new THREE.Mesh(
          sheet,
          make('chalk dust', dustVertex, pars, dustFragment, {
            uLayer: { value: new THREE.Vector3(...layer) },
            uAmount: { value: 0 },
            uWiped: { value: 0 },
            uPlace: { value: shared.uPlace.value[i === 1 ? 1 : 0] },
          }),
        ),
    )
    const lines = new THREE.Mesh(
      ribbons(pack.meshes.lines),
      make(
        'chalk',
        lineVertex,
        'in vec2 vWall; in vec2 vDraw; in vec4 vRun; in vec4 vPen; in vec3 vAcross;',
        lineFragment,
      ),
    )
    lines.onBeforeRender = (renderer) => {
      const t = renderer.getRenderTarget()
      shared.uTall.value = t ? t.height : renderer.getDrawingBufferSize(size).y
      lines.material.uniformsNeedUpdate = true
    }
    for (const m of this.dust) m.renderOrder = -3
    lines.renderOrder = -2
    for (const m of [...this.dust, lines]) {
      m.frustumCulled = false
      this.group.add(m)
    }
    this.group.position.z = Z
    this.set({})
  }

  /**
   * plan, lying and erase go from 0 to 1, days from 0 to 365. tally makes the strokes of the days bigger,
   * from their upper left end. x, y and scale place the plan with the days, lyingX, lyingY and lyingScale the
   * lying cat: the middle of the ground line, in world units. With the story's camera in the same list
   * (turn), x and y belong to the camera, and the drawings hang themselves for the window; planX, planY and
   * planScale still win. While the lying cat is drawn, a hand wipes the plan down to a pale ghost, because 1
   * idea replaces the other. keepPlan: 1 leaves the plan as it is.
   */
  set(v = {}) {
    const u = this.uniforms,
      p = clamp(v.plan ?? 0),
      l = clamp(v.lying ?? 0),
      d = clamp((v.days ?? 0) / 365),
      e = clamp(v.erase ?? 0),
      old = p > 0 ? clamp(l / 0.4) * 0.86 * (v.keepPlan ? 0 : 1) : 0
    let plan = { x: v.x ?? PLACE.x, y: v.y ?? PLACE.y, scale: v.scale ?? PLACE.scale },
      lying = LYING,
      tight = false
    if (v.turn !== undefined && this.renderer) {
      this.renderer.getSize(size)
      if (this.hung?.w !== size.x || this.hung.h !== size.y)
        this.hung = { w: size.x, h: size.y, at: hang(size.x, size.y) }
      ;[plan, lying, tight] = this.hung.at
    }
    const more = (v.tally ?? 1) - 1
    if (more > 0)
      plan = {
        x: plan.x + 1.165 * plan.scale * more,
        y: plan.y - 1.33 * plan.scale * more,
        scale: plan.scale * (1 + more),
      }
    u.uPlace.value[0].set(v.planX ?? plan.x, v.planY ?? plan.y, v.planScale ?? plan.scale)
    u.uPlace.value[1].set(v.lyingX ?? lying.x, v.lyingY ?? lying.y, v.lyingScale ?? lying.scale)
    const grown = [p, l, d],
      wiped = [Math.max(e, old), e, tight ? Math.max(e, old) : e]
    u.uGrow.value.set(...grown)
    u.uWipe.value.set(...wiped)
    this.group.visible = p + l + d > 0 && e < 1
    this.dust.forEach((m, i) => {
      m.material.uniforms.uAmount.value = grown[i]
      m.material.uniforms.uWiped.value = wiped[i]
      m.visible = grown[i] > 0
    })
  }
}
