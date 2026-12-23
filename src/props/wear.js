// Carving on too long. The finished cat wears down to a pebble. tools/wear.py makes
// the stages, all with the same triangles.
import * as THREE from 'three'
import { loadPack } from '../engine/assets.js'
import { surface } from '../engine/materials.js'
import { marbleMaterial } from '../engine/marble.js'
import { unpackGLSL } from '../engine/light.js'

// 4 stages in a row give a smooth path for each point. The path goes exactly through every stage.
const pathGLSL = /* glsl */ `
  in vec3 pa, pb, pc, pd;
  uniform vec4 uA, uB, uC, uD;
  uniform vec4 uMix;
  uniform float uSink;
  vec3 place() {
    return (pa * uA.w + uA.xyz) * uMix.x + (pb * uB.w + uB.xyz) * uMix.y + (pc * uC.w + uC.xyz) * uMix.z +
        (pd * uD.w + uD.xyz) * uMix.w;
  }
  // The stone also wears away from below, so it stands lower and lower. What is
  // under the table lies flat inside the wood.
  vec3 worn() {
    vec3 p = place();
    p.y = max(p.y - uSink, -.03);
    return p;
  }
`

/** The marble of the page. Only the way its points find their place is new. */
function stoneMaterial(light, uniforms) {
  const m = marbleMaterial(light, { userData: { box: [0, 0, 0, 1] } }, uniforms)
  m.side = THREE.DoubleSide
  m.vertexShader = /* glsl */ `
    in vec2 nb, nc, sb, sc;
    uniform float uT;
    out vec3 vRest;
    out vec3 vPos;
    out vec3 vRestNormal;
    out vec2 vShade;
    ${unpackGLSL} ${pathGLSL} void main() {
      vec3 p = worn();
      vRest = p + vec3(0., uSink, 0.);
      vec4 w = modelMatrix * vec4(p, 1.);
      vPos = w.xyz;
      vRestNormal = mix(unpackNormal(nb), unpackNormal(nc), uT);
      vShade = mix(sb, sc, uT) / 63.;
      vShade.x *= mix(1., mix(.45, 1., smoothstep(-.004, .035, p.y)), min(uSink * 20., 1.));
      gl_Position = projectionMatrix * viewMatrix * w;
    }
  `
  return m
}

// What was taken away lies around the stone: low drifts of dust with chips in them.
// The place where the cat stood stays clean.
// x, z, how wide, how high
const DRIFTS = [
  [0.34, 0.2, 0.13, 0.058],
  [-0.07, 0.385, 0.105, 0.036],
  [0.4, -0.13, 0.095, 0.034],
  [-0.33, 0.13, 0.095, 0.028],
]
const num = (v) => v.toFixed(4),
  pile = (x, z) =>
    DRIFTS.reduce((y, [a, b, r, h]) => y + h * Math.exp(-((x - a) ** 2 + (z - b) ** 2) / (r * r * 0.5)), 0)
const drift = ([a, b, r, h]) => {
  const way = `p - vec2(${num(a)}, ${num(b)})`
  return `${num(h)} * exp(-dot(${way}, ${way}) / ${num(r * r * 0.5)})`
}
const pileGLSL = /* glsl */ `
  uniform float uWear;
  float grownPile() {
    return smoothstep(.04, .92, uWear);
  }
  float pile(vec2 p) {
    return ${DRIFTS.map(drift).join(' + ')};
  }
`

