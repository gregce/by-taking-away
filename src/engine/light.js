// The light of the room. 1 window on the left and the soft light of the walls, both made of a few parallel lights that
// all cast shadows into 1 shared shadow picture. Many weak lights side by side give the soft shade of a real window.
import * as THREE from 'three'

const TILE = { high: 1024, low: 640 }
const WINDOW = { at: [-3.4, 2.5, 2.1], wide: 1.5, tall: 2.2 } // the middle of the window, seen from the table

function spots(quality) {
  const win = [],
    n =
      quality === 'high'
        ? [
            [-0.75, 0.55],
            [0, 0.7],
            [0.8, 0.5],
            [-0.8, -0.45],
            [0.05, -0.65],
            [0.75, -0.55],
          ]
        : [
            [-0.6, 0.5],
            [0.65, 0.35],
            [0, -0.6],
          ]
  const side = new THREE.Vector3(WINDOW.at[2], 0, -WINDOW.at[0]).normalize()
  for (const [u, v] of n)
    win.push({
      kind: 0,
      to: new THREE.Vector3(...WINDOW.at)
        .addScaledVector(side, (u * WINDOW.wide) / 2)
        .add(new THREE.Vector3(0, (v * WINDOW.tall) / 2, 0))
        .normalize(),
      weight: 1 / n.length,
    })
  const dome =
    quality === 'high'
      ? [
          [0.05, 1, 0.15, 0.3],
          [0.75, 0.7, 0.35, 0.17],
          [-0.25, 0.62, -0.75, 0.14],
          [0.2, 0.55, 0.95, 0.2],
          [-0.85, 0.6, 0.25, 0.19],
        ]
      : [
          [0.05, 1, 0.15, 0.5],
          [0.45, 0.6, 0.8, 0.5],
        ]
  const sum = dome.reduce((s, d) => s + d[3], 0)
  for (const [x, y, z, w] of dome) win.push({ kind: 1, to: new THREE.Vector3(x, y, z).normalize(), weight: w / sum })
  return win
}

