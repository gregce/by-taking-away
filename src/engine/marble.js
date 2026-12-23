// The marble: its veins, and the marks that the tools leave on it.
import * as THREE from 'three'
import { unpackGLSL } from './light.js'
import { surface } from './materials.js'

/**
 * Marble in GLSL, shared by the finished cat and the raw pieces. `q` is the point's place in the uncut block, so a vein
 * goes through the stone and a chip carries its piece away. `R` is always the normal in the block's own space.
 */
export const marbleGLSL = /* glsl */ `
  uniform highp sampler3D uNoise;
  // 1 sheet of dark mineral in the stone. d = way to the sheet, w = half its width. A
  // soft shade leans on 1 side of a thin line.
  vec2 veinSheet(float d, float w) {
    float a = abs(d);
    return vec2(1. - smoothstep(0., w, a), exp(-a / (.020 + w * (d > 0. ? 7. : 2.))));
  }
  vec3 marble(vec3 q, out float vein) {
    vec3 w = texture(uNoise, q * .37 + .11).xyz - .5,
      w2 = texture(uNoise, q * 1.15 + w * .3).xyz - .5,
      w3 = texture(uNoise, q * 3.7 + .6).xyz - .5,
      w4 = texture(uNoise, q * 11. + .2).xyz - .5;
    vec3 p = q + w * .34 + w2 * .13 + w3 * .024 + w4 * .009;
    vec4 g = texture(uNoise, q * .83 + .89), h = texture(uNoise, q * 2.3 + .52);
    // The sheets lie so that none of them crosses the face of the sitting cat, and 1 runs over its chest.
    float s1 = dot(p, vec3(.50, .78, -.36)) * 2.6 + .17,
      s2 = dot(p, vec3(.12, .95, .28)) * 3.3 + .28,
      s3 = dot(p, vec3(-.70, .58, .42)) * 2.1 + .87;
    // Every line swells, thins out and is gone again. The dots of w4 break it up, so that it never looks drawn.
    float on1 = smoothstep(.30, .56, g.x + (h.x - .5) * .7),
      on2 = smoothstep(.42, .68, g.y + (h.y - .5) * .7),
      on3 = smoothstep(.44, .70, g.z + (h.z - .5) * .7),
      dots = smoothstep(-.22, .16, w4.x + w3.y * .8);
    vec2 a = veinSheet((fract(s1) - .5) / 2.6, mix(.0022, .0100, h.w * h.w * 1.7)) * on1,
      b = veinSheet((fract(s2) - .5) / 3.3, mix(.0016, .0060, h.z)) * on2,
      c = veinSheet((fract(s3) - .5) / 2.1, mix(.0010, .0040, h.x)) * on3;
    float line = (a.x * .52 + b.x * .38 + c.x * .30) * mix(.15, 1., dots),
      smoke = a.y * .74 + b.y * .52 + c.y * .38;
    vein = clamp(line * .8 + smoke * .35, 0., 1.);
    // The clouds carry the marble: broad drifts that are pulled along the sheets, like smoke in the stone.
    const vec3 lie = vec3(.50, .78, -.36);
    vec3 along = p * .55 + lie * dot(p, lie) * 1.5;
    float drift = texture(uNoise, along + .88).z * .62 + texture(uNoise, along * 2.3 + .4).x * .38 + w3.z * .10 +
        w4.y * .05,
      cloud = smoothstep(.46, .66, drift),
      pale = texture(uNoise, q * 1.7 + w2 * .5).z - .5;
    vec3 k = vec3(.820, .815, .800) * (1. + pale * .05);
    k = mix(k, vec3(.446, .460, .484), clamp(cloud * .74 + smoke * (.42 + .3 * dots), 0., .74));
    return mix(k, vec3(.26, .275, .305), clamp(line * .85, 0., .46));
  }

  // From "Hash without Sine" by David Hoskins, MIT license, https://www.shadertoy.com/view/4djSRW
  vec3 stoneHash(vec3 p) {
    p = fract(p * vec3(.1031, .1030, .0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
  }
  // The size of 1 pixel on the stone. A mark that gets close to this size must fade, or it shimmers.
  float stonePixel(vec3 q) {
    return max(length(dFdx(q)), length(dFdy(q)));
  }
  float stoneSeen(float size, float px) {
    return 1. - smoothstep(.16, .48, px / size);
  }
  // How steep the noise is (xyz) and its height (w), from 4 readings.
  vec4 stoneSlope(vec3 q, float f, vec4 pick) {
    vec3 x = q * f;
    const vec2 e = vec2(.014, -.014);
    float a = dot(texture(uNoise, x + e.xyy), pick),
      b = dot(texture(uNoise, x + e.yyx), pick),
      c = dot(texture(uNoise, x + e.yxy), pick),
      d = dot(texture(uNoise, x + e.xxx), pick);
    return vec4((e.xyy * a + e.yyx * b + e.yxy * c + e.xxx * d) * f / (4. * e.x * e.x), (a + b + c + d) * .25);
  }
  vec3 stoneBend(vec3 R, vec3 slope) {
    return normalize(R - (slope - R * dot(slope, R)));
  }
  // A small bump on a side that looks away from the window must not catch its light. n
  // = the bumped normal, N = the true one.
  vec3 stoneShade(vec3 n, vec3 N, vec3 p) {
    vec3 w = normalize(uWindow - p);
    float g = dot(N, w), most = mix(g, 1., smoothstep(.0, .55, g));
    return normalize(n - w * max(dot(n, w) - most, 0.));
  }

  // The stone is worked patch by patch. Gives the patch that q is in: its number, in w the way to the next patch,
  // and in at the place inside it.
  vec4 stonePatch(vec3 q, float size, out vec3 at) {
    vec3 x = q / size + (texture(uNoise, q * 1.9).xyz - .5) * 1.1, o = floor(x - .5), id = o;
    float one = 9., two = 9.;
    for (int i = 0; i < 8; i++) {
      vec3 c = o + vec3(i & 1, (i >> 1) & 1, i >> 2), v = c + .5 + (stoneHash(c + 71.) - .5) * .62 - x;
      float d = dot(v, v);
      if (d < one) {
        two = one;
        one = d;
        id = c;
        at = c + .5;
      } else two = min(two, d);
    }
    at = q - at * size;
    return vec4(id, (sqrt(two) - sqrt(one)) * size);
  }
  // The way of the hand in a patch. side is fixed for the whole patch, so its lines are parallel cuts through the
  // form and never bend.
  // Where the first way would press straight into the stone the hand turns to a second one, and between the 2 it
  // lifts (it returns 0).
  float stoneWay(vec3 R, vec3 r, out vec3 along, out vec3 side) {
    side = normalize(vec3((r.x - .5) * 2.4, .75, (r.z - .5) * 2.4));
    float l = length(cross(side, R));
    if (l < .5) side = normalize(cross(side, vec3(r.y - .5, .2, .6)));
    along = normalize(cross(side, R));
    return smoothstep(.0, .07, abs(l - .5));
  }
  // on the surface, and never too steep
  vec3 stoneFlat(vec3 slope, vec3 R, float most) {
    slope -= R * dot(slope, R);
    return slope * min(1., most / (length(slope) + 1e-5));
  }

  // Furrows of the point: rows side by side with a ridge between them, deep where the tool bit and shallow where it
  // was lifted. a = (across, along) in lanes and strokes.
  float pointCut(vec2 a, float key) {
    float i = floor(a.x), x = a.x - i - .5;
    vec3 r = stoneHash(vec3(i, key, 3.));
    float y = a.y * (.8 + .5 * r.y) + r.x * 9., j = floor(y);
    y -= j;
    vec3 s = stoneHash(vec3(i, j, key));
    x += (s.z - .5) * .16;
    float wide = .42 + .08 * s.x, u = max(1. - abs(x) / wide, 0.);
    u *= u * (3. - 2. * u);
    return -u * (.55 + .45 * s.y) * mix(.3, 1., smoothstep(0., .22, y) * smoothstep(1., .72, y));
  }
  // xyz = slope, w = height (0 = untouched, -1 = the bottom of a furrow).
  vec4 pointMarks(vec3 q, vec3 at, vec3 along, vec3 side, float key, float lane, float len) {
    vec2 a = vec2(dot(at, side) / lane, dot(at, along) / len);
    a += (texture(uNoise, q * 1.4).xy - .5) * vec2(.6, .4);
    const float e = .05;
    float h = pointCut(a, key);
    return vec4(side * (pointCut(a + vec2(e, 0.), key) - h) / e + along * (pointCut(a + vec2(0., e), key) - h) /
        e * lane / len, h);
  }
  // The tooth chisel: every pass leaves 6 fine lines side by side.
  vec4 toothMarks(vec3 q, vec3 at, vec3 along, vec3 side, float key, float tooth) {
    float u = dot(at, side) / tooth + (texture(uNoise, q * 1.6).y - .5) * 1.,
      pass = floor(u / 6.),
      t = dot(at, along) / (tooth * 13.);
    vec3 r = stoneHash(vec3(pass, key, 11.));
    float j = floor(t + r.x * 5.), y = fract(t + r.x * 5.);
    vec3 s = stoneHash(vec3(pass, j, key + 5.));
    float x = fract(u + s.x) - .5,
      deep = (.45 + .55 * s.y) * smoothstep(0., .10, y) * smoothstep(1., .82, y),
      rim = abs(fract(u / 6.) - .5) * 2.;
    deep *= 1. - .55 * smoothstep(.82, 1., rim);
    return vec4(side * (x * 2.6 * (1. - smoothstep(.34, .5, abs(x))) * deep + (s.z - .5) * .16) + along *
        (smoothstep(.16, 0., y) * .22 * s.y), -(1. - 4. * x * x) * deep);
  }
`

