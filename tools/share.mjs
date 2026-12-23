// Writes the title over the picture that tools/share.py has drawn, and packs it as the picture for shared links.
// The title and the name stand below, in the HTML. Change them there for a page of your own.
//
// Usage:  node tools/share.mjs [picture.png] [out.jpg] [scale]
//         node tools/share.mjs work/share.png docs/readme/hero.jpg 1.6      the same picture for the README, larger
// Reads:  work/share.png
// Writes: public/share.jpg, 1200 by 630 points at scale 1
import { readFileSync, writeFileSync } from 'node:fs'
import { openBrowser } from './browser.mjs'
const [, , picture = 'work/share.png', out = 'public/share.jpg', scale = '1'] = process.argv,
  data = (f, type) => `url(data:${type};base64,${readFileSync(f).toString('base64')})`,
  font = (name, file) => {
    const src = data(`node_modules/@fontsource-variable/${file}`, 'font/woff2')
    return `@font-face { font-family: ${name}; font-weight: 200 800; src: ${src} }`
  }
const b = await openBrowser(),
  p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: +scale })
try {
  await p.setContent(`
    <style>
      ${font('serif1', 'eczar/files/eczar-latin-wght-normal.woff2')}
      ${font('sans1', 'atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2')}
      * { margin: 0 }
      body { width: 1200px; height: 630px; overflow: hidden; background: ${data(picture, 'image/png')} 0 0 / 100% 100% }
      h1 { position: absolute; left: 60px; top: 113px; font: 600 138px/.915 serif1; color: #f6f3ec }
      p { position: absolute; left: 67px; top: 58px; font: 400 27px/1.3 sans1; color: #d3cdc1 }
    </style>
    <p>Greg Ceccarelli</p>
    <h1>By<br>Taking<br>Away</h1>`)
  await p.evaluate(async () => {
    await document.fonts.ready
    await Promise.all([...document.fonts].map((f) => f.load()))
  })
  const jpg = await p.screenshot({ type: 'jpeg', quality: 88 })
  writeFileSync(out, jpg)
  console.log(`${out}: ${Math.round(jpg.length / 1024)} KB`)
} finally {
  await b.close()
}
