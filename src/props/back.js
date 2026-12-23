// The hollow back. From the front the cat is finished, from behind it is a thin shell on crooked sticks.
// The outside is the finished cat itself, cut open by `edge`, so the front is the same to the last point.
// tools/back.py makes the inside.
import * as THREE from 'three'
import { loadPack, toGeometry } from '../engine/assets.js'
import { unpackGLSL } from '../engine/light.js'
import { marbleMaterial } from '../engine/marble.js'
import { surface, depthMaterial, noiseTexture } from '../engine/materials.js'

const clamp = (v) => Math.min(1, Math.max(0, v ?? 0)),
  soft = (a, b, v) => {
    const t = clamp((v - a) / (b - a))
    return t * t * (3 - 2 * t)
  }
// the parts of mend
const FALL = [0.02, 0.42],
  GROW = [0.36, 0.84],
  POLISH = [0.84, 1]

/**
 * Where the stone ends. edge < 0 stands, edge > 0 is gone. The same lines stand in tools/back.py.
 * fillAt = how far back the new stone has grown.
 */
const edgeGLSL = /* glsl */ `
  uniform highp sampler3D uFar;
  uniform vec3 uFarLow, uFarSize;
  uniform float uFill, uGap;
  float tri(float x) {
    return abs(fract(x) - .5) * 2.;
  }
  float edge(vec3 p) {
    float a = tri(p.x * 1.9 + p.y * 3.1 + p.z * 1.3 + .35 * tri(p.y * 5.3 - p.z * 3.7)),
      b = tri(p.x * 7.3 - p.y * 8.9 + p.z * 5.1 + .5 * tri(p.y * 13.1 + p.x * 4.)),
      c = tri(p.x * 21. + p.y * 27. - p.z * 17.);
    // here the stone stands on the wedge
    float k = clamp((.125 - abs(p.x - .045)) / .085, 0., 1.),
      gap = min((.0200 * k * k * (3. - 2. * k) + .004 * k * tri(p.x * 23.)) * uGap - .002 - p.y, -.19 - p.z);
    return max(texture(uFar, (p - uFarLow) / uFarSize).r * .17 - .006 - a * .034 - b * .022 *
        tri(p.y * 2.3 + p.x * 1.1 + .2) - c * .004, gap);
  }
  float fillAt(vec2 p) {
    float a = tri(p.x * 2.3 + p.y * 1.7 + .4 * tri(p.y * 2.9 - p.x * 1.3)),
      b = tri(p.x * 6.7 - p.y * 5.3 + .5 * tri(p.y * 8.1 + p.x * 3.)),
      c = tri(p.x * 15. + p.y * 19. + tri(p.x * 9.));
    return mix(.24, -.66, uFill) + (p.y - .4) * .14 + a * .085 + b * .034 + c * .009;
  }
  vec3 fillNormal(vec2 p) {
    vec2 e = vec2(.006, 0.);
    return normalize(vec3(fillAt(p + e.xy) - fillAt(p - e.xy), fillAt(p + e.yx) - fillAt(p - e.yx), -.012));
  }
`

const spotGLSL = `
    // From "Hash without Sine" by David Hoskins, MIT license, https://www.shadertoy.com/view/4djSRW
    float spot(vec2 p) {
      vec3 q = fract(vec3(p.xyx) * .1031);
      q += dot(q, q.yzx + 33.33);
      return fract((q.x + q.y) * q.z);
    }
  `

/**
 * Short hard cuts of a flat chisel, in patches that each have their own way. Every
 * cut has a steep side and a flat side.
 */
