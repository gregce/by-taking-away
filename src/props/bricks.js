// The years of adding: a cat of about 500 clay bricks, laid 1 after the other,
// and 4 small cats from the same bricks.
// Every brick finds its own place in the shader from the numbers in set(), so
// nothing is remembered between 2 pictures.
import * as THREE from 'three'
import { loadPack } from '../engine/assets.js'
import { surface } from '../engine/materials.js'

// the seconds that a brick needs to come down, and to be lifted off again
const DOWN = 0.46,
  UP = 0.26
const PAUSE = 0.62 // `built` at the moment of the 4 ghosts
// `fall` when the last brick has come to rest, and the height of the floor
const REST = 0.75,
  FLOOR = -0.42

const placeGLSL = /* glsl */ `
  uniform highp sampler2D uHome, uShade, uPath, uWhen;
  uniform vec4 uStart, uLaidSmall;
  uniform float uBig, uLaid, uTurn, uGhosts, uPick, uKeys, uFirst;
  uniform vec2 uFall, uHeap;
  uniform vec4 uSpots, uPullAt, uPullTurn;
  uniform vec2 uPull;
  float rnd(float n) {
    return fract(sin(n * 12.9898 + 4.137) * 43758.5453);
  }
  mat3 yaw(float a) {
    float c = cos(a), s = sin(a);
    return mat3(c, 0., -s, 0., 1., 0., s, 0., c);
  }
  mat3 tilt(float a) {
    float c = cos(a), s = sin(a);
    return mat3(1., 0., 0., 0., c, s, 0., -s, c);
  }
  mat3 spin(vec4 q) {
    q = normalize(q);
    vec3 a = q.xyz * 2., x = q.xyz * a, y = q.yzx * a.xyz, w = q.w * a;
    float xy = q.x * a.y, xz = q.x * a.z, yz = q.y * a.z;
    return mat3(1. - x.y - x.z, xy + w.z, xz - w.y, xy - w.z, 1. - x.x - x.z, yz + w.x, xz + w.y, yz - w.x, 1. -
        x.x - x.y);
  }
  vec4 path(int id, float k, int row) {
    return texelFetch(uPath, ivec2(int(clamp(k, 0., uKeys - 1.)) * 2 + row, id), 0);
  }

  // sky: how much light the heap leaves for it, loose: 0 = in the light of the cat, 1 = in the light of the heap,
  // under: no part of it goes below this height
  struct Brick {
    vec3 at, half3;
    mat3 turn;
    float size, open, air, taper, sky, loose, under;
  };

  Brick brick(int id, bool ghost) {
    vec4 home = texelFetch(uHome, ivec2(0, id), 0);
    vec4 cut = texelFetch(uHome, ivec2(1, id), 0);
    Brick b;
    b.half3 = cut.xyz * .5;
    b.taper = cut.w;
    b.sky = 1.;
    b.loose = 0.;
    b.under = -9.;
    float n = float(id), r = rnd(n), r2 = rnd(n + 331.), r3 = rnd(n + 877.), u, later;
    bool small = n >= uBig && !ghost;
    u = texelFetch(uWhen, ivec2(id, 0), 0).x;
    if (!small) later = clamp((uLaid - n - 12.) / 24., 0., 1.);
    else {
      int c = n < uStart.y ? 0 : n < uStart.z ? 1 : n < uStart.w ? 2 : 3;
      later = clamp((uLaidSmall[c] - (n - uStart[c]) - 4.) / 6., 0., 1.);
    }

    // Coming down: a short arc from above and outside, a soft touch, a tiny press into the mortar and back.
    float v = min(u / .78, 1.),
      e = v * v * (3. - 2. * v),
      far = 1. - e,
      wide = 1. - smoothstep(0., .82, v),
      press = smoothstep(.72, .86, u) * (1. - smoothstep(.86, 1., u));
    vec3 out3 = normalize(vec3(home.x * .7 + .25 + (r - .5) * .7, 0., home.z + .3 + (r2 - .5) * .7));
    vec3 lift = vec3(0., (small ? .13 : .19) * far - .0014 * press, 0.) + out3 * (small ? .05 : .085) * wide;
    float skew = (r - .5) * 1.1 * wide, lean = (r2 - .5) * .7 * wide;
    b.size = smoothstep(0., .16, u);
    b.air = 1. - e;

    // The 1 of the 4 ghosts that is taken: it turns solid where it floats and then drops.
    bool mine = n == uSpots.x && uPick > 0.;
    if (ghost || (mine && u < 1.)) {
      float p = n == uSpots.x ? smoothstep(.40, .92, uPick) : 0.;
      p = p * p * (1.6 - .6 * p);
      float wait = .040;
      lift = vec3(0., wait * (1. - p) - .0014 * smoothstep(.90, .95, uPick) * (1. - smoothstep(.95, 1., uPick)),
          0.);
      skew = (r2 - .5) * .22 * (1. - p);
      lean = (r3 - .5) * .10 * (1. - p);
      b.size = ghost ? 1. : step(.34, uPick);
      b.air = 1. - p;
    }
    b.at = home.xyz + lift;
    b.turn = yaw(home.w + skew) * tilt(lean);
    b.open = later;

    // The 1 brick that somebody pulls out. uPull holds its number and how far it is on its way, 0 to 1.
    bool out1 = n == uPull.x && uPull.y > 0. && !ghost;
    if (out1) {
      b.at = uPullAt.xyz;
      b.turn = spin(uPullTurn);
      b.air = smoothstep(.10, .50, uPull.y);
      b.loose = smoothstep(.55, .90, uPull.y);
    }

    // Falling down: the places that tools/bricks.py worked out. When the heap is at rest, it sinks into the table,
    // the thin outer part first.
    // The big heap sinks as 1 thing. In the small heap every brick sinks by its own height, so that high and low
    // bricks are gone together.
    // Every brick keeps its size and is hidden once it is under the surface that it lay on.
    float fall = small ? uFall.y : uFall.x;
    if (fall > 0. && !ghost) {
      float t = min(fall / ${REST}, 1.) * (uKeys - 1.), k = min(floor(t), uKeys - 2.), f = t - k;
      vec3 p0 = path(id, k - 1., 0).xyz, p3 = path(id, k + 2., 0).xyz, end = path(id, uKeys - 1., 0).xyz;
      vec4 p1 = path(id, k, 0), p2 = path(id, k + 1., 0);
      vec3 p = p1.xyz + .5 * f *
          (p2.xyz - p0 + f * (2. * p0 - 5. * p1.xyz + 4. * p2.xyz - p3 + f * (3. * (p1.xyz - p2.xyz) + p3 - p0)));
      p.y = max(p.y, min(p1.y, p2.y));
      if (distance(p1.xyz, p2.xyz) < .0001) p = p1.xyz;
      float on = out1 ? 0. : smoothstep(0., .04, fall),
        wait = .05 * (1. - smoothstep(.2, .8, length(end.xz))),
        go = clamp((fall - ${REST} - wait) / ${(1 - 0.05 - 0.75).toFixed(2)}, 0., 1.);
      mat3 m = spin(mix(path(id, k, 1), path(id, k + 1., 1), f));
      float deep = uHeap.x;
      if (small) {
        mat3 l = spin(path(id, uKeys - 1., 1));
        deep = end.y + dot(abs(vec3(l[0].y, l[1].y, l[2].y)), b.half3) + (end.y > -.06 ? .004 : .004 - (${FLOOR}));
      }
      b.at = mix(b.at, p, on) - vec3(0., go * mix(go, 1., .5) * deep, 0.);
      b.turn = mat3(mix(b.turn[0], m[0], on), mix(b.turn[1], m[1], on), mix(b.turn[2], m[2], on));
      b.sky = mix(p1.w, p2.w, f);
      b.air *= 1. - smoothstep(0., .18, fall);
      b.loose = max(b.loose, smoothstep(.06, .50, fall));
      // so a brick that sinks near the rim does not come out of the side of the table
      if (go > 0. && end.y > -.06) b.under = -.0015;
      float top = b.at.y + dot(abs(vec3(m[0].y, m[1].y, m[2].y)), b.half3);
      if (go > 0. && top < (end.y > -.06 ? 0. : ${FLOOR}) - .001) b.size = 0.;
    }
    if (small) {
      mat3 m = yaw(uTurn);
      b.at = m * b.at;
      b.turn = m * b.turn;
    }
    return b;
  }
`

