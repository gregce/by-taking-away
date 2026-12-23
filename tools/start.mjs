// How the page starts, also in the hard cases: when each line of the first screen shows, and whether it jumps
// after that. A line that fades in glides up a little on its way (half a letter), and that is no jump.
// It opens the built page. It ends with an error when a line jumps or when the page reports an error.
//
// Usage:  npm run build, then npx vite preview --port 5184, and beside it:
//         [ENGINE=webkit] node tools/start.mjs [address] [case,case]
import { openBrowser } from './browser.mjs'
const [, , url = 'http://localhost:5184/', only] = process.argv,
  kind = process.env.ENGINE ?? 'chromium',
  b = await openBrowser(process.env.ENGINE),
  wait = (ms) => new Promise((r) => setTimeout(r, ms))
const MAIN = /assets\/index-[\w-]+\.js/,
  STONE = /assets\/sit-stone\.bin/,
  late = (p, what, ms) =>
    p.route(what, async (r) => {
      await wait(ms)
      await r.continue().catch(() => 0)
    })
const watch = () => {
  const log = (window.film = [])
  let was = ''
  const look = () => {
    const root = document.documentElement,
      main = document.querySelector('main')
    if (main) {
      const m = +getComputedStyle(main).opacity,
        row = []
      for (const w of document.querySelectorAll('.words')) {
        const cs = getComputedStyle(w),
          o = m * +cs.opacity
        if (o < 0.02 || cs.visibility === 'hidden') continue
        for (const e of w.children) {
          if (e.matches('.alt, .picture')) continue
          const q = e.getBoundingClientRect(),
            es = getComputedStyle(e),
            v = o * +es.opacity
          if (q.width < 3 || v < 0.02 || q.bottom < 0 || q.top > innerHeight) continue
          row.push([
            `${w.parentElement.id}/${e.tagName}${[...w.children].indexOf(e)}`,
            Math.round(q.left),
            Math.round(q.top),
            Math.round(q.width),
            +v.toFixed(2),
          ])
        }
      }
      const s = JSON.stringify([root.className, row])
      if (s !== was) {
        was = s
        log.push([Math.round(performance.now()), root.className, row])
      }
    }
    requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
}
const CASES = {
  plain: { secs: 3.5, does: (p) => late(p, STONE, 700) },
  phone: { size: [390, 844], secs: 3.5, does: (p) => late(p, STONE, 700) },
  low: { size: [844, 390], secs: 3.5, does: (p) => late(p, STONE, 700) },
  'script comes after 3.5 s': { secs: 6.5, does: (p) => late(p, MAIN, 3500) },
  'script comes after 7.5 s': { secs: 10.5, does: (p) => late(p, MAIN, 7500) },
  'script is missing': { secs: 2, does: (p) => p.route(MAIN, (r) => r.abort()) },
  'no 3D': {
    secs: 3,
    does: (p) =>
      p.addInitScript(() => {
        const g = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = function (k, ...a) {
          return /webgl/.test(k) ? null : g.call(this, k, ...a)
        }
      }),
  },
  'picture after 6 s': { secs: 9, does: (p) => late(p, STONE, 6000) },
  'picture after 6 s, reader scrolls on': {
    secs: 9,
    does: (p) => late(p, STONE, 6000),
    then: async (p) => {
      await wait(3600)
      await p.mouse.wheel(0, 900)
    },
  },
  'picture fails': { secs: 4, does: (p) => p.route(STONE, (r) => r.abort()) },
  'reload in the middle': {
    secs: 3.5,
    does: async (p) => {
      await p.goto(url)
      await p.waitForFunction(() => window.essay?.stage.ready)
      await p.evaluate(() => essay.go('how-big', 0.6))
      await wait(900)
    },
    reload: true,
  },
}
const jobs = Object.entries(CASES).filter(([k]) => !only || only.split(',').some((o) => k.includes(o)))
await Promise.all(
  [0, 1, 2, 3].map(async () => {
    for (let j; (j = jobs.shift());) {
      const [name, { size = [1440, 810], secs, does, then, reload }] = j,
        p = await b.newPage({ viewport: { width: size[0], height: size[1] } }),
        bad = []
      p.on('pageerror', (e) => bad.push(e.message.slice(0, 120)))
      await does(p)
      await p.addInitScript(watch)
      reload ? await p.reload({ waitUntil: 'commit' }) : await p.goto(url, { waitUntil: 'commit' })
      if (then) then(p)
      await wait(secs * 1000)
      const film = await p.evaluate(() => window.film),
        says = []
      let base = {},
        state = null,
        moved = {}
      for (const [t, cls, row] of film) {
        const mode = cls.includes('flat') ? 'flat' : 'stage'
        if (mode !== state) {
          if (Object.keys(base).length || state) says.push(`${t} ms ${state} -> ${mode}`)
          state = mode
          base = {}
        }
        for (const [k, x, y, w, seen] of row) {
          if (!base[k]) {
            base[k] = [x, y, w, seen]
            says.push(`${t} ms ${k}`)
          } else if (base[k][3] < seen && y <= base[k][1] && base[k][1] - y < 16) {
            base[k] = [x, y, w, seen]
          } else {
            const d = Math.max(Math.abs(x - base[k][0]), Math.abs(y - base[k][1]), Math.abs(w - base[k][2]))
            if (d > (moved[k] ?? 1)) moved[k] = d
          }
        }
      }
      const end = film.at(-1),
        seen = [...new Set(end[2].map((r) => r[0].split('/')[0]))]
      const short = []
      for (const s of says) {
        const last = short.at(-1),
          [a, , c] = s.split(' ')
        if (last && c?.includes('/') && last[1] === c.split('/')[0]) last[2].push(c.split('/')[1])
        else short.push(c?.includes('/') ? [a, c.split('/')[0], [c.split('/')[1]]] : [s])
      }
      const when = short.map((q) => (q.length === 1 ? q[0] : `${q[0]} ms ${q[1]}: ${q[2].join(' ')}`)),
        jumps = Object.keys(moved).length ? JSON.stringify(moved) : 'nothing',
        errors = bad.length ? [`ERRORS ${bad.join(' / ')}`] : []
      if (errors.length || jumps !== 'nothing') process.exitCode = 1
      console.log(
        [kind, name, ...when, `moved: ${jumps}`, `at the end "${end[1]}" shows ${seen.join(', ')}`, ...errors].join(
          ' | ',
        ),
      )
      await p.close()
    }
  }),
)
await b.close()
