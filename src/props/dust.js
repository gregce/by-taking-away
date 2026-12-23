// The dust of the work: sharp grains and soft puffs when a piece breaks off, and
// slow motes in the light of the window.
// Every path is worked out once, from the baked fall. The vertex shaders then only ask "which second is it?", so
// all of it runs back too.
import * as THREE from 'three'
import { loadPack } from '../engine/assets.js'
import { surface } from '../engine/materials.js'
import { TABLE } from '../engine/room.js'

const G = 7.2,
  HOP = 0.35,
  MOTES = 150
// for each slab, chunk and flake
const CHIPS = [22, 11, 5],
  CRUMBS = [66, 32, 15],
  PUFFS = [6, 3, 1]
// where the cat itself stands: x and z, from and to
const FEET = { sit: [-0.21, -0.29, 0.21, 0.25], lie: [-0.56, -0.27, 0.56, 0.27] }
const mix = (a, b, t) => a + (b - a) * t
const dice = (seed) => () => (seed = (seed * 48271) % 2147483647) / 2147483647
const instanced = (shape, parts) => {
  const g = new THREE.InstancedBufferGeometry()
  g.index = shape.index
  g.setAttribute('position', shape.attributes.position)
  for (const [name, list] of Object.entries(parts))
    g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(list.flat()), 4))
  g.instanceCount = 0
  return g
}
/** How many of the sorted seconds in `list` have begun at t. */
const begun = (list, t) => {
  let a = 0,
    b = list.length
  while (a < b) {
    const m = (a + b) >> 1
    if (list[m] <= t) a = m + 1
    else b = m
  }
  return a
}

// 1. The paths, made once for each cat.
/**
 * One grain: it flies from `from`, touches the ground just before `to`, hops, hops a
 * last little bit, and lies at `to` for good.
 */
function throwGrain(from, to, t0, up, size, flat, rnd) {
  const top = Math.hypot(...to) < TABLE.radius,
    ground = top ? 0 : TABLE.floor,
    far = Math.hypot(to[0] - from[0], to[1] - from[2]) || 1,
    hy = mix(0.12, 0.55, rnd()),
    T2 = (2 * hy) / G,
    side = Math.min(far * 1.5, mix(0.06, 0.34, rnd())),
    way = [(to[0] - from[0]) / far, (to[1] - from[2]) / far]
  const back = side * T2 * (1 + HOP * HOP),
    at = [to[0] - way[0] * back, to[1] - way[1] * back]
  let T1, go
  for (let n = 0; n < 9; n++) {
    T1 = (up + Math.sqrt(up * up + 2 * G * Math.max(0, from[1] - ground))) / G
    go = [(at[0] - from[0]) / T1, (at[1] - from[2]) / T1]
    if (top || Math.hypot(from[0], from[2]) > TABLE.radius) break
    // over the edge of the table, not through it
    let cut = false
    for (let k = 1; k < 9; k++) {
      const t = (T1 * k) / 9
      if (
        Math.hypot(from[0] + go[0] * t, from[2] + go[1] * t) < TABLE.radius + 0.01 &&
        from[1] + up * t - (G / 2) * t * t < 0.01
      )
        cut = true
    }
    if (!cut || n === 8) break
    up += 0.25
  }
  return {
    t0,
    from,
    go: [go[0], up, go[1], T1],
    hop: [way[0] * side, hy, way[1] * side, T2],
    more: [size, rnd(), flat, top ? 1 : 0],
  }
}

/**
 * The puffs of one piece: some where it breaks away, and for a big one some low ones where it lands.
 * All are gone before the fall next holds still.
 */