const clayVertex = (ghost) => /* glsl */ `
  in float side;
  out vec3 vPos;
  out vec3 vNormal2;
  out vec3 vLocal;
  out vec3 vHalf;
  out vec4 vClay;
  out float vOpen;
  out vec3 vAcross;
  out vec3 vUp;
  out vec3 vStage;
  ${placeGLSL} void main() {
    int id = ${ghost ? 'int(uSpots[gl_InstanceID])' : 'gl_InstanceID + int(uFirst)'};
    Brick b = brick(id, ${ghost});
    float n = float(id);
    vec3 h = b.half3;
    float R = .0052 + .0016 * rnd(n + 55.);
    // each corner a little out of place
    vec3 c = vec3(rnd(n + dot(position, vec3(1.3, 2.7, 5.1))), rnd(n + 9. + dot(position, vec3(3.3, 1.9, 4.1))),
        rnd(n + 21. + dot(position, vec3(2.3, 5.7, 1.1)))) - .5;
    vec3 p = position * (h - R) + normal * R + c * vec3(.0022, .0012, .0022);
    int s = int(side + .5), ax = s / 2;
    vec2 w = clamp(vec2(p[(ax + 1) % 3] / h[(ax + 1) % 3], p[(ax + 2) % 3] / h[(ax + 2) % 3]) * .5 + .5, 0., 1.);
    vec4 o = mix(texelFetch(uShade, ivec2(s, id), 0), texelFetch(uShade, ivec2(s + 6, id), 0), b.open);
    vOpen = mix(mix(mix(o.x, o.y, w.x), mix(o.z, o.w, w.x), w.y), 1., b.air);
    vOpen = mix(vOpen, (.12 + .88 * b.sky) * (.68 + .32 * (b.turn * normal).y), b.loose);
    float slim = 1. - b.taper * (p.y / h.y * .5 + .5);
    vec3 cut = vec3(p.x * slim, p.y, p.z * mix(1., slim, .5)),
      n3 = normalize(vec3(normal.x, normal.y + abs(normal.x) * b.taper * h.x / h.y * .5, normal.z));
    vStage = b.at + b.turn * cut * b.size;
    vStage.y = max(vStage.y, b.under);
    vec4 at = modelMatrix * vec4(vStage, 1.);
    vPos = at.xyz;
    mat3 m = mat3(modelMatrix) * b.turn;
    vNormal2 = m * n3;
    vAcross = m[0];
    vUp = m[1];
    vLocal = p;
    vHalf = h;
    vClay = vec4(rnd(n + 3.), rnd(n + 71.), rnd(n + 113.), n);
    gl_Position = projectionMatrix * viewMatrix * at;
  }
`