const cutGLSL = /* glsl */ `
  // xyz = the slope on the surface, w = how deep the point lies (0 to 1).
  vec4 cuts(vec3 q, vec3 R, float px) {
    vec3 at, a, side;
    vec4 patch_ = stonePatch(q + 1.7, .074, at);
    vec3 r = stoneHash(patch_.xyz + 5.);
    float way = stoneWay(R, r, a, side), key = dot(patch_.xyz, vec3(1., 7., 31.));
    vec3 bend = texture(uNoise, q * 3.1).xyz - .5;
    float lane = .0105 + .005 * r.y, u = dot(at, side) / lane + bend.x * 1.1, i = floor(u), x = u - i;
    vec3 k = stoneHash(vec3(i, key, 3.));
    float y = dot(at, a) / (.050 + .035 * k.y) + k.x * 7. + bend.y * .5, j = floor(y);
    y -= j;
    vec3 s = stoneHash(vec3(j + 3., i, key));
    float w = max(px / lane * 1.3, .07),
      bite = (.15 + .85 * s.x * s.x) * smoothstep(0., .16, y) * smoothstep(1., .45, y),
      wall = .22 + .14 * s.z,
      steep = 1. - smoothstep(wall - w, wall + w, x);
    float deep = (x < wall ? x / wall : (1. - x) / (1. - wall)) * bite,
      see = stoneSeen(lane * .8, px) * smoothstep(0., .006, patch_.w) * way;
    vec4 grain = stoneSlope(q, 37., vec4(0., 0., 0., 1.)), mid = stoneSlope(q, 7.3, vec4(.6, 0., .4, 0.));
    return vec4((side * mix(.34, -1.15, steep) * bite + (r - .5) * .34 * smoothstep(0., .006, patch_.w)) * see +
        mid.xyz * .010 + grain.xyz * .0006 * stoneSeen(.0026, px), deep * see);
  }
`

/**
 * The finished cat without its back. New stone is rough, and the polish runs
 * down over it from the neck to the table.
 */
function outside(light, geometry, own) {
  const m = marbleMaterial(light, geometry, own)
  m.fragmentShader =
    m.fragmentShader.replace(/void main\s*\(\)/, `${edgeGLSL} ${cutGLSL} uniform float uNew;\nvoid stone()`) +
    /* glsl */ `
      void rough(float k, float px) {
        float vein;
        vec3 base = marble(vRest, vein), R = normalize(vRestNormal);
        vec4 c = cuts(vRest, R, px);
        float deep = c.w * k;
        mat3 turn = mat3(modelMatrix);
        vec3 n = stoneBend(R, stoneFlat(c.xyz * .62 * k, R, .62)), N = normalize(turn * R);
        Surface s;
        s.p = vPos;
        s.n = stoneShade(normalize(turn * n), N, vPos);
        s.v = normalize(cameraPosition - vPos);
        s.base = mix(base, vec3(.800, .797, .785), .5 * k) * (1. - .24 * deep);
        s.rough = mix(.33, .82, smoothstep(0., .5, k));
        s.shine = mix(1., .25, smoothstep(0., .5, k));
        s.open = vShade.x * (1. - .4 * deep);
        s.thin = vShade.y * .5 + .05 * k;
        s.wrap = .45;
        outColor = vec4(finish(lit(s), gl_FragCoord.xy), 1.);
      }
      void main() {
        float e = edge(vRest);
        if (e > 0. && vRest.z < fillAt(vRest.xy)) discard;
        float front = mix(1.12, -.18, uNew) + (texture(uNoise, vRest * 1.6).x - .5) * .12,
          k = e > 0. ? smoothstep(front + .15, front - .13, vRest.y) * smoothstep(0., .022, e) : 0.;
        // The polished stone is always worked out, because its textures need the neighboring pixels too.
        float px = stonePixel(vRest);
        stone();
        if (k > .002) {
          vec4 was = outColor;
          rough(k, px);
          outColor = mix(was, outColor, min(k * 10., 1.));
        }
      }
    `
  return m
}

