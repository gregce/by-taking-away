// 6 things that nobody asked for, carved out of the same block as the cat. Each can be knocked off: it cracks,
// tips, falls and lies still.
// The shapes come from tools/extras.py, the paths from tools/extras-fall.mjs. All parts are 1 mesh and 1 draw.
import * as THREE from 'three'
import { loadPack, toGeometry } from '../engine/assets.js'
import { unpackGLSL } from '../engine/light.js'
import { marbleMaterial } from '../engine/marble.js'
import { depthMaterial } from '../engine/materials.js'

const FINISH = 0.45,
  DEEP = 0.04,
  WAIT = 0.09,
  CHIP = 0.3,
  DOOR = 3,
  clamp = (v) => Math.min(1, Math.max(0, v || 0)),
  soft = (t) => t * t * (3 - 2 * t)
const q0 = new THREE.Quaternion(),
  q1 = new THREE.Quaternion(),
  turn = new THREE.Quaternion(),
  at = new THREE.Vector3(),
  grain = new THREE.Vector3(),
  back = new THREE.Matrix4(),
  root = new THREE.Matrix4()
// A thing grows out of the stone a little too far and settles. u from 0 to 1.
const sprout = (u) => {
  const w = u - 1
  return Math.max(0.001, 1 + 2.1 * w * w * w + 1.1 * w * w)
}

// A broken face: many small flat planes, sugary grain, no furrows.
const brokenGLSL = /* glsl */ `
  vec3 broken(vec3 q, vec3 at, vec3 N, vec2 shade, float scar) {
    float vein;
    vec3 base = marble(q, vein), x;
    vec4 a = texture(uNoise, q * 5.1) - .5,
      b = texture(uNoise, q * 14.3 + .3) - .5,
      c = texture(uNoise, q * 37. + .7) - .5,
      chip = stonePatch(q + 3., mix(.016, .034, scar), x);
    vec3 n = normalize(N + (stoneHash(chip.xyz) - .5) * .5 * smoothstep(0., .003, chip.w) + a.xyz * .12 + b.xyz *
        .22 + c.xyz * .30 * stoneSeen(.004, stonePixel(q)));
    Surface s;
    s.p = at;
    s.n = stoneShade(n, N, at);
    s.v = normalize(cameraPosition - at);
    s.base = mix(base, vec3(.905, .90, .885), mix(.5, .15, scar)) * (1. + c.w * .15) *
        (1. - .14 * smoothstep(-.1, -.4, b.w));
    s.rough = .85;
    s.shine = .25;
    s.open = shade.x;
    s.thin = shade.y * .8 + .05;
    s.wrap = .25;
    return finish(lit(s), gl_FragCoord.xy);
  }
`

// The opening of the door is only a hollow in the stone. It is painted as a dark room that goes on into the cat:
// the eye's ray runs on to its walls.
const roomGLSL = /* glsl */ `
  vec3 darkRoom() {
    vec3 p = uDoorTurn * (vRest - uDoorAt),
      way = uDoorTurn * (transpose(turned()) * (vPos - cameraPosition)),
      box = vec3(uDoorHalf.x * 1.15, uDoorHalf.y, .30);
    way /= length(way);
    p.z = min(p.z, -.001);
    vec3 to = (vec3(way.x > 0. ? box.x : -box.x, way.y > 0. ? box.y : -box.y, -box.z) - p) /
        (abs(way) * sign(way) + 1e-5);
    to.z = way.z < 0. ? to.z : 9.;
    float t = min(to.x, min(to.y, to.z));
    vec3 hit = p + way * t;
    float deep = -hit.z;
    float lies = to.y <= t && way.y < 0. ? 1. : 0.,
      beam = lies * smoothstep(.13, .0, deep) * smoothstep(-.05, .02, hit.x + deep * -.55 + .035);
    vec3 c = vec3(.80, .79, .77) * (uSky * .16 + uSun * .015) * exp(-deep * 17.) + vec3(.8) * uSun * .09 * beam;
    return finish(c, gl_FragCoord.xy);
  }
`

