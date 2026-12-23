// Checks the whole page with 1 command. It builds the page into work/check (and leaves dist/ alone), starts the 2
// servers that the checks need, runs the checks, and stops the servers again. It needs a computer with a graphics chip.
//
// Usage:  npm run check                    how the page starts, whether every line can be read, and whether anything flashes
//         npm run stills [step,step]       makes the still pictures again, for browsers without 3D
import { spawn } from 'node:child_process'
import { once } from 'node:events'

const [, , what, ...rest] = process.argv,
  servers = []

/** Runs a program to its end, and says whether it went well. */
async function run(name, ...args) {
  const p = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'inherit'] })
  let said = ''
  p.stdout.on('data', (d) => (said += d))
  const [code] = await once(p, 'close')
  console.log(`\n== ${name}: ${code ? 'NOT GOOD' : 'good'}\n${said.trim()}`)
  return !code
}

/** Starts a server and waits until it answers. */
async function serve(address, ...args) {
  const p = spawn(process.execPath, ['node_modules/vite/bin/vite.js', ...args, '--bypass-lock'], {
    stdio: ['ignore', 'ignore', 'inherit'],
  })
  servers.push(p)
  for (let k = 0; k < 100; k++) {
    if (p.exitCode !== null) throw new Error(`The server for ${address} did not start. Is the port in use?`)
    if (await fetch(address).then((r) => r.ok).catch(() => false)) return // prettier-ignore
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error(`${address} does not answer.`)
}

const still = () => serve('http://localhost:5182', '--config', 'tools/still.config.js')
let good
try {
  if (what === 'stills') {
    await still()
    good = await run('still pictures', 'tools/stills.mjs', ...rest)
  } else {
    good = await run('build', 'node_modules/vite/bin/vite.js', 'build', '--outDir', 'work/check', '--emptyOutDir')
    if (good) {
      await Promise.all([
        still(),
        serve('http://localhost:5184', 'preview', '--outDir', 'work/check', '--port', '5184', '--strictPort'),
      ])
      // The flashes are measured alone, because a busy computer would miss pictures.
      const two = await Promise.all([
        run('how the page starts', 'tools/start.mjs'),
        run('can every line be read', 'tools/contrast.mjs'),
      ])
      good = (await run('does anything flash', 'tools/flash.mjs')) && two.every(Boolean)
    }
  }
} finally {
  for (const s of servers) s.kill()
}
process.exit(good ? 0 : 1)
