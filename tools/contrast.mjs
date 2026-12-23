// Measures how well every line of words can be read against the picture behind it, at every step and in several
// windows. It hides the words, takes the picture, and compares the color of the letters with the lightest places
// behind each line.
//
// Usage:  npx vite --config tools/still.config.js, and beside it:
//         node tools/contrast.mjs [width x height,...] [step,step,...]
import { openBrowser } from './browser.mjs'
const sizes = (process.argv[2] ?? '1440x810,1920x1080,390x844,1024x768').split(','),
  only = process.argv[3]?.split(','),
  base = process.env.BASE ?? 'http://localhost:5182',
  NEED = 7,
  SMALL = 4.5
const b = await openBrowser()
try {
  const all = await Promise.all(
    sizes.map(async (size) => {
      const [width, height] = size.split('x').map(Number),
        p = await b.newPage({ viewport: { width, height } }),
        out = []
      await p.goto(`${base}/?q=high`)
      await p.waitForFunction(() => window.essay, null, { timeout: 15000 })
      const steps = only ?? (await p.evaluate(() => essay.STEPS.map((s) => s.id)))
      await p.addStyleTag({
        content:
          '.hide .words *, .hide #labels .label, .hide #labels .label b { color: transparent !important; text-shadow: none !important; caret-color: transparent !important }',
      })
      for (const id of steps) {
        const u = 0.98
        await p.evaluate(([i, u]) => essay.still(i, u), [id, u])
        const lines = await p.evaluate((id) => {
          const out = [],
            seen = (e) => {
              let o = 1
              for (let k = e; k && k !== document.body; k = k.parentElement) o *= +getComputedStyle(k).opacity
              return o
            }
          for (const root of [document.querySelector(`#${id} .words`), document.getElementById('labels')]) {
            const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
            let n
            while ((n = w.nextNode())) {
              const e = n.parentElement,
                s = getComputedStyle(e)
              if (
                !n.data.trim() ||
                s.visibility === 'hidden' ||
                e.closest('.alt') ||
                s.clipPath !== 'none' ||
                seen(e) < 0.95
              )
                continue
              const r = document.createRange()
              r.selectNodeContents(n)
              for (const q of r.getClientRects())
                if (q.width > 4 && q.height > 6)
                  out.push({
                    x: q.x,
                    y: q.y,
                    w: q.width,
                    h: q.height,
                    color: s.color,
                    px: parseFloat(s.fontSize),
                    text: n.data.trim().slice(0, 40),
                    label: root.id === 'labels',
                  })
            }
          }
          return out
        }, id)
        await p.evaluate(() => document.documentElement.classList.add('hide'))
        const shot = (await p.screenshot()).toString('base64')
        await p.evaluate(() => document.documentElement.classList.remove('hide'))
        out.push(
          ...(await p.evaluate(
            async ([shot, lines, id, u]) => {
              const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${shot}`)).blob()),
                c = new OffscreenCanvas(img.width, img.height),
                g = c.getContext('2d', { willReadFrequently: true })
              g.drawImage(img, 0, 0)
              const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4),
                lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
              return lines.map((l) => {
                const x = Math.max(0, Math.floor(l.x)),
                  y = Math.max(0, Math.floor(l.y)),
                  w = Math.min(img.width - x, Math.ceil(l.w)),
                  h = Math.min(img.height - y, Math.ceil(l.h))
                if (w < 1 || h < 1) return { id, u, out: true, ...l }
                const d = g.getImageData(x, y, w, h).data,
                  L = []
                for (let i = 0; i < d.length; i += 4) L.push(lum(d[i], d[i + 1], d[i + 2]))
                L.sort((a, b) => a - b)
                const back = L[Math.floor(L.length * 0.97)],
                  ink = lum(
                    ...l.color
                      .match(/[\d.]+/g)
                      .slice(0, 3)
                      .map(Number),
                  ),
                  ratio = (Math.max(ink, back) + 0.05) / (Math.min(ink, back) + 0.05)
                return {
                  id,
                  u,
                  ratio: +ratio.toFixed(1),
                  px: l.px,
                  text: l.text,
                  label: l.label,
                  cut: l.x < 0 || l.y < 0 || l.x + l.w > img.width || l.y + l.h > img.height,
                }
              })
            },
            [shot, lines, id, u],
          )),
        )
      }
      await p.close()
      return [size, out]
    }),
  )
  for (const [size, out] of all) {
    const bad = out.filter((l) => l.out || l.cut || l.ratio < (l.label || l.px < 19 ? SMALL : NEED)),
      low = out.reduce((a, l) => (l.ratio < a.ratio ? l : a), { ratio: 99 })
    console.log(
      `${size}: ${out.length} lines, ${bad.length} below the line, the lowest is ${low.ratio} (${low.id}: ${low.text})`,
    )
    if (bad.length) process.exitCode = 1
    for (const l of bad)
      console.log(
        `   ${l.id} at ${l.u}: ${l.out ? 'outside the window' : l.cut ? `cut by the window, ${l.ratio}` : l.ratio} | ${l.text} | ${l.px}px`,
      )
  }
} finally {
  await b.close()
}