const finishGLSL = /* glsl */ `
  uniform float uFinish, uFinishBehind;
  uniform vec4 uFront;
  // The finish at a place. A front with no direction does nothing. After the front (its positive side) uFinish
  // holds, before it uFinishBehind.
  float finishAt(vec3 q) {
    float f = uFinish;
    if (dot(uFront.xyz, uFront.xyz) > .001) {
      float n = texture(uNoise, q * 1.3 + .2).x - .5;
      f = mix(uFinishBehind, uFinish, smoothstep(-.09, .09, dot(q, uFront.xyz) - uFront.w + n * .16));
    }
    return clamp(f, 0., 3.);
  }
`

const stoneVertex = /* glsl */ `
  in vec2 shade;
  uniform vec4 uBox;
  uniform highp sampler3D uNoise;
  out vec3 vRest;
  out vec3 vPos;
  out vec3 vRestNormal;
  out vec2 vShade;
  ${unpackGLSL}${finishGLSL} void main() {
    vec3 p = position * uBox.w + uBox.xyz, n = unpackNormal(normal.xy);
    vRest = p;
    vRestNormal = n;
    float rough = 1. - smoothstep(0., 1.6, finishAt(p));
    if (rough > 0.) p += n * rough *
        clamp((texture(uNoise, p * 2.7 + .4).y - .5) * .022 + (texture(uNoise, p * 7.).x - .5) * .010, -.0035,
        .006);
    vec4 w = modelMatrix * vec4(p, 1.);
    vPos = w.xyz;
    vShade = shade;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`

