// The raw stone: the pieces that the block is cut into. 1 mesh, 1 draw. Each piece
// has its own place in a small texture.
import * as THREE from 'three'
import { surface } from './materials.js'
import { unpackGLSL } from './light.js'

const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1)
blank.needsUpdate = true
const placeGLSL = /* glsl */ `
  in float piece;
  uniform highp sampler2D uPlace;
  uniform vec4 uBox;
  uniform float uTable, uLaid;
  vec3 rest;
  mat3 turn;
  vec3 place(vec3 q) {
    int i = int(piece + .5);
    ivec2 a = ivec2(0, i);
    vec4 x = texelFetch(uPlace, a, 0),
      y = texelFetch(uPlace, a + ivec2(1, 0), 0),
      z = texelFetch(uPlace, a + ivec2(2, 0), 0);
    turn = mat3(x.xyz, y.xyz, z.xyz);
    rest = q * uBox.w + uBox.xyz;
    vec3 p = turn * rest + vec3(x.w, y.w, z.w);
    float ride = texelFetch(uPlace, a + ivec2(3, 0), 0).x * uTable, c = cos(ride), s = sin(ride);
    mat3 r = mat3(c, 0., -s, 0., 1., 0., s, 0., c);
    turn = r * turn;
    return r * p;
  }
`