export class Light {
  constructor(quality = 'high') {
    this.quality = quality
    this.spots = spots(quality)
    const n = this.spots.length,
      tile = TILE[quality],
      cols = Math.ceil(Math.sqrt(n)),
      rows = Math.ceil(n / cols)
    this.tile = tile
    this.cols = cols
    this.rows = rows
    const depth = new THREE.DepthTexture(tile * cols, tile * rows)
    depth.compareFunction = THREE.LessEqualCompare
    depth.minFilter = depth.magFilter = THREE.LinearFilter
    this.target = new THREE.WebGLRenderTarget(tile * cols, tile * rows, {
      depthTexture: depth,
      depthBuffer: true,
      stencilBuffer: false,
      generateMipmaps: false,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    })
    this.cameras = this.spots.map(() => new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1))
    this.focus = new THREE.Vector3(0, 0.5, 0)
    this.reach = 1.25
    this.dirty = true
    this.casters = new Set()
    this.uniforms = {
      uShadow: { value: depth },
      uShadowSize: { value: new THREE.Vector2(tile * cols, tile * rows) },
      uLightMatrix: { value: this.cameras.map(() => new THREE.Matrix4()) },
      uLightTo: { value: this.spots.map((s) => s.to.clone()) },
      uLightWeight: { value: this.spots.map((s) => new THREE.Vector2(s.weight, s.kind)) },
      uSun: { value: new THREE.Color(1, 1, 1) },
      uSky: { value: new THREE.Color(0.5, 0.55, 0.6) },
      uBounce: { value: new THREE.Color(0.2, 0.17, 0.14) },
      uWindow: { value: new THREE.Vector3(...WINDOW.at) },
      uExposure: { value: 1 },
      uTexel: { value: 1 / tile },
      uReach: { value: this.reach },
      uTime: { value: 0 },
    }
    this.defines = { LIGHTS: n }
    this.stale = new Array(n).fill(1)
    this.next = 0
    this.budget = n
  }

  /** Points every light at what the scene shows now. `reach` is the radius of the ball that must get shadows. */
  aim(focus, reach) {
    if (!focus.equals(this.focus) || reach !== this.reach) {
      this.focus.copy(focus)
      this.reach = reach
      this.dirty = true
    }
  }

  /**
   * An object casts shadows with its own depth material at object.userData.depth,
   * so moving pieces throw moving shadows.
   */
  add(object) {
    this.casters.add(object)
    this.dirty = true
  }

  /** True while some lights still show the shadows of a moment ago. */
  get pending() {
    return this.dirty || this.stale.some(Boolean)
  }

  /**
   * Draws the shadows that are out of date. A slow computer draws only `budget` lights in 1 frame, so soft
   * shadows trail a little and the page stays smooth.
   */
  render(renderer, all = false) {
    if (this.dirty) {
      this.dirty = false
      this.stale.fill(1)
    }
    if (!this.stale.some(Boolean)) return
    this.drew = true
    const n = this.cameras.length,
      now = [],
      { reach, tile, cols } = this,
      bias = new THREE.Matrix4(),
      key = `${this.focus.x} ${this.focus.y} ${this.focus.z} ${reach}`
    if (key !== this.aimed) {
      this.aimed = key
      this.stale.fill(1)
      all = true
    }
    for (let k = 0; k < n && now.length < (all ? n : this.budget); k++) {
      const c = (this.next + k) % n
      if (this.stale[c]) {
        now.push(c)
        this.stale[c] = 0
      }
    }
    this.next = (now[now.length - 1] + 1) % n
    for (const c of this.cameras.keys()) {
      const cam = this.cameras[c],
        to = this.spots[c].to,
        d = reach * 2.2
      cam.left = cam.bottom = -reach
      cam.right = cam.top = reach
      cam.near = 0.01
      cam.far = d * 2
      cam.position.copy(this.focus).addScaledVector(to, d)
      cam.up.set(Math.abs(to.y) > 0.95 ? 1 : 0, Math.abs(to.y) > 0.95 ? 0 : 1, 0)
      cam.lookAt(this.focus)
      cam.updateProjectionMatrix()
      cam.updateMatrixWorld(true)
      cam.matrixWorldInverse.copy(cam.matrixWorld).invert()
      const x = c % cols,
        y = Math.floor(c / cols)
      bias.set(
        0.5 / cols,
        0,
        0,
        (x + 0.5) / cols,
        0,
        0.5 / this.rows,
        0,
        (y + 0.5) / this.rows,
        0,
        0,
        0.5,
        0.5,
        0,
        0,
        0,
        1,
      )
      this.uniforms.uLightMatrix.value[c].copy(bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse)
    }
    this.uniforms.uReach.value = reach
    const swap = []
    const shown = []
    for (const o of this.casters) {
      let v = true,
        p = o
      while (p) {
        v = v && p.visible
        p = p.parent
      }
      if (v && o.userData.depth) {
        swap.push([o, o.material])
        o.material = o.userData.depth
        shown.push(o)
      }
    }
    const old = renderer.getRenderTarget(),
      auto = renderer.autoClear
    renderer.autoClear = false
    renderer.setRenderTarget(this.target)
    this.stage ??= new THREE.Scene()
    this.stage.matrixWorldAutoUpdate = false
    const kids = this.stage.children
    this.stage.children = shown
    for (const c of now) {
      const x = c % cols,
        y = Math.floor(c / cols)
      this.target.viewport.set(x * tile, y * tile, tile, tile)
      this.target.scissor.set(x * tile, y * tile, tile, tile)
      this.target.scissorTest = true
      renderer.setRenderTarget(this.target)
      renderer.clear(true, true, false)
      renderer.render(this.stage, this.cameras[c])
    }
    this.stage.children = kids
    this.target.scissorTest = false
    renderer.setRenderTarget(old)
    renderer.autoClear = auto
    for (const [o, m] of swap) o.material = m
  }
}

