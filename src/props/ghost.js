// The idea inside the stone. A thin shell over the faces of the closed block looks into the stone and finds the cat
// there, as light in alabaster: first a pale cloud, then a figure. The shape comes from tools/field.py.
import * as THREE from 'three'
import { surface } from '../engine/materials.js'

// the block's size, and how far the shell stands off it
const BLOCK = [0.78, 1.3, 0.78],
  SKIN = 0.004

/** Reads field.bin: the cat and its head, each stored as differences along z, y and x. */
async function load() {
  const res = await fetch(`${import.meta.env.BASE_URL}assets/field.bin`)
  if (!res.ok) throw new Error(`field did not load (${res.status})`)
  const file = new Uint8Array(await res.arrayBuffer()),
    cut = file.indexOf(10),
    info = JSON.parse(new TextDecoder().decode(file.subarray(0, cut)))
  const raw = new Uint8Array(
    await new Response(
      new Blob([file.subarray(cut + 1)]).stream().pipeThrough(new DecompressionStream('deflate')),
    ).arrayBuffer(),
  )
  let from = 0
  const next = ({ dim: [w, h, d] }) => {
    const n = w * h * d,
      v = raw.subarray(from, (from += n))
    for (const [step, size] of [
      [1, w],
      [w, h],
      [w * h, d],
    ])
      for (let i = 0; i < n; i++) if (Math.floor(i / step) % size) v[i] += v[i - step]
    return v
  }
  return { ...info, sit: next(info.body), face: next(info.head) }
}

/** A soft copy of a volume: a running mean, 3 times along each axis. */
function soften(from, [w, h, d], r) {
  let a = Float32Array.from(from),
    b = new Float32Array(a.length)
  const n = a.length
  for (let turn = 0; turn < 3; turn++)
    for (const [step, size] of [
      [1, w],
      [w, h],
      [w * h, d],
    ]) {
      for (let block = 0; block < n; block += step * size)
        for (let s = block; s < block + step; s++) {
          const at = (k) => a[s + Math.max(0, Math.min(size - 1, k)) * step]
          let sum = 0
          for (let k = -r; k <= r; k++) sum += at(k)
          for (let k = 0; k < size; k++) {
            b[s + k * step] = sum / (2 * r + 1)
            sum += at(k + r + 1) - at(k - r)
          }
        }
      ;[a, b] = [b, a]
    }
  return a
}

const volume = (data, dim, format) =>
  Object.assign(new THREE.Data3DTexture(data, ...dim), {
    format,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    unpackAlignment: 1,
    needsUpdate: true,
  })

/** Red holds the cat, green its soft copy. */
function figure({ sit, body: { dim } }) {
  const both = [sit, soften(sit, dim, 4)],
    data = new Uint8Array(sit.length * 2)
  for (let i = 0; i < data.length; i++) data[i] = both[i & 1][i >> 1]
  return volume(data, dim, THREE.RGFormat)
}

const vertex = /* glsl */ `
  out vec3 vAt;
  out vec3 vEye;
  out vec3 vFace;
  out vec3 vRoom;
  out vec3 vWin;
  out vec3 vOut;
  uniform vec3 uLightTo[LIGHTS];
  uniform vec2 uLightWeight[LIGHTS];
  uniform vec3 uSun, uSky, uBounce;
  void main() {
    mat3 turn = mat3(modelMatrix);
    vec3 n = normalize(turn * normal);
    vAt = position;
    vOut = normal;
    vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz;
    vFace = uBounce * .5 * (1. - n.y);
    vRoom = uBounce * .5;
    vWin = vec3(0.);
    // vFace is the light on this side of the block, vRoom the mean of the 4 upright
    // sides: the light that the stone has inside.
    for (int i = 0; i < LIGHTS; i++) {
      bool win = uLightWeight[i].y < .5;
      vec3 c = (win ? uSun : uSky) * uLightWeight[i].x, to = uLightTo[i];
      vFace += c * max(dot(n, to), 0.);
      vRoom += c * (abs(to.x) + abs(to.z)) * .25;
      if (win) vWin += to * uLightWeight[i].x;
    }
    vWin = transpose(turn) * vWin;
    vec4 v = viewMatrix * modelMatrix * vec4(position, 1.);
    gl_Position = projectionMatrix * v;
    // the sawn face is not quite flat, so the shell counts as 5 cm nearer
    vec4 near = projectionMatrix * vec4(v.xyz * (1. - .05 / length(v.xyz)), 1.);
    gl_Position.z = near.z / near.w * gl_Position.w;
  }
`

const pars = /* glsl */ `
  in vec3 vAt;
  in vec3 vEye;
  in vec3 vFace;
  in vec3 vRoom;
  in vec3 vWin;
  in vec3 vOut;
  uniform highp sampler3D uField, uHead;
  uniform vec3 uLo, uHi, uHeadLo, uHeadHi;
  uniform vec2 uRange, uHeadRange;
  uniform float uAmount, uSharp;
  float blur, wide, detail;
  float field(vec3 p) {
    vec2 f = texture(uField, (p - uLo) / (uHi - uLo)).rg;
    wide = mix(uRange.x, uRange.y, f.g);
    float d = mix(uRange.x, uRange.y, mix(f.r, f.g, blur));
    // the head has finer cells
    vec3 q = (p - uHeadLo) / (uHeadHi - uHeadLo), rim = min(q, 1. - q);
    float in_ = smoothstep(.0, .12, min(rim.x, min(rim.y, rim.z))) * detail;
    return in_ > 0. && d < .035 ? mix(d, mix(uHeadRange.x, uHeadRange.y, texture(uHead, q).r), in_) : d;
  }
`