function openPuffs(piece, t0, land, rest, rnd) {
  const [kind, x, y, z, volume] = piece,
    wide = Math.cbrt(volume),
    out = [],
    face = Math.atan2(x, z)
  const puff = (t, at, dx, dy, dz, size, life, thick) => {
    const left = rest - 0.2 - t,
      k = Math.min(1, left / 1.1)
    if (k > 0.35)
      out.push({
        t0: t,
        from: at,
        go: [dx, dy, dz, Math.min(life, left)],
        more: [size * mix(0.5, 1, k), rnd(), thick * k, 0],
      })
  }
  for (let n = 0; n < PUFFS[kind]; n++) {
    const a = face + (rnd() - 0.5) * 1.5,
      k = mix(0.1, 0.3, rnd()) + wide * 0.25
    puff(
      t0 + rnd() * 0.1,
      [
        x + Math.sin(a) * wide * 0.4 + (rnd() - 0.5) * wide * 0.5,
        Math.max(0.05, y + (rnd() - 0.5) * wide * 1.2),
        z + Math.cos(a) * wide * 0.4 + (rnd() - 0.5) * wide * 0.5,
      ],
      Math.sin(a) * k,
      mix(-0.1, 0.12, rnd()),
      Math.cos(a) * k,
      mix(0.1, 0.16, rnd()) + wide * 0.34,
      mix(1.2, 2, rnd()),
      [1, 0.9, 0.65][kind],
    )
  }
  if (kind < 2)
    for (let n = 0; n < 5 - kind * 2; n++) {
      const a = rnd() * 6.283,
        k = mix(0.16, 0.36, rnd()) * (1 + wide)
      puff(
        land.t + rnd() * 0.05,
        [land.at[0], land.at[1] - wide * 0.2, land.at[2]],
        Math.sin(a) * k,
        mix(0.02, 0.09, rnd()),
        Math.cos(a) * k,
        mix(0.08, 0.13, rnd()) + wide * 0.28,
        mix(1.3, 2, rnd()),
        [1, 0.7][kind],
      )
    }
  return out
}

/**
 * When and where a piece first meets the ground (its fall stops short between 2
 * samples), and where it lies at last.
 */
function landingOf(pack, i) {
  const { fps, range, starts } = pack.meta,
    [t0, n, o] = starts[i],
    P = pack.meshes.paths.attributes.at.array,
    at = (s) => [0, 1, 2].map((e) => (P[(o + s) * 4 + e] / 65535) * 2 * range - range),
    end = at(n - 1)
  for (let s = 2; s < n - 1; s++) {
    const [a, b, c] = [at(s - 1), at(s), at(s + 1)],
      before = b[1] - a[1],
      after = c[1] - b[1]
    if (before < -0.025 && after > before * 0.5) return { t: t0 + s / fps, at: b, end }
  }
  return { t: t0 + (n - 1) / fps, at: end, end }
}

/** A box of 8 corners. The shader pushes each corner its own way, which makes a broken chip of it. */
function chip() {
  const g = new THREE.BufferGeometry(),
    c = []
  for (let i = 0; i < 8; i++) c.push((i & 1) - 0.5, ((i >> 1) & 1) - 0.5, (i >> 2) - 0.5)
  g.setAttribute('position', new THREE.Float32BufferAttribute(c, 3))
  g.setIndex([
    0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5,
  ])
  return g
}
/** A crumb has only 4 sides, so there can be many. */
function crumb() {
  const g = new THREE.BufferGeometry()
  g.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-0.5, -0.5, -0.4, 0.5, -0.5, -0.35, 0.05, -0.5, 0.5, 0, 0.5, 0], 3),
  )
  g.setIndex([0, 1, 2, 0, 3, 1, 1, 3, 2, 2, 3, 0])
  return g
}