/** The pale dust. It starts thin and wide and rises to drifts. */
function makeDust(light, uniforms) {
  const g = new THREE.RingGeometry(0.02, 0.8, 96, 36).rotateX(-Math.PI / 2)
  const mesh = new THREE.Mesh(
    g,
    surface(light, {
      name: 'wear dust',
      uniforms,
      transparent: true,
      depthWrite: false,
      vertex: /* glsl */ `
        out vec3 vPos;
        ${pileGLSL} void main() {
          vec4 w = modelMatrix * vec4(position + vec3(0., .0012 + pile(position.xz) * grownPile(), 0.), 1.);
          vPos = position;
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      pars: `in vec3 vPos; uniform mat4 modelMatrix; ${pileGLSL}`,
      fragment: /* glsl */ `
        vec2 p = vPos.xz;
        const vec2 e = vec2(.004, 0.);
        float g = grownPile(),
          h = pile(p) * g,
          a = texture(uNoise, vec3(p * 1.7, .3)).x,
          b = texture(uNoise, vec3(p * 6., .6)).x,
          c = texture(uNoise, vec3(p * 23., .2)).w;
        vec2 way = vec2(pile(p + e.xy) - pile(p - e.xy), pile(p + e.yx) - pile(p - e.yx)) * g / (2. * e.x),
          grit = (texture(uNoise, vec3(p * 31., .7)).xy - .5) * .5 + (texture(uNoise, vec3(p * 9., .5)).xy - .5) *
            .35;
        // Thick in the drifts, thin between them, and almost nothing where the cat stood.
        float r = length((p - vec2(.02, -.05)) / vec2(.25, .31)) + (a - .5) * .9 + (b - .5) * .35,
          ring = smoothstep(.80, 1.25, r) * smoothstep(3.0, 1.35, r),
          thick = clamp(ring * .75 + h * 60., 0., 1.);
        float cover = smoothstep(.16, .72, thick * (.25 + .75 * g) + (b - .5) * .35 + (c - .5) * .45 - .08) *
            smoothstep(0., .12, g) * smoothstep(.79, .66, length(p) + (b - .5) * .12);
        Surface s;
        s.p = (modelMatrix * vec4(vPos + vec3(0., h + .0012, 0.), 1.)).xyz;
        s.n = normalize(mat3(modelMatrix) * normalize(vec3(-way.x + grit.x, 1., -way.y + grit.y)));
        s.v = normalize(cameraPosition - s.p);
        s.base = vec3(.80, .785, .755) * (.90 + .16 * c);
        s.rough = .9;
        s.shine = .1;
        s.open = .82 + .18 * b;
        s.thin = 1.;
        s.wrap = .5;
        outColor = vec4(finish(lit(s), gl_FragCoord.xy), cover * .92);
      `,
    }),
  )
  mesh.frustumCulled = false
  mesh.renderOrder = 1
  return mesh
}

// The chips. Each has its own fixed place, and grows out of nothing when its time comes.
const chipGLSL = /* glsl */ `
  in vec4 spot, turn, shape;
  ${pileGLSL} vec3 spin(vec3 v) {
    return v + 2. * cross(turn.xyz, cross(turn.xyz, v) + turn.w * v);
  }
  vec3 chip() {
    float grown = smoothstep(shape.w, shape.w + .035, uWear);
    return spin(position * shape.xyz) * spot.w * grown + spot.xyz +
        vec3(0., pile(spot.xz) * grownPile() - (1. - grown) * .02, 0.);
  }
`

function makeChips(light, count, uniforms) {
  let seed = 20261
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    bell = () => (rnd() + rnd() + rnd() - 1.5) * 0.8,
    q = new THREE.Quaternion(),
    e = new THREE.Euler()
  const flake = new THREE.IcosahedronGeometry(1, 0),
    p = flake.attributes.position,
    v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    const k = 0.78 + 0.34 * Math.sin(v.x * 5.1 + v.y * 3.7 + v.z * 7.3)
    p.setXYZ(i, v.x * k, v.y * k, v.z * k)
  }
  flake.computeVertexNormals()
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', p)
  g.setAttribute('normal', flake.attributes.normal)
  const spot = [],
    turn = [],
    shape = [],
    big = Math.round(count * 0.035)
  for (let i = 0; i < count; i++) {
    // big ones and small ones come at all times
    const born = 0.02 + 0.9 * (((i * 389) % count) / count) ** 0.85,
      luck = rnd()
    let x, z
    for (let k = 0; k < 9; k++) {
      if (luck < 0.72) {
        const [a, b, r] = DRIFTS[luck < 0.34 ? 0 : luck < 0.5 ? 1 : luck < 0.62 ? 2 : 3]
        x = a + bell() * r * 1.35
        z = b + bell() * r * 1.35
      } else {
        const a = rnd() * 6.2832,
          r = 1.12 + 1.3 * rnd() ** 1.7
        x = 0.02 + Math.cos(a) * 0.25 * r
        z = -0.05 + Math.sin(a) * 0.31 * r
      }
      if (((x - 0.02) / 0.25) ** 2 + ((z + 0.05) / 0.31) ** 2 > 1 && x * x + z * z < 0.6) break
    }
    const size = i < big ? 0.016 + 0.017 * rnd() : 0.0032 + 0.0125 * rnd() ** 2.4,
      flat = 0.34 + rnd() * 0.34,
      tilt = pile(x, z) > 0.008 && i >= big ? 1.1 : 0.45
    spot.push(x, size * flat * 0.55, z, size)
    q.setFromEuler(e.set((rnd() - 0.5) * tilt, rnd() * 6.2832, (rnd() - 0.5) * tilt))
    turn.push(q.x, q.y, q.z, q.w)
    shape.push(0.8 + rnd() * 0.6, flat, 0.6 + rnd() * 0.5, born)
  }
  for (const [k, a] of Object.entries({ spot, turn, shape }))
    g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(a), 4))
  g.instanceCount = count
  const mesh = new THREE.Mesh(
    g,
    surface(light, {
      name: 'fine chips',
      uniforms,
      vertex: /* glsl */ `
        out vec3 vPos;
        out vec3 vNormal2;
        ${chipGLSL} void main() {
          vec4 w = modelMatrix * vec4(chip(), 1.);
          vPos = w.xyz;
          vNormal2 = mat3(modelMatrix) * spin(normal / shape.xyz);
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      pars: 'in vec3 vPos; in vec3 vNormal2;',
      fragment: /* glsl */ `
        Surface s;
        s.p = vPos;
        s.n = normalize(vNormal2);
        s.v = normalize(cameraPosition - vPos);
        s.base = vec3(.88, .872, .85);
        s.rough = .8;
        s.shine = .3;
        s.open = smoothstep(-.8, .7, s.n.y) * .20 + .80;
        s.thin = .6;
        s.wrap = 1.;
        outColor = vec4(finish(lit(s), gl_FragCoord.xy), 1.);
      `,
    }),
  )
  mesh.frustumCulled = false
  mesh.userData.depth = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.DoubleSide,
    uniforms,
    vertexShader: `${chipGLSL} void main() { gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(chip(), 1.); }`,
    fragmentShader: 'precision highp float; out vec4 c; void main() { c = vec4(1.); }',
  })
  return mesh
}

