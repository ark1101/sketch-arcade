// Every page pins the files it loads to hashes of their contents (see
// scripts/stamp.mjs), so a deploy never serves a mix of old and new code.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pages, stale, stamped, graph, ROOT } from '../../scripts/stamp.mjs'

const mapOf = (html) => JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports
const preloadsOf = (html) => [...html.matchAll(/<link rel="modulepreload" href="([^"]+)" \/>/g)].map((m) => m[1])
const scripted = () => pages().filter((p) => p !== '404.html') // that one has no modules to stamp

test('every page is stamped with the current version of each file it loads', () => {
  assert.deepEqual(stale(), [], 'run `npm run stamp`')
})

test('the import map covers every module a page pulls in', () => {
  for (const page of scripted()) {
    const html = stamped(page)
    const entry = html.match(/<script type="module" src="(\.[^"?]+)/)?.[1]
    assert.ok(entry, page + ' has an entry script')
    const map = mapOf(html)
    const mods = graph(join(ROOT, page, '..', entry))
    assert.equal(Object.keys(map).length, mods.length - 1, page)
    for (const [k, v] of Object.entries(map)) assert.match(v, new RegExp('^' + k.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&') + '\\?v=[0-9a-f]{10}$'), page + ' ' + k)
  }
})

test('every module is preloaded once, by the exact URL the import map gives it', () => {
  for (const page of scripted()) {
    const html = stamped(page)
    const early = preloadsOf(html)
    assert.ok(early.length > 5, page)
    // A module that's only wanted later (`import('./x.js')`) waits its turn.
    const entry = join(ROOT, page, '..', html.match(/<script type="module" src="([^"?]+)/)[1])
    const first = new Set(graph(entry, { lazy: false }))
    const wanted = Object.entries(mapOf(html)).filter(([name]) => first.has(join(ROOT, page, '..', name)))
    // A preload under any other name would download the file a second time.
    assert.deepEqual(early, wanted.map(([, url]) => url), page)
    // A browser settles the import map before the first module it hears of.
    assert.ok(html.indexOf('type="importmap"') < html.indexOf('rel="modulepreload"'), page)
    assert.ok(html.lastIndexOf('rel="modulepreload"') < html.indexOf('<script type="module"'), page)
  }
})

test('every stylesheet of ours is stamped, and none hides another behind @import', () => {
  for (const page of scripted()) {
    const sheets = [...stamped(page).matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/g)].map((m) => m[0])
    assert.ok(sheets.length, page)
    for (const tag of sheets) {
      const href = tag.match(/href="([^"]+)"/)[1]
      assert.match(href, /\?v=[0-9a-f]{10}$/, page + ' ' + href)
      // An imported sheet would load late and by its plain, unstamped name.
      assert.doesNotMatch(readFileSync(join(ROOT, page, '..', href.split('?')[0]), 'utf8'), /@import\b/, href)
    }
  }
})

// A little made-up site, for the cases the real pages don't have (yet).
function site(files) {
  const root = mkdtempSync(join(tmpdir(), 'stamp-'))
  const put = (name, text) => (mkdirSync(dirname(join(root, name)), { recursive: true }), writeFileSync(join(root, name), text))
  for (const [name, text] of Object.entries(files)) put(name, text)
  return { root, put, done: () => rmSync(root, { recursive: true, force: true }) }
}
const PAGE = `<!doctype html>
<html>
  <head>
    <link rel="stylesheet" href="../../arcade/lib/fonts.css" />
    <link rel="stylesheet" href="../../arcade/lib/theme.css?v=0123456789" />
    <link rel="stylesheet" href="./style.css" media="screen" />
    <link rel="stylesheet" href="plain.css" />
    <link rel="stylesheet" href="https://example.com/theirs.css" />
    <script type="module" src="./src/main.js"></script>
  </head>
</html>
`
const FILES = {
  'index.html': '<!doctype html>\n',
  'games/toy/index.html': PAGE,
  'games/toy/style.css': 'a{}',
  'games/toy/plain.css': 'b{}',
  'games/toy/src/main.js': "import { a } from './a.js'\nimport('./extra.js')\n",
  'games/toy/src/a.js': "export { b as a } from '../../../arcade/lib/b.js'\n",
  'games/toy/src/extra.js': "import './deep.js'\n",
  'games/toy/src/deep.js': '',
  'arcade/lib/b.js': 'export const b = 1\n',
  'arcade/lib/fonts.css': 'i{}',
  'arcade/lib/theme.css': 'u{}',
}

test('several stylesheets, near and far, are all stamped; other sites’ are left alone', () => {
  const s = site(FILES)
  try {
    const page = 'games/toy/index.html'
    const html = stamped(page, s.root)
    const hrefs = [...html.matchAll(/rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1])
    assert.deepEqual(
      hrefs.map((h) => h.replace(/\?v=[0-9a-f]{10}$/, '?v=*')),
      ['../../arcade/lib/fonts.css?v=*', '../../arcade/lib/theme.css?v=*', './style.css?v=*', 'plain.css?v=*', 'https://example.com/theirs.css'],
    )
    assert.notEqual(hrefs[1].slice(-10), '0123456789')
    assert.match(html, /style\.css\?v=[0-9a-f]{10}" media="screen" \/>/)

    // Stamping a stamped page changes nothing.
    s.put(page, html)
    assert.equal(stamped(page, s.root), html)
    assert.deepEqual(stale(s.root), [])

    // Changing one shared sheet restamps that sheet and no other.
    s.put('arcade/lib/theme.css', 'u{color:red}')
    const after = [...stamped(page, s.root).matchAll(/rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1])
    assert.deepEqual(
      after.map((h, i) => h === hrefs[i]),
      [true, false, true, true, true],
    )
    assert.deepEqual(stale(s.root), [page])
  } finally {
    s.done()
  }
})

test('a module loaded only on demand is pinned but not preloaded', () => {
  const s = site(FILES)
  try {
    const html = stamped('games/toy/index.html', s.root)
    assert.deepEqual(Object.keys(mapOf(html)), ['../../arcade/lib/b.js', './src/a.js', './src/deep.js', './src/extra.js'])
    assert.deepEqual(preloadsOf(html).map((u) => u.split('?')[0]), ['../../arcade/lib/b.js', './src/a.js'])
  } finally {
    s.done()
  }
})