export function rawStone(light, box, place, uniforms = {}) {
  return surface(light, {
    name: 'raw stone',
    side: THREE.FrontSide,
    uniforms: {
      uBox: { value: new THREE.Vector4(...box) },
      uPlace: { value: place },
      uTable: { value: 0 },
      uLaid: { value: box[0] < -0.5 ? 1 : 0 },
      uTitle: { value: blank },
      uTitleBox: { value: new THREE.Vector4(0, 0.74, 0.36, 0.45) },
      uTitleOn: { value: 0 },
      ...uniforms,
    },
    vertex: /* glsl */ `
      in float side;
      out vec3 vRest;
      out vec3 vPos;
      out vec3 vNormal2;
      out vec3 vRestNormal;
      out float vSide;
      ${unpackGLSL} ${placeGLSL} void main() {
        vec3 p = place(position);
        vec3 n = unpackNormal(normal.xy);
        vRest = uLaid > .5 ? vec3(.39 - rest.y, rest.x + .65, rest.z) : rest;
        vRestNormal = uLaid > .5 ? vec3(-n.y, n.x, n.z) : n;
        vec4 w = modelMatrix * vec4(p, 1.);
        vPos = w.xyz;
        vNormal2 = mat3(modelMatrix) * (turn * n);
        vSide = side;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    pars: `
      in vec3 vRest;
      in vec3 vPos;
      in vec3 vNormal2;
      in vec3 vRestNormal;
      in float vSide;
      uniform float uTitleOn;
      uniform vec4 uTitleBox;
      uniform sampler2D uTitle;
      float cutAt(vec2 u) {
        vec2 t = textureLod(uTitle, u, 1.1).rg;
        return t.r * smoothstep(t.g, t.g + .10, uTitleOn * 1.12);
      }
    `,
    fragment: /* glsl */ `
      float vein;
      vec3 q = vRest,
        base = marble(q, vein),
        N = normalize(vNormal2),
        R = normalize(vRestNormal),
        slope = vec3(0.),
        x,
        at;
      float px = stonePixel(q),
        skin = smoothstep(.3, .7, vSide),
        fresh = 1. - skin,
        hollow = 0.,
        letter = 0.,
        shade = 0.,
        crisp = max(.0010, px * 1.3);
      // a turned grid, so that the noise never repeats along a side of the block
      const mat3 T = mat3(.79, .53, -.31, -.47, .85, .25, .39, -.05, .92);
      vec4 big = stoneSlope(q, 1.9, vec4(.6, .4, 0., 0.)),
        mid = stoneSlope(T * q, 5.3, vec4(0., .5, .5, 0.)),
        grain = stoneSlope(q, 37., vec4(0., 0., 0., 1.));
      float see = stoneSeen(.0028, px);
      mid.xyz = mid.xyz * T;
      slope += grain.xyz * mix(.0007, .0003, skin) * see;
      if (fresh > .001) {
        // A fresh break is made of flat planes in 3 sizes, each with its own tone. Some faces also carry the long
        // strokes of the point.
        vec4 c0 = stonePatch(q + 5., .21, at);
        vec3 r = stoneHash(c0.xyz + 5.), along, side;
        float way = stoneWay(R, r, along, side),
          worked = way * step(.58, r.y) * smoothstep(0., .016, c0.w) * stoneSeen(.030, px);
        vec4 cut = worked > .001 ? pointMarks(q, at, along, side, r.z * 97., .018, .11) : vec4(0.);
        vec4 c1 = stonePatch(q, .085, x), c2 = stonePatch(q + 7., .045, x), c3 = stonePatch(q + 3., .024, x);
        vec3 h1 = stoneHash(c1.xyz), h2 = stoneHash(c2.xyz + 4.), h3 = stoneHash(c3.xyz + 9.);
        float calm = 1. - worked * .7;
        vec3 b = (h1 - .5) * .65 * smoothstep(0., crisp, c1.w) + (h2 - .5) * .52 * smoothstep(0., crisp, c2.w) *
            calm + (h3 - .5) * .40 * smoothstep(0., crisp, c3.w) * stoneSeen(.024, px) * calm + big.xyz * .012 +
            mid.xyz * .009 * stoneSeen(.02, px);
        slope += fresh * (b + cut.xyz * .24 * worked);
        hollow = fresh * clamp(-cut.w * worked * .3 + (.5 - mid.w) * .3, 0., 1.);
        vec3 sugar = mix(base, vec3(.875, .87, .855), .60) *
            (1. + (h1.y - .5) * .08 + (h2.x - .5) * .05 + (h3.z - .5) * .04);
        sugar = mix(sugar, sugar * vec3(.91, .925, .95), smoothstep(.62, .80, h1.z));
        base = mix(base, sugar, fresh);
      }
      if (skin > .001) {
        // The old skin of the block: a slow, pitted, weathered face, and only here and there the lines of the saw.
        vec4 area = stonePatch(q, .50, at), pit = stoneSlope(T * q, 9., vec4(.2, 0., 0., .8));
        pit.xyz = pit.xyz * T;
        vec3 r = stoneHash(area.xyz + 9.);
        float sawn = step(r.x, .45) * smoothstep(.0, .10, area.w);
        vec3 up = normalize(vec3((r.y - .5) * .5, 1., (r.z - .5) * .5));
        float sweep = dot(q, up) + .012 * (texture(uNoise, q * .6).y - .5),
          saw = texture(uNoise, sweep * vec3(1.31, 4.7, 2.23) + .31).w - .5,
          saw2 = texture(uNoise, (sweep + .0011) * vec3(1.31, 4.7, 2.23) + .31).w - .5;
        // Knocks go in, have a broken outline and a fresh floor, and most of them sit near the edges of the block.
        vec3 half_ = vec3(.39, 1.3, .39), e = vec3(half_.x - abs(q.x), min(q.y, half_.y - q.y), half_.z - abs(q.z));
        float rim = min(max(e.x, e.y), min(max(e.y, e.z), max(e.x, e.z)));
        vec4 c = stonePatch(q + 9., .055, x);
        vec3 hit = stoneHash(c.xyz + 21.);
        float knock = step(hit.x, mix(.26, .012, smoothstep(.0, .07, rim))),
          floor_ = knock * smoothstep(.001, .008, c.w),
          wall = knock * smoothstep(.0, .003, c.w) * smoothstep(.011, .005, c.w);
        float hole = smoothstep(.70, .82, pit.w) * stoneSeen(.010, px),
          tone = texture(uNoise, q * .9 + .33).y - .5,
          wash = texture(uNoise, q * vec3(2.2, .5, 2.2) + .13).z - .5;
        slope += skin * (up * (saw2 - saw) * 1.9 * sawn * stoneSeen(.012, px) + (big.xyz * .022 + mid.xyz * .009) *
            (1. - .6 * sawn) - pit.xyz * (.010 * hole - .0016) * stoneSeen(.010, px) + normalize(x + 1e-5) * wall *
            .5 + (hit.yzx - .5) * .55 * floor_);
        vec3 crust = mix(vec3(.60, .605, .60), vec3(.725, .688, .630), smoothstep(-.14, .16, tone + wash * .5));
        crust = mix(crust, vec3(.76, .75, .73), smoothstep(-.05, .22, mid.w - .5 + big.w - .5)) *
            (1. + saw * .08 * sawn + wash * .16);
        crust *= 1. - .16 * hole;
        base = mix(base, mix(mix(crust, base, .22), vec3(.86, .855, .84), floor_ * .16), skin);
        hollow += skin * (hole * .25 + wall * .3);
        // Letters cut into the front. Their floor is fresh white stone, their left walls lie in shade and their
        // right walls catch the window.
        vec2 yq = (q.xy - uTitleBox.xy) / uTitleBox.zw;
        if (uTitleOn > 0. && R.z > .5 && max(abs(yq.x), abs(yq.y)) < 1.) {
          vec2 u = yq * .5 + .5, e = vec2(.0030, .0024);
          letter = cutAt(u) * skin;
          vec2 g = vec2(cutAt(u + vec2(e.x, 0.)) - cutAt(u - vec2(e.x, 0.)), cutAt(u + vec2(0., e.y)) -
              cutAt(u - vec2(0., e.y)));
          slope *= 1. - .75 * letter;
          slope += vec3(g, 0.) * 1.9;
          // k is a whole number. With a decimal one the same loop makes every
          // picture of the stone 2 to 5 times slower
          for (int k = 1; k < 6; k++) shade += max(0., letter - cutAt(u + vec2(-.0042, .0030) * float(k))) * .2;
          // old letters in stone were filled with dark paint
          base = mix(base, vec3(.27, .235, .20) * (.86 + .28 * grain.w), letter * .80);
          hollow = mix(hollow, 0., letter);
        }
      }
      // Turn the slope from the block's space to the room with the 2 sides of this pixel, because every piece lies
      // in its own way.
      slope = stoneFlat(slope, R, .62);
      vec3 ax = dFdx(q), ay = dFdy(q);
      float xx = dot(ax, ax),
        xy = dot(ax, ay),
        yy = dot(ay, ay),
        dx = dot(slope, ax),
        dy = dot(slope, ay),
        det = max(xx * yy - xy * xy, 1e-20);
      // light that only grazes a side would tear it into spots
      vec3 turned = (dFdx(vPos) * (dx * yy - dy * xy) + dFdy(vPos) * (dy * xx - dx * xy)) / det;
      turned *= min(1., .62 / (length(turned) + 1e-5));
      turned *= mix(.22, 1., smoothstep(.08, .80, abs(dot(N, normalize(uWindow - vPos)))));
      vec3 n = stoneShade(normalize(N - turned), N, vPos);
      base *= 1. + (grain.w - .5) * .16 * see;
      base *= (1. - .16 * hollow) * (1. - .72 * shade);
      // A few crystals catch the window.
      vec3 cell = floor(q * 460.), h = stoneHash(cell);
      vec3 v = normalize(cameraPosition - vPos);
      float spark = step(.965, h.x) *
          pow(max(dot(normalize(n + (h.yzx - .5) * 1.3), normalize(v + normalize(uWindow - vPos))), 0.), 40.) *
          stoneSeen(.006, px) * fresh;
      Surface s;
      s.p = vPos;
      s.n = n;
      s.v = v;
      s.base = base * (1. + spark * .9);
      s.rough = .8;
      s.shine = .25;
      s.open = (1. - .35 * hollow) * (1. - .55 * shade) * (1. - .18 * letter);
      s.thin = 1.4;
      s.wrap = .3;
      outColor = vec4(finish(lit(s), gl_FragCoord.xy), 1.);
    `,
  })
}

const m4 = new THREE.Matrix4(),
  v3 = new THREE.Vector3(),
  one = new THREE.Vector3(1, 1, 1),
  sc = new THREE.Vector3()

export class Stone extends THREE.Mesh {
  constructor(light, pack, geometry) {
    const n = pack.meta.pieces.length,
      data = new Float32Array(n * 4 * 4),
      place = new THREE.DataTexture(data, 4, n, THREE.RGBAFormat, THREE.FloatType)
    place.needsUpdate = true
    super(geometry, rawStone(light, geometry.userData.box, place))
    this.count = n
    this.data = data
    this.placeTexture = place
    this.info = pack.meta.pieces
    this.frustumCulled = false
    this.light = light
    this.userData.depth = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide,
      uniforms: {
        uBox: this.material.uniforms.uBox,
        uPlace: { value: place },
        uTable: this.material.uniforms.uTable,
        uLaid: this.material.uniforms.uLaid,
      },
      vertexShader: `${placeGLSL} void main() { gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(place(position), 1.); }`,
      fragmentShader: 'precision highp float; out vec4 c; void main() { c = vec4(1.); }',
    })
    for (let i = 0; i < n; i++) this.put(i)
  }
  center(i, out = v3) {
    const p = this.info[i]
    return out.set(p[1], p[2], p[3])
  }
  /**
   * Puts piece i at a place (of its own center) with a turn and a size. With no
   * place it goes home, and size 0 hides it.
   */
  put(i, at = null, turn = null, size = 1) {
    const c = this.center(i),
      d = this.data,
      o = i * 16
    if (turn) m4.compose(at ?? c, turn, sc.copy(one).multiplyScalar(size))
    else m4.makeScale(size, size, size).setPosition(at ?? c)
    const e = m4.elements
    // it turns with the table while it stands or lies on it
    d[o + 12] = !at || (Math.hypot(at.x, at.z) < 0.84 && at.y > -0.05) ? 1 : 0
    for (let k = 0; k < 3; k++) {
      const j = o + k * 4
      d[j] = e[k * 4]
      d[j + 1] = e[k * 4 + 1]
      d[j + 2] = e[k * 4 + 2]
      d[j + 3] = e[12 + k] - (e[k] * c.x + e[4 + k] * c.y + e[8 + k] * c.z)
    }
    this.changed = true
  }
  /** Cuts words into the front of the block. `on` from 0 to 1 cuts them letter by letter. */
  letters(picture, on) {
    const u = this.material.uniforms
    if (picture) {
      u.uTitle.value = picture.texture
      u.uTitleBox.value.set(...picture.box)
    }
    u.uTitleOn.value = picture ? on : 0
  }
  set table(degrees) {
    const v = (degrees * Math.PI) / 180,
      u = this.material.uniforms.uTable
    if (u.value !== v) {
      u.value = v
      this.light.dirty = true
    }
  }
  update() {
    if (this.changed) {
      this.placeTexture.needsUpdate = true
      this.light.dirty = true
      this.changed = false
    }
  }
}

/**
 * A picture of words for Stone.letters: red says where the chisel goes in, green says when. `box` is the
 * middle and the half size on the front of the block.
 */
export function lettering(lines, { y, wide, gap = 0.86 }) {
  const W = 1024,
    c = document.createElement('canvas'),
    g = c.getContext('2d'),
    set = (px) => {
      g.font = `600 ${px}px 'Eczar Variable', Georgia, serif`
      g.textAlign = 'left'
      g.textBaseline = 'alphabetic'
    }
  set(200)
  const widest = Math.max(...lines.map((l) => g.measureText(l).width)),
    px = Math.floor((200 * (W - 60)) / widest),
    step = px * gap,
    H = Math.ceil((lines.length * step + px * 0.42) / 64) * 64
  c.width = W
  c.height = H
  g.fillStyle = '#000'
  g.fillRect(0, 0, W, H)
  // Green says when a letter is cut, 1 after the other. The time lies on the shape of the letter itself and a
  // little around it, so a letter is always cut as a whole, also where a g or a y hangs below its line.
  set(px)
  const all = lines.join('').length,
    letters = lines.flatMap((l, i) =>
      [...l].map((ch, k) => [
        ch,
        30 + g.measureText(l.slice(0, k + 1)).width - g.measureText(ch).width,
        px * 0.8 + i * step,
      ]),
    )
  g.lineJoin = 'round'
  for (const around of [28, 16, 7, 0])
    letters.forEach(([ch, x, y], n) => {
      g.strokeStyle = g.fillStyle = `rgb(0 ${Math.round((n / all) * 235)} 0)`
      g.lineWidth = around
      if (around) g.strokeText(ch, x, y)
      g.fillText(ch, x, y)
    })
  g.globalCompositeOperation = 'lighter'
  g.fillStyle = '#f00'
  lines.forEach((l, i) => g.fillText(l, 30, px * 0.8 + i * step))
  const texture = new THREE.CanvasTexture(c)
  texture.colorSpace = THREE.NoColorSpace
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.anisotropy = 4
  return { texture, box: [0, y, wide, (wide * H) / W] }
}
