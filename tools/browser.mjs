// Opens a browser for the tools: the Chromium in $CHROMIUM, or the one that Playwright has fetched.
import { existsSync } from 'node:fs'
import * as playwright from 'playwright'

/** A browser that draws with the graphics chip. `kind` is chromium, webkit or firefox. */
export const openBrowser = (kind = 'chromium') =>
  playwright[kind].launch(kind === 'chromium' ? { executablePath: chromiumPath(), args: chip } : {})

const chip = ['--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])]

function chromiumPath() {
  const path = process.env.CHROMIUM ?? playwright.chromium.executablePath()
  if (!existsSync(path)) throw new Error('No Chromium found. Run: npx playwright install chromium')
  return path
}
