// Scrolls through a part of the page as a reader does, and takes pictures on the way.
//
// Usage:  npx vite --config tools/still.config.js, and beside it:
//         node tools/live.mjs <out folder> <width>x<height>[@scale] <from step:part> <to step:part> <seconds> <pictures>
//         Example: node tools/live.mjs work/live 1440x900 carve:0 carve:1 6 24
// CALM=1 shows what a reader sees who asked the computer for less motion.
import { openBrowser } from './browser.mjs'
const [out, size, from, to, seconds, count] = process.argv.slice(2),
  [, width, height, scale] = size.match(/(\d+)x(\d+)(?:@([\d.]+))?/).map(Number),
  base = process.env.BASE ?? 'http://localhost:5182'
const b = await openBrowser()
try {
  const p = await b.newPage({
    viewport: { width, height },
    deviceScaleFactor: scale || 1,
    hasTouch: width < 600,
    isMobile: width < 600,
    reducedMotion: process.env.CALM ? 'reduce' : 'no-preference',
  })
  p.on(
    'console',
    (m) =>
      ['error', 'warning'].includes(m.type()) &&
      !/favicon/.test(m.location().url + m.text()) &&
      console.log(m.type(), m.text().slice(0, 400)),
  )
  p.on('pageerror', (e) => console.log('page error', e.message.slice(0, 400)))
  await p.goto(base + '/')
  await p.waitForFunction(() => window.essay, null, { timeout: 12000 })
  await p.evaluate(() =>
    Promise.all(
      ['ghost', 'dust', 'chalk', 'bricks', 'parts', 'extras', 'back', 'fronts', 'heaps', 'wear', 'lie'].map((k) =>
        essay.stage.load(k),
      ),
    ),
  )
  const at = (s) => {
      const [id, u] = s.split(':')
      return [id, +(u ?? 0.5)]
    },
    y = (s) =>
      p.evaluate(([id, u]) => {
        const i = essay.STEPS.findIndex((q) => q.id === id)
        return essay.line.place(i, u)
      }, at(s)),
    a = await y(from),
    z = await y(to)
  await p.evaluate((v) => scrollTo({ top: v, behavior: 'instant' }), a)
  await p.waitForTimeout(900)
  const start = Date.now()
  await p.evaluate(
    ([a, z, ms]) => {
      const t0 = performance.now(),
        f = () => {
          const t = Math.min(1, (performance.now() - t0) / ms)
          scrollTo({ top: a + (z - a) * t, behavior: 'instant' })
          if (t < 1) requestAnimationFrame(f)
        }
      f()
    },
    [a, z, seconds * 1000],
  )
  for (let k = 0; k < +count; k++) {
    const due = start + ((k + 0.5) * seconds * 1000) / +count
    await p.waitForTimeout(Math.max(0, due - Date.now()))
    await p.screenshot({ path: `${out}/live-${String(k).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 82 })
  }
} finally {
  await b.close()
}
