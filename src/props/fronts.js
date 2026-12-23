// 51 small cats look at the reader. Then they turn around, 1 after the other, and 35 of them are only fronts, held
// up by a stick.
// tools/fronts.py makes the shapes, 1 whole and 3 broken, and says where every cat stands, which ones are hollow
// and when each one comes and turns.
import * as THREE from 'three'
import { loadPack, toGeometry } from '../engine/assets.js'
import { unpackGLSL } from '../engine/light.js'
import { surface } from '../engine/materials.js'

const clamp = (v) => Math.min(1, Math.max(0, v ?? 0)),
  soft = (t) => t * t * t * (t * (t * 6 - 15) + 10),
  DROP = 0.12

// put = place and size, turn = sine and cosine of the way it looks, a number for
// its own marble, and how the stick leans.
const placeGLSL = /* glsl */ `
  in vec4 put, turn;
  in float seen;
  in vec4 shade;
  uniform vec4 uBox;
  uniform float uStick;
  vec3 spin(vec3 p) {
    return vec3(p.x * turn.y + p.z * turn.x, p.y, p.z * turn.y - p.x * turn.x);
  }
  vec3 rest() {
    vec3 p = position * uBox.w + uBox.xyz;
    if (shade.z > .75) p.x += turn.w * (1. - p.y / uStick);
    return p;
  }
  vec3 placed(vec3 p) {
    return spin(p) * put.w + put.xyz;
  }
`

