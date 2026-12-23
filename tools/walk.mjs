// Walks through the page and takes a still picture of every step, 3 at a time.
//
// Usage:  npx vite --config tools/still.config.js, and beside it:
//         node tools/walk.mjs <out folder> <width>x<height>[@scale] [step or step:part,...]
//         A part goes from 0 to 1 within the step, and 1.5 is half way to the next one.
//         Example: node tools/walk.mjs work/walk 1440x900 y2006,carve:.5
import { openBrowser } from './browser.mjs'
const [out, size, which] = process.argv.slice(2),
  [, width, height, scale] = size.match(/(\d+)x(\d+)(?:@([\d.]+))?/).map(Number),
  base = process.env.BASE ?? 'http://localhost:5182'
const b = await openBrowser(),
  seen = new Set()
const open = async () => {
  const p = await b.newPage({
      viewport: { width, height },
      deviceScaleFactor: scale || 1,
      hasTouch: width < 600,
      isMobile: width < 600,
    }),
    say = (t) => {
      if (!seen.has(t)) {
        seen.add(t)
        console.log(t)
      }
    }
  p.on(
    'console',
    (m) =>
      ['error', 'warning'].includes(m.type()) &&
      !/favicon/.test(m.location().url + m.text()) &&
      say(`${m.type()} ${m.text().slice(0, 500)}`),
  )
  p.on('pageerror', (e) => say(`page error ${e.message.slice(0, 500)}`))
  await p.goto(base + '/' + (process.env.QUERY ?? ''))
  await p.waitForFunction(() => window.essay, null, { timeout: 12000 })
  return p
}
try {
  const first = await open(),
    ids = await first.evaluate(() => essay.STEPS.map((s) => s.id)),
    jobs = which ? which.split(',') : [...ids],
    pages = [first, ...(await Promise.all(Array.from({ length: Math.min(2, jobs.length - 1) }, open)))]
  await Promise.all(
    pages.map(async (p) => {
      for (let j; (j = jobs.shift());) {
        const [id, part] = j.split(':')
        await p.evaluate(([i, u]) => essay.still(i, u), [id, part === undefined ? 0.98 : +part])
        await p.screenshot({
          path: `${out}/${String(ids.indexOf(id)).padStart(2, '0')}-${id}${part ? '-' + part : ''}.jpg`,
          type: 'jpeg',
          quality: 88,
        })
      }
    }),
  )
} finally {
  await b.close()
}
