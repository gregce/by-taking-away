// Plays the baked fall of the pieces. set(head) puts every piece where it is on its own way, forwards or back.
import { Quaternion, Vector3 } from 'three'
const q0 = new Quaternion(),
  q1 = new Quaternion(),
  p = new Vector3(),
  STILL = new Quaternion()

export class Fall {
  constructor(stone, pack) {
    const { at, turn } = pack.meshes.paths.attributes
    this.stone = stone
    this.fps = pack.meta.fps
    this.rests = pack.meta.rests
    this.starts = pack.meta.starts
    this.at = at.array
    this.turn = new Int16Array(turn.array.buffer)
    this.k = (2 * pack.meta.range) / 65535
    this.range = pack.meta.range
    this.t = null
    this.state = new Float32Array(stone.count).fill(-1)
    this.scale = new Float32Array(stone.count).fill(1)
  }
  /** Where piece i is at t. Returns false while it still stands in the block. */
  sample(i, t, at, turn) {
    const [t0, n, o] = this.starts[i],
      f = (t - t0) * this.fps
    if (f <= 0) return false
    const a = Math.min(n - 1, Math.floor(f)),
      b = Math.min(n - 1, a + 1),
      u = Math.min(1, f - a),
      A = (o + a) * 4,
      B = (o + b) * 4,
      { at: P, turn: Q, k, range: r } = this
    at.set(
      P[A] + (P[B] - P[A]) * u,
      P[A + 1] + (P[B + 1] - P[A + 1]) * u,
      P[A + 2] + (P[B + 2] - P[A + 2]) * u,
    ).multiplyScalar(k)
    at.x -= r
    at.y -= r
    at.z -= r
    q0.set(Q[A], Q[A + 1], Q[A + 2], Q[A + 3])
    q1.set(Q[B], Q[B + 1], Q[B + 2], Q[B + 3])
    turn.slerpQuaternions(q0.normalize(), q1.normalize(), u)
    return true
  }
  /** How many seconds each piece has been on its way at t. */
  own(t, out = new Float32Array(this.starts.length)) {
    this.starts.forEach(([t0, n], i) => {
      out[i] = Math.min((n - 1) / this.fps, Math.max(0, t - t0))
    })
    return out
  }
  /**
   * `t` is the second of the fall, and `own` is how many seconds each piece has been on its way.
   * `swept` from 0 to 1 takes the fallen pieces away, the first ones first. With `haste` they are
   * smaller in the air, and on the way forward they tumble less.
   */
  set({ t, own, flying, haste = 0, back }, swept = 0) {
    if (t === this.t && swept === this.swept && !flying) return
    this.t = t
    this.swept = swept
    const { stone, starts, fps, state } = this,
      turn = new Quaternion()
    for (let i = 0; i < stone.count; i++) {
      const [t0, n] = starts[i],
        all = (n - 1) / fps,
        on = own?.[i] ?? 0,
        gone = swept > 0 && on > 0 ? Math.min(1, Math.max(0, swept * 1.6 - ((i * 7919) % 100) / 166)) : 0,
        now = on <= 0 ? 0 : on >= all - 1e-4 ? 1e6 + gone : -1
      if (now >= 0 && now === state[i]) continue
      state[i] = now
      if (this.sample(i, t0 + on, p, turn)) {
        const rush = haste * Math.sin(Math.PI * Math.min(1, on / all)),
          s = (1 - gone) * (1 - (back ? 0.5 : 0.4) * rush)
        if (rush > 0 && !back) turn.slerp(STILL, 0.75 * rush)
        stone.put(i, p, turn, s <= 0.001 ? 0 : s)
      } else stone.put(i)
    }
    stone.update()
  }
}
