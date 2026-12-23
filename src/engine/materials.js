// Every surface of the page: marble, clay, wood, plaster. They share the light of light.js.
import * as THREE from 'three'
import { lightGLSL } from './light.js'
import { noiseBlock } from './noise.js'
import { marbleGLSL } from './marble.js'

let noise = null
export const noiseTexture = () => (noise ??= noiseBlock())

export function surface(light, { name, defines = {}, uniforms = {}, vertex, pars = '', fragment, ...rest }) {
  return new THREE.ShaderMaterial({
    name,
    glslVersion: THREE.GLSL3,
    defines: { ...light.defines, COLS: light.cols.toFixed(1), ROWS: light.rows.toFixed(1), ...defines },
    uniforms: { ...light.uniforms, uNoise: { value: noiseTexture() }, ...uniforms },
    vertexShader: vertex,
    fragmentShader: `
      precision highp float;
      precision highp sampler2DShadow;
      precision highp sampler3D;
      \nout vec4 outColor;
      \n${lightGLSL}\n${marbleGLSL}\n${pars}\nvoid main() {
        \n${fragment}\n
      }
    `,
    ...rest,
  })
}

/** Writes only depth. Used for the shadows of a packed mesh. */
export function depthMaterial(geometry, side = THREE.DoubleSide) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side,
    uniforms: { uBox: { value: new THREE.Vector4(...(geometry.userData.box ?? [0, 0, 0, 1])) } },
    vertexShader: `
        uniform vec4 uBox;
        void main() {
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position * uBox.w + uBox.xyz, 1.);
        }
      `,
    fragmentShader: 'precision highp float; out vec4 c; void main() { c = vec4(1.); }',
  })
}

const plainVertex = /* glsl */ `
  out vec3 vPos;
  out vec3 vNormal2;
  out vec2 vUv2;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.);
    vPos = w.xyz;
    vNormal2 = mat3(modelMatrix) * normal;
    vUv2 = uv;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`

/** A photographed surface (CC0, Poly Haven) with its bumps, under a skin of marble dust that grows with the work. */
function photo(light, name, tex, uniforms, pars, body) {
  return surface(light, {
    name,
    vertex: plainVertex,
    uniforms: { uMap: { value: tex.map }, uBump: { value: tex.bump }, uDust: { value: 0 }, ...uniforms },
    pars: `in vec3 vPos; in vec3 vNormal2; in vec2 vUv2; uniform sampler2D uMap, uBump; uniform float uDust; ${pars}`,
    fragment: body,
  })
}
const lin = 'pow(c, vec3(2.2))'

/** The round wooden turntable. */
export function woodMaterial(light, tex, uniforms = {}) {
  return photo(
    light,
    'wood',
    tex,
    uniforms,
    '',
    /* glsl */ `
      vec3 p = vPos, N = normalize(vNormal2);
      bool top = N.y > .6;
      float ang = atan(p.z, p.x);
      vec2 uv = top ? vec2(p.x * .62 + .13, p.z * .62 + .21) : vec2(ang * .9, p.y * .62 + .4);
      vec3 c = texture(uMap, uv).rgb;
      c = ${lin};
      vec3 b = texture(uBump, uv).xyz * 2. - 1.;
      vec3 n = top ? normalize(vec3(b.x * .8, 1., -b.y * .8)) :
          normalize(N + vec3(-sin(ang), 0., cos(ang)) * b.x * .5 + vec3(0., b.y * .5, 0.));
      float cloud = texture(uNoise, vec3(p.xz * .8, .37)).x,
        fine = texture(uNoise, vec3(p.xz * 5.1, .71)).w,
        r = length(p.xz);
      float groove = smoothstep(.55, .95, b.z),
        dust = top ? smoothstep(.95, .12, r - (cloud - .5) * .7 - uDust * .85) : 0.;
      dust *= dust;
      float speck = smoothstep(.60 - dust * .35, .78 - dust * .2, texture(uNoise, vec3(p.xz * 13., .2)).w);
      dust = clamp(dust * (.62 + (fine - .5) * .7) + speck * dust * .5 +
          (top ? uDust * .22 * (.6 + fine) : .10 * uDust), 0., .9) * mix(.5, 1., groove);
      Surface s;
      s.p = p;
      s.n = normalize(mix(n, N, dust * .6));
      s.v = normalize(cameraPosition - p);
      s.base = mix(c * vec3(.78, .70, .62), vec3(.63, .615, .59), dust);
      s.rough = .58;
      s.shine = .55 * (1. - dust);
      s.open = 1.;
      s.thin = 9.;
      s.wrap = 0.;
      outColor = vec4(finish(lit(s), gl_FragCoord.xy), 1.);
    `,
  )
}

