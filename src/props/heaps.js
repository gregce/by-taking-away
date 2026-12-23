// 6,323 messages to the AI helpers, 1 marble chip for each. They rain down and sort themselves into 2 heaps.
// tools/heaps.py laid every chip on the chips before it. Here each chip only falls to the place that waits for it.
import * as THREE from 'three'
import { loadPack } from '../engine/assets.js'
import { surface } from '../engine/materials.js'

// the part of `heaps` that 1 chip needs; the flakes; chips in 1 row of the texture; the slope
const FLIGHT = 0.055,
  KINDS = 5,
  ROW = 256,
  STEEP = 0.65
const AWAY = [0.8508, -0.5255].map((v) => v.toFixed(4)) // on the table, away from the window
/** When chip p (0 to 1) of the stream lies still: a few first, then a heavy rain, then the last ones. */
const rests = (p) => FLIGHT + (1 - FLIGHT) * (0.38 * p ** 0.4 + 0.47 * p + 0.15 * (1 - Math.sqrt(1 - p)))
/** How many numbers of a sorted list are smaller than v. */
const before = (list, v) => {
  let a = 0,
    b = list.length
  while (a < b) {
    const m = (a + b) >> 1
    if (list[m] < v) a = m + 1
    else b = m
  }
  return a
}

const placeGLSL = /* glsl */ `
  in float kind;
  uniform highp sampler2D uChips;
  uniform float uHeaps, uGone;
  struct Chip {
    vec3 at;
    mat3 turn;
    float size, open, air, dim;
    vec4 luck;
  };
  float luck(float n) {
    return fract(sin(n * 12.9898 + 4.137) * 43758.5453);
  }
  mat3 spin(vec4 q) {
    vec3 a = q.xyz * 2., x = q.xyz * a, w = q.w * a;
    float xy = q.x * a.y, xz = q.x * a.z, yz = q.y * a.z;
    return mat3(1. - x.y - x.z, xy + w.z, xz - w.y, xy - w.z, 1. - x.x - x.z, yz + w.x, xz + w.y, yz - w.x, 1. -
        x.x - x.y);
  }
  Chip chip() {
    int id = gl_InstanceID * ${KINDS} + int(kind + .5);
    ivec2 o = ivec2((id % ${ROW}) * 4, id / ${ROW});
    float n = float(id);
    Chip c;
    vec4 home = texelFetch(uChips, o, 0),
      q = texelFetch(uChips, o + ivec2(1, 0), 0),
      b = texelFetch(uChips, o + ivec2(2, 0), 0),
      way = texelFetch(uChips, o + ivec2(3, 0), 0);
    c.luck = vec4(luck(n), luck(n + 331.), luck(n + 877.), luck(n + 1511.));
    c.turn = spin(q);
    c.at = home.xyz;
    c.air = 0.;
    float u = clamp((uHeaps - home.w) / ${FLIGHT} + 1., 0., 1.);
    c.size = b.x * step(1e-5, u) * (1. - uGone);
    // A chip lies open to the sky when it lands. Later ones cover it, until only
    // its own share of the light is left.
    c.open = mix(max(b.y, .85), b.y, smoothstep(.15, 1., (uHeaps - home.w) / b.z));
    c.dim = way.w;
    if (u < 1.) {
      // 1 stream for each heap, from the side of the cat that it lies on, so no chip seems to hit the cat. Then 1
      // low hop and a short roll that stays on the slope.
      float f = min(u / .80, 1.),
        h = clamp((u - .80) / .13, 0., 1.),
        k = clamp((u - .93) / .07, 0., 1.),
        left = u < .93 ? 1. - .7 * h : .3 * (1. - k) * (1. - k),
        a = c.luck.x * 6.2832,
        r = .17 * sqrt(c.luck.y);
      vec3 touch = vec3(way.x, 0., way.y) * left;
      touch.y = b.w * left + way.z * (.6 + .8 * c.luck.z) * 4. * h * (1. - h) + c.size * .10 * (1. - k);
      vec3 from = vec3(cos(a) * r + (home.x < .045 ? -.55 : .64), 2.25, sin(a) * r) - home.xyz;
      c.at += u < .80 ? vec3(mix(from.x, touch.x, f), mix(from.y, touch.y, f * f), mix(from.z, touch.z, f)) : touch;
      float t = (1. - f) * (5. + 5. * c.luck.x) + (1. - h) * (1. + 1.2 * c.luck.y) + (1. - k) * (1. - k) * .45;
      vec3 axis = normalize(vec3(way.y, (c.luck.x - .5) * .02, -way.x) + (c.luck.yzw - .5) * .05);
      c.turn = spin(vec4(axis * sin(t * .5), cos(t * .5))) * c.turn;
      c.air = 1. - smoothstep(.80, 1., u);
    }
    return c;
  }
`