/**
 * The light that shines through thin marble is cream. In the shared light it is
 * redder, and ears then look like skin.
 */
function clearLight(m) {
  m.fragmentShader = m.fragmentShader.replace('vec3(9., 14., 19.)', 'vec3(8., 10., 12.5)')
  return m
}

/**
 * The finished marble cat. uFinish: 0 = the point, 1 = the tooth chisel, 2 = smooth but matte, 3 = polished.
 * uFront (direction, offset) with uFinishBehind lets 1 side of the figure be further than the other.
 */
export function marbleMaterial(light, geometry, uniforms = {}) {
  return clearLight(
    surface(light, {
      name: 'marble',
      vertex: stoneVertex,
      uniforms: {
        uBox: { value: new THREE.Vector4(...geometry.userData.box) },
        uFinish: { value: 3 },
        uFinishBehind: { value: 1 },
        uFront: { value: new THREE.Vector4(0, 0, 0, 0) },
        ...uniforms,
      },
      pars: `in vec3 vRest; in vec3 vPos; in vec3 vRestNormal; in vec2 vShade; uniform mat4 modelMatrix;${finishGLSL}`,
      fragment: /* glsl */ `
        float vein;
        vec3 q = vRest, base = marble(q, vein), R = normalize(vRestNormal), n = R;
        float f = finishAt(q), px = stonePixel(q), crisp = max(.0012, px * 1.3), hollow = 0., dust = 0., ridge = 0.;
        if (f < 2.999) {
          vec3 at;
          vec4 patch_ = stonePatch(q, .082, at);
          vec3 r = stoneHash(patch_.xyz + 13.), along, side;
          float way = stoneWay(R, r, along, side),
            key = dot(patch_.xyz, vec3(1., 7., 31.)),
            edge = smoothstep(0., max(.003, px * 1.5), patch_.w);
          // 1 patch is done before its neighbor
          float whole = min(floor(f), 2.);
          f = whole + smoothstep(r.y * .55, r.y * .55 + .45, f - whole);
          float point = 1. - smoothstep(.1, .9, f),
            tooth = smoothstep(.1, .8, f) * (1. - smoothstep(1.15, 1.95, f)),
            matte = 1. - smoothstep(2.05, 3., f);
          vec3 far;
          vec4 chip = stonePatch(q + 3., .031, far);
          vec3 slope = (stoneHash(chip.xyz) - .5) * .62 * point * smoothstep(0., crisp, chip.w) *
              stoneSeen(.031, px) + (r - .5) * (.34 * point + .22 * tooth + .05 * matte) * edge;
          if (point > .001) {
            vec3 go, turn;
            float push = stoneWay(R, mix(vec3(.95, .5, .25), r, .5), go, turn);
            vec4 m = pointMarks(q, at, go, turn, key, .0155, .075),
              big = stoneSlope(q, 2.7, vec4(0., 1., 0., 0.)),
              mid = stoneSlope(q, 7.3, vec4(.6, 0., .4, 0.));
            float see = stoneSeen(.0155, px) * edge * push;
            slope += point * (m.xyz * .34 * see + big.xyz * .030 + mid.xyz * .007 * stoneSeen(.02, px));
            hollow += point * (-m.w * .34 * see + (.5 - mid.w) * .4);
            ridge = point * (1. + m.w) * see;
          }
          if (tooth > .001) {
            vec4 m = toothMarks(q, at, along, side, key, .0080);
            float see = stoneSeen(.0080, px) * way;
            slope += tooth * m.xyz * see * edge * .85;
            hollow += tooth * -m.w * .38 * see * edge;
          }
          // light that only grazes would tear the marks into spots
          vec3 N = normalize(mat3(modelMatrix) * R);
          float graze = mix(.12, 1., smoothstep(.10, .80, abs(dot(N, normalize(uWindow - vPos)))));
          slope *= mix(1., graze, clamp(point + tooth * .6, 0., 1.));
          vec4 grain = stoneSlope(q, 41., vec4(0., 0., 0., 1.));
          float rasp = texture(uNoise, (side * dot(at, side) * 40. + along * dot(at, along) * 3. + r)).w - .5;
          slope += graze * grain.xyz * .0004 * (point + tooth * .7 + matte * .12) * stoneSeen(.0026, px);
          slope += side * rasp * .16 * matte * (1. - point) * (1. - tooth) * stoneSeen(.003, px);
          n = stoneBend(R, stoneFlat(slope, R, .58));
          dust = matte * (.16 + .26 * tooth + .42 * point);
          base = mix(base, vec3(.820, .813, .795) * (1. - .08 * point), dust);
          base *= 1. + .07 * ridge;
          base *= 1. + (grain.w - .5) * .10 * (point + tooth) * stoneSeen(.004, px);
        }
        float polish = smoothstep(2., 3., f);
        hollow = clamp(hollow, 0., 1.);
        Surface s;
        s.p = vPos;
        s.n = stoneShade(normalize(mat3(modelMatrix) * n), normalize(mat3(modelMatrix) * R), vPos);
        s.v = normalize(cameraPosition - vPos);
        s.base = base * (1. - .20 * hollow);
        s.rough = mix(.80, .33, polish);
        s.shine = mix(.25, 1., polish);
        s.open = vShade.x * (1. - .45 * hollow);
        s.thin = vShade.y * .5 + (1. - polish) * .05;
        s.wrap = .45;
        outColor = vec4(finish(lit(s), gl_FragCoord.xy), 1.);
      `,
    }),
  )
}
