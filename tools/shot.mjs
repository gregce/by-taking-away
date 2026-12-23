// Takes pictures of look.html, the page that shows 1 thing of the stage by itself. For the story there is walk.mjs.
//
// Usage:  npm run dev, and beside it:
//         node tools/shot.mjs <out folder> <width>x<height>[@scale] <name>=<path>...
//         Example: node tools/shot.mjs work/shot 1440x900 'bricks=/look.html?prop=bricks&cat=0&built=1'
import { openBrowser } from './browser.mjs'
const [out, size, ...jobs] = process.argv.slice(2),
  [, width, height, scale] = size.match(/(\d+)x(\d+)(?:@([\d.]+))?/).map(Number),
  base = process.env.BASE ?? 'http://localhost:5180'
const b = await openBrowser()
try {
  const p = await b.newPage({ viewport: { width, height }, deviceScaleFactor: scale || 1 })
  p.on(
    'console',
    (m) =>
      ['error', 'warning'].includes(m.type()) &&
      !/404|favicon/.test(m.text()) &&
      console.log(m.type(), m.text().slice(0, 1200)),
  )
  p.on('pageerror', (e) => console.log('page error', e.message.slice(0, 600)))
  for (const j of jobs) {
    const i = j.indexOf('='),
      n = j.slice(0, i)
    await p.goto(base + j.slice(i + 1))
    await p
      .waitForFunction(() => document.title === 'ready', null, { timeout: 12000 })
      .catch(() => console.log(n, 'never got ready'))
    const ms = await p.evaluate(() => window.lookMs?.toFixed(1))
    if (ms) console.log(n, ms, 'ms a frame')
    await p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 90 })
  }
} finally {
  await b.close()
}