function plan(cat, stone, fall) {
  const rnd = dice(4177),
    { pieces, box } = stone.meta,
    { starts, rests } = fall.meta,
    foot = [-box[0][0], -box[0][2]],
    cats = FEET[cat],
    chips = [],
    crumbs = [],
    puffs = [],
    bell = () => rnd() + rnd() + rnd() - 1.5
  const low = pieces
    .map((p, i) => ({ x: p[1], z: p[3], y: p[2], r: Math.cbrt(p[4]), t: starts[i][0] }))
    .filter((p) => p.y < p.r * 0.9 + 0.06)
  /** Is (x, z) free at t, or does the stone or the cat still stand there? */
  const free = (x, z, t) => {
    if (Math.abs(x) > foot[0] + 0.012 || Math.abs(z) > foot[1] + 0.012) return true
    if (x > cats[0] && x < cats[2] && z > cats[1] && z < cats[3]) return false
    for (const p of low) if (p.t > t && Math.hypot(x - p.x, z - p.z) < p.r * 0.75 + 0.03) return false
    return true
  }
  // Dust gathers in drifts: a few places close around the foot of the block that most grains roll to.
  const drifts = Array.from({ length: 26 }, (_, i) => {
    const a = ((i + rnd() * 0.8) / 26) * 6.283,
      s = Math.sin(a),
      c = Math.cos(a),
      k = Math.min(foot[0] / Math.abs(s), foot[1] / Math.abs(c)) + mix(0.02, 0.13, rnd() ** 1.6)
    return { a, x: s * k, z: c * k, wide: mix(0.03, 0.1, rnd()) }
  })
  const drop = (p, t0, land) => {
    const [, x, y, z, volume] = p,
      wide = Math.cbrt(volume),
      a = Math.atan2(x, z) + bell() * 1.1
    if (rnd() < 0.5) {
      // it chips off where the piece lands, and stays around that piece
      const u = rnd(),
        k = wide * mix(0.45, 0.95, rnd()) + 0.5 * rnd() ** 2,
        b = rnd() * 6.283
      let to = [mix(land.at[0], land.end[0], u) + Math.sin(b) * k, mix(land.at[2], land.end[2], u) + Math.cos(b) * k]
      const r = Math.hypot(...to),
        start = Math.hypot(land.at[0], land.at[2]) < TABLE.radius
      if (start ? r > TABLE.radius - 0.015 && r < TABLE.radius + 0.03 : r < TABLE.radius + 0.03)
        to = to.map((v) => (v * (TABLE.radius + (start ? -0.02 - 0.06 * u : 0.04 + 0.1 * u))) / r)
      if (free(...to, land.t))
        return [
          [
            land.at[0] + (to[0] - land.at[0]) * 0.2,
            Math.max(land.at[1] - wide * 0.3, (start ? 0 : TABLE.floor) + 0.012),
            land.at[2] + (to[1] - land.at[2]) * 0.2,
          ],
          to,
          land.t + rnd() * 0.05,
          mix(0.2, 1.2, rnd() ** 1.5),
        ]
    }
    const from = [
      x + Math.sin(a) * wide * 0.35 + bell() * wide * 0.5,
      Math.max(0.03, y + bell() * wide),
      z + Math.cos(a) * wide * 0.35 + bell() * wide * 0.5,
    ]
    let to = null
    for (let n = 0; n < 14 && !to; n++) {
      const pick = rnd()
      let q
      if (pick < 0.62) {
        let best = drifts[0],
          d = 9
        for (const v of drifts) {
          const e = Math.abs(Math.atan2(Math.sin(v.a - a), Math.cos(v.a - a))) + rnd() * 0.5
          if (e < d) {
            d = e
            best = v
          }
        }
        q = [best.x + bell() * best.wide, best.z + bell() * best.wide]
      } else if (pick < 0.78) {
        const k = mix(0.2, 0.84, Math.sqrt(rnd()))
        q = [Math.sin(a) * k, Math.cos(a) * k]
      } else {
        const k = TABLE.radius + 0.05 + 1.0 * rnd() ** 1.8
        q = [Math.sin(a) * k, Math.cos(a) * k]
      }
      const r = Math.hypot(...q)
      if ((r < TABLE.radius - 0.015 || r > TABLE.radius + 0.03) && free(...q, t0)) to = q
    }
    return to && [from, to, t0 + rnd() * 0.07, mix(0.1, 1.3, rnd() ** 1.8)]
  }
  pieces.forEach((p, i) => {
    // No grain is still in the air when the fall holds still.
    const t0 = starts[i][0],
      land = landingOf(fall, i),
      rest = rests.find((r) => r > t0) ?? 1e9,
      keep = (list, g) => {
        if (g.t0 + g.go[3] + g.hop[3] * (1 + HOP) < rest - 0.05) list.push(g)
      }
    puffs.push(...openPuffs(p, t0, land, rest, rnd))
    for (let n = 0; n < CHIPS[p[0]]; n++) {
      const d = drop(p, t0, land),
        big = rnd() < 0.14
      if (d)
        keep(
          chips,
          throwGrain(
            ...d,
            big ? mix(0.018, 0.031, rnd()) : mix(0.008, 0.018, rnd() ** 1.8),
            big ? mix(0.22, 0.34, rnd()) : mix(0.32, 0.5, rnd()),
            rnd,
          ),
        )
    }
    for (let n = 0; n < CRUMBS[p[0]]; n++) {
      const d = drop(p, t0, land)
      if (d) keep(crumbs, throwGrain(...d, mix(0.0032, 0.009, rnd() ** 2.2), mix(0.4, 0.65, rnd()), rnd))
    }
  })
  const set = (list, shape, keys) => {
    list.sort((a, b) => a.t0 - b.t0)
    return {
      geometry: instanced(
        shape,
        Object.fromEntries([
          ['from', list.map((v) => [...v.from, v.t0])],
          ...keys.map((k) => [k, list.map((v) => v[k])]),
        ]),
      ),
      seconds: list.map((v) => v.t0),
    }
  }
  const all = ['go', 'hop', 'more'],
    out = {
      chips: set(chips, chip(), all),
      crumbs: set(crumbs, crumb(), all),
      puffs: set(puffs, new THREE.PlaneGeometry(2, 2), ['go', 'more']),
    }
  const g = new THREE.InstancedBufferGeometry(),
    q = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
  g.index = q.index
  g.setAttribute('position', q.attributes.position)
  for (const k of ['from', ...all]) g.setAttribute(k, out.chips.geometry.attributes[k])
  g.instanceCount = 0
  out.marks = { geometry: g, seconds: out.chips.seconds }
  return out
}