function stone(light, uniforms) {
  const m = surface(light, {
    name: 'fronts',
    uniforms,
    vertex: /* glsl */ `
      ${placeGLSL} out vec3 vRest, vPos, vN, vR;
      out vec4 vShade;
      out vec4 vOwn;
      ${unpackGLSL} void main() {
        vec3 p = rest();
        vec4 w = modelMatrix * vec4(placed(p), 1.);
        vRest = p;
        vPos = w.xyz;
        vR = unpackNormal(normal.xy);
        vN = mat3(modelMatrix) * spin(vR);
        vShade = shade;
        vOwn = vec4(turn.z, seen, turn.xy);
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    pars: `
      in vec3 vRest, vPos, vN, vR;
      in vec4 vShade, vOwn;
      uniform mat4 modelMatrix;
      uniform sampler2D uFace;
      uniform vec3 uLook;
    `,
    fragment: /* glsl */ `
      // a cat that is just coming
      if (vOwn.y < .999 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) >=
          vOwn.y) discard;
      float own = vOwn.x, vein;
      vec3 q = vRest * .64 + vec3(own * 1.7, own * 2.9, -own * 1.3),
        base = marble(q, vein),
        N = normalize(vN),
        flat_ = normalize(cross(dFdx(vPos), dFdy(vPos)));
      vec4 grain = texture(uNoise, vRest * 5.3 + own), fine = texture(uNoise, vRest * 13. + own);
      vec2 at = (vRest.xy - uLook.xy) / uLook.z;
      vec4 look = texture(uFace, at);
      Surface s;
      s.p = vPos;
      s.v = normalize(cameraPosition - vPos);
      vec3 more = vec3(0.);
      if (vShade.z < .25) {
        // Every cat has its own tone. The clouds are calmer than on the big cat and the veins stronger, or the
        // small cats look spotted.
        base = mix(vec3(.815, .81, .795), base, .52) * (1. - vec3(.66, .64, .60) * smoothstep(.07, .50, vein)) *
            (.98 + .04 * (fract(own * 7.3) * 2. - 1.));
        float head = smoothstep(.72, .79, vRest.y), pit = 0.;
        // The fine face of the big cat, laid on from the front: 2,500 triangles have no room for eyes.
        float on = smoothstep(.12, .45, vR.z) * smoothstep(.70, .76, vRest.y) * smoothstep(.6, .95, look.w);
        vec2 n2 = look.xy * 2. - 1.;
        if (on > .001) {
          vec3 f = normalize(vec3(n2 * 1.25, sqrt(max(1. - dot(n2, n2), .02))));
          N = normalize(mix(N, mat3(modelMatrix) *
              vec3(f.x * vOwn.w + f.z * vOwn.z, f.y, f.z * vOwn.w - f.x * vOwn.z), on));
          pit = look.z * on;
        }
        s.n = N;
        s.base = base * (1. - .45 * pit);
        s.rough = mix(.36, .46, head);
        s.shine = .6;
        s.open = vShade.x * (1. - .55 * pit);
        s.thin = vShade.y * .5;
        s.wrap = .45;
      } else if (vShade.z < .75) {  // the rough break: the depth makes the tone, and the noise only disturbs it
        float deep = smoothstep(.0, .40, vShade.w + (grain.w - .5) * .10);
        s.n = normalize(mix(N, flat_, .45) + (grain.xyz - .5) * .25 + (fine.xyz - .5) * .15);
        s.base = mix(base, vec3(.76, .755, .74), .8) * mix(vec3(.96), vec3(.34, .35, .37), deep) *
            (.95 + .10 * grain.w);
        s.rough = .85;
        s.shine = .10;
        s.open = vShade.x * mix(1., .88, deep);
        s.thin = 9.;
        s.wrap = .15;
        // what the window throws in from its side, as in back.js
        vec3 to = normalize(vec3(uWindow.x, 1.1, uWindow.z) - vPos * vec3(1., 0., 1.));
        float side = clamp(dot(s.n, to) * .5 + .5, 0., 1.);
        more = s.base * (uSky * .16 + uSun * .12 * side * side) * (.45 + .55 * vShade.x);
      } else {  // the stick
        float line = texture(uNoise, vec3(vRest.x * 9., vRest.y * .8, own * 7.)).w;
        s.n = N;
        s.base = mix(vec3(.40, .26, .14), vec3(.66, .48, .29), fract(own * 5.3)) * (.62 + .76 * line);
        s.rough = .7;
        s.shine = .3;
        s.open = mix(vShade.x, 1., .3);
        s.thin = 9.;
        s.wrap = .1;
        more = s.base * (uSky * .14 + uSun * .10 * max(dot(N, normalize(uWindow - vPos)), 0.));
      }
      outColor = vec4(finish(lit(s) + more, gl_FragCoord.xy), 1.);
    `,
  })
  // as in marble.js: cream light through thin stone
  m.fragmentShader = m.fragmentShader.replace('vec3(9., 14., 19.)', 'vec3(8., 10., 12.5)')
  return m
}
const depth = (uniforms) =>
  new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.DoubleSide,
    uniforms,
    vertexShader: `${placeGLSL} void main() { gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(placed(rest()), 1.); }`,
    fragmentShader: 'precision highp float; out vec4 c; void main() { c = vec4(1.); }',
  })

export default class Fronts {
  static async make({ light }) {
    return new Fronts(light, await loadPack('fronts'))
  }
  constructor(light, pack) {
    this.light = light
    this.meta = pack.meta
    this.group = new THREE.Group()
    let hollows = 0
    this.cats = pack.meta.cats.map(([x, z, face, hollow, come, turn], i) => ({
      x,
      z,
      face,
      hollow,
      come,
      turn,
      own: (i * 0.618034) % 1,
      lean: hollow ? (((hollows++ * 0.7548777) % 1) - 0.5) * 0.2 : 0,
    }))
    const f = pack.meshes.face.attributes.position,
      m = Math.sqrt(f.count),
      face = new THREE.DataTexture(f.array, m, m)
    face.magFilter = THREE.LinearFilter
    face.minFilter = THREE.LinearMipmapLinearFilter
    face.generateMipmaps = true
    face.needsUpdate = true
    const part = (name, shadow) => {
      const g = new THREE.InstancedBufferGeometry(),
        from = toGeometry(pack.meshes[name]),
        n = this.cats.length
      g.setIndex(from.index)
      for (const [k, a] of Object.entries(from.attributes)) g.setAttribute(k, a)
      for (const k of ['put', 'turn'])
        g.setAttribute(
          k,
          new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage),
        )
      g.setAttribute(
        'seen',
        new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage),
      )
      g.instanceCount = 0
      const u = {
          uBox: { value: new THREE.Vector4(...from.userData.box) },
          uStick: { value: pack.meta.stick },
          uFace: { value: face },
          uLook: { value: new THREE.Vector3(...pack.meta.look) },
        },
        m = new THREE.Mesh(g, shadow ? depth(u) : stone(light, u))
      m.frustumCulled = false
      // only the light sees it
      if (shadow) {
        m.userData.depth = m.material
        m.material = new THREE.MeshBasicMaterial({ visible: false })
        light.add(m)
      }
      this.group.add(m)
      return m
    }
    this.parts = [
      ...['whole', 'hollow1', 'hollow2', 'hollow3'].map((k) => part(k)),
      ...['wholeShadow', 'hollowShadow1', 'hollowShadow2', 'hollowShadow3'].map((k) => part(k, true)),
    ]
    this.set({ fronts: 1, about: 0 })
  }
  /**
   * fronts: 0 to 1, they come down 1 after the other. about: 0 to 1, a wave turns them
   * around, from the front left to the back right.
   */
  set({ fronts = 1, about = 0 }) {
    const f = clamp(fronts),
      a = clamp(about),
      key = `${f}|${a}`
    if (key === this.key) return
    this.key = key
    this.light.dirty = true
    const { size, fall, turn } = this.meta,
      { parts } = this,
      count = parts.map(() => 0)
    this.group.visible = f > 0
    for (const c of this.cats) {
      const t = clamp((f - c.come) / fall),
        s = soft(clamp((a - c.turn) / turn))
      if (t <= 0) continue
      // It fades in while it starts to fall, near its full size, and its shadow is
      // there at once, because it is heavy stone.
      // It falls for 6 tenths of its time, then jumps up a very little and rests.
      const y = t < 0.6 ? DROP * (1 - (t / 0.6) ** 2) : 0.01 * Math.max(0, 1 - ((t - 0.78) / 0.18) ** 2),
        new_ = Math.min(1, t / 0.15),
        big = size * (0.85 + 0.15 * soft(new_)),
        way = c.face + s * Math.PI
      // While it looks at the reader, a hollow cat throws the shadow of a whole one, so nothing gives it away.
      for (const k of [c.hollow, c.hollow && s > 0.35 ? 4 + c.hollow : 4]) {
        const g = parts[k].geometry.attributes,
          i = count[k]++
        g.put.setXYZW(i, c.x, y, c.z, big)
        g.turn.setXYZW(i, Math.sin(way), Math.cos(way), c.own, c.lean)
        g.seen.setX(i, new_)
      }
    }
    parts.forEach((m, k) => {
      m.geometry.instanceCount = count[k]
      m.visible = count[k] > 0
      for (const k of ['put', 'turn', 'seen']) m.geometry.attributes[k].needsUpdate = true
    })
  }
  /** For the sound: at which `fronts` each cat touches down. */
  get downs() {
    return (this.down ??= this.cats.map((c) => c.come + 0.6 * this.meta.fall))
  }
}