/** The inside of the shell. When the back grows, each point slides back until it meets the skin of the full cat. */
function inside(light, geometry, own) {
  return surface(light, {
    name: 'hollow',
    side: THREE.DoubleSide,
    uniforms: { ...own, uBox: { value: new THREE.Vector4(...geometry.userData.box) } },
    vertex: /* glsl */ `
      precision highp sampler3D;
      in vec2 shade;
      in float slide;
      uniform vec4 uBox;
      out vec3 vRest;
      out vec3 vPos;
      out vec3 vRestNormal;
      out vec2 vShade;
      out float vGrown;
      ${unpackGLSL} ${edgeGLSL} void main() {
        vec3 p = position * uBox.w + uBox.xyz;
        vec3 n = unpackNormal(normal.xy);
        float last = p.z - slide * .7, z = max(last, min(p.z, fillAt(p.xy)));
        vGrown = smoothstep(0., .004, p.z - z);
        p.z = z;
        vRest = p;
        vRestNormal = n;
        vec4 w = modelMatrix * vec4(p, 1.);
        vPos = w.xyz;
        vShade = vec2(mix(shade.x, .95, vGrown * smoothstep(.1, .8, uFill)), shade.y);
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    pars: `
      in vec3 vRest;
      in vec3 vPos;
      in vec3 vRestNormal;
      in vec2 vShade;
      in float vGrown;
      uniform mat4 modelMatrix;
      ${edgeGLSL} ${cutGLSL}
    `,
    fragment: /* glsl */ `
      // the new skin covers it here
      float e = edge(vRest), f = fillAt(vRest.xy);
      if (vRest.z > f + .007) discard;
      float vein, px = stonePixel(vRest);
      vec3 base = marble(vRest, vein), R = normalize(mix(normalize(vRestNormal), fillNormal(vRest.xy), vGrown));
      vec4 c = cuts(vRest, R, px);
      mat3 turn = mat3(modelMatrix);
      // Light near the broken edge, cool and dark in the depth of the chest and the neck.
      float in_ = (1. - vGrown * .85) * smoothstep(.004, .055, -e),
        far = (1. - vGrown) * smoothstep(-.26, .10, vRest.z),
        sky = vShade.x;
      base = mix(vec3(dot(base, vec3(.33))), base, .5) * mix(vec3(1.), vec3(.86, .92, 1.0), in_) *
          mix(1., .72, in_ * far) * (1. - .55 * c.w);
      Surface s;
      s.p = vPos;
      s.n = stoneShade(normalize(turn * stoneBend(R, stoneFlat(c.xyz * 1.25, R, 1.1))), normalize(turn * R), vPos);
      s.v = normalize(cameraPosition - vPos);
      s.base = base;
      s.rough = .84;
      s.shine = .2 * sky;
      s.open = sky * (1. - .4 * c.w) * mix(1., 1.35, in_ * (1. - far));
      s.thin = 9.;
      s.wrap = .25;
      vec3 l = lit(s);
      // What the window throws in from its side, so that every cut has a bright and a dark flank.
      vec3 to = normalize(vec3(uWindow.x, 1.1, uWindow.z) - vPos * vec3(1., 0., 1.));
      float side = clamp(dot(s.n, to) * .5 + .5, 0., 1.);
      l += base * (1. - .4 * vGrown) * (uSky * .16 + uSun * .115 * side * side) * mix(1., .42, far) *
          (.35 + .65 * sky);
      outColor = vec4(finish(l, gl_FragCoord.xy), 1.);
    `,
  })
}

const stickVertex = /* glsl */ `
  in vec4 part;
  uniform vec4 uBox;
  uniform mat4 uPut[10];
  uniform vec2 uLoose;
  uniform float uFloor;
  // Nothing sinks into the table. The loose end of the string hangs down, and at the end it lies there.
  vec3 placed() {
    vec3 p = (uPut[int(part.x + .5)] * vec4(position * uBox.w + uBox.xyz, 1.)).xyz;
    float a = part.w / 255.;
    p.y = max(mix(p.y, uLoose.y, uLoose.x * smoothstep(0., .22, a)), part.x > 8.5 ? -1. : uFloor + .0035 *
        step(.5, part.y));
    return p;
  }
`

function wood(light, geometry, room, own) {
  const { uMap, uBump } = room.wood.uniforms
  return surface(light, {
    name: 'sticks',
    side: THREE.DoubleSide,
    uniforms: { ...own, uBox: { value: new THREE.Vector4(...geometry.userData.box) }, uMap, uBump },
    vertex: /* glsl */ `
      ${stickVertex} in vec2 grain;
      out vec3 vPos;
      out vec3 vN;
      out vec3 vRest;
      out vec2 vGrain;
      out vec4 vPart;
      ${unpackGLSL} void main() {
        vec4 w = modelMatrix * vec4(placed(), 1.);
        vPos = w.xyz;
        vN = mat3(modelMatrix) * mat3(uPut[int(part.x + .5)]) * unpackNormal(normal.xy);
        vRest = position * uBox.w + uBox.xyz;
        vGrain = grain;
        vPart = part;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    pars: `
      in vec3 vPos;
      in vec3 vN;
      in vec3 vRest;
      in vec2 vGrain;
      in vec4 vPart;
      uniform sampler2D uMap, uBump;
      uniform float uOut[10];
      uniform float uFill;
    `,
    fragment: /* glsl */ `
      vec3 N = normalize(vN), n = N, c;
      vec4 fine = texture(uNoise, vRest * 7.);
      float id = floor(vPart.x + .5),
        gone = uOut[int(id)],
        sky = vPart.z / 255.,
        open = mix(mix(sky, 1., .42), 1., gone),
        rough = .72,
        bright = 1.;
      if (vPart.y > 1.5) {  // plaster, with the marks of a thumb
        c = vec3(.72, .71, .68) * (.86 + .3 * fine.y);
        vec4 g = stoneSlope(vRest, 13., vec4(.5, .5, 0., 0.));
        n = normalize(N - g.xyz * .006);
        rough = .9;
        bright = .8;
      } else if (vPart.y > .5) {  // string of raw linen: 2 strands, turned around each other
        float t = sin(vGrain.x * 620. + vGrain.y * 6.2832);
        c = mix(vec3(.40, .34, .25), vec3(.80, .74, .62), t * .5 + .5) * (.85 + .3 * fine.w);
        rough = .95;
        bright = 1.25;
        // the sawn end
      } else if (vGrain.x < -.5) c = vec3(.60, .45, .29) * (.65 + .6 * fine.w) * (id > 7.5 ? .8 : 1.);
      else {
        vec2 uv = vec2(vGrain.y * .30 + id * .37, vGrain.x * 1.1 + id * .23);
        c = pow(texture(uMap, uv).rgb, vec3(2.2));
        vec3 b = texture(uBump, uv).xyz * 2. - 1.;
        n = normalize(N + normalize(cross(N, vec3(.3, .9, .2))) * b.x * .7);
        vec2 round_ = vec2(cos(vGrain.y * 6.2832), sin(vGrain.y * 6.2832));
        float line = texture(uNoise, vec3(vGrain.x * .8 + id * .3, round_ * .42 + id * .17)).w - .5,
          pore = texture(uNoise, vec3(vGrain.x * 1.9, round_ * 1.15 + .3)).w - .5,
          crack = smoothstep(.56, .70, texture(uNoise, vec3(vGrain.x * .55 + id * .4, round_ * .8)).x);
        c = mix(mix(c, vec3(dot(c, vec3(.33))), .2) * 2.4,
            mix(vec3(.33, .225, .135), vec3(.52, .385, .245), fract(id * .618)), .72) *
            (1. + line * 1.4 + pore * 1.3) * (1. - .34 * crack);
        float dust = texture(uNoise, vec3(vGrain.x * 2.6 + id, round_ * .42)).w;
        c *= 1.18;
        c = mix(c, vec3(.68, .65, .60), smoothstep(.36, .80, dust + N.y * .20 + (fine.x - .5) * .35) * .38);
        if (id > 7.5) c = mix(c, vec3(.60, .47, .31), .3);
      }
      Surface s;
      s.p = vPos;
      s.n = n;
      s.v = normalize(cameraPosition - vPos);
      s.base = c;
      s.rough = rough;
      s.shine = .3;
      s.open = open;
      s.thin = 9.;
      s.wrap = .1;
      vec3 l = lit(s);
      // In the hollow the window reaches the sticks only from its own side: a thin bright edge against the dark.
      vec3 to = normalize(vec3(uWindow.x, .9, uWindow.z) - vPos * vec3(1., 0., 1.));
      float side = max(dot(n, to), 0.), in_ = 1. - gone;
      l += c * in_ * bright * (uSun * (.05 + .34 * side * side) + uSky * .16);
      outColor = vec4(finish(l, gl_FragCoord.xy), 1.);
    `,
  })
}

const P = new THREE.Vector3(),
  Q = new THREE.Quaternion(),
  Q2 = new THREE.Quaternion(),
  S = new THREE.Quaternion(),
  ONE = new THREE.Vector3(1, 1, 1),
  M = new THREE.Matrix4(),
  X = new THREE.Vector3(1, 0, 0)

export default class Back {
  static async make({ light, room }) {
    const [pack, cat] = await Promise.all([loadPack('back'), loadPack('sit')])
    return new Back(light, room, pack, cat)
  }
  constructor(light, room, pack, cat) {
    this.light = light
    this.group = new THREE.Group()
    this.meta = pack.meta
    this.path = { at: pack.meshes.path.attributes.at.array, turn: pack.meshes.path.attributes.turn.array }
    const { size, step, low } = pack.meta
    const t = new THREE.Data3DTexture(pack.meshes.edge.attributes.far.array, ...size)
    t.format = THREE.RedFormat
    t.minFilter = t.magFilter = THREE.LinearFilter
    t.unpackAlignment = 1
    t.needsUpdate = true
    // The middle of cell 0 is at `low`.
    this.own = {
      uFar: { value: t },
      uFarLow: { value: new THREE.Vector3(...low).subScalar(step / 2) },
      uFarSize: { value: new THREE.Vector3(...size).multiplyScalar(step) },
      uFill: { value: 0 },
      uNew: { value: 0 },
      uGap: { value: 1 },
      uNoise: { value: noiseTexture() },
    }
    this.put = {
      uPut: { value: Array.from({ length: 10 }, () => new THREE.Matrix4()) },
      uLoose: { value: new THREE.Vector2(0, 0.004) },
      uFloor: { value: 0 },
      uOut: { value: new Array(10).fill(0) },
    }
    const skin = toGeometry(cat.meshes[light.quality === 'high' ? 'high' : 'low']),
      wall = toGeometry(pack.meshes.wall),
      rods = toGeometry(pack.meshes.props)
    rods.setAttribute(
      'grain',
      new THREE.BufferAttribute(Float32Array.from(rods.attributes.grain.array, THREE.DataUtils.fromHalfFloat), 2),
    )
    this.skin = this.add(
      skin,
      outside(light, skin, this.own),
      this.shadow(skin, 'if (edge(q) > 0. && q.z < fillAt(q.xy) && spot(gl_FragCoord.xy) < open) discard;'),
    )
    this.wall = this.add(
      wall,
      inside(light, wall, this.own),
      this.shadow(wall, '', 'in float slide;', 'q.z = max(q.z - slide * .7, min(q.z, fillAt(q.xy)));'),
    )
    const d = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide,
      uniforms: { ...this.put, uBox: { value: new THREE.Vector4(...rods.userData.box) } },
      vertexShader: `${stickVertex} void main() { gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(placed(), 1.); }`,
      fragmentShader: 'precision highp float; out vec4 c; void main() { c = vec4(1.); }',
    })
    this.rods = this.add(rods, wood(light, rods, room, this.put), d)
    this.set({ hollow: 1, mend: 0 })
  }
  add(geometry, material, depth) {
    const m = new THREE.Mesh(geometry, material)
    m.frustumCulled = false
    m.userData.depth = depth
    this.group.add(m)
    this.light.add(m)
    return m
  }
  /**
   * While the front looks to the reader, the opening throws the shadow of the full cat, so nothing
   * gives it away. `open` grows as the table turns.
   */
  shadow(geometry, cut, more = '', move = '') {
    const m = depthMaterial(geometry)
    Object.assign(m.uniforms, this.own)
    m.vertexShader = `
      precision highp sampler3D;
      uniform vec4 uBox;
      ${more} out vec3 q;
      out float open;
      ${edgeGLSL} void main() {
        open = 1. - smoothstep(.45, .93, normalize(modelMatrix[2].xyz).z);
        q = position * uBox.w + uBox.xyz;
        ${move} gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(q, 1.);
      }
    `
    m.fragmentShader = `
      precision highp float;
      precision highp sampler3D;
      in vec3 q;
      in float open;
      out vec4 c;
      ${edgeGLSL} ${spotGLSL} void main() {
        ${cut} c = vec4(1.);
      }
    `
    return m
  }
  /**
   * Puts stick i where the baked fall has it at `now` seconds. `away` from 0 to 1 then
   * rolls it over the back edge of the table.
   */
  stick(i, now, away) {
    const [cx, cy, cz, start, first, count] = this.meta.sticks[i],
      m = this.put.uPut.value[i],
      k = Math.min(count - 1, Math.max(0, (now - start) * this.meta.fps)),
      a = first + Math.floor(k),
      b = Math.min(a + 1, first + count - 1),
      f = k % 1,
      { at, turn } = this.path
    P.set(
      at[a * 3] + (at[b * 3] - at[a * 3]) * f,
      at[a * 3 + 1] + (at[b * 3 + 1] - at[a * 3 + 1]) * f,
      at[a * 3 + 2] + (at[b * 3 + 2] - at[a * 3 + 2]) * f,
    )
    Q.fromArray(turn, a * 4).slerp(Q2.fromArray(turn, b * 4), f)
    if (away > 0) {
      const z = P.z - away * 1.1,
        over = Math.max(0, -z - Math.sqrt(Math.max(0, 0.84 ** 2 - P.x ** 2)))
      P.z = z
      P.y = Math.max(P.y - over * over * 14, P.y - 0.42)
      Q.premultiply(S.setFromAxisAngle(X, -Math.min(1, over * 3) * Math.PI))
    }
    this.put.uOut.value[i] = soft(0.1, 0.6, now - start)
    if (i === 1) this.put.uLoose.value.y = Math.min(0.004, P.y - 0.008)
    m.compose(P, Q, ONE).multiply(M.makeTranslation(-cx, -cy, -cz))
    return clamp(k / (count - 1))
  }
  /**
   * hollow: 1 shows the open shell in place of the cat. mend: .02 to .42 the sticks fall out, .36 to
   * .84 the stone grows, then the polish runs down. props: 1 leaves the fallen sticks on the table,
   * toward 0 they roll off behind it, at 0 they are gone.
   */
  set({ hollow = 1, mend = 0, finish = 1, props = 1, r }) {
    const m = clamp(mend),
      on = clamp(props),
      key = `${hollow > 0.5}|${m}|${on}`
    this.group.visible = hollow > 0.5
    this.skin.material.uniforms.uFinish.value = clamp(finish) * 3
    if (r !== undefined && this.group.rotation.y !== (r * Math.PI) / 180) {
      this.group.rotation.y = (r * Math.PI) / 180
      this.light.dirty = true
    }
    if (key === this.key) return
    this.key = key
    this.light.dirty = true
    const now = clamp((m - FALL[0]) / (FALL[1] - FALL[0])) * this.meta.end,
      done = this.meta.sticks.map((_, i) => this.stick(i, now, clamp((1 - on) * 1.6 - i * 0.07)))
    this.put.uLoose.value.x = soft(0.45, 0.95, done[1])
    this.put.uFloor.value = on < 1 ? -0.4196 : 0.0004
    this.own.uGap.value = 1 - soft(0.05, 0.5, done[8])
    this.own.uFill.value = clamp((m - GROW[0]) / (GROW[1] - GROW[0]))
    this.own.uNew.value = clamp((m - POLISH[0]) / (POLISH[1] - POLISH[0]))
    this.wall.visible = m < GROW[1]
    this.rods.visible = on > 0
  }
}
