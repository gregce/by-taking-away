// Does anything on the page flash more than 3 times in a second (WCAG 2.3.1)?
// A flash is a pair of opposing changes of the relative luminance by 10% or more, where the darker picture is below
// .8. It counts when more than 3 of them happen within 1 second on a quarter or more of any field of 341x256 points.
// A field turns when a quarter of its spots turn the same way within 4 pictures. When half as many or more turn the
// other way at that moment, something moves there, and this tool leaves it out. It does not look at flashes of strong
// red, which WCAG counts too. So it is no certified test.
//
// Usage:  npx vite --config tools/still.config.js, and beside it:
//         node tools/flash.mjs [seconds forward] [seconds back] [first step] [last step]
import { openBrowser } from './browser.mjs'
const [fwd = 60, back = 40] = process.argv.slice(2, 4).map(Number),
  [one, two] = process.argv.slice(4),
  b = await openBrowser()
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 810 } })
  await p.addInitScript(() => {
    window.keepPicture = true
  })
  await p.goto(`${process.env.BASE ?? 'http://localhost:5182'}/?q=low`)
  await p.waitForFunction(() => window.essay?.stage.ready, null, { timeout: 40000 })
  await p.waitForTimeout(1500)
  const run = (from, to, seconds) =>
    p.evaluate(
      async ([from, to, seconds]) => {
        // Every spot remembers its last bright and dark moment. A change by .1 in the other direction is a turn. When a
        // quarter of a field of 341x256 points turns to bright within 4 pictures, the field turns,
        // and the same for dark. When about as many spots turn the other way at the same moment, something moves there
        // and nothing flashes. More than 6 turns in the other direction within 1 second are more than 3 flashes.
        const W = 240,
          H = 135,
          N = W * H,
          bw = 57,
          bh = 43,
          quarter = (bw * bh) / 4,
          c = document.createElement('canvas')
        c.width = W
        c.height = H
        const g = c.getContext('2d', { willReadFrequently: true }),
          lin = Float32Array.from({ length: 256 }, (_, i) => {
            const v = i / 255
            return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
          })
        const xs = [],
          up = new Uint32Array((W + 1) * (H + 1)),
          down = new Uint32Array((W + 1) * (H + 1)),
          hi = new Float32Array(N),
          lo = new Float32Array(N),
          dir = new Int8Array(N),
          when = new Int32Array(N).fill(-99),
          out = {},
          most = {},
          src = document.getElementById('stage'),
          E = window.essay
        for (let y = 0; y + bh <= H; y += 4) for (let x = 0; x + bw <= W; x += 4) xs.push({ x, y, sign: 0, turns: [] })
        const field = (s, f) =>
          (s[(f.y + bh) * (W + 1) + f.x + bw] -
            s[f.y * (W + 1) + f.x + bw] -
            s[(f.y + bh) * (W + 1) + f.x] +
            s[f.y * (W + 1) + f.x]) /
          quarter
        let frames = 0,
          first = null
        const place = (i) => (i < E.STEPS.length ? E.line.place(i, 0) : E.line.place(E.STEPS.length - 1, 1)),
          a = place(from),
          z = place(to)
        await Promise.all(
          [
            'cat',
            'dust',
            'room',
            'chalk',
            'bricks',
            'parts',
            'ghost',
            'extras',
            'back',
            'fronts',
            'heaps',
            'wear',
            'lie',
          ].map((k) => E.stage.load(k)),
        )
        scrollTo({ top: a, behavior: 'instant' })
        await new Promise((r) => setTimeout(r, 1500))
        return await new Promise((done) => {
          const step = (ms) => {
            first ??= ms
            const t = (ms - first) / 1000,
              u = Math.min(1, t / seconds)
            scrollTo({ top: a + (z - a) * u, behavior: 'instant' })
            g.drawImage(src, 0, 0, W, H)
            const d = g.getImageData(0, 0, W, H).data
            frames++
            for (let y = 0, i = 0; y < H; y++) {
              let p = 0,
                m = 0
              for (let x = 0; x < W; x++, i++) {
                const L = 0.2126 * lin[d[i * 4]] + 0.7152 * lin[d[i * 4 + 1]] + 0.0722 * lin[d[i * 4 + 2]]
                if (frames === 1) hi[i] = lo[i] = L
                if (dir[i] >= 0) {
                  if (L > hi[i]) hi[i] = L
                  else if (hi[i] - L >= 0.1 && L < 0.8) {
                    dir[i] = -1
                    lo[i] = L
                    when[i] = frames
                  }
                } else if (L < lo[i]) lo[i] = L
                else if (L - lo[i] >= 0.1 && lo[i] < 0.8) {
                  dir[i] = 1
                  hi[i] = L
                  when[i] = frames
                }
                if (dir[i] === 0 && L - lo[i] >= 0.1) {
                  dir[i] = 1
                  when[i] = frames
                }
                if (frames - when[i] < 4) dir[i] > 0 ? p++ : m++
                const o = (y + 1) * (W + 1) + x + 1
                up[o] = up[o - W - 1] + p
                down[o] = down[o - W - 1] + m
              }
            }
            const id = E.STEPS[Math.floor(E.line.position(scrollY) + 0.001)].id
            for (const f of xs) {
              const P = field(up, f),
                M = field(down, f),
                part = Math.max(P, M) / 4
              if (!(most[id] >= part)) most[id] = +part.toFixed(3)
              const s = P >= 1 && P > 2 * M ? 1 : M >= 1 && M > 2 * P ? -1 : 0
              if (s && f.sign !== s) {
                f.sign = s
                f.turns.push(t)
                ;(f.log ??= []).push(`${t.toFixed(2)}${s > 0 ? '+' : '-'}${(Math.max(P, M) / 4).toFixed(2)}`)
                while (f.turns[0] <= t - 1) f.turns.shift()
                if (!(out[id]?.turns >= f.turns.length))
                  out[id] = {
                    turns: f.turns.length,
                    at: `${f.x * 6},${f.y * 6}`,
                    t: +t.toFixed(1),
                    how: f.log.slice(-f.turns.length).join(' '),
                  }
              }
            }
            if (t < seconds + 2.5) requestAnimationFrame(step)
            else {
              const r = Object.entries(out).sort((p, q) => q[1].turns - p[1].turns)
              done({
                perSecond: +(frames / t).toFixed(0),
                'turns in a second (7 are too many)': r.map(([k, v]) => `${k} ${v.turns}`).join(', '),
                'most of a field that turns at once (.25 counts)': Object.entries(most)
                  .sort((p, q) => q[1] - p[1])
                  .slice(0, 12)
                  .map(([k, v]) => `${k} ${v}`)
                  .join(', '),
                worst: r.slice(0, 3),
              })
            }
          }
          requestAnimationFrame(step)
        })
      },
      [from, to, seconds],
    )
  const at = (id, other) => (id ? p.evaluate((id) => window.essay.STEPS.findIndex((s) => s.id === id), id) : other),
    a = await at(one, 0),
    z = (await at(two, await p.evaluate(() => window.essay.STEPS.length - 1))) + 1
  for (const [way, from, to, seconds] of [
    ['forward', a, z, fwd],
    ['back', z, a, back],
  ]) {
    if (!seconds) continue
    const found = await run(from, to, seconds)
    console.log(way, JSON.stringify(found))
    if (found.worst[0]?.[1].turns > 6) process.exitCode = 1
  }
} finally {
  await b.close()
}