const clayPars = `
    in vec3 vPos;
    in vec3 vNormal2;
    in vec3 vLocal;
    in vec3 vHalf;
    in vec4 vClay;
    in float vOpen;
    in vec3 vAcross;
    in vec3 vUp;
    in vec3 vStage;
    uniform float uGhosts, uPick;
    uniform vec2 uPull;
    uniform vec4 uSpots, uGhostAt[4];
  `

// A ghost darkens the bricks that it lies on.
const underGhosts = /* glsl */ `
  if (uGhosts > 0. && N.y > .3) for (int i = 0; i < 4; i++) {
    vec3 d = vStage - uGhostAt[i].xyz;
    if (abs(d.y + .0215) > .012) continue;
    float c = cos(uGhostAt[i].w), z = sin(uGhostAt[i].w);
    vec2 o = abs(vec2(c * d.x - z * d.z, z * d.x + c * d.z)) - vec2(.045, .0272);
    float off = length(max(o, 0.)) + min(max(o.x, o.y), 0.);
    land = max(land, (1. - smoothstep(-.016, .016, off)) * uGhosts *
        (i == 0 ? 1. : 1. - smoothstep(.10, .55, uPick)));
  }
`
const clayEnd = /* glsl */ `
  vec3 col = lit(s) * mix(.55, 1., smoothstep(.05, .62, vOpen)) * (1. - .62 * land) *
      (1. - .34 * uGhosts * (1. - smoothstep(.15, .95, uPick)));
  outColor = vec4(finish(col, gl_FragCoord.xy), 1.);
`

