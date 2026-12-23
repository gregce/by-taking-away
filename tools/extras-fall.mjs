// Works out how each of the 6 extras cracks loose, tips, falls, breaks and comes to rest, and adds the paths
// to its shapes. Every part is a stiff body with points on its skin and a distance field. They touch the table,
// the cat and each other. It tries many slightly different blows, and keeps the fall that looks best and ends in
// a good place.
//
// Usage:  node tools/extras-fall.mjs [tries]
// Reads:  work/extras-bodies.json and work/raw/extras-shape.*
// Writes: work/raw/extras.*
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
const W = `${fileURLToPath(new URL('..', import.meta.url))}work/`,
  { cat, extras, door } = JSON.parse(readFileSync(`${W}extras-bodies.json`)),
  tries = +(process.argv[2] ?? 1200),
  HANDS = 8
const G = 7.2,
  DT = 1 / 240,
  FPS = 60,
  TABLE = 0.86,
  FLOOR = -0.42,
  CRACK = 0.13,
  LONG = 3
// The reader stands 20 degrees to the right. A place is [across, near]: how far to the reader's right and how far
// toward the reader, from the middle of the table.
const C20 = Math.cos((20 * Math.PI) / 180),
  S20 = Math.sin((20 * Math.PI) / 180),
  across = (p) => p[0] * C20 - p[2] * S20,
  near = (p) => p[0] * S20 + p[2] * C20,
  world = ([a, y, n]) => [a * C20 + n * S20, y, -a * S20 + n * C20]
// For each: where its parts should lie, and which way a part should look: [part, a way in the part, the way it
// should point as across, up, near, weight].
// way = where it is struck to (degrees, 0 = to the reader, 90 = right).
const DOOR_OUT = [0.1045, 0, 0.9945],
  LEAF_OUT = [-0.616, 0, 0.788]
const PLAN = {
  tail: {
    to: [
      [0.36, -0.06],
      [0.5, -0.03],
      [0.57, 0.08],
    ],
    way: 125,
    more: 2,
  },
  leg: {
    to: [
      [-0.36, 0.1],
      [-0.5, 0.16],
    ],
    way: -50,
    turn: [[1, [-0.9, -0.22, 0.32], [-0.6, 0.2, 0.7], 0.3]],
  },
  umbrella: {
    to: [
      [0.5, -0.3],
      [0.4, -0.44],
    ],
    way: 125,
    more: 2,
    tall: true,
    turn: [[1, [0.255, 0.96, -0.12], [0.35, 0.5, 0.6], 0.7]],
  },
  door: {
    to: [
      [0.15, 0.57],
      [0.4, 0.42],
      [0.3, 0.17],
      [-0.25, 0.36],
      [0.26, 0.28],
    ],
    way: 80,
    more: 2,
    hard: true,
    rubble: 2,
    flip: [1, 8],
    turn: [
      [1, DOOR_OUT, [0, 1, 0.1], 3.5],
      [1, [0, 1, 0], [0.3, 0, -1], 0.7],
      [0, LEAF_OUT, [0, 1, 0.1], 3],
      [0, [0, 1, 0], [-0.3, 0, -1], 0.4],
    ],
  },
  sign: {
    to: [
      [-0.34, -0.2],
      [-0.44, -0.16],
      [-0.56, -0.08],
    ],
    way: -85,
    more: 2,
    tall: true,
    turn: [
      [1, [0.2, 0, 1], [0, 0.9, 0.4], 0.8],
      [2, [0.2, 0, 1], [0, 0.9, 0.4], 0.8],
    ],
  },
  hat: { more: 3, to: [[-0.36, 0.46]], way: -35, turn: [[0, [0.135, 1, 0.05], [-0.6, 0.05, 0.7], 2]] },
}
let seed = 1
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647,
  span = (a, b) => a + (b - a) * rnd()
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  sub = (a, b) => add(a, b, -1),
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  len = (a) => Math.hypot(...a),
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const rot = (q, v) => {
    const u = [q[0], q[1], q[2]],
      t = cross(u, v).map((x) => x * 2)
    return add(add(v, t, q[3]), cross(u, t))
  },
  back = (q, v) => rot([-q[0], -q[1], -q[2], q[3]], v)