/** The shader part that every surface of the page shares. `shine` is 0 for chalk and 1 for polished stone. */
export const lightGLSL = /* glsl */ `
  uniform highp sampler2DShadow uShadow;
  uniform vec2 uShadowSize;
  uniform mat4 uLightMatrix[LIGHTS];
  uniform vec3 uLightTo[LIGHTS];
  uniform vec2 uLightWeight[LIGHTS];
  uniform vec3 uSun, uSky, uBounce, uWindow;
  uniform float uExposure, uTexel, uReach, uTime;

  // From "Hash without Sine" by David Hoskins, MIT license, https://www.shadertoy.com/view/4djSRW
  float hash12(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * .1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  float shadowOf(int i, vec3 p, vec3 n, float spin, float wide) {
    vec3 q = p + n * (uReach * uTexel * 3.2);
    vec4 s = uLightMatrix[i] * vec4(q, 1.);
    vec2 px = wide / uShadowSize;
    // each light has its own part of the picture. Beyond it nothing stands in its way
    vec2 lo = vec2(mod(float(i), COLS), floor(float(i) / COLS)),
      own = s.xy * vec2(COLS, ROWS) - lo,
      rim = min(own, 1. - own);
    float near = smoothstep(0., .05, min(rim.x, rim.y));
    if (near <= 0.) return 1.;
    float c = cos(spin), d = sin(spin);
    mat2 r = mat2(c, d, -d, c);
    float z = s.z - .0012, v = 0.;
    vec2 a = (lo + .004) / vec2(COLS, ROWS), b = (lo + .996) / vec2(COLS, ROWS);
    v += texture(uShadow, vec3(clamp(s.xy + r * vec2(-.94, -.33) * px, a, b), z));
    v += texture(uShadow, vec3(clamp(s.xy + r * vec2(.33, -.94) * px, a, b), z));
    v += texture(uShadow, vec3(clamp(s.xy + r * vec2(.55, .55) * px, a, b), z));
    v += texture(uShadow, vec3(clamp(s.xy + r * vec2(-.3, .5) * px, a, b), z));
    return mix(1., v * .25, near);
  }

  struct Surface {
    vec3 p, n, v, base;
    float rough, shine, open, thin, wrap;
  };

  vec3 lit(Surface s) {
    float spin = hash12(gl_FragCoord.xy) * 6.2832;
    vec3 sum = vec3(0.), glow = vec3(0.);
    float gloss = 0.;
    float a = max(s.rough * s.rough, .02), a2 = a * a, nv = max(dot(s.n, s.v), 1e-3);
    for (int i = 0; i < LIGHTS; i++) {
      vec3 l = uLightTo[i];
      bool win = uLightWeight[i].y < .5;
      float w = uLightWeight[i].x,
        nl = dot(s.n, l),
        sh = shadowOf(i, s.p, s.n, spin + float(i) * 2.4, win ? 5. : 9.);
      vec3 c = (win ? uSun : uSky) * w;
      vec3 soft = vec3(.20, .15, .125) * s.wrap;
      vec3 d = max((nl + soft) / ((1. + soft) * (1. + soft)), 0.);
      d *= mix(vec3(1.), vec3(sh), smoothstep(-.4, -.05, nl));
      if (!win) d *= s.open;
      sum += c * d;
      glow += c * exp(-s.thin * vec3(9., 14., 19.)) *
          (pow(max(dot(s.v, -normalize(l + s.n * .25)), 0.), 2.) + .12) * s.wrap;
      if (win && nl > 0.) {
        vec3 h = normalize(l + s.v);
        float nh = dot(s.n, h),
          vh = dot(s.v, h),
          q = nh * nh * (a2 - 1.) + 1.,
          D = a2 / (3.1416 * q * q),
          k = a * .5,
          G = 1. / ((nl * (1. - k) + k) * (nv * (1. - k) + k) * 4.),
          F = .04 + .96 * pow(1. - vh, 5.);
        gloss += w * D * G * F * nl * sh;
      }
    }
    sum += uBounce * s.open * (.5 - .5 * s.n.y) + uSky * .10 * s.open;
    float edge = .04 + .96 * pow(1. - nv, 5.);
    vec3 r = reflect(-s.v, s.n);
    vec3 room = mix(uBounce, uSky, smoothstep(-.4, .6, r.y));
    return s.base * (sum + glow) + (uSun * gloss * 3.1416 + room * edge * s.open * .5) * s.shine;
  }

  vec3 finish(vec3 c, vec2 at) {  // film curve, then sRGB, then a grain that also hides banding
    c *= uExposure;
    c = max(c, 0.);
    vec3 x = c * .62;
    c = (x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14);
    c = clamp(c, 0., 1.);
    c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
    return c + (hash12(at + fract(uTime) * 61.) - .5) * (2.6 / 255.);
  }
`

/** Decodes the packed normal, which comes as 2 numbers. */
export const unpackGLSL = /* glsl */ `
  vec3 unpackNormal(vec2 e) {
    vec3 n = vec3(e, 1. - abs(e.x) - abs(e.y));
    float t = max(-n.z, 0.);
    n.x += n.x >= 0. ? -t : t;
    n.y += n.y >= 0. ? -t : t;
    return normalize(n);
  }
`
