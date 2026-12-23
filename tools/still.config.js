// A second dev server that never reloads the page by itself, for the picture tools.
// Usage: npx vite --config tools/still.config.js
import { fileURLToPath } from 'node:url'
export default {
  root: fileURLToPath(new URL('..', import.meta.url)),
  base: './',
  server: { port: 5182, strictPort: true, hmr: false },
  cacheDir: 'work/vite-still',
}
