// Stamps every page with the version of each file it loads, so a visitor never
// gets a mix of old and new code right after a deploy.
//
// GitHub Pages lets browsers keep files for ten minutes. Each page's entry
// script and stylesheet get `?v=<hash>`, and an import map pins every module
// the entry script pulls in (and the modules those pull in) to a hash of its
// contents. Change any file and its URL changes, so it's fetched fresh.
//
// The page also lists those modules as preloads. Without them a browser finds
// each one only after reading the file that imports it, a round trip at a time;
// with them it asks for the lot at once. The list comes after the import map
// (browsers settle a page's import map before its first module) and names the
// very same URLs, or each file would be downloaded twice.
//
// Files a stylesheet pulls in with url() keep plain names. Those are fonts, and
// a font a few minutes old still draws the page; only code has to match code.
// If a font's shapes ever change, give the file a new name.
//
//   npm run stamp           rewrite the pages
//   npm run stamp -- check  only report pages whose stamps are stale (CI)
//
// The hashes come from file contents, so stamping twice changes nothing.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve, posix } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

export function pages(root = ROOT) {
  const out = ['index.html']
  if (existsSync(join(root, '404.html'))) out.push('404.html')
  for (const g of readdirSync(join(root, 'games')).sort())
    if (existsSync(join(root, 'games', g, 'index.html'))) out.push(posix.join('games', g, 'index.html'))
  return out
}

const hashOf = (file) => createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 10)

// Every relative module specifier in a file: static imports and re-exports,
// bare `import './x.js'`, and (`lazy`) `import('./x.js')` with a plain string.
const SPEC = [
  /\b(?:import|export)\s[^'"`;]*?\bfrom\s*['"](\.{1,2}\/[^'"]+)['"]/g,
  /\bimport\s*['"](\.{1,2}\/[^'"]+)['"]/g,
]
const LAZY = /\bimport\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g
export function importsOf(file, { lazy = true } = {}) {
  const src = readFileSync(file, 'utf8')
  const out = new Set()
  for (const re of lazy ? [...SPEC, LAZY] : SPEC) for (const m of src.matchAll(re)) out.add(resolve(dirname(file), m[1].split('?')[0]))
  return [...out].filter((f) => existsSync(f))
}

// The module graph from one entry script, entry included. Without `lazy`, only
// what the page needs before it can start.
export function graph(entry, opts) {
  const seen = new Set([entry])
  const todo = [entry]
  while (todo.length) for (const f of importsOf(todo.pop(), opts)) if (!seen.has(f)) seen.add(f), todo.push(f)
  return [...seen]
}

const ENTRY = /(<script type="module" src=")(\.[^"?]+)(?:\?v=[^"]*)?("><\/script>)/
// Any of this site's own stylesheets, however many: ./style.css, arcade/hub.css,
// ../../arcade/lib/theme.css. (Not https://… or //…, which aren't ours to hash.)
const STYLE = /(<link rel="stylesheet" href=")(?![a-z][a-z+.-]*:|\/)([^"?]+)(?:\?v=[^"]*)?("[^>]*>)/g
const MAP = /\n?[ \t]*<!-- stamp:start -->[\s\S]*?<!-- stamp:end -->/

// The page as it should be, stamped.
export function stamped(page, root = ROOT) {
  const file = join(root, page)
  const dir = dirname(file)
  let html = readFileSync(file, 'utf8')
  const m = html.match(ENTRY)
  if (!m) return html
  html = html.replace(STYLE, (all, a, href, b) => (existsSync(join(dir, href)) ? a + href + '?v=' + hashOf(join(dir, href)) + b : all))
  const entry = join(dir, m[2])
  const imports = {}
  const early = new Set(graph(entry, { lazy: false }))
  const preloads = []
  for (const f of graph(entry).sort()) {
    if (f === entry) continue
    let rel = relative(dir, f).split('\\').join('/')
    if (!rel.startsWith('.')) rel = './' + rel
    imports[rel] = rel + '?v=' + hashOf(f)
    if (early.has(f)) preloads.push(`<link rel="modulepreload" href="${imports[rel]}" />`)
  }
  html = html.replace(MAP, '')
  html = html.replace(ENTRY, (all, a, src, b) => a + src + '?v=' + hashOf(entry) + b)
  const indent = (html.match(/\n([ \t]*)<script type="module" src="/) || [, '    '])[1]
  const body = JSON.stringify({ imports }, null, 2).split('\n').join('\n' + indent)
  const block = `${indent}<!-- stamp:start -->\n${indent}<script type="importmap">\n${indent}${body}\n${indent}</script>\n${preloads.map((l) => indent + l + '\n').join('')}${indent}<!-- stamp:end -->\n`
  return html.replace(/([ \t]*)<script type="module" src="/, (all) => block + all)
}

// Pages whose stamps don't match their files.
export function stale(root = ROOT) {
  return pages(root).filter((p) => stamped(p, root) !== readFileSync(join(root, p), 'utf8'))
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === 'check') {
    const bad = stale()
    if (bad.length) {
      console.error('Stale stamps (run npm run stamp): ' + bad.join(', '))
      process.exit(1)
    }
    console.log('Every page is stamped.')
  } else {
    let n = 0
    for (const p of pages()) {
      const next = stamped(p)
      if (next !== readFileSync(join(ROOT, p), 'utf8')) writeFileSync(join(ROOT, p), next), n++
    }
    console.log(n ? `Stamped ${n} page${n === 1 ? '' : 's'}.` : 'Every page was already stamped.')
  }
}
