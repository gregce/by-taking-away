// Turns the scroll into numbers. Every step of the story says what the stage shows while its words stand still, and
// between 2 steps the numbers move from the one to the other. The same place on the page always gives the same numbers.
const ease = (u) => u * u * (3 - 2 * u),
  clamp = (v) => Math.min(1, Math.max(0, v))

export class Timeline {
  /** steps: [{ id, show: { key: value } }]. What a step does not say stays as it was. A value is 1 of these:
   *  3               the value that the step begins and ends with
   *  [0, 1]          it moves from 0 to 1 while the words stand still
   *  [0, 1, .3, .8]  the same, but only between 30 and 80 percent of that time. 2 equal places make a switch.
   *  [[.1, 0], [.5, 7]]  it is 0 at 10 percent and 7 at 50 percent
   *  A step with `cut` comes out of the dark: the lights go out, everything changes, and the lights come back.
   *  What stands under `phone` takes the place of the same things in a window that is taller than wide. */
  constructor(steps, base) {
    this.steps = steps
    this.keys = Object.keys(base)
    this.kinds = [false, true].map((phone) => {
      let last = { ...base }
      return steps.map((s) => {
        const row = {},
          show = phone ? { ...s.show, ...s.phone } : (s.show ?? {})
        for (const k of Object.keys(show)) if (!(k in base)) throw new Error(`${s.id} shows an unknown thing: ${k}`)
        for (const k of this.keys) {
          const v = show[k] ?? last[k]
          if (!Array.isArray(v)) row[k] = [[0, v]]
          else if (Array.isArray(v[0])) row[k] = v
          else
            row[k] = [
              [v[2] ?? 0, v[0]],
              [v[3] ?? 1, v[1]],
            ]
          last[k] = row[k][row[k].length - 1][1]
        }
        return row
      })
    })
    this.rows = this.kinds[0]
    this.from = steps.map(() => 0)
    this.to = steps.map(() => 0)
  }
  /** from[i] and to[i] are the scroll places between which the words of step i stand still. */
  measure(places, phone = false) {
    this.rows = this.kinds[+phone]
    places.forEach(([a, b], i) => {
      this.from[i] = a
      this.to[i] = Math.max(a, b)
    })
  }
  /** Where a scroll place is in the story: { i, u, moving }. moving means between step i and the next one. */
  find(y) {
    const { from, to } = this,
      n = from.length
    let i = 0
    while (i < n - 1 && y >= from[i + 1]) i++
    if (y <= to[i] || i === n - 1)
      return { i, u: to[i] > from[i] ? clamp((y - from[i]) / (to[i] - from[i])) : 1, moving: false }
    return { i, u: clamp((y - to[i]) / (from[i + 1] - to[i] || 1)), moving: true }
  }
  /** The scroll place of what `find` gave, also after the page got other sizes. */
  back({ i, u, moving }) {
    const { from, to } = this
    return moving ? to[i] + (from[i + 1] - to[i]) * u : from[i] + (to[i] - from[i]) * u
  }
  /** A single number for a place in the story: 3.25 = half way through step 3, 3.75 = half way from there to step 4. */
  position(y) {
    const p = this.find(y)
    return p.i + (p.moving ? 0.5 + p.u * 0.5 : p.u * 0.5)
  }
  /** The scroll place of a step, u from 0 to 1 through its hold. */
  place(i, u) {
    return this.from[i] + (this.to[i] - this.from[i]) * u
  }
  /** All numbers at a position. */
  read(pos, out) {
    const n = this.rows.length,
      i = Math.min(n - 1, Math.max(0, Math.floor(pos))),
      f = clamp(pos - i),
      a = this.rows[i],
      b = this.rows[Math.min(n - 1, i + 1)],
      w = clamp(f * 2 - 1),
      cut = this.steps[Math.min(n - 1, i + 1)].cut,
      go = cut ? (w < 0.5 ? 0 : 1) : ease(w)
    for (const k of this.keys) {
      // the word on the wall is this one, then none, then the next one, so it never
      // stands among the words of the other step
      const p = a[k]
      if (f >= 0.5) {
        const x = p[p.length - 1][1]
        const y = b[k][0][1]
        out[k] = k === 'year' ? (x === y || w < 0.4 ? x : w > 0.6 ? y : 0) : x + (y - x) * go
        continue
      }
      const u = f * 2
      let j = 0
      while (j < p.length - 1 && u >= p[j + 1][0]) j++
      const [at, x] = p[j],
        q = p[j + 1]
      out[k] = q && q[0] > at ? x + (q[1] - x) * clamp((u - at) / (q[0] - at)) : x
    }
    if (cut && f >= 0.5) out.dark = Math.max(out.dark, clamp(Math.min(w, 1 - w) * 2.5))
    return out
  }
}