const times = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
]
const about = (axis, a) => {
    const s = Math.sin(a / 2)
    return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(a / 2)]
  },
  inv3 = (m) => {
    const [a, b, c] = m,
      x = cross(b, c),
      y = cross(c, a),
      z = cross(a, b),
      d = dot(a, x)
    return [
      [x[0] / d, y[0] / d, z[0] / d],
      [x[1] / d, y[1] / d, z[1] / d],
      [x[2] / d, y[2] / d, z[2] / d],
    ]
  }

/** A distance field: value and slope at a place, or null far outside. */
class Field {
  constructor({ lo, h, dim, d }) {
    Object.assign(this, { lo, h, dim, d })
  }
  at(p) {
    const {
        lo,
        h,
        dim: [X, Y, Z],
        d,
      } = this,
      x = (p[0] - lo[0]) / h,
      y = (p[1] - lo[1]) / h,
      z = (p[2] - lo[2]) / h,
      i = Math.floor(x),
      j = Math.floor(y),
      k = Math.floor(z)
    if (i < 0 || j < 0 || k < 0 || i >= X - 1 || j >= Y - 1 || k >= Z - 1) return 9
    const u = x - i,
      v = y - j,
      w = z - k,
      o = (i * Y + j) * Z + k,
      a = Y * Z,
      m = (s) => (d[s] * (1 - w) + d[s + 1] * w) * (1 - v) + (d[s + Z] * (1 - w) + d[s + Z + 1] * w) * v
    return m(o) * (1 - u) + m(o + a) * u
  }
  /** No point within `size` of p can be inside. */
  clear(p, size) {
    const { lo, h, dim } = this,
      q = p.map((x, k) => Math.min(lo[k] + (dim[k] - 1.01) * h, Math.max(lo[k], x))),
      out = len(sub(p, q))
    return out > size || (out === 0 && this.at(p) > size + 0.01)
  }
  slope(p) {
    const e = this.h * 0.8,
      n = [0, 1, 2].map((k) => {
        const a = [...p],
          b = [...p]
        a[k] += e
        b[k] -= e
        return this.at(a) - this.at(b)
      }),
      l = len(n) || 1
    return n.map((x) => x / l)
  }
}
const stone = new Field(cat),
  M = 2600
for (const e of extras) {
  e.bodies.forEach((b, k) => {
    if (k >= (PLAN[e.key].rubble ?? 9)) {
      b.points = b.points.slice(0, 48)
      b.rubble = true
    }
    b.field = new Field(b)
    b.mass = b.volume * M
    b.size = Math.max(...b.points.map(len))
  })
  const mass = e.bodies.reduce((s, b) => s + b.mass, 0),
    at = e.bodies.reduce((s, b) => add(s, b.at, b.mass / mass), [0, 0, 0]),
    I = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ]
  for (const b of e.bodies) {
    const r = sub(b.at, at)
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) I[i][j] += b.inertia[i][j] * M + b.mass * ((i === j ? dot(r, r) : 0) - r[i] * r[j])
  }
  e.whole = { at, mass, inv: inv3(I), points: e.bodies.flatMap((b) => b.points.map((p) => add(sub(b.at, at), p))) }
  e.whole.size = Math.max(...e.whole.points.map(len))
  for (const b of e.bodies) b.inv = inv3(b.inertia.map((r) => r.map((x) => x * M + 1e-9)))
}
const spin = (b, v) =>
  rot(
    b.q,
    b.inv.map((r) => dot(r, back(b.q, v))),
  ) // the turn that a push gives
const speed = (b, c) => add(b.v, cross(b.w, c)),
  hit = (b, c, J) => {
    b.v = add(b.v, J, 1 / b.mass)
    b.w = add(b.w, spin(b, cross(c, J)))
  }