// The shell only takes a part of the skin's own light away and adds light from inside,
// so every saw line runs on over the figure.
const fragment = /* glsl */ `
  vec3 dir = normalize(vAt - vEye + 1e-5), box = vec3(${BLOCK.map((v) => (v / 2).toFixed(3))}), mid = vec3(0., box.y, 0.), win = normalize(vWin);
  vec3 far = (sign(dir) * box - (vAt - mid)) / dir;
  float end = min(far.x, min(far.y, far.z));
  float t = .01 + .02 * hash12(gl_FragCoord.xy),
    left = 1.,
    halo = 0.,
    edge = mix(.11, .010, uSharp),
    push = mix(4., 90., uSharp * uSharp);
  vec3 glow = vec3(0.);
  detail = smoothstep(.6, .95, uSharp);
  for (int i = 0; i < 30; i++) {
    if (t > end || left < .03) break;
    vec3 p = vAt + dir * t;
    blur = min(pow(1. - uSharp, 1.3) + t * t * .6, 1.);
    float d = field(p), go = clamp(d * .8, .014, .11), full = smoothstep(edge, -edge, d);
    halo += go * smoothstep(.14, .0, wide) * left * exp(-t * 1.5);
    if (full > .004) {
      vec2 e = vec2(.008 + .008 * blur, 0.);
      vec3 n = normalize(vec3(field(p + e.xyy), field(p + e.yxy), field(p + e.yyx)) - d + 1e-5);
      float form = .5 + .5 * dot(n, win),
        front = max(dot(n, -dir), 0.),
        take = 1. - exp(-full * push * go),
        open = clamp((field(p + n * .035) - d) / .035, 0., 1.);
      // The middle of the figure is the brightest and whitest, where it turns away the
      // light has a longer way and gets amber.
      float lamp = mix(1., (.42 + .62 * smoothstep(0., .9, front)) * (.62 + .46 * form) *
          mix(.22, 1., open * open), uSharp * .92);
      glow += left * take * lamp * mix(vec3(1., .82, .60), vec3(1.), clamp(lamp * 1.2, 0., 1.)) *
          exp(-max(t - .08, 0.) * vec3(.55, .95, 1.5));
      left *= 1. - take;
    }
    t += go;
  }
  // x is now the way along this side
  bool onZ = abs(vOut.z) > .5;
  vec2 half_ = box.xz, at = vAt.xz, eye = vEye.xz;
  if (!onZ) {
    half_ = half_.yx;
    at = at.yx;
    eye = eye.yx;
  }
  float side = half_.x - abs(at.x),
    seen = smoothstep(0., .2, eye.x * sign(at.x) - half_.x),
    high = min(vAt.y, 2. * box.y - vAt.y),
    hold = mix(smoothstep(0., .02, side), 1., seen) * smoothstep(-.004, .02, high);
  float body = 1. - left, wideSide = .55 + .45 * smoothstep(0., .34, side) * smoothstep(0., .34, high);
  halo = 1. - exp(-halo * 4.);
  // The window's light on the skin goes down a little over the whole side, so
  // that there is room for the light inside.
  float dim = mix(.10, .26, uSharp) * wideSide + mix(.02, .07, uSharp) * halo * smoothstep(0., .2, min(side, high)),
    flat_ = smoothstep(.12, .60, -dot(dir, vOut)),
    keep = 1. - mix(dim, mix(.20, .40, uSharp), body * hold) * flat_;
  vec3 room = mix(vFace, vRoom, .7), skin = finish(vec3(.71, .695, .655) * room, gl_FragCoord.xy);
  room = mix(room, vec3(dot(room, vec3(.3, .5, .2))) * vec3(1.03, 1., .95), .45);
  // a side seen at a flat angle lets out only a faint bloom
  vec3 lamp = max(finish(room * 2.6, gl_FragCoord.xy) - skin * .6, 0.),
    light = lamp * (glow * mix(.80, 1., uSharp) + vec3(.25, .185, .11) * halo * (1. - body)) * hold * flat_ +
      skin * (1. - keep) * vec3(.20, .11, 0.);
  outColor = vec4(light * uAmount, 1. - mix(1., keep, uAmount));
`

export default class Ghost {
  static async make({ light }) {
    const pack = await load()
    pack.field = figure(pack)
    return new Ghost(light, pack)
  }

  constructor(light, pack) {
    const shape = new THREE.BoxGeometry(BLOCK[0] + SKIN * 2, BLOCK[1] + SKIN * 2, BLOCK[2] + SKIN * 2).translate(
        0,
        BLOCK[1] / 2,
        0,
      ),
      v3 = (a) => ({ value: new THREE.Vector3(...a) }),
      range = (b) => ({ value: new THREE.Vector2(b.near, b.far) })
    this.look = { uAmount: { value: 0 }, uSharp: { value: 0 } }
    const material = surface(light, {
      name: 'ghost',
      vertex,
      pars,
      fragment,
      transparent: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      depthWrite: false,
      uniforms: {
        uField: { value: pack.field },
        uLo: v3(pack.body.lo),
        uHi: v3(pack.body.hi),
        uRange: range(pack.body),
        uHead: { value: volume(pack.face, pack.head.dim, THREE.RedFormat) },
        uHeadLo: v3(pack.head.lo),
        uHeadHi: v3(pack.head.hi),
        uHeadRange: range(pack.head),
        ...this.look,
      },
    })
    this.group = new THREE.Group()
    this.group.add(new THREE.Mesh(shape, material))
    this.group.visible = false
  }

  /** amount 0 to 1 fades it in, sharp 0 to 1 goes from a cloud to a cat. */
  set({ amount = 0, sharp = 0 }) {
    this.look.uAmount.value = amount
    this.look.uSharp.value = sharp
    this.group.visible = amount > 0
  }
}