export default class Wear {
  static async make({ light }) {
    return new Wear(light, await loadPack('wear'))
  }

  constructor(light, pack) {
    const mesh = pack.meshes.wear,
      count = pack.meta.stages
    this.light = light
    this.sink = pack.meta.sink
    this.group = new THREE.Group()
    this.wear = -1
    this.stages = Array.from({ length: count }, (_, i) => {
      const [p, n, s] = ['p', 'n', 's'].map((k) => mesh.attributes[k + i]),
        buffer = (a) => new THREE.BufferAttribute(a.array, a.size, a.normalized)
      return { p: buffer(p), n: buffer(n), s: buffer(s), box: new THREE.Vector4(...pack.meta.boxes[i]) }
    })
    const g = (this.geometry = new THREE.BufferGeometry()),
      v4 = () => ({ value: new THREE.Vector4() })
    g.setIndex(new THREE.BufferAttribute(mesh.index, 1))
    this.uniforms = {
      uA: v4(),
      uB: v4(),
      uC: v4(),
      uD: v4(),
      uMix: v4(),
      uSink: { value: 0 },
      uT: { value: 0 },
      uWear: { value: 0 },
    }
    const cat = (this.cat = new THREE.Mesh(g, stoneMaterial(light, this.uniforms)))
    cat.frustumCulled = false
    const { uA, uB, uC, uD, uMix, uSink, uWear } = this.uniforms
    cat.userData.depth = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide,
      uniforms: { uA, uB, uC, uD, uMix, uSink },
      vertexShader: `${pathGLSL} void main() { gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(worn(), 1.); }`,
      fragmentShader: 'precision highp float; out vec4 c; void main() { c = vec4(1.); }',
    })
    this.chips = makeChips(light, light.quality === 'high' ? 960 : 440, { uWear })
    this.group.add(makeDust(light, { uWear }))
    for (const m of [cat, this.chips]) {
      this.group.add(m)
      light.add(m)
    }
    this.set({ wear: 0 })
  }

  /** wear: 0 = the finished cat, 1 = the pebble. */
  set({ wear = 0 }) {
    wear = Math.min(Math.max(wear, 0), 1)
    if (wear === this.wear) return
    const last = this.stages.length - 1,
      x = wear * last,
      i = Math.min(Math.floor(x), last - 1),
      t = x - i,
      u = this.uniforms
    if (i !== this.at) {
      this.at = i
      const pick = [Math.max(i - 1, 0), i, i + 1, Math.min(i + 2, last)].map((k) => this.stages[k])
      for (const [k, s] of pick.entries()) {
        this.geometry.setAttribute('p' + 'abcd'[k], s.p)
        u['u' + 'ABCD'[k]].value.copy(s.box)
      }
      for (const [k, s] of [
        ['b', pick[1]],
        ['c', pick[2]],
      ]) {
        this.geometry.setAttribute('n' + k, s.n)
        this.geometry.setAttribute('s' + k, s.s)
      }
    }
    // The way in and the way out of this step follow the stages before and after it. At both
    // ends of the slider the step is straight.
    const a = t * (1 - t) * (1 - t),
      b = -t * t * (1 - t),
      h = t * t * (3 - 2 * t),
      m = [0, 1 - h, h, 0]
    if (i === 0) {
      m[1] -= a
      m[2] += a
    } else {
      m[0] -= a / 2
      m[2] += a / 2
    }
    if (i === last - 1) {
      m[1] -= b
      m[2] += b
    } else {
      m[1] -= b / 2
      m[3] += b / 2
    }
    u.uMix.value.set(...m)
    u.uSink.value = m.reduce(
      (s, w, k) => s + w * this.sink[[Math.max(i - 1, 0), i, i + 1, Math.min(i + 2, last)][k]],
      0,
    )
    u.uT.value = t
    u.uWear.value = wear
    this.wear = wear
    this.light.dirty = true
  }
}