const vertex = /* glsl */ `
  out vec3 vPos;
  out vec3 vLocal;
  out vec4 vChip;
  out float vLow;
  out float vDim;
  ${placeGLSL} void main() {
    Chip c = chip();
    vec3 r = c.turn * position * c.size;
    vec4 w = modelMatrix * vec4(c.at + r, 1.);
    vPos = w.xyz;
    vLocal = position * c.size;
    vLow = r.y / max(c.size, 1e-5);
    vDim = c.dim * (1. - c.air);
    vChip = vec4(c.luck.xyz, mix(c.open, 1., c.air));
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`

const fragment = /* glsl */ `
  vec3 N = normalize(cross(dFdx(vPos), dFdy(vPos))),
    v = normalize(cameraPosition - vPos),
    q = vLocal + vChip.xyz * 5.7;
  float px = length(fwidth(vPos));
  // Fresh breaks: every flat side has a soft swell and a sugary grain.
  vec4 a = texture(uNoise, q * 9.) - .5, g = texture(uNoise, q * 43.) - .5;
  vec3 n = normalize(N + a.xyz * .42 + g.xyz * .40 * (1. - smoothstep(.0008, .0030, px)));
  vec3 stone = mix(vec3(.90, .894, .880), vec3(.845, .845, .842), vChip.y * vChip.y);
  stone = mix(stone, vec3(.885, .855, .800), smoothstep(.80, 1., vChip.z) * .55);
  // 1 chip in 6 comes from a gray place in the block, some of them with a dark line.
  float gray = smoothstep(.835, .88, vChip.x),
    line = 1. - smoothstep(.0004, .0021, abs(dot(vLocal, normalize(vChip.zyx - .45)) + a.x * .010));
  stone = mix(stone, vec3(.60, .615, .635), gray * (.38 + a.y * .9));
  stone = mix(stone, vec3(.31, .325, .35), line * gray * .7);
  stone *= 1. + a.w * .22 + g.w * .16;
  // Soft shade: the deeper in the heap and the lower on the chip, the darker.
  float low = smoothstep(-.42, .30, vLow + N.y * .16), open = vChip.w * mix(.42 + .3 * vChip.w, 1., low);
  Surface s;
  s.p = vPos;
  s.n = n;
  s.v = v;
  s.base = stone;
  s.base *= 1. - .18 * vDim;
  s.rough = .72;
  s.shine = .3;
  s.open = open;
  s.thin = .5;
  s.wrap = .42;
  outColor = vec4(finish(lit(s) * mix(.42, 1., smoothstep(.02, .55, open)), gl_FragCoord.xy), 1.);
`

export default class Heaps {
  static async make({ light }) {
    return new Heaps(light, await loadPack('heaps'))
  }

