// Step 6 of the shapes. Lets the pieces fall, 1 after the other, and writes their paths.
// No game engine: each piece is a stiff body that touches the table, the floor, the stone that still stands,
// and the heap of pieces that fell before it.
//
// Usage:  node tools/fall.mjs <sit|lie>
// Reads:  work/<name>-bodies.json and work/<name>-label.*
// Writes: work/raw/<name>-fall.*
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const name = process.argv[2],
  root = fileURLToPath(new URL('..', import.meta.url)),
  W = `${root}work/`
const bodies = JSON.parse(readFileSync(`${W}${name}-bodies.json`)),
  lab = JSON.parse(readFileSync(`${W}${name}-label.json`)),
  lb = readFileSync(`${W}${name}-label.bin`),
  label = new Int16Array(lb.buffer.slice(lb.byteOffset, lb.byteOffset + lb.byteLength))
const [nx, ny, nz] = lab.dim,
  h = lab.h,
  org = lab.org,
  TABLE = { r: 0.86, floor: -0.42 },
  G = 7.2,
  DT = 1 / 240,
  FPS = 30
let seed = 77
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647,
  mix = (a, b, t) => a + (b - a) * t
// where the reader stands: pieces fall to the left and right of that line, so the paws stay in view
const CLEAR = [0, 0, 0.5],
  VIEW = 0.42
// 1. When each piece is struck. The key runs from the top down and from the front to the back. A big slab goes
// first, then the chunk behind it, then the flakes.
const PLAN = {
  sit: {
    late: [0, 0.16, 0.3],
    lean: 0.42,
    bouts: [
      [0, 0.13, 2.6],
      [0.13, 0.3, 3.6],
      [0.3, 0.47, 4.2],
      [0.47, 0.66, 4.4],
      [0.66, 0.84, 4.2],
      [0.84, 1.01, 3.8],
    ],
  },
  lie: {
    late: [0, 0.12, 0.22],
    lean: 0.25,
    bouts: [
      [0, 0.34, 3.2],
      [0.34, 0.67, 3.6],
      [0.67, 1.01, 3.4],
    ],
  },
}[name]
const top = Math.max(...bodies.map((b) => b.top))
for (const b of bodies)
  b.key = (top - mix(b.at[1], b.top, 0.5)) * 0.8 - b.at[2] * PLAN.lean + PLAN.late[b.kind] + (rnd() - 0.5) * 0.1
const lo = Math.min(...bodies.map((b) => b.key)),
  hi = Math.max(...bodies.map((b) => b.key))
// this slab stands right behind the lying cat. It goes first, while there is still room to fall, or it stays there
// like a fin
if (name === 'lie') bodies[11].key = lo
let clock = 0.15
const rests = [0]
for (const [bout, [a, z, len]] of PLAN.bouts.entries()) {
  const g = bodies
    .map((b, i) => ({ b, i, k: (b.key - lo) / (hi - lo) }))
    .filter((x) => x.k >= a && x.k < z)
    .sort((p, q) => p.k - q.k)
  for (const x of g) x.b.bout = bout
  // some flakes come off together
  g.forEach((x, n) => {
    x.b.t0 = clock + (n / g.length) ** 0.92 * len + (x.b.kind === 0 ? 0 : rnd() * 0.12)
  })
  g.forEach((x, n) => {
    if (x.b.kind === 2 && n && rnd() < 0.45) x.b.t0 = g[n - 1].b.t0 + 0.01
  })
  clock += len
  const end = clock + 1.9
  rests.push(end)
  clock = end + 0.15
}
// 2. The heap: a height for each small square of the ground.
const S = 3.2,
  cell = 0.02,
  m = Math.round((S * 2) / cell),
  heap = new Float32Array(m * m),
  base = (x, z) => (Math.hypot(x, z) < TABLE.r ? 0 : TABLE.floor)
for (let j = 0; j < m; j++)
  for (let i = 0; i < m; i++) heap[j * m + i] = base((i + 0.5) * cell - S, (j + 0.5) * cell - S)