// 2. The grains: each is bent by its own number, so that no 2 are the same. They lie flat on their broad side.
const flyGLSL = /* glsl */ `
  in vec4 from, go, hop, more;
  uniform float uFall, uAmount;
  vec3 fly(vec3 p, vec3 v, float t) {
    return p + v * t - vec3(0., ${(G / 2).toFixed(2)} * t * t, 0.);
  }
  vec3 grainAt(float t, out float left) {
    float T3 = hop.w * ${HOP};
    left = max(go.w + hop.w + T3 - t, 0.);
    vec3 c = fly(from.xyz, go.xyz, clamp(t, 0., go.w));
    c = fly(c, hop.xyz, clamp(t - go.w, 0., hop.w));
    return fly(c, hop.xyz * ${HOP}, clamp(t - go.w - hop.w, 0., T3));
  }
  float sizeAt(float t) {
    return more.x * smoothstep(0., .03, t) * smoothstep(more.y * .8, more.y * .8 + .2, uAmount);
  }
  // what lies on the table turns with it
  vec3 turned(vec3 p) {
    return more.w > .5 ? (modelMatrix * vec4(p, 1.)).xyz : p;
  }
`
const grainMaterial = (light, uniforms) =>
  surface(light, {
    name: 'grains',
    uniforms,
    side: THREE.DoubleSide,
    vertex: /* glsl */ `
      ${flyGLSL} out vec3 vPos;
      out float vSeed, vLow;
      vec3 three(float n) {
        return fract(sin(vec3(n, n + 1.7, n + 3.1) * vec3(127.1, 311.7, 74.7)) * 43758.5453);
      }
      mat3 about(vec3 a, float t) {
        float c = cos(t), s = sin(t);
        vec3 k = a * (1. - c);
        return mat3(k.x * a + vec3(c, s * a.z, -s * a.y), k.y * a + vec3(-s * a.z, c, s * a.x), k.z * a +
            vec3(s * a.y, -s * a.x, c));
      }
      void main() {
        float t = uFall - from.w, seed = more.y, left, size = sizeAt(t), high = position.y + .5;
        vec3 c = grainAt(t, left);
        vec3 q = position;
        q.z *= .55 + .4 * fract(seed * 29.);
        q.xz *= 1. - high * (.12 + .45 * fract(seed * 13.));
        vec3 bend = three(dot(position, vec3(1., 2., 4.)) + seed * 57.) - .5;
        q.xz += bend.xz * .55;
        q.y = (q.y + bend.y * .7 * high) * more.z;
        // it stops turning when it lies flat
        vec3 axis = normalize(three(seed * 33.) - .5 + 1e-3);
        q = about(axis, left * (9. + seed * 16.)) * about(vec3(0., 1., 0.), seed * 40.) * q;
        vLow = high;
        vSeed = seed;
        vPos = turned(c + vec3(0., more.x * more.z * .5, 0.) + q * size);
        gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.);
      }
    `,
    pars: 'in vec3 vPos; in float vSeed, vLow;',
    fragment: /* glsl */ `
      Surface s;
      s.p = vPos;
      s.v = normalize(cameraPosition - vPos);
      s.n = normalize(cross(dFdx(vPos), dFdy(vPos)) + 1e-9);
      if (dot(s.n, s.v) < 0.) s.n = -s.n;
      s.base = mix(vec3(.74, .715, .67), vec3(.88, .865, .84), fract(vSeed * 17.));
      s.base *= .86 + .28 * texture(uNoise, vPos * 31.).w;
      s.rough = .8;
      s.shine = .25;
      s.open = mix(.45, 1., smoothstep(0., .7, vLow)) *
          mix(1., mix(.30, 1., smoothstep(.85, 1.5, length(vPos.xz))), step(vPos.y, -.12));
      s.thin = .9;
      s.wrap = .22;
      outColor = vec4(finish(lit(s), gl_FragCoord.xy), 1.);
    `,
  })