/** 1 fall. others = extras that still stand or that already lie: [{ field, at, p, q }]. */
function fall(e, others, blow) {
  const out = [Math.sin(blow.way), 0, Math.cos(blow.way)],
    axis = [out[2], 0, -out[0]],
    pivot = add(e.joint, out, blow.arm),
    keep = e.bodies.map(() => []),
    hits = [],
    w = e.whole
  const live = { ...w, p: [...w.at], q: [0, 0, 0, 1], v: [0, 0, 0], w: [0, 0, 0] }
  let bodies = null,
    still = 0,
    broke = 0,
    touch = 0,
    bad = 0
  const note = () =>
    e.bodies.forEach((b, i) => {
      const s = bodies?.[i]
      keep[i].push(...(s ? s.p : add(live.p, rot(live.q, sub(b.at, w.at)))), ...(s ? s.q : live.q))
    })
  // It cracks: a jump of 1 hair, a short stop, and then it tips over the edge of the break.
  let angle = 0,
    turn = 0.32
  const r = sub(w.at, pivot),
    R = len(r),
    start = 0.012
  const pose = (a) => {
    live.q = about(axis, a)
    live.p = add(pivot, rot(live.q, r))
  }
  let t = 0,
    step = 0
  const beat = () => {
    if (step % (240 / FPS) === 0) note()
    step++
    t += DT
  }
  while (t < CRACK) {
    const u = Math.min(1, t / 0.035)
    pose(start * u * (2 - u))
    beat()
  }
  angle = start
  while (angle < blow.free && t < CRACK + 0.8) {
    const h = rot(about(axis, angle), r)
    turn += ((G * Math.max(dot(h, out) * 1 + 0.012, 0.012)) / (R * R * 1.45)) * DT
    angle += turn * DT
    pose(angle)
    beat()
  }
  live.w = axis.map((x) => x * turn)
  live.v = add(cross(live.w, sub(live.p, pivot)), out, blow.kick)
  live.v[1] += blow.lift
  live.w = add(live.w, [span(-1, 1), span(-1.4, 1.4), span(-1, 1)], blow.wild)
  const free = t
  for (; t < LONG;) {
    if (!bodies && blow.early) {
      // the blow itself breaks it, and each part flies its own way
      broke = t
      bodies = e.bodies.map((b, i) => {
        const c = rot(live.q, sub(b.at, w.at)),
          p = add(live.p, c),
          { reach, lift, flip, wild } = blow.early[i],
          [a, n] = blow.to[i],
          push = world([(a - across(p)) * reach[0], lift, (n - near(p)) * reach[1]])
        return { ...b, home: b.at, p, q: [...live.q], v: push, w: add(wild, [-DOOR_OUT[2], 0, DOOR_OUT[0]], flip) }
      })
    }
    const all = bodies ?? [live],
      grace = Math.min(1, (t - free) / 0.12)
    let hard = 0
    touch = 0
    for (const b of all) {
      b.v[1] -= G * DT
      const wide = b.size ?? w.size
      b.near = others.filter((x) => len(sub(x.p, b.p)) < x.size + wide)
      b.mates =
        bodies && !(blow.early && t - broke < 0.14) && !b.rubble
          ? all.filter((x) => x !== b && !x.rubble && len(sub(x.p, b.p)) < x.size + b.size)
          : []
    }
    for (const b of all) {
      const wide = b.size ?? w.size
      b.away = stone.clear(b.p, wide)
      b.idle = b.away && b.p[1] > wide && !b.near.length && !b.mates.length
    }
    for (let pass = 0; pass < 3; pass++)
      for (const b of all)
        if (!b.idle)
          for (const c0 of b.points) {
            const c = rot(b.q, c0),
              p = add(b.p, c)
            let n = null,
              deep = 0,
              o = null,
              slip = 0.62,
              co = null
            const base = Math.hypot(p[0], p[2]) < TABLE ? 0 : FLOOR
            if (p[1] < base) {
              n = [0, 1, 0]
              deep = base - p[1]
            } else {
              let d = b.away ? 9 : stone.at(p)
              if (d < 0.002) {
                deep = (0.002 - d) * grace
                n = stone.slope(p)
                slip = 0.15
                if (pass === 0 && d < -0.02) bad++
              } else
                for (const x of b.near) {
                  const a = p[0] - x.p[0],
                    u = p[1] - x.p[1],
                    f = p[2] - x.p[2]
                  if (a * a + u * u + f * f > x.size * x.size) continue
                  const q = back(x.q, [a, u, f])
                  d = x.field.at(add(q, x.at))
                  if (d < 0) {
                    deep = -d * grace
                    n = rot(x.q, x.field.slope(add(q, x.at)))
                    slip = 0.5
                    break
                  }
                }
              if (!n)
                for (const x of b.mates) {
                  const a = p[0] - x.p[0],
                    u = p[1] - x.p[1],
                    f = p[2] - x.p[2]
                  if (a * a + u * u + f * f > x.size * x.size) continue
                  const q = back(x.q, [a, u, f])
                  d = x.field.at(add(q, x.home))
                  if (d < 0) {
                    deep = -d
                    n = rot(x.q, x.field.slope(add(q, x.home)))
                    o = x
                    co = sub(p, x.p)
                    break
                  }
                }
            }
            if (!n) continue
            const v = o ? sub(speed(b, c), speed(o, co)) : speed(b, c),
              vn = dot(v, n),
              cn = cross(c, n),
              kn = 1 / b.mass + dot(cn, spin(b, cn)) + (o ? 1 / o.mass + dot(cross(co, n), spin(o, cross(co, n))) : 0)
            touch++
            if (-vn > hard && n[1] > 0.7) hard = -vn
            const j = Math.max(0, (Math.min(0.5, deep * 14) + (vn < -0.6 ? -vn * 0.2 : 0) - vn) / kn) * 0.7,
              s = add(v, n, -vn),
              sl = len(s) || 1,
              side = s.map((x) => x / sl),
              cs = cross(c, side),
              ks = 1 / b.mass + dot(cs, spin(b, cs)),
              J = add(
                n.map((x) => x * j),
                side,
                -Math.min((sl / ks) * 0.7, j * slip),
              )
            if (!isFinite(j)) continue
            hit(b, c, J)
            if (o)
              hit(
                o,
                co,
                J.map((x) => -x),
              )
          }
    if (hard > 0.8 && (!hits.length || t - hits.at(-1)[0] > 0.09)) hits.push([t, hard])
    if (!bodies && hard > 1.0 && e.bodies.length) {
      // the first hard knock on the table breaks it
      broke = t
      const loss = e.bodies.length > 1 ? 0.55 : 1
      bodies = e.bodies.map((b, i) => {
        const c = rot(live.q, sub(b.at, w.at)),
          far = len(c) || 1,
          s = {
            ...b,
            home: b.at,
            p: add(live.p, c),
            q: [...live.q],
            v: add(
              speed(live, c).map((x) => x * loss),
              c,
              (0.22 / far) * (e.bodies.length > 1),
            ).map((x, k) => x + (blow.apart[i]?.[k] ?? 0)),
            w: add(
              live.w.map((x) => x * loss),
              [span(-1, 1), span(-1, 1), span(-1, 1)],
              e.bodies.length > 1 ? 1.3 : 0,
            ),
          }
        return s
      })
    }
    let calm = true
    for (const b of all) {
      if (touch) {
        const late = Math.max(0, t - broke - 0.7) * 6,
          f = 1 - (0.9 + late) * DT,
          g = 1 - (3.2 + late * 2) * DT
        b.v = b.v.map((x) => x * f)
        b.w = b.w.map((x) => x * g)
      }
      const wl = len(b.w)
      if (wl > 22) b.w = b.w.map((x) => (x * 22) / wl)
      b.p = add(b.p, b.v, DT)
      const dq = times([...b.w, 0], b.q)
      b.q = b.q.map((x, k) => x + (dq[k] * DT) / 2)
      const l = Math.hypot(...b.q)
      b.q = b.q.map((x) => x / l)
      if (len(b.v) > 0.035 || wl > 0.25) calm = false
    }
    if (all.some((b) => b.p[1] < -0.05)) break
    beat()
    still = calm && touch > 2 ? still + 1 : 0
    if (still > 18 && bodies) break
  }
  note()
  return { keep, hits, broke, end: t, bodies: bodies ?? [], done: still > 18, bad, free }
}