const clayFragment = (ghost) => /* glsl */ `
  vec3 q = vLocal + vClay.xyz * 7.3,
    N = normalize(vNormal2),
    X = normalize(vAcross),
    Y = normalize(vUp),
    Z = cross(X, Y);
  vec4 a = texture(uNoise, q * 5.) - .5,
    b = texture(uNoise, q.yzx * 13.7 + .3) - .5,
    c = texture(uNoise, mat3(.36, .48, -.80, -.80, .60, 0., .48, .64, .60) * q * 41. + b.xyz * .10) - .5;
  vec3 e = (vHalf - abs(vLocal)) / .010;
  float m1 = min(e.x, min(e.y, e.z)),
    edge = 1. - smoothstep(0., 1., (max(min(e.x, e.y), min(max(e.x, e.y), e.z)) + b.w * .8));
  vec3 bump = a.xyz * .20 + b.xyz * .30 + c.xyz * .26 + b.zxy * edge * .5;
  vec3 n = normalize(N + (X * bump.x + Y * bump.y + Z * bump.z) * .8);
  // Warm buff to pale terracotta. The kiln makes every brick a little different, and 1 side of it.
  float kind = vClay.x;
  vec3 clay = mix(vec3(.63, .465, .345), vec3(.59, .355, .250), smoothstep(.25, .95, kind));
  clay = mix(clay, vec3(.68, .565, .435), smoothstep(.72, .95, vClay.y));
  clay = mix(clay, vec3(.47, .315, .225), smoothstep(.84, 1., vClay.z) * .6);
  // the 1 brick that is pulled out later is redder, so the eye can follow it
  if (vClay.w == uPull.x) clay = vec3(.475, .165, .105);
  clay *= .90 + .20 * fract(vClay.y * 7.);
  clay *= 1. + a.x * .34 + b.y * .16 + c.w * .24;
  clay = mix(clay, vec3(.74, .68, .60), smoothstep(.06, .34, a.z + b.x * .5) * .34 + edge * .16);
  float pit = smoothstep(-.22, -.40, c.x + b.w * .3), speck = smoothstep(.27, .42, c.w + a.y * .3);
  clay *= 1. - pit * .26;
  clay = mix(clay, vec3(.38, .26, .19), speck * .30);
  float land = 0.;
  ${ghost ? '' : underGhosts}
  Surface s;
  s.p = vPos;
  s.n = n;
  s.v = normalize(cameraPosition - vPos);
  s.base = clay;
  s.rough = .86;
  s.shine = .22;
  s.open = vOpen * (1. - .25 * pit);
  s.thin = 9.;
  s.wrap = .30;
  ${ghost ? '' : clayEnd}
`

// A ghost: cool milk with a bright line of 2 pixels along every edge, from near and from far.
const ghostEnd = /* glsl */ `
  bool mine = vClay.w == uSpots.x;
  float solid = mine ? smoothstep(.02, .32, uPick) : 0.;
  vec3 g = vHalf - abs(vLocal);
  float way = max(min(g.x, g.y), min(max(g.x, g.y), g.z)),
    px = max(length(vec2(dFdx(way), dFdy(way))), 1e-5),
    line = 1. - smoothstep(1.9, 3., way / max(px, .0008));
  vec3 milk = vec3(.80, .90, 1.) * (dot(uSun + uSky, vec3(.33)) * .40 + .10) * (.70 + .30 * N.y + .16 * N.x),
    edge3 = vec3(.96, .99, 1.) * 2.6;
  float see = mix(.72, 1., line) * uGhosts * (mine ? 1. : 1. - smoothstep(.10, .55, uPick));
  if (mine && uPick >= .34) discard;
  outColor = vec4(mix(finish(mix(milk, edge3, line), gl_FragCoord.xy), finish(lit(s), gl_FragCoord.xy), solid),
      mix(see, 1., solid * step(.001, uGhosts)));
`