/** The dark line where a chip touches the wood: 1 soft flat patch under each. It is not a shadow of the window. */
const markMaterial = (uniforms) =>
  new THREE.ShaderMaterial({
    name: 'marks',
    glslVersion: THREE.GLSL3,
    uniforms,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
    vertexShader: `
      ${flyGLSL} out vec2 vAt;
      out float vDark;
      void main() {
        float left, t = uFall - from.w;
        vec3 c = grainAt(t, left);
        float size = sizeAt(t);
        vDark = smoothstep(.05, 0., left) * smoothstep(0., .008, size);
        vAt = position.xz;
        gl_Position = projectionMatrix * viewMatrix *
            vec4(turned(c + vec3(size * .10, .0006, 0.) + position * (size * .62 + .0045)), 1.);
      }
    `,
    fragmentShader: `
        precision highp float;
        in vec2 vAt;
        in float vDark;
        out vec4 outColor;
        void main() {
          float r = length(vAt);
          outColor = vec4(.012, .010, .008, vDark * .62 * smoothstep(1., .35, r));
        }
      `,
  })

// 3. The puffs: short bursts, dense and white at first, thrown the way the piece breaks. They thin out to nothing
// at the table and at the floor, so there is never a line where they meet.
const puffMaterial = (light, uniforms) =>
  surface(light, {
    name: 'puffs',
    uniforms,
    transparent: true,
    depthWrite: false,
    vertex: /* glsl */ `
      precision highp sampler2DShadow;
      in vec4 from, go, more;
      uniform float uFall;
      uniform sampler2DShadow uShadow;
      uniform mat4 uLightMatrix[LIGHTS];
      uniform vec2 uLightWeight[LIGHTS];
      out vec3 vPos, vRight, vUp;
      out vec2 vAt;
      out float vAge, vTime, vSeed, vThick, vSun;
      void main() {
        float t = uFall - from.w, age = t / go.w;
        vAge = age;
        vTime = t;
        vSeed = more.y;
        vAt = position.xy;
        vThick = more.z;
        vSun = 0.;
        vRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vPos = vec3(0.);
        if (t <= 0. || age >= 1.) {
          gl_Position = vec4(2., 2., 2., 1.);
          return;
        }
        float open = 1. - exp(-t * 4.5), r = more.x * mix(.35, 1., open) * (1. + age * .35);
        vec3 c = from.xyz + go.xyz * open + vec3(.07, -.05, -.03) * t - vec3(0., .035 * t * t, 0.),
          p = c + (vRight * position.x * 1.1 + vUp * position.y) * r;
        vPos = p;
        vec3 look = mix(c, p, .6) + vec3(-.05, .08, .1);
        for (int i = 0; i < LIGHTS; i++) if (uLightWeight[i].y < .5) {
          vec4 s = uLightMatrix[i] * vec4(look, 1.);
          vec2 own = s.xy * vec2(COLS, ROWS) - vec2(mod(float(i), COLS), floor(float(i) / COLS));
          vSun += uLightWeight[i].x * (own == clamp(own, 0., 1.) ? texture(uShadow, vec3(s.xy, s.z - .003)) : 1.);
        }
        // a step nearer to the reader, so the stone does not cut it
        vec3 near = p + normalize(cameraPosition - c) * r * .4;
        gl_Position = projectionMatrix * viewMatrix * vec4(near, 1.);
      }
    `,
    pars: `
      in vec3 vPos, vRight, vUp;
      in vec2 vAt;
      in float vAge, vTime, vSeed, vThick, vSun;
      uniform float uAmount, uPuffs;
      uniform vec2 uStone;
    `,
    fragment: /* glsl */ `
      float r = length(vAt);
      if (r >= 1.) discard;
      vec3 q = vec3(vAt * .20 * (1. + vAge * .4) + vSeed * vec2(7.3, 3.9), vSeed * 5. + vAge * .12),
        to = normalize(uWindow);
      vec2 sun = vec2(dot(to, vRight), dot(to, vUp));
      vec4 a = texture(uNoise, q), b = texture(uNoise, q * 2.7 + .37 + (a.yzx - .5) * .25);
      float cloud = a.x * .5 + b.y * .36 + texture(uNoise, q * 6.1 + (b.xyz - .5) * .3).z * .14,
        lee = texture(uNoise, q + vec3(sun * .035, 0.)).x;
      float body = exp(-r * r * 2.4) * smoothstep(1., .4, r),
        thick = body * smoothstep(.36 + vAge * .24, .84, cloud + body * .30);
      float reach = length(vPos.xz),
        ground = mix(smoothstep(.0, .14, vPos.y), smoothstep(${TABLE.floor}, ${(TABLE.floor + 0.16).toFixed(2)}, vPos.y), smoothstep(.72, 1.02, reach));
      // thinner in front of the stone, so it lays no veil on it
      vec2 eye = normalize(cameraPosition.xz);
      float over = smoothstep(uStone.y, uStone.x, abs(eye.x * vPos.z - eye.y * vPos.x)) *
          smoothstep(1.25, .95, vPos.y);
      float alpha = uAmount * uPuffs * vThick * thick * ground * mix(1., .34, over) * smoothstep(0., .05, vTime) *
          mix(.95, .46, smoothstep(.05, .55, vTime)) * pow(1. - vAge, 1.5);
      float side = clamp(.5 + .62 * dot(vAt, sun) + (a.x - lee) * 1.8 + (b.y - .5) * .5, 0., 1.);
      vec3 c = vec3(.90, .885, .86) *
          ((uSky * .62 + uBounce * .4) * mix(.62, 1.15, side) + uSun * vSun * mix(.10, .72, side));
      outColor = vec4(finish(c, gl_FragCoord.xy), alpha);
    `,
  })

