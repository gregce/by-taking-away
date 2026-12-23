// Makes the still pictures of the page, 1 for each step, for browsers without WebGL.
//
// Usage:  npx vite --config tools/still.config.js, and beside it:
//         node tools/stills.mjs [step,step,...]
// Writes: public/stills/<step>.webp
import { mkdirSync, writeFileSync } from 'node:fs'
import { openBrowser } from './browser.mjs'
const base = process.env.BASE ?? 'http://localhost:5182',
  which = process.argv[2],
  WHEN = {
    title: 0.3,
    'a-year': 0.6,
    'near-the-end': 0.95,
    'start-again': 0.3,
    y2022: 0.5,
    'how-big': 0.56,
    messages: 0.6,
    hat: 0.4,
    stop: 0.62,
    fronts: 0.98,
  }
mkdirSync('public/stills', { recursive: true })
const b = await openBrowser()
const open = async (width, height, style) => {
  const p = await b.newPage({ viewport: { width, height } })
  p.on('pageerror', (e) => console.log('page error', e.message))
  await p.goto(base + '/?q=high')
  await p.waitForFunction(() => window.essay, null, { timeout: 15000 })
  await p.addStyleTag({ content: `main > *, main::before, #sound { visibility: hidden !important } ${style}` })
  return p
}
/** Packs a picture small, in the browser itself. */
const pack = (p, picture, type, quality) =>
  p
    .evaluate(
      async ([data, type, quality]) => {
        const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob()),
          c = new OffscreenCanvas(i.width, i.height)
        c.getContext('2d').drawImage(i, 0, 0)
        const out = new Uint8Array(await (await c.convertToBlob({ type, quality })).arrayBuffer())
        let s = ''
        for (let k = 0; k < out.length; k += 8192) s += String.fromCharCode(...out.subarray(k, k + 8192))
        return btoa(s)
      },
      [picture.toString('base64'), type, quality],
    )
    .then((s) => Buffer.from(s, 'base64'))
try {
  let all = 0
  const first = await open(1000, 1180, ''),
    ids = await first.evaluate(() => essay.STEPS.map((s) => s.id)),
    jobs = which ? which.split(',') : ids
  await Promise.all(
    [first, await open(1000, 1180, ''), await open(1000, 1180, '')].map(async (p) => {
      for (let id; (id = jobs.shift());) {
        await p.evaluate(([i, u]) => essay.still(i, u), [id, WHEN[id] ?? 0.98])
        const out = await pack(
          p,
          await p.screenshot({ clip: { x: 0, y: 0, width: 1000, height: 800 } }),
          'image/webp',
          0.8,
        )
        all += out.length
        writeFileSync(`public/stills/${id}.webp`, out)
      }
    }),
  )
  console.log(`${(all / 1024).toFixed(0)} KB`)
} finally {
  await b.close()
}