/**
 * A brick with round edges. `position` holds the signs of the corner, `normal` the way out
 * from it, so a cut brick keeps the same edges.
 */
function brickShape(round) {
  const g = new THREE.InstancedBufferGeometry(),
    P = [],
    N = [],
    S = [],
    I = [],
    steps = round
      ? [
          [-1, 1],
          [-1, 0.414],
          [-1, 0],
          [1, 0],
          [1, 0.414],
          [1, 1],
        ]
      : [
          [-1, 0],
          [1, 0],
        ],
    n = steps.length
  for (let f = 0; f < 6; f++) {
    const ax = f >> 1,
      sg = (f & 1) * 2 - 1,
      u = (ax + 1) % 3,
      v = (ax + 2) % 3,
      at = P.length / 3
    for (const [sv, ov] of steps)
      for (const [su, ou] of steps) {
        const p = [0, 0, 0],
          d = [0, 0, 0]
        p[ax] = sg
        p[u] = su
        p[v] = sv
        d[ax] = sg
        d[u] = su * ou
        d[v] = sv * ov
        const l = Math.hypot(...d)
        P.push(...p)
        N.push(d[0] / l, d[1] / l, d[2] / l)
        S.push(f)
      }
    for (let j = 0; j < n - 1; j++)
      for (let i = 0; i < n - 1; i++) {
        const a = at + j * n + i,
          b = a + 1,
          c = a + n,
          d = c + 1
        I.push(...(sg > 0 ? [a, b, d, a, d, c] : [a, d, b, a, c, d]))
      }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3))
  g.setAttribute('side', new THREE.Float32BufferAttribute(S, 1))
  g.setIndex(I)
  return g
}

function table(data, width, height, type = THREE.FloatType) {
  const t = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, type)
  t.minFilter = t.magFilter = THREE.NearestFilter
  t.needsUpdate = true
  return t
}

export default class Bricks {
  static async make({ light }) {
    return new Bricks(light, await loadPack('bricks'))
  }