/** The marble of the cat, for parts that each have their own place. */
function partMaterial(light, geometry, places, { show, outs, room, door }) {
  const m = marbleMaterial(light, geometry, { uFinish: { value: FINISH } })
  Object.assign(m.uniforms, {
    uPlaces: { value: places },
    uShow: show,
    uOut: { value: outs },
    uRoom: room,
    uDoorAt: { value: new THREE.Vector3(...door.at) },
    uDoorTurn: { value: new THREE.Matrix3().set(...door.turn.flat()) },
    uDoorHalf: { value: new THREE.Vector2(...door.half) },
  })
  m.vertexShader = /* glsl */ `
    in vec2 shade;
    in float side;
    in float part;
    uniform vec4 uBox;
    uniform mat4 uPlaces[${places.length}];
    uniform vec3 uOut[${outs.length}];
    uniform float uFinish;
    uniform highp sampler3D uNoise;
    out vec3 vRest;
    out vec3 vPos;
    out vec3 vRestNormal;
    out vec2 vShade;
    out float vSide;
    out float vPart;
    ${unpackGLSL} void main() {
      vec3 p = position * uBox.w + uBox.xyz;
      vRest = p;
      vRestNormal = unpackNormal(normal.xy);
      vShade = shade;
      vSide = side;
      vPart = part;
      // a scar moves with the rough skin of the cat
      if (part < ${outs.length}. - .5) p += uOut[int(part + .5)] * (1. - smoothstep(0., 1.6, uFinish)) *
          clamp((texture(uNoise, p * 2.7 + .4).y - .5) * .022 + (texture(uNoise, p * 7.).x - .5) * .010, -.0035,
          .006);
      vec4 w = modelMatrix * uPlaces[int(part + .5)] * vec4(p, 1.);
      vPos = w.xyz;
      gl_Position = projectionMatrix * viewMatrix * w;
    }
  `
  m.fragmentShader =
    m.fragmentShader
      .replaceAll('mat3(modelMatrix) *', 'turned() *')
      .replace(
        /uniform mat4 modelMatrix;/,
        `
          uniform mat4 modelMatrix;
          uniform mat4 uPlaces[${places.length}];
          in float vSide;
          in float vPart;
          mat3 turned() {
            return mat3(modelMatrix) * mat3(uPlaces[int(vPart + .5)]);
          }
        `,
      )
      .replace(/void main\s*\(\)/, 'void worked()') +
    /* glsl */ `
      uniform float uShow, uRoom;
      uniform vec3 uDoorAt;
      uniform mat3 uDoorTurn;
      uniform vec2 uDoorHalf;
      ${brokenGLSL}${roomGLSL} void main() {
        if (vSide > .5) outColor =
            vec4(broken(vRest, vPos, normalize(turned() * vRestNormal), vShade, vPart < ${outs.length}. - .5 ? 1. : 0.), 1.);
        else {
          worked();
          float dark = smoothstep(.04, .2, vSide) * uRoom;
          if (dark > 0.) outColor.rgb = mix(outColor.rgb, darkRoom(), dark);
        }
        outColor.a = vPart < ${outs.length}. - .5 ? 1. : uShow;
      }
    `
  return m
}

const plainVertex = (n) =>
  `
    in float part;
    out float vPart;
    uniform vec4 uBox;
    uniform mat4 uPlaces[${n}];
    void main() {
      vPart = part;
      gl_Position = projectionMatrix * viewMatrix * modelMatrix * uPlaces[int(part + .5)] *
          vec4(position * uBox.w + uBox.xyz, 1.);
    }
  `

export default class Extras {
  static async make({ light }) {
    return new Extras(light, await loadPack('extras'))
  }