const ground = (x, z) => {
  const i = Math.floor((x + S) / cell),
    j = Math.floor((z + S) / cell)
  return i < 0 || j < 0 || i >= m || j >= m ? TABLE.floor : heap[j * m + i]
}
const slope = (x, z, out) => {
  const e = cell * 1.5,
    a = ground(x + e, z),
    b = ground(x - e, z),
    c = ground(x, z + e),
    d = ground(x, z - e),
    cl = (v) => Math.max(-1.1, Math.min(1.1, v))
  out[0] = cl((b - a) / (2 * e))
  out[2] = cl((d - c) / (2 * e))
  out[1] = 1
  const l = Math.hypot(...out)
  out[0] /= l
  out[1] /= l
  out[2] /= l
}
// 3. The stone that still stands, as a distance (in cells) from its surface.
const dist = new Float32Array(nx * ny * nz)
let madeAt = -9
function standing(t) {
  if (t - madeAt < 0.09) return
  madeAt = t
  const BIG = 99
  for (let i = 0; i < dist.length; i++) {
    const l = label[i]
    dist[i] = l === -2 || (l >= 0 && bodies[l].t0 > t + 0.09) ? 0 : BIG
  }
  const at = (x, y, z) => (x * ny + y) * nz + z
  for (const dir of [1, -1]) {
    const X = dir > 0 ? [0, nx] : [nx - 1, -1],
      Y = dir > 0 ? [0, ny] : [ny - 1, -1],
      Z = dir > 0 ? [0, nz] : [nz - 1, -1]
    for (let x = X[0]; x !== X[1]; x += dir)
      for (let y = Y[0]; y !== Y[1]; y += dir)
        for (let z = Z[0]; z !== Z[1]; z += dir) {
          const o = at(x, y, z)
          let v = dist[o]
          const px = x - dir,
            py = y - dir,
            pz = z - dir,
            a = px >= 0 && px < nx,
            b = py >= 0 && py < ny,
            c = pz >= 0 && pz < nz
          if (a) v = Math.min(v, dist[at(px, y, z)] + 1)
          if (b) v = Math.min(v, dist[at(x, py, z)] + 1)
          if (c) v = Math.min(v, dist[at(x, y, pz)] + 1)
          if (a && b) v = Math.min(v, dist[at(px, py, z)] + 1.414)
          if (b && c) v = Math.min(v, dist[at(x, py, pz)] + 1.414)
          if (a && c) v = Math.min(v, dist[at(px, y, pz)] + 1.414)
          dist[o] = v
        }
  }
}
const near = (x, y, z) => {
  const i = Math.round((x - org[0]) / h),
    j = Math.round((y - org[1]) / h),
    k = Math.round((z - org[2]) / h)
  return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? 9 : dist[(i * ny + j) * nz + k]
}
const push = (x, y, z, out) => {
  out[0] = near(x + h, y, z) - near(x - h, y, z)
  out[1] = near(x, y + h, z) - near(x, y - h, z)
  out[2] = near(x, y, z + h) - near(x, y, z - h)
  const l = Math.hypot(...out)
  if (l < 0.1) {
    const r = Math.hypot(x, z) || 1
    out[0] = x / r
    out[1] = 0.2
    out[2] = z / r
  } else {
    out[0] /= l
    out[1] /= l
    out[2] /= l
  }
}
// 4. One stiff body at a time, in the order of the blows.
const order = bodies.map((b, i) => i).sort((a, b) => bodies[a].t0 - bodies[b].t0)
const rot = (q, v, out) => {
  const [x, y, z, w] = q,
    [a, b, c] = v,
    tx = 2 * (y * c - z * b),
    ty = 2 * (z * a - x * c),
    tz = 2 * (x * b - y * a)
  out[0] = a + w * tx + y * tz - z * ty
  out[1] = b + w * ty + z * tx - x * tz
  out[2] = c + w * tz + x * ty - y * tx
}
let more = 0,
  high = 0,
  onTable = 0,
  onFloor = 0,
  longest = 0