/** The floor of the studio, pale with old dust. */
export function floorMaterial(light, tex, uniforms = {}) {
  return photo(
    light,
    'floor',
    tex,
    { uFar: { value: new THREE.Vector2(2.2, 6.5) }, ...uniforms },
    'uniform vec2 uFar;',
    /* glsl */ `
      vec3 p = vPos;
      vec2 uv = p.xz * .36 + .3;
      vec3 c = texture(uMap, uv).rgb;
      c = ${lin};
      vec3 b = texture(uBump, uv).xyz * 2. - 1.;
      float cloud = texture(uNoise, vec3(p.xz * .4, .2)).x, fine = texture(uNoise, vec3(p.xz * 3., .5)).w;
      float r = length(p.xz),
        dust = clamp(.25 + uDust * .5 * smoothstep(2.6, .9, r - (cloud - .5) * 1.6) + (fine - .5) * .3, 0., .85);
      Surface s;
      s.p = p;
      s.n = normalize(vec3(b.x * .4, 1., -b.y * .4));
      s.v = normalize(cameraPosition - p);
      s.base = mix(vec3(.17, .16, .147) * (.55 + .45 * dot(c, vec3(.33)) / .16), vec3(.42, .405, .38), dust * .8) *
          .8;
      s.rough = .7;
      s.shine = .35 * (1. - dust);
      s.open = mix(.42, 1., smoothstep(.95, 1.75, r));
      s.thin = 9.;
      s.wrap = 0.;
      outColor = vec4(finish(lit(s) * mix(1., .55, smoothstep(uFar.x, uFar.y, r)), gl_FragCoord.xy), 1.);
    `,
  )
}

/** The plaster wall. It takes the window's light by hand, because it stands outside the shadow picture. */
export function wallMaterial(light, tex, uniforms = {}) {
  return photo(
    light,
    'wall',
    tex,
    {
      uPatch: { value: new THREE.Vector4(1.3, 1.55, 0.62, 0.95) },
      uPatchGain: { value: 0.5 },
      uPatchSoft: { value: 0.1 },
      uTint: { value: new THREE.Color(0.8, 0.785, 0.75) },
      uYear: { value: null },
      uYearBox: { value: new THREE.Vector4(0, 0, 1, 1) },
      uYearOn: { value: 0 },
      ...uniforms,
    },
    `
      uniform vec4 uPatch, uYearBox;
      uniform float uPatchGain, uPatchSoft, uYearOn;
      uniform vec3 uTint;
      uniform sampler2D uYear;
      float yearAt(vec2 u) {
        return textureLod(uYear, u, 1.2).r;
      }
    `,
    /* glsl */ `
      vec3 p = vPos;
      vec2 uv = p.xy * .26 + vec2(.1, .35);
      vec3 c = texture(uMap, uv).rgb;
      c = ${lin};
      c = mix(vec3(dot(c, vec3(.33))), c, .30);
      c = mix(vec3(.215, .208, .196), c * 1.05, .30) * uTint;
      float tone = texture(uNoise, vec3(p.xy * .13, .6)).x - .5;
      c *= 1. + tone * .28;
      vec3 b = texture(uBump, uv).xyz * 2. - 1.;
      vec3 n = normalize(vec3(b.xy * .42, 1.));
      float hollow = 0., shade = 0.;
      vec2 yq = (p.xy - uYearBox.xy) / uYearBox.zw;
      // the year, cut into the plaster: its left edges lie in shadow, its right edges catch the window
      if (uYearOn > 0. && max(abs(yq.x), abs(yq.y)) < 1.) {
        vec2 u = yq * .5 + .5, e = vec2(.0024, .0048);
        hollow = yearAt(u);
        vec2 g = vec2(yearAt(u + vec2(e.x, 0.)) - yearAt(u - vec2(e.x, 0.)), yearAt(u + vec2(0., e.y)) -
            yearAt(u - vec2(0., e.y)));
        n = normalize(n + vec3(g * 2.6 * uYearOn, 0.));
        for (int k = 1; k < 6; k++) shade += max(0., hollow - yearAt(u + vec2(-.0032, .0030) * float(k))) * .2;
        shade *= uYearOn;
        hollow *= uYearOn;
      }
      vec2 q = (p.xy - uPatch.xy) - vec2((p.y - uPatch.y) * .42, 0.), e = abs(q) / uPatch.zw;
      float k = uPatchSoft;
      float pane = smoothstep(1. + k, 1. - k, e.x) * smoothstep(1. + k * .7, 1. - k * .7, e.y);
      vec2 bar = abs(fract(vec2(q.x / uPatch.z + .5, q.y / uPatch.w * 1.5 + .5)) - .5);
      pane *= smoothstep(.02, .03 + k, bar.x) * smoothstep(.02, .03 + k, bar.y);
      float rake = max(dot(n, normalize(vec3(-.86, .32, .40))), 0.) / .40,
        left = smoothstep(4.2, -3.4, p.x),
        low = smoothstep(-.4, 2.4, p.y);
      vec3 l = uSky * (.12 + .15 * left + .06 * low) * mix(1., rake, .35) + uSun * (.030 + .055 * left) * rake +
          uSun * pane * uPatchGain * rake + uBounce * .16 * (1. - .5 * low);
      l *= (1. - .72 * min(shade * 1.4, 1.));
      c = mix(c, vec3(.98, .95, .89), hollow * .92);
      outColor = vec4(finish(c * l, gl_FragCoord.xy), 1.);
    `,
  )
}
