import { defineConfig } from 'vite'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

// The picture of a shared link needs the full address of the page, e.g.
// SITE=https://example.com/by-taking-away npm run build
// The files are then asked for below that address, so it works with a slash at its end and without one. Without
// SITE the page works in any folder.
const page = process.env.SITE?.replace(/\/*$/, ''),
  site = page ? `${page}/` : './',
  own = page ? `<link rel="canonical" href="${page}">\n<meta property="og:url" content="${page}">\n` : ''

// X and other apps keep a picture by its address for days. So its name carries a mark of its content, and a new
// picture always has a new address.
const share = readFileSync('public/share.jpg'),
  picture = `share-${createHash('sha256').update(share).digest('hex').slice(0, 8)}.jpg`

/** X reads the title, the text and the picture under its own names. They are the same as for all other apps. */
const forX = (html) =>
  html.replace(
    '<meta name="twitter:site"',
    (at) =>
      [...html.matchAll(/<meta property="og:(title|description|image|image:alt)" (content="[^"]*")>/g)]
        .map(([, name, value]) => `<meta name="twitter:${name}" ${value}>\n`)
        .join('') + at,
  )

/**
 * Puts the styles into the page itself. So the first thing that shows is the dark ground, and
 * not a white window that waits for 1 more file.
 */
const inside = {
  name: 'styles-inside',
  enforce: 'post',
  apply: 'build',
  generateBundle(_, files) {
    const html = files['index.html'],
      css = Object.values(files).filter((f) => f.fileName.endsWith('.css')),
      link = /[ \t]*<link rel="stylesheet"[^>]*>/g
    if (css.length !== 1 || html.source.match(link)?.length !== 1)
      throw new Error('The page must have 1 file of styles.')
    html.source = html.source.replace(
      link,
      () => `<style>${String(css[0].source).trim().replaceAll('url(./', 'url(./assets/')}</style>`,
    )
    delete files[css[0].fileName]
  },
}

export default defineConfig({
  base: page ? new URL(site).pathname : './',
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
  server: { port: 5180, strictPort: true },
  plugins: [
    inside,
    {
      name: 'site-address',
      configResolved: (c) => {
        if (c.command === 'build' && !page)
          c.logger.warn('No SITE is set. The page works, but a shared link to it will show no picture.')
      },
      transformIndexHtml: (html) =>
        forX(
          html.replace('%SHARE%', site + picture).replace('<meta property="og:type"', `${own}<meta property="og:type"`),
        ),
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: picture, source: share })
      },
    },
  ],
})