  constructor(light, pack) {
    const { meta, meshes } = pack,
      geometry = toGeometry(meshes.all)
    this.light = light
    this.meta = meta
    this.group = new THREE.Group()
    this.path = [meshes.paths.attributes.at.array, meshes.paths.attributes.turn.array]
    this.places = Array.from({ length: meta.extras.length + meta.parts.length }, () => new THREE.Matrix4())
    this.off = meta.extras.map(() => 0)
    this.now = meta.extras.map(() => null)
    this.show = { value: 1 }
    this.room = { value: 1 }
    this.sunk = meta.extras.map(() => 0)
    this.size = meta.extras.map(() => 1)
    const n = this.places.length,
      box = { value: new THREE.Vector4(...geometry.userData.box) },
      uPlaces = { value: this.places },
      material = partMaterial(light, geometry, this.places, {
        show: this.show,
        room: this.room,
        door: meta.door,
        outs: meta.extras.map((e) => new THREE.Vector3(...e.deep).negate()),
      })
    this.mesh = new THREE.Mesh(geometry, material)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 2
    this.mesh.userData.depth = depthMaterial(geometry)
    this.mesh.userData.depth.vertexShader = plainVertex(n)
    Object.assign(this.mesh.userData.depth.uniforms, { uPlaces, uShow: this.show })
    this.mesh.userData.depth.fragmentShader = `
      precision highp float;
      uniform float uShow;
      in float vPart;
      out vec4 c;
      void main() {
        if (vPart > ${meta.extras.length}. - .5 && uShow < 1. && fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))) >=
            uShow) discard;
        c = vec4(1.);
      }
    `
    // While they fade in, this one writes the depth first, so that no inner side shines through.
    this.first = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        uniforms: { uBox: box, uPlaces },
        vertexShader: plainVertex(n),
        fragmentShader: 'precision highp float; out vec4 c; void main() { c = vec4(0.); }',
        colorWrite: false,
        transparent: true,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 2,
      }),
    )
    this.first.frustumCulled = false
    this.first.renderOrder = 1
    this.group.add(this.first, this.mesh)
    light.add(this.mesh)
    this.set({ extras: 0 })
  }

  /** The place of part k, `s` seconds after the blow. */
  sample(k, s, spot, way) {
    const { from, count } = this.meta.parts[k],
      f = Math.min(count - 1, s * this.meta.fps),
      a = Math.floor(f),
      b = Math.min(count - 1, a + 1),
      u = f - a,
      A = (from + a) * 4,
      B = (from + b) * 4,
      [P, Q] = this.path,
      r = this.meta.range,
      g = 2 / 65535
    spot
      .set(P[A] + (P[B] - P[A]) * u, P[A + 1] + (P[B + 1] - P[A + 1]) * u, P[A + 2] + (P[B + 2] - P[A + 2]) * u)
      .multiplyScalar(r * g)
      .addScalar(-r)
    q0.set(Q[A] * g - 1, Q[A + 1] * g - 1, Q[A + 2] * g - 1, Q[A + 3] * g - 1).normalize()
    q1.set(Q[B] * g - 1, Q[B + 1] * g - 1, Q[B + 2] * g - 1, Q[B + 3] * g - 1).normalize()
    way.slerpQuaternions(q0, q1, u)
  }

  /**
   * extras: 0 = nothing shows, more = there. finish: how far the stone is worked, as the cat's. off (6
   * numbers) or off0 to off5: how far each fall has come. grow: 0 to 1. What still sits on the cat pushes
   * out of the stone, 1 thing after the other. What already lies on the table fades, and its scar closes.
   * heal: 0 to 1 closes the scars without the rest.
   */
  set(values) {
    const n = this.now.length,
      there = (values.extras ?? 1) > 0,
      grow = clamp(values.grow ?? 1),
      show = soft(grow)
    let moved = false
    const off = this.now.map((_, i) => clamp(values.off?.[i] ?? values[`off${i}`])),
      gone = off.some((v) => v > 0),
      fade = gone ? show : 1
    if (this.group.visible !== (there && grow > 0)) {
      this.group.visible = there && grow > 0
      moved = true
    }
    if (fade !== this.show.value) {
      this.show.value = fade
      moved = true
    }
    this.first.visible = this.mesh.material.transparent = fade < 1
    this.room.value = 1 - soft(clamp(off[DOOR] * 5))
    this.mesh.material.uniforms.uFinish.value = values.finish === undefined ? FINISH : Math.min(values.finish * 3, 1.6)
    this.meta.extras.forEach((e, i) => {
      const v = off[i],
        size = v > 0 ? 1 : sprout(clamp((grow - i * WAIT) / (1 - (n - 1) * WAIT))),
        sunk = Math.max(clamp(values.heal), v > 0 ? 1 - show : 0)
      if (v === this.now[i] && size === this.size[i] && sunk === this.sunk[i]) return
      this.now[i] = v
      this.size[i] = size
      this.sunk[i] = sunk
      moved = true
      const [dx, dy, dz] = e.deep,
        [x, y, z] = [e.joint[0] + dx * 0.03, e.joint[1] + dy * 0.03, e.joint[2] + dz * 0.03]
      root.makeScale(size, size, size).setPosition(x - x * size, y - y * size, z - z * size)
      this.places[i].makeTranslation(dx * sunk * DEEP, dy * sunk * DEEP, dz * sunk * DEEP).multiply(root)
      for (const [k, part] of this.meta.parts.entries())
        if (part.of === i) {
          const m = this.places[n + k]
          if (v > 0) {
            this.sample(k, v * e.seconds, at, turn)
            const s = part.chip ? 1 - (1 - CHIP) * soft(clamp((v * e.seconds - 0.13) / 0.42)) : 1
            if (s < 1) at.y *= s
            m.compose(at, turn, grain.setScalar(s)).multiply(
              back.makeTranslation(-part.at[0], -part.at[1], -part.at[2]),
            )
          } else m.copy(root)
        }
    })
    if (moved) this.light.dirty = true
  }

  /** How long each fall takes, in seconds. The page should move `off` at an even pace over this time. */
  falls() {
    return this.meta.extras.map((e) => e.seconds)
  }
  /** For the sound: when each extra knocks on the table (seconds after the blow) and how hard. */
  knocks() {
    return this.meta.extras.map((e) => e.hits)
  }
  /** For the sound: the middle of the parts of each extra on the table. */
  spots() {
    return this.meta.extras.map((e, i) => {
      const mine = this.meta.parts.map((p, k) => [p, k]).filter(([p]) => p.of === i),
        lie = new THREE.Vector3()
      for (const [, k] of mine) {
        this.sample(k, 99, at, turn)
        lie.addScaledVector(at, 1 / mine.length)
      }
      return { lies: lie }
    })
  }
}
