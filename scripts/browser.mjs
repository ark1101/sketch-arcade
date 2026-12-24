// What the browser checks share: a Chromium that can't reach the outside world,
// a small pool to run pages side by side, and a tally of what failed.
import { chromium, devices } from 'playwright'
import { serve } from './serve.mjs'

// Nothing here may ever touch the live hi-score board, so no address but this
// machine's resolves at all. (`context` also blocks the board by name.)
export const launch = (args = []) => chromium.launch({ args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE *.localhost, EXCLUDE 127.0.0.1', ...args] })

export const SCREENS = {
  desktop: { viewport: { width: 1280, height: 800 } },
  phone: { ...devices['iPhone 13'], viewport: { width: 390, height: 844 } },
  'small phone': { ...devices['iPhone SE'], viewport: { width: 375, height: 667 } },
}

// A fresh visitor. `errors` collects script errors and console errors, less the
// ones that only say the hi-score board can't be reached, as arranged above.
const NOISE = /Failed to fetch|ERR_INTERNET|ERR_NAME|ERR_CONNECTION|ERR_FAILED|supabase|status of 503/i
export async function visitor(browser, opts = {}) {
  const context = await browser.newContext({ serviceWorkers: 'block', ...opts })
  await context.route(/supabase/, (r) => r.abort())
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !NOISE.test(m.text()) && errors.push(m.text()))
  return { context, page, errors }
}

// The address given on the command line, or a server of our own.
export async function site(url, opts) {
  if (url) return { url: url.replace(/\/?$/, '/'), stop: async () => {} }
  return serve({ base: '/sketch-arcade/', ...opts })
}

// Runs every job, `size` at a time. A job returns a list of complaints.
export async function pool(jobs, size) {
  const todo = [...jobs]
  let failed = 0
  const worker = async () => {
    for (let job; (job = todo.shift()); ) {
      const t0 = Date.now()
      let bad
      try {
        bad = await job.run()
      } catch (e) {
        bad = [String(e.message || e).split('\n')[0]]
      }
      if (bad.length) failed++
      console.log(`${bad.length ? 'FAIL' : 'ok  '} ${job.name} (${((Date.now() - t0) / 1000).toFixed(1)}s)${bad.length ? '\n     ' + bad.join('\n     ') : ''}`)
    }
  }
  await Promise.all(Array.from({ length: size }, worker))
  return failed
}