  constructor(light, pack) {
    const { counts, keys, range, pick, heap, angles, pulled, pull } = pack.meta,
      { home, size, shade } = pack.meshes.bricks.attributes,
      { at, turn } = pack.meshes.paths.attributes,
      n = home.count
    const homes = new Float32Array(n * 8),
      paths = new Float32Array(n * keys * 8)
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 4; k++) {
        const r = k < 3 ? range : 4
        homes[i * 8 + k] = (home.array[i * 4 + k] / 65535) * 2 * r - r
        homes[i * 8 + 4 + k] = size.array[i * 4 + k] / 60000
      }
    for (let i = 0; i < at.count; i++)
      for (let k = 0; k < 4; k++) {
        paths[i * 8 + k] = k < 3 ? ((at.array[i * 4 + k] + 0.5) / 2048) * range - range : at.array[i * 4 + 3] / 7
        paths[i * 8 + 4 + k] = turn.array[i * 4 + k] / 127 - 1
      }
    const spots = [pick, n - 3, n - 2, n - 1],
      start = [0, 1, 2, 3].map((c) => counts.slice(0, c + 1).reduce((a, b) => a + b))
    this.total = n - 4
    this.big = counts[0]
    this.light = light
    this.last = {}
    this.angles = angles
    this.pulled = pulled
    this.way = pull
    const u = (this.uniforms = {
      uHome: { value: table(homes, 2, n) },
      uShade: { value: table(shade.array, 12, n, THREE.UnsignedByteType) },
      uPath: { value: table(paths, keys * 2, n) },
      uKeys: { value: keys },
      uBig: { value: counts[0] },
      uStart: { value: new THREE.Vector4(...start) },
      uSpots: { value: new THREE.Vector4(...spots) },
      uFirst: { value: 0 },
      uLaid: { value: 0 },
      uLaidSmall: { value: new THREE.Vector4() },
      uWhen: { value: null },
      uTurn: { value: 0 },
      uFall: { value: new THREE.Vector2() },
      uHeap: { value: new THREE.Vector2(...heap) },
      uGhostAt: { value: spots.map((i) => new THREE.Vector4(...homes.subarray(i * 8, i * 8 + 4))) },
      uGhosts: { value: 0 },
      uPick: { value: 0 },
      uPull: { value: new THREE.Vector2(pulled, 0) },
      uPullAt: { value: new THREE.Vector4() },
      uPullTurn: { value: new THREE.Vector4(0, 0, 0, 1) },
    })
    this.when = new Float32Array(n)
    this.laid = [0, 0, 0, 0, 0]
    const w = (u.uWhen.value = new THREE.DataTexture(this.when, n, 1, THREE.RedFormat, THREE.FloatType))
    w.minFilter = w.magFilter = THREE.NearestFilter
    w.needsUpdate = true
    this.first = [0, ...start]
    this.counts = counts
    const shape = brickShape(true),
      plain = brickShape(false),
      ghost = brickShape(true)
    ghost.instanceCount = 4
    this.group = new THREE.Group()
    this.mesh = new THREE.Mesh(
      shape,
      surface(light, {
        name: 'clay',
        uniforms: u,
        vertex: clayVertex(false),
        pars: clayPars,
        fragment: clayFragment(false),
      }),
    )
    this.ghosts = new THREE.Mesh(
      ghost,
      surface(light, {
        name: 'ghost brick',
        uniforms: u,
        vertex: clayVertex(true),
        pars: clayPars,
        fragment: clayFragment(true) + ghostEnd,
        transparent: true,
        depthWrite: false,
      }),
    )
    this.ghosts.renderOrder = 5
    this.group.add(this.mesh, this.ghosts)