// 4. The beam and its motes. The window has 3 tall panes, so the beam has 3 soft stripes. In a tall picture it
// comes down more steeply, or it would stay outside.
const BROAD = new THREE.Vector3(-3.4, 2.5, 2.1),
  TALL = new THREE.Vector3(-1.45, 3.3, 1.2)
const beamGLSL = /* glsl */ `
  uniform vec3 uStart;
  const vec3 END = vec3(.02, -.02, .05);
  const vec3 PANE = vec3(-.40, .02, .42), WIDE = vec3(.155, .17, .13), GAIN = vec3(.8, 1., .6);
  vec3 hue(vec3 sun) {
    return pow(sun / max(max(sun.r, sun.g), sun.b), vec3(.62));
  }
  // 1 edge of each stripe is firmer than the other
  float stripes(float u) {
    vec3 d = (vec3(u) - PANE) / WIDE;
    return dot(GAIN, smoothstep(vec3(-1.15), vec3(-.75), d) * smoothstep(vec3(1.5), vec3(-.3), d));
  }
`
const screen = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcColorFactor,
}
const beamMaterial = (light, uniforms) =>
  surface(light, {
    name: 'beam',
    uniforms,
    ...screen,
    depthTest: false,
    side: THREE.DoubleSide,
    vertex: /* glsl */ `
      ${beamGLSL} out vec3 vPos;
      void main() {
        vec3 along = END - uStart, c = uStart + along * mix(.15, 1.12, position.x);
        vPos = c + normalize(cross(cameraPosition - c, along)) * position.y * 1.05;
        gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.);
      }
    `,
    pars: `in vec3 vPos; uniform float uBeam, uClock; ${beamGLSL}`,
    // How much lit air a look passes through. The line of sight and the beam are
    // both straight, so it needs no steps.
    fragment: /* glsl */ `
      vec3 v = normalize(vPos - cameraPosition), l = normalize(END - uStart), n = cross(v, l);
      float slant = length(n);
      n /= max(slant, .05);
      float u = dot(cameraPosition - uStart, n);
      vec3 w = cameraPosition - uStart;
      float vl = dot(v, l), s = (dot(w, l) - vl * dot(w, v)) / max(1. - vl * vl, .02) / length(END - uStart);
      float air = stripes(u) * smoothstep(.18, .62, s) * smoothstep(1.05, .95, s) *
          smoothstep(-.10, .12, cameraPosition.y + v.y * (s * length(END - uStart) * vl - dot(w, v)));
      vec3 q = cameraPosition + v * dot(vPos - cameraPosition, v);
      float smoke = texture(uNoise, q * .30 + vec3(uClock * .004, -uClock * .002, 0.)).x;
      vec3 c = hue(uSun) * air * (.94 + .12 * smoke) * .066 * uBeam;
      outColor = vec4(max(c + (hash12(gl_FragCoord.xy) - .5) * (2. / 255.) * step(.0005, air), 0.), 1.);
    `,
  })