// a piece that ends in the air or does not lie still gets another blow
for (const i of order)
  for (let again = 0; again < 7; again++) {
    const b = bodies[i],
      p = [...b.at],
      q = [0, 0, 0, 1],
      [sx, sy, sz] = b.size,
      M = b.volume * 2600 + 1e-6,
      I = [sy * sy + sz * sz, sx * sx + sz * sz, sx * sx + sy * sy].map((v) =>
        Math.max(((M * v) / 12) * 0.8, M * 2e-5),
      ),
      iI = 1 / ((I[0] + I[1] + I[2]) / 3)
    const r0 = Math.hypot(p[0], p[2]) || 1,
      k = b.kind
    let way = Math.atan2(p[0] / r0, p[2] / r0) - VIEW
    way = Math.atan2(Math.sin(way), Math.cos(way))
    const front = Math.abs(way) < 0.9 && k < 2
    if (Math.abs(way) < CLEAR[k])
      way = Math.sign(way || rnd() - 0.5) * mix(CLEAR[k], CLEAR[k] + 0.35, Math.abs(way) / CLEAR[k])
    way += VIEW
    // the front left stays free, because the words stand there
    if (k < 2) {
      const l = Math.atan2(Math.sin(way), Math.cos(way))
      if (l < -0.55 && l > -2.2)
        way = rnd() < 0.45 ? -2.2 - rnd() * 0.7 : rnd() < 0.5 ? VIEW + CLEAR[k] + rnd() * 0.5 : 2 + rnd() * 0.9
    }
    const out = [Math.sin(way), 0, Math.cos(way)],
      v = [0, 0, 0],
      w = [0, 0, 0],
      a = (rnd() - 0.5) * 0.7,
      kick = [1.05 + rnd() * 0.35, 0.95 + rnd() * 0.7, 0.7 + rnd() * 1.1][k] * (1 + again * 0.22)
    v[0] = (out[0] * Math.cos(a) - out[2] * Math.sin(a)) * kick
    v[2] = (out[2] * Math.cos(a) + out[0] * Math.sin(a)) * kick
    v[1] = [0.05, 0.35 + rnd() * 0.4, 0.3 + rnd() * 0.9][k]
    const tip = [1.5 + rnd(), 3 + rnd() * 5, 6 + rnd() * 12][k]
    w[0] = out[2] * tip + (rnd() - 0.5) * tip
    w[2] = -out[0] * tip + (rnd() - 0.5) * tip
    w[1] = (rnd() - 0.5) * tip
    const path = []
    let still = 0,
      n = 0
    const c = [0, 0, 0],
      nrm = [0, 0, 0],
      corners = b.corners,
      T = k === 0 ? 3.6 : 3.4
    for (let step = 0; step < T / DT; step++) {
      const t = b.t0 + step * DT
      if (step % (240 / FPS) === 0) path.push(...p, ...q)
      standing(t)
      v[1] -= G * DT
      const grace = Math.min(1, (step * DT) / 0.22)
      let touch = 0,
        held = 0
      for (let pass = 0; pass < 3; pass++)
        for (const cr of corners) {
          rot(q, cr, c)
          const x = p[0] + c[0],
            y = p[1] + c[1],
            z = p[2] + c[2]
          let deep = ground(x, z) - y,
            limit = 0.12,
            slip = 0.62
          if (deep > 0) {
            if (
              deep > 0.1 &&
              Math.hypot(x, z) > TABLE.r - 0.02 &&
              Math.hypot(x, z) < TABLE.r + 0.1 &&
              y < -0.02 &&
              y > -0.125
            ) {
              const r = Math.hypot(x, z)
              nrm[0] = x / r
              nrm[1] = 0
              nrm[2] = z / r
              deep = 0.01
            } else slope(x, z, nrm)
          } else {
            const d = near(x, y, z)
            if (d < 0.9) {
              push(x, y, z, nrm)
              deep = (1 - d) * h * grace
              limit = 0.05 * grace
              held = 1
              slip = 0.04
            } else continue
          }
          const vx = v[0] + w[1] * c[2] - w[2] * c[1],
            vy = v[1] + w[2] * c[0] - w[0] * c[2],
            vz = v[2] + w[0] * c[1] - w[1] * c[0],
            vn = vx * nrm[0] + vy * nrm[1] + vz * nrm[2]
          touch++
          const cn = [c[1] * nrm[2] - c[2] * nrm[1], c[2] * nrm[0] - c[0] * nrm[2], c[0] * nrm[1] - c[1] * nrm[0]],
            kn = 1 / M + (cn[0] ** 2 + cn[1] ** 2 + cn[2] ** 2) * iI,
            want = Math.min(limit * 9, deep * 11) - Math.min(0, vn < -0.9 ? vn * 0.16 : 0),
            jn = Math.max(0, (want - vn) / kn) * 0.8
          let tx = vx - vn * nrm[0],
            ty = vy - vn * nrm[1],
            tz = vz - vn * nrm[2]
          const tl = Math.hypot(tx, ty, tz) || 1
          tx /= tl
          ty /= tl
          tz /= tl
          const ct = [c[1] * tz - c[2] * ty, c[2] * tx - c[0] * tz, c[0] * ty - c[1] * tx],
            kt = 1 / M + (ct[0] ** 2 + ct[1] ** 2 + ct[2] ** 2) * iI,
            jt = Math.min(tl / kt, jn * slip)
          for (let e = 0; e < 3; e++) {
            const J = nrm[e] * jn - [tx, ty, tz][e] * jt
            v[e] += J / M
            w[e] += (cn[e] * jn - ct[e] * jt) * iI
          }
        }
      // a hand sweeps them on
      {
        const r = Math.hypot(p[0], p[2]) || 1,
          big = Math.max(sx, sy, sz),
          edge =
            k === 0
              ? TABLE.r + (front ? 0.45 : 0.3)
              : k === 1 && big > (front ? 0.07 : 0.13)
                ? TABLE.r + (front ? 0.34 : 0.2)
                : 0.5
        const go = v[0] * out[0] + v[2] * out[2],
          most = k === 0 ? 1.3 : k === 1 ? 1.2 : 0.8
        if (r < edge && step * DT < 2.8 && go < most) {
          const f = (k === 0 ? 7.5 : k === 1 ? 4.5 : 1.6) * DT
          v[0] += out[0] * f
          v[2] += out[2] * f
        }
        if (touch && p[1] < -0.1) {
          const f = 1 - 6 * DT
          for (let e = 0; e < 3; e++) {
            v[e] *= f
            w[e] *= f
          }
        }
      }
      // nothing may rest on the stone that is still to go
      if (held) {
        const r = Math.hypot(p[0], p[2]) || 1,
          f = 5.5 * DT
        v[0] += (r > 0.12 ? p[0] / r : out[0]) * f
        v[2] += (r > 0.12 ? p[2] / r : out[2]) * f
        v[1] -= 2 * DT
      }
      if (touch && !held) {
        const f = 1 - 1.6 * DT,
          g = 1 - 5.5 * DT
        for (let e = 0; e < 3; e++) {
          v[e] *= f
          w[e] *= g
        }
      }
      const wl = Math.hypot(...w),
        lim = 26
      if (wl > lim) for (let e = 0; e < 3; e++) w[e] *= lim / wl
      for (let e = 0; e < 3; e++) p[e] += v[e] * DT
      const [x, y, z, u] = q,
        e = DT / 2
      q[0] += e * (w[0] * u + w[1] * z - w[2] * y)
      q[1] += e * (w[1] * u + w[2] * x - w[0] * z)
      q[2] += e * (w[2] * u + w[0] * y - w[1] * x)
      q[3] += e * (-w[0] * x - w[1] * y - w[2] * z)
      const l = Math.hypot(...q)
      for (let e = 0; e < 4; e++) q[e] /= l
      still = Math.hypot(...v) < 0.05 && wl < 0.35 && touch > 2 && !held ? still + 1 : 0
      if (still > 24) {
        n = step
        break
      }
      n = step
    }
    if (again < 6 && (p[1] > 0.36 || (k < 2 && n > T / DT - 3))) continue
    path.push(...p, ...q)
    b.path = path
    b.end = b.t0 + (n + 1) * DT
    longest = Math.max(longest, n * DT)
    // The piece joins the heap: every corner and the middle raise the ground under
    // them a little less than their own height.
    const lift = (x, y, z, r) => {
      for (let j = Math.floor((z - r + S) / cell); j <= (z + r + S) / cell; j++)
        for (let i2 = Math.floor((x - r + S) / cell); i2 <= (x + r + S) / cell; i2++)
          if (i2 >= 0 && j >= 0 && i2 < m && j < m) {
            const o = j * m + i2,
              d = Math.hypot((i2 + 0.5) * cell - S - x, (j + 0.5) * cell - S - z)
            if (d <= r && y > heap[o] && y < 0.34 && y - heap[o] < 0.5) heap[o] = Math.max(heap[o], y)
          }
    }
    if (p[1] > 0.45) high++
    const pts = corners.map((cr) => {
      rot(q, cr, c)
      return [p[0] + c[0], p[1] + c[1], p[2] + c[2]]
    })
    for (const a1 of pts)
      for (const s of [0, 0.3, 0.6])
        lift(mix(a1[0], p[0], s + 0.1), mix(a1[1], p[1], s) - 0.004, mix(a1[2], p[2], s + 0.1), cell * 1.2)
    Math.hypot(p[0], p[2]) < TABLE.r ? onTable++ : onFloor++
    if (again) more++
    break
  }