  constructor(light, { meta, meshes: { flakes, chips } }) {
    this.light = light
    this.heaps = meta.heaps
    this.count = chips.attributes.where.count
    this.group = new THREE.Group()
    const table = this.read(meta, chips.attributes),
      uniforms = { uChips: { value: table }, uHeaps: { value: 0 }, uGone: { value: 0 } }
    this.uniforms = uniforms

    // 1 copy of the shape holds all 5 flakes, so 1 draw shows 5 chips at a time.
    const g = (this.shape = new THREE.InstancedBufferGeometry()),
      { position, kind } = flakes.attributes
    g.setAttribute('position', new THREE.BufferAttribute(position.array, position.size))
    g.setAttribute(
      'kind',
      new THREE.BufferAttribute(
        Float32Array.from({ length: kind.count }, (_, i) => kind.array[i * kind.size]),
        1,
      ),
    )
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(flakes.index), 1))
    g.instanceCount = 0
    const mesh = new THREE.Mesh(
      g,
      surface(light, {
        name: 'heaps',
        vertex,
        uniforms,
        pars: 'in vec3 vPos; in vec3 vLocal; in vec4 vChip; in float vLow; in float vDim;',
        fragment,
      }),
    )
    mesh.frustumCulled = false
    mesh.userData.depth = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms,
      vertexShader: `
        ${placeGLSL} void main() {
          Chip c = chip();
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(c.at + c.turn * position * c.size, 1.);
        }
      `,
      fragmentShader: 'precision highp float; out vec4 c; void main() { c = vec4(1.); }',
    })
    // The dark line where a low chip touches the wood, and 1 soft shadow for each heap, away from the window. The
    // shared shadows are too soft for the first and too weak for the second.
    this.foot = this.heaps.map(({ at }) => new THREE.Vector4(at[0], at[2], 0, 0))
    uniforms.uFoot = { value: this.foot }
    const f = (this.floor = new THREE.InstancedBufferGeometry())
    f.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, -1], 3))
    f.setAttribute(
      'low',
      new THREE.InstancedBufferAttribute(Float32Array.from([...this.foot.map((_, h) => -1 - h), ...this.low]), 1),
    )
    f.setIndex([0, 1, 2, 0, 2, 3])
    const touch = new THREE.Mesh(
      f,
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        uniforms,
        transparent: true,
        depthWrite: false,
        vertexShader: /* glsl */ `
          in float low;
          uniform highp sampler2D uChips;
          uniform float uHeaps, uGone;
          uniform vec4 uFoot[${this.foot.length}];
          out vec4 vAt;
          void main() {
            vec3 p;
            if (low < 0.) {
              vec4 foot = uFoot[int(-low - .5)];
              vec2 q = position.xz * vec2(1.42, 1.16) + vec2(.36, 0.);
              p = vec3(foot.x, .0005, foot.y) + foot.z * vec3(q.x * ${AWAY[0]} - q.y * ${AWAY[1]}, 0., q.x * ${AWAY[1]} + q.y * ${AWAY[0]});
              vAt = vec4(q, foot.w, 1.);
            } else {
              int id = int(low + .5);
              ivec2 o = ivec2((id % ${ROW}) * 4, id / ${ROW});
              vec4 home = texelFetch(uChips, o, 0);
              float size = texelFetch(uChips, o + ivec2(2, 0), 0).x,
                on = smoothstep(-.05, 0., (uHeaps - home.w) / ${FLIGHT});
              vAt = vec4(position.xz, on * (1. - smoothstep(.35, .95, home.y / size)), 0.);
              p = vec3(home.x + size * .03, .0007, home.z - size * .02) + position * size * .62 * step(.001, on);
            }
            vAt.z *= 1. - uGone;
            gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.);
          }
        `,
        fragmentShader: /* glsl */ `
          precision highp float;
          in vec4 vAt;
          out vec4 c;
          void main() {
            float a = .62 * (1. - smoothstep(.45, 1., length(vAt.xy)));
            if (vAt.w > .5) {
              float x = max(vAt.x, 0.),
                far = 1. - smoothstep(.85, 1.72, x),
                wide = 1. - smoothstep(.55, 1.12, abs(vAt.y) * (1. + .12 * x));
              a = .62 * far * wide * smoothstep(-.9, .5, vAt.x);
            }
            c = vec4(.045, .040, .034, a * vAt.z);
          }
        `,
      }),
    )
    touch.frustumCulled = false
    touch.renderOrder = 1
    this.group.add(touch)
    this.group.add(mesh)
    light.add(mesh)
    this.set({})
  }

  /**
   * Unpacks the chips into a texture, 4 cells for each: place and moment of rest; turn; size,
   * openness, time until it is covered, height of the first touch; way to it, height of the hop, how
   * far it lies on the side away from the window.
   */
  read({ side, high, small, big, heaps }, { where, turn }) {
    const n = this.count,
      rows = Math.ceil((n + KINDS) / ROW),
      d = new Float32Array(ROW * rows * 16),
      seen = heaps.map(() => 0)
    this.when = new Float32Array(n)
    this.landed = heaps.map(() => [])
    let seed = 6323
    const luck = () => (seed = (seed * 48271) % 2147483647) / 2147483647
    for (let i = 0; i < n; i++) {
      const w = where.array[i],
        x = ((w & 2047) / 2047) * 2 * side - side,
        z = (((w >>> 11) & 2047) / 2047) * 2 * side - side,
        y = ((w >>> 22) / 1023) * high,
        t = turn.array.subarray(i * 4, i * 4 + 4),
        q = [0, 1, 2].map((k) => (t[k] / 255) * 2 - 1),
        qw = Math.sqrt(Math.max(0, 1 - q[0] ** 2 - q[1] ** 2 - q[2] ** 2)),
        ql = Math.hypot(...q, qw)
      let h = 0,
        best = 1e9
      heaps.forEach(({ at, reach }, j) => {
        const e = Math.hypot(x - at[0], z - at[2]) / reach
        if (e < best) {
          best = e
          h = j
        }
      })
      const { at, count, reach } = heaps[h],
        k = ++seen[h],
        far = Math.hypot(x - at[0], z - at[2]) || 1e-4,
        early = k < 40,
        run = early ? 0.035 + 0.025 * luck() : Math.min(far, 0.028 + 0.05 * luck()),
        tall = (r) => Math.max(0, at[1] * Math.cbrt(k / count) - STEEP * r),
        rest = (this.when[i] = rests((i + 1) / n)),
        a = luck() * 6.2832
      const [tx, tz] = early ? [Math.cos(a), Math.sin(a)] : [(at[0] - x) / far, (at[2] - z) / far],
        drop = early ? 0 : tall(far - run) - tall(far),
        dim = Math.max(0, Math.min(1, ((x - at[0]) * AWAY[0] + (z - at[2]) * AWAY[1]) / reach + 0.15))
      this.landed[h].push(rest)
      d.set(
        [
          x,
          y,
          z,
          rest,
          q[0] / ql,
          q[1] / ql,
          q[2] / ql,
          qw / ql,
          small + ((big - small) * (t[3] & 15)) / 15,
          (t[3] >> 4) / 15,
          Math.max(
            0.02,
            rests(Math.min(1, Math.max(((i + 1) / n) * 1.4, ((y + 0.035 + STEEP * far) / at[1]) ** 3))) - rest,
          ),
          drop,
          tx * run,
          tz * run,
          0.011 + 0.017 * Math.min(1, k / 500),
          dim,
        ],
        i * 16,
      )
    }
    // the empty places never come
    for (let i = n; i < ROW * rows; i++) d[i * 16 + 3] = 9
    this.low = Float32Array.from([...Array(n).keys()].filter((i) => d[i * 16 + 1] < d[i * 16 + 8] * 0.9))
    const t = new THREE.DataTexture(d, ROW * 4, rows, THREE.RGBAFormat, THREE.FloatType)
    t.needsUpdate = true
    return t
  }

  /** heaps: 0 = the floor is empty, 1 = all chips lie still. swept: toward 1 they get smaller, until they are gone. */
  set({ heaps = 0, swept = 0 }) {
    if (swept !== this.uniforms.uGone.value) {
      this.uniforms.uGone.value = swept
      this.light.dirty = true
    }
    const v = Math.min(1, Math.max(0, heaps))
    if (v === this.now) return
    this.now = v
    this.uniforms.uHeaps.value = v
    this.light.dirty = true
    const a = before(this.when, v + FLIGHT)
    this.foot.forEach((f, h) => {
      const k = before(this.landed[h], v),
        { count, reach } = this.heaps[h]
      f.z = reach * Math.cbrt(k / count)
      f.w = Math.min(1, k / 60)
    })
    this.shape.instanceCount = Math.ceil(a / KINDS)
    this.floor.instanceCount = this.low.length + this.foot.length
    this.group.visible = a > 0
  }

  /** For each heap its name, its count and the place just above its top (in the group's own space). */
  heapTops() {
    return this.heaps.map(({ name, count, at }) => ({
      name,
      count,
      at: new THREE.Vector3(at[0], at[1] + 0.035, at[2]),
    }))
  }
}