const seen = (p) => [across(p), p[1] * 0.96 - near(p) * 0.26] // where the reader sees a place
const skin = (b) => b.points.map((c) => add(b.p, rot(b.q, c)))
function score(e, f, want, lain) {
  if (!f.done || !f.bodies.length) return 1e9
  let s = f.bad * 0.05
  const total = e.bodies.reduce((a, x) => a + x.volume, 0),
    here = f.bodies.map((b) => skin(b)),
    eyes = here.map((pts) => pts.map(seen))
  for (const [i, b] of f.bodies.entries()) {
    const pts = here[i],
      far = Math.max(...pts.map((p) => Math.hypot(p[0], p[2]))),
      low = Math.min(...pts.map((p) => p[1])),
      rubble = i >= (want.rubble ?? 9),
      size = rubble ? -0.7 : b.volume / total,
      to = want.to[i]
    if (low < -0.02) return 1e9
    s +=
      Math.hypot(across(b.p) - to[0], near(b.p) - to[1]) * (3 + size * 3) +
      b.p[1] * 2 +
      Math.max(0, Math.hypot(b.p[0], b.p[2]) - 0.62) * 20 +
      Math.max(0, far - 0.8) * 40 +
      Math.max(0, -low - 0.004) * 60
    for (const p of pts) {
      if (stone.at(p) < 0.012) s += 0.02
      if (near(p) > 0.18 && Math.abs(across(p) + 0.05) < 0.14) s += 0.06
    }
    // the lumps crumble to small chips, but not on top of the frame or the leaf
    if (rubble) {
      for (const o of f.bodies.filter((x) => !x.rubble))
        s += Math.max(0, 0.16 - Math.hypot(o.p[0] - b.p[0], o.p[2] - b.p[2])) * 25
      continue
    }
    // Bare table between 2 things, as the reader sees them. The parts of 1 thing may lie closer.
    for (const o of [...lain, ...eyes.slice(0, i).map((q) => ({ eye: q, own: true }))]) {
      const room = o.own && !want.hard ? 0.015 : 0.055
      let d = 9
      for (const a of eyes[i]) for (const c of o.eye) d = Math.min(d, (a[0] - c[0]) ** 2 + (a[1] - c[1]) ** 2)
      d = Math.sqrt(d)
      if (d < room) s += (room - d) * 14
    }
  }
  for (const [k, way, to, weight] of want.turn ?? []) {
    const t = world(to),
      l = len(t)
    s += weight * 0.6 * (1 - dot(rot(f.bodies[k].q, way), t) / l / len(way))
  }
  return s + Math.abs(f.end - 1.9) * 0.35 + Math.max(0, 2 - f.hits.length) * 0.1
}

