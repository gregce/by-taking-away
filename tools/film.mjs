// Films a part of the page, e.g. for the README. It stops the page's clock and moves it by hand, 1 picture at a time.
// So the film is smooth however busy the computer is, and it never misses a picture.
//
// Usage:  npx vite --config tools/still.config.js, and beside it:
//         node tools/film.mjs <out.webp> <width of the film> <pictures a second> <part>...
//         A part is <step:place>,<step:place>,<seconds>. It scrolls from the first place to the second in that time.
//         Example: node tools/film.mjs work/carve.webp 960 15 stonecutter:.1,carve:.3,6 carve:.3,carve:.9,2
// Needs:  ffmpeg with libwebp
// WORDS=1 films the whole window with its words. Without it the film shows only the picture.
import { mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { openBrowser } from './browser.mjs'

const [out, width, rate, ...parts] = process.argv.slice(2),
  words = !!process.env.WORDS,
  size = words ? { width: 1280, height: 720 } : { width: 1000, height: 1180 },
  clip = words ? { x: 0, y: 0, ...size } : { x: 0, y: 0, width: 1000, height: 800 },
  folder = `work/film/${out
    .split('/')
    .pop()
    .replace(/\.\w+$/, '')}`
mkdirSync(folder, { recursive: true })
for (const f of readdirSync(folder)) if (/^\d+\.jpg$/.test(f)) rmSync(`${folder}/${f}`)

const b = await openBrowser()
let n = 0
try {
  const p = await b.newPage({ viewport: size, deviceScaleFactor: 1.5 })
  p.on('pageerror', (e) => console.log('page error', e.message))
  await p.clock.install()
  await p.goto(`${process.env.BASE ?? 'http://localhost:5182'}/?q=high`)
  await p.waitForFunction(() => window.essay, null, { timeout: 15000 })
  await p.addStyleTag({
    content: words ? '#sound { display: none }' : 'main > *, main::before, #sound { visibility: hidden !important }',
  })
  await p.evaluate(() =>
    Promise.all(
      ['ghost', 'dust', 'chalk', 'bricks', 'parts', 'extras', 'back', 'fronts', 'heaps', 'wear', 'lie'].map((k) =>
        essay.stage.load(k),
      ),
    ),
  )
  const place = (s) => {
      const [id, u] = s.split(':')
      return p.evaluate(
        ([id, u]) =>
          essay.line.place(
            essay.STEPS.findIndex((q) => q.id === id),
            u,
          ),
        [id, +(u ?? 0.5)],
      )
    },
    scroll = (y) =>
      p.evaluate((y) => {
        scrollTo({ top: y, behavior: 'instant' })
        dispatchEvent(new Event('scroll'))
      }, y)

  // Everything comes to rest at the first place before the film begins.
  await scroll(await place(parts[0].split(',')[0]))
  await p.waitForTimeout(400)
  await p.clock.pauseAt(new Date(Date.now() + 60000))
  await p.clock.runFor(3000)

  const step = 1000 / +rate
  let due = 0
  for (const part of parts) {
    const [from, to, seconds] = part.split(','),
      a = await place(from),
      z = await place(to),
      count = Math.round(+seconds * +rate)
    for (let k = 1; k <= count; k++) {
      await scroll(a + ((z - a) * k) / count)
      due += step
      const ms = Math.round(due)
      due -= ms
      await p.clock.runFor(ms)
      await p.screenshot({ path: `${folder}/${String(n++).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 95, clip })
    }
  }
} finally {
  await b.close()
}

const made = spawnSync(
  'ffmpeg',
  [
    ['-y', '-v', 'error', '-framerate', rate, '-i', `${folder}/%04d.jpg`],
    ['-vf', `scale=${width}:-2:flags=lanczos,hqdn3d=1.2:1.2:3:3`],
    // libwebp keeps every picture whole. libwebp_anim stores only what changes, and its small errors pile up.
    ['-c:v', 'libwebp', '-quality', process.env.QUALITY ?? '50', '-compression_level', '6', '-loop', '0', out],
  ].flat(),
  { stdio: 'inherit' },
)
if (made.error) console.error(`ffmpeg did not start: ${made.error.message}`)
if (made.status !== 0) process.exit(1)
console.log(`${out}: ${n} pictures, ${(statSync(out).size / 1024 / 1024).toFixed(2)} MB`)
