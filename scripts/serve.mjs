// A small static server that answers the way GitHub Pages does, so the checks
// here meet what visitors meet: the site under a folder (/sketch-arcade/),
// 404.html for anything missing at any depth, a redirect from /games/herd to
// /games/herd/, gzip, and files that browsers may keep for ten minutes.
//
//   node scripts/serve.mjs [port] [/base/]     (default 8000 and /)
//
// The smoke tests start one of their own when they aren't given an address.
// `npm start` stays plain Python, which needs nothing installed.
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, resolve, sep } from 'node:path'
import { gzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { ROOT } from './stamp.mjs'

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
}
const PACKED = /^(text|application)\/|svg/

const kind = async (file) => {
  try {
    const s = await stat(file)
    return s.isDirectory() ? 'folder' : 'file'
  } catch {
    return null
  }
}

export function handler({ root = ROOT, base = '/', maxAge = 600 } = {}) {
  const top = resolve(root)
  return async (req, res) => {
    const send = (status, headers, body = '') => {
      res.writeHead(status, headers)
      res.end(req.method === 'HEAD' ? undefined : body)
    }
    try {
      const url = new URL(req.url, 'http://x')
      let path = decodeURIComponent(url.pathname)
      let status = 200
      let file = null
      if (path + '/' === base) return send(301, { Location: base })
      if (path.startsWith(base)) {
        file = resolve(top, './' + path.slice(base.length))
        if (file !== top && !file.startsWith(top + sep)) file = null
        const what = file && (await kind(file))
        if (what === 'folder' && !path.endsWith('/')) return send(301, { Location: url.pathname + '/' + url.search })
        if (what === 'folder') file = join(file, 'index.html')
        if (!what || (await kind(file)) !== 'file') file = null
      }
      if (!file) {
        status = 404
        file = join(top, '404.html')
        if (!(await kind(file))) return send(404, { 'Content-Type': 'text/plain' }, 'Not found')
      }
      let body = await readFile(file)
      const type = TYPES[extname(file)] || 'application/octet-stream'
      const etag = '"' + createHash('sha1').update(body).digest('hex').slice(0, 16) + '"'
      const headers = { 'Content-Type': type, ETag: etag, 'Cache-Control': 'max-age=' + maxAge, Vary: 'Accept-Encoding' }
      if (status === 200 && req.headers['if-none-match'] === etag) return send(304, headers)
      if (PACKED.test(type) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
        body = gzipSync(body)
        headers['Content-Encoding'] = 'gzip'
      }
      send(status, { ...headers, 'Content-Length': body.length }, body)
    } catch (err) {
      if (!res.headersSent) send(500, { 'Content-Type': 'text/plain' }, String(err))
    }
  }
}

// Starts one; `port: 0` picks a free port. Resolves to its address and a stop.
export async function serve({ port = 0, host = '127.0.0.1', ...opts } = {}) {
  const server = createServer(handler(opts))
  await new Promise((ok, bad) => server.once('error', bad).listen(port, host, ok))
  return {
    port: server.address().port,
    url: `http://localhost:${server.address().port}${opts.base || '/'}`,
    stop: () => (server.closeAllConnections(), new Promise((ok) => server.close(ok))),
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { url } = await serve({ port: Number(process.argv[2] || 8000), base: process.argv[3] || '/', maxAge: 0 })
  console.log('Serving on ' + url)
}