/** Fall number n of extra i. The same number is always the same fall. */
function attempt(i, n, others, lain) {
  const e = extras[i],
    want = PLAN[e.key]
  seed = 1000 * (i + 1) + n * 17 + 5
  for (let k = 0; k < 4; k++) rnd()
  const blow = {
      to: want.to,
      early:
        want.flip &&
        want.to.map(() => ({
          reach: [span(1.5, 5), span(1, 2.8)],
          lift: span(0, 0.7),
          flip: span(...want.flip),
          wild: [span(-1, 1), span(-1, 1), span(-1, 1)],
        })),
      way: ((want.way + span(-40, 40)) * Math.PI) / 180,
      arm: e.key === 'hat' ? span(0.03, 0.06) : span(-0.005, 0.02),
      free: want.flip ? span(0.013, 0.05) : want.tall ? span(0.04, 0.35) : span(0.25, 0.75),
      kick: want.hard ? span(0.7, 2) : want.tall ? span(-0.2, 0.5) : span(0.1, 1.1),
      lift: span(-0.1, 0.5),
      wild: want.hard ? span(0.0, 0.5) : span(0.2, 2.2),
      apart: want.to.map(([a, n]) => {
        const t = world([a, 0, n]),
          v = span(0, want.hard ? 1.3 : 0.8),
          l = len(t)
        return [(t[0] / l) * v + span(-0.4, 0.4), span(0, want.hard ? 0.6 : 0.3), (t[2] / l) * v + span(-0.4, 0.4)]
      }),
    },
    f = fall(e, others, blow)
  return [score(e, f, want, lain), f]
}
/** What a falling extra meets: those that already lie, and those that still stand. */
function scene(i, lie) {
  const lies = lie
    .filter(([a, k]) => !extras[a].bodies[k].rubble)
    .map(([a, k, p, q]) => {
      const b = extras[a].bodies[k]
      return { points: b.points, field: b.field, at: b.at, p, q, size: b.size }
    })
  return [
    [
      ...lies,
      ...extras
        .slice(i + 1)
        .flatMap((x) => x.bodies.map((b) => ({ field: b.field, at: b.at, p: b.at, q: [0, 0, 0, 1], size: b.size }))),
    ],
    lies.map((b) => ({ eye: skin(b).map(seen) })),
  ]
}
if (!isMainThread) {
  // 1 of 8 hands: tries every 8th blow and says which was best
  parentPort.on('message', ({ i, lie }) => {
    const [others, lain] = scene(i, lie)
    let top = 1e9,
      best = 0
    for (let n = workerData; n < tries * (PLAN[extras[i].key].more ?? 1); n += HANDS) {
      const [s] = attempt(i, n, others, lain)
      if (s < top) {
        top = s
        best = n
      }
    }
    parentPort.postMessage([top, best])
  })
} else {
  const hands = Array.from(
      { length: HANDS },
      (_, k) => new Worker(new URL(import.meta.url), { workerData: k, argv: [String(tries)] }),
    ),
    lie = [],
    paths = []
  for (const [i, e] of extras.entries()) {
    const found = await Promise.all(
        hands.map(
          (h) =>
            new Promise((done, no) => {
              h.once('message', done)
              h.once('error', no)
              h.postMessage({ i, lie })
            }),
        ),
      ),
      [top, n] = found.sort((a, b) => a[0] - b[0])[0]
    if (top > 1e8) throw new Error(`${e.key} finds no place to lie`)
    const [, best] = attempt(i, n, ...scene(i, lie))
    best.bodies.forEach((b, k) => lie.push([i, k, b.p, b.q]))
    paths.push(best)
    console.log(
      e.key,
      'score',
      top.toFixed(2),
      'free',
      best.free.toFixed(2),
      'breaks at',
      best.broke.toFixed(2),
      'ends at',
      best.end.toFixed(2),
      'knocks',
      best.hits.map((h) => h[0].toFixed(2)).join(' '),
      'lies',
      best.bodies.map((b) => [across(b.p), b.p[1], near(b.p)].map((x) => x.toFixed(2)).join(',')).join(' | '),
    )
  }
  hands.forEach((h) => h.terminate())
  // Write the shapes and the paths into 1 file.
  const shape = JSON.parse(readFileSync(`${W}raw/extras-shape.json`)),
    bin = readFileSync(`${W}raw/extras-shape.bin`),
    RANGE = 1.3,
    all = paths.flatMap((p) => p.keep),
    total = all.reduce((s, k) => s + k.length / 7, 0),
    pos = new Uint16Array(total * 4),
    quat = new Uint16Array(total * 4),
    parts = []
  let o = 0
  extras.forEach((e, i) =>
    e.bodies.forEach((b, k) => {
      const path = paths[i].keep[k]
      parts.push({
        ...(b.rubble && { chip: 1 }),
        of: i,
        at: b.at.map((x) => +x.toFixed(5)),
        from: o,
        count: path.length / 7,
      })
      let last = [0, 0, 0, 1]
      for (let s = 0; s < path.length; s += 7, o++) {
        const Q = path.slice(s + 3, s + 7),
          sign = Q.reduce((a, x, n) => a + x * last[n], 0) < 0 ? -1 : 1
        last = Q.map((x) => x * sign)
        for (let n = 0; n < 3; n++)
          pos[o * 4 + n] = Math.round(Math.min(1, Math.max(0, (path[s + n] + RANGE) / (2 * RANGE))) * 65535)
        for (let n = 0; n < 4; n++) quat[o * 4 + n] = Math.round(((last[n] + 1) / 2) * 65535)
      }
    }),
  )
  const meta = {
    door,
    fps: FPS,
    range: RANGE,
    parts,
    extras: extras.map((e, i) => ({
      key: e.key,
      deep: e.deep.map((x) => +x.toFixed(3)),
      joint: e.joint.map((x) => +x.toFixed(4)),
      box: e.box.map((x) => +x.toFixed(4)),
      seconds: +paths[i].end.toFixed(3),
      hits: paths[i].hits.map(([t, v]) => [+t.toFixed(3), +v.toFixed(2)]),
    })),
  }
  shape.meta = meta
  shape.meshes.paths = {
    attributes: {
      at: { kind: 'u16', size: 4, count: total, at: bin.length },
      turn: { kind: 'u16', size: 4, count: total, at: bin.length + pos.byteLength },
    },
  }
  writeFileSync(`${W}raw/extras.bin`, Buffer.concat([bin, Buffer.from(pos.buffer), Buffer.from(quat.buffer)]))
  writeFileSync(`${W}raw/extras.json`, JSON.stringify(shape))
}