const moteMaterial = (light, uniforms) =>
  surface(light, {
    name: 'motes',
    uniforms,
    ...screen,
    vertex: /* glsl */ `
      ${beamGLSL} in vec4 seed;
      uniform float uClock, uHigh, uRatio;
      out float vLight;
      void main() {
        vec3 l = normalize(END - uStart), side = normalize(cross(l, vec3(0., 1., 0.))), up = cross(side, l);
        float t = uClock, far = seed.w * 6.283;
        bool near = gl_VertexID < 14;
        float s = fract(seed.x + t * .0016 * (seed.w - .35)),
          pane = floor(fract(seed.y * 7.) * 2.999),
          v = fract(seed.y + t * .006 * (.4 + seed.z)) * 2.6 - 1.2,
          h = fract(seed.z - t * .0028 * (.3 + seed.w)) * 1.1 - .55;
        float u = pane < .5 ? PANE.x + v * WIDE.x : pane < 1.5 ? PANE.y + v * WIDE.y : PANE.z + v * WIDE.z;
        // more of them low, near the table
        vec3 p = mix(uStart, END, mix(.36, 1.03, pow(s, .62))) + side * u + up * h +
            vec3(sin(t * .13 + far), sin(t * .17 + far * 2.), cos(t * .11 + far * 3.)) * .035;
        float turn = .5 + .5 * sin(t * (.25 + .4 * seed.x) + far * 5.),
          in3 = smoothstep(0., .10, s) * smoothstep(1., .92, s) * smoothstep(.55, .35, abs(h)) *
            smoothstep(-.02, .10, p.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        float size = mix(.006, .012, pow(seed.w, 3.)) * projectionMatrix[1][1] * uHigh * .5 / gl_Position.w,
          shown = near ? mix(4., 7., seed.w) * uRatio : max(size, 1.5 * uRatio);
        vLight = in3 * (.02 + .98 * min(stripes(dot(p - uStart, side)), 1.)) * mix(.45, 1., turn * turn) *
            mix(.4, 1., seed.y) * (near ? .16 : min(size / shown, 1.));
        gl_PointSize = shown;
      }
    `,
    pars: `in float vLight; uniform float uBeam; ${beamGLSL}`,
    fragment: `
        float r = length(gl_PointCoord - .5) * 2.;
        vec3 c = hue(uSun) * vLight * exp(-r * r * 2.4) * smoothstep(1., .7, r) * .85 * uBeam;
        outColor = vec4(c, 1.);
      `,
  })