    // The shadows come from plain boxes, which are 25 times lighter. The box is not
    // in the scene, it only follows the mesh.
    this.caster = new THREE.Mesh(plain, null)
    this.caster.parent = this.mesh
    this.caster.matrixWorld = this.mesh.matrixWorld
    this.caster.userData.depth = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide,
      uniforms: u,
      vertexShader: `
        ${placeGLSL} void main() {
          Brick b = brick(gl_InstanceID + int(uFirst), false);
          vec3 p = b.at + b.turn * (position * (b.half3 - .0006) *
              vec3(1. - b.taper * (position.y * .5 + .5), 1., 1. - b.taper * (position.y * .25 + .25))) * b.size;
          p.y = max(p.y, b.under);
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.);
        }
      `,
      fragmentShader: 'precision highp float; out vec4 c; void main() { c = vec4(1.); }',
    })
    for (const o of [this.mesh, this.ghosts, this.caster]) o.frustumCulled = false
    light.add(this.caster)
    this.set({})
  }

  /**
   * The scroll says how many bricks there should be, and every brick takes its own time to come down. So
   * the reader never stops with bricks in the air. Returns true while a brick still moves. `landed`
   * counts the bricks that touched down in this step.
   */
  lay(built, small, dt, calm) {
    const { when, laid, first, counts } = this
    let moving = false,
      end = 0
    this.landed = 0
    for (let c = 0; c < 5; c++) {
      const n = counts[c],
        goal = Math.round(n * Math.min(1, Math.max(0, c ? small - c + 1 : built))),
        way = goal - laid[c],
        from = first[c]
      if (way)
        laid[c] =
          calm || !dt
            ? goal
            : Math.abs(way) < 0.5
              ? goal
              : laid[c] + Math.sign(way) * Math.min(Math.abs(way), Math.max(c ? 34 : 52, Math.abs(way) * 2.6) * dt)
      for (let i = 0; i < n; i++) {
        const k = from + i,
          on = i < laid[c] ? 1 : 0,
          was = when[k]
        if (was !== on) {
          when[k] = calm || !dt ? on : on ? Math.min(1, was + dt / DOWN) : Math.max(0, was - dt / UP)
          if (was < 0.76 && when[k] >= 0.76) this.landed++
          this.uniforms.uWhen.value.needsUpdate = true
          moving = true
        }
        if (when[k] > 0) end = k + 1
      }
      if (laid[c] !== goal) moving = true
    }
    this.uniforms.uLaid.value = laid[0]
    this.uniforms.uLaidSmall.value.set(laid[1], laid[2], laid[3], laid[4])
    this.bigEnd = 0
    for (let i = counts[0] - 1; i >= 0; i--)
      if (when[i] > 0) {
        this.bigEnd = i + 1
        break
      }
    this.end = end
    return moving
  }

  /** For the sound: at which `fall` each brick of the big cat, or of the small ones, first touches down. */
  downs(big) {
    return ((this.down ??= {})[big] ??= (() => {
      const { data, width } = this.uniforms.uPath.value.image,
        keys = width / 2,
        from = big ? 0 : this.big,
        to = big ? this.big : this.total,
        list = []
      for (let i = from; i < to; i++)
        for (let k = 1, fast = 0; k < keys; k++) {
          const v = data[(i * width + k * 2) * 4 + 1] - data[(i * width + k * 2 - 2) * 4 + 1]
          if (fast < -0.02 && v > fast * 0.35) {
            list.push((REST * (k - 0.5 + (i % 7) / 7)) / (keys - 1))
            break
          }
          fast = Math.min(fast, v)
        }
      return list
    })())
  }

  /** Puts the 1 brick where it is when `pull` of its way is done. */
  pullTo(pull) {
    const w = this.way,
      t = Math.min(1, Math.max(0, pull)) * (w.length - 1),
      k = Math.min(w.length - 2, Math.floor(t)),
      v = w[k].map((a, i) => a + (w[k + 1][i] - a) * (t - k)),
      u = this.uniforms
    u.uPull.value.y = pull
    u.uPullAt.value.set(v[0], v[1], v[2], 0)
    u.uPullTurn.value.set(v[3], v[4], v[5], v[6])
  }

  /**
   * `smallAt` turns the row of small cats around the middle of the table, in degrees. `fall` takes the big cat if it
   * is there, and else the small ones, so small cats can stand where the big one fell. `pull` takes 1 brick out of the
   * 3rd small cat and lays it on the table. A fall of the small cats without it pulls that brick in its first moments.
   * Without `dt` every brick is where it belongs at once.
   */
  set({ built = 0, small = 0, smallAt = 0, ghosts = 0, ghostPick = 0, fall = 0, pull = 0, dt = 0, calm = false }) {
    const moving = this.lay(built, small, dt, calm),
      big = this.bigEnd > 0,
      now = {
        uTurn: (smallAt * Math.PI) / 180,
        uGhosts: ghosts,
        uPick: built < PAUSE - 0.005 ? 0 : ghostPick,
      },
      u = this.uniforms
    let moved = moving || this.moving || this.fell !== fall || this.wasBig !== big,
      gone = big ? pull : Math.max(pull, Math.min(1, fall / 0.1))
    if (this.gone !== gone) {
      this.gone = gone
      this.pullTo(gone)
      moved = true
    }
    for (const k in now)
      if (this.last[k] !== now[k]) {
        this.last[k] = u[k].value = now[k]
        moved = true
      }
    this.moving = moving
    if (!moved && this.wasEnd === this.end) return moving
    this.fell = fall
    this.wasBig = big
    this.wasEnd = this.end
    u.uFall.value.set(big ? fall : 0, big ? 0 : fall)
    const laid = big && fall < 1 ? this.bigEnd : 0,
      picked = ghostPick > 0 && fall < 1 ? u.uSpots.value.x + 1 : 0
    const start = laid || picked ? 0 : this.big,
      end = this.end > this.big && (big || fall < 1) ? this.end : Math.max(laid, picked)
    u.uFirst.value = start
    this.mesh.geometry.instanceCount = this.caster.geometry.instanceCount = Math.max(0, end - start)
    this.mesh.visible = end > start
    this.ghosts.visible = ghosts > 0 && fall <= 0
    this.light.dirty = true
    return moving
  }
}