// 4b. A rest waits until the last piece of its bout lies still, so nothing hangs
// in the air when the story stops there.
let shift = 0
PLAN.bouts.forEach((_, k) => {
  const g = bodies.filter((b) => b.bout === k),
    late = Math.max(...g.map((b) => b.end)) + 0.12 - rests[k + 1]
  for (const b of g) b.t0 += shift
  shift += Math.max(0, late)
  rests[k + 1] += shift
})
// 5. Write: for each piece its first moment, the number of samples and where they start; then all samples.
const total = bodies.reduce((s, b) => s + b.path.length / 7, 0),
  pos = new Uint16Array(total * 4),
  quat = new Int16Array(total * 4),
  R = 3.4,
  starts = []
let o = 0
for (const b of bodies) {
  starts.push([+b.t0.toFixed(4), b.path.length / 7, o])
  let last = [0, 0, 0, 1]
  for (let s = 0; s < b.path.length; s += 7) {
    const P = b.path.slice(s, s + 3),
      Q = b.path.slice(s + 3, s + 7),
      sg = Q[0] * last[0] + Q[1] * last[1] + Q[2] * last[2] + Q[3] * last[3] < 0 ? -1 : 1
    for (let e = 0; e < 3; e++)
      pos[o * 4 + e] = Math.max(0, Math.min(65535, Math.round(((P[e] + R) / (2 * R)) * 65535)))
    for (let e = 0; e < 4; e++) {
      quat[o * 4 + e] = Math.round(Q[e] * sg * 32767)
      last[e] = Q[e] * sg
    }
    o++
  }
}
mkdirSync(`${W}raw`, { recursive: true })
writeFileSync(`${W}raw/${name}-fall.bin`, Buffer.concat([Buffer.from(pos.buffer), Buffer.from(quat.buffer)]))
writeFileSync(
  `${W}raw/${name}-fall.json`,
  JSON.stringify({
    meta: { fps: FPS, range: R, rests: rests.map((r) => +r.toFixed(3)), starts },
    meshes: {
      paths: {
        attributes: {
          at: { kind: 'u16', size: 4, count: total, at: 0 },
          turn: { kind: 'u16', size: 4, count: total, at: pos.byteLength },
        },
      },
    },
  }),
)
console.log(
  name,
  bodies.length,
  'pieces,',
  total,
  'samples, longest',
  longest.toFixed(2),
  's, rests',
  rests.map((r) => r.toFixed(1)).join(' '),
  '| on the table',
  onTable,
  'on the floor',
  onFloor,
  'too high',
  high,
  'struck again',
  more,
)