export default class Dust {
  /** `cats` are the falls to load. One that does not load is left out. */
  static async make({ light, cats = ['sit', 'lie'] }) {
    const dust = new Dust(light)
    await Promise.all(cats.map((c) => dust.load(c).catch(() => {})))
    return dust
  }

  constructor(light) {
    this.group = new THREE.Group()
    this.plans = {}
    const u = (this.uniforms = {
        uFall: { value: 0 },
        uAmount: { value: 0 },
        uBeam: { value: 0 },
        uClock: { value: 0 },
        uHigh: { value: 1 },
        uRatio: { value: 1 },
        uStone: { value: new THREE.Vector2(0.2, 0.42) },
        uPuffs: { value: 1 },
        uStart: { value: new THREE.Vector3() },
      }),
      none = new THREE.InstancedBufferGeometry()
    none.instanceCount = 0
    const stuff = grainMaterial(light, u)
    this.chips = new THREE.Mesh(none, stuff)
    this.crumbs = new THREE.Mesh(none, stuff)
    this.marks = new THREE.Mesh(none, markMaterial(u))
    this.marks.renderOrder = 1
    this.puffs = new THREE.Mesh(none, puffMaterial(light, u))
    this.puffs.renderOrder = 5
    const ribbon = new THREE.PlaneGeometry(1, 2).translate(0.5, 0, 0)
    this.beam = new THREE.Mesh(ribbon, beamMaterial(light, u))
    this.beam.renderOrder = 4
    const rnd = dice(911),
      dots = new THREE.BufferGeometry()
    dots.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MOTES * 3), 3))
    dots.setAttribute('seed', new THREE.BufferAttribute(Float32Array.from({ length: MOTES * 4 }, rnd), 4))
    this.motes = new THREE.Points(dots, moteMaterial(light, u))
    this.motes.renderOrder = 6
    const size = new THREE.Vector2()
    this.beam.onBeforeRender = (renderer) => {
      renderer.getDrawingBufferSize(size)
      u.uHigh.value = size.y
      u.uRatio.value = renderer.getPixelRatio()
      u.uStart.value.lerpVectors(TALL, BROAD, THREE.MathUtils.smoothstep(size.x / size.y, 0.6, 1.3))
    }
    for (const o of [this.chips, this.crumbs, this.marks, this.puffs, this.beam, this.motes]) {
      o.frustumCulled = false
      o.visible = false
      this.group.add(o)
    }
  }

  async load(cat) {
    const [stone, fall] = await Promise.all([loadPack(`${cat}-stone`), loadPack(`${cat}-fall`)])
    this.plans[cat] ??= plan(cat, stone, fall)
  }

  set({ fall = 0, amount = 0, beam = 0, clock = 0, cat = 'sit', sweep = 0, haste = 0 } = {}) {
    amount *= 1 - 0.85 * Math.min(1, Math.max(0, sweep)) // the brush leaves a few crumbs
    // in a hurry every puff would only be a flash
    const u = this.uniforms,
      now = this.plans[cat]
    u.uFall.value = fall
    u.uAmount.value = amount
    u.uPuffs.value = Math.min(1, Math.max(0, (9 - haste) / 5))
    u.uBeam.value = beam
    u.uClock.value = clock
    if (cat === 'lie') u.uStone.value.set(0.42, 0.66)
    else u.uStone.value.set(0.2, 0.42)
    for (const k of ['chips', 'crumbs', 'marks', 'puffs']) {
      const n = now && amount > 0 ? begun(now[k].seconds, fall) : 0
      this[k].visible = n > 0
      if (n) {
        this[k].geometry = now[k].geometry
        now[k].geometry.instanceCount = n
      }
    }
    this.beam.visible = this.motes.visible = beam > 0
  }
}
