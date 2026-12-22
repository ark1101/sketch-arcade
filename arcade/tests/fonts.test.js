import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (f) => readFileSync(join(ROOT, f), 'utf8')

// Every @font-face rule in a stylesheet: which file it loads, for which
// weight, and the characters it covers (null for all of them).
function faces(css, dir) {
  return [...css.matchAll(/@font-face\s*{([^}]*)}/g)].map(([, body]) => {
    const get = (prop) => body.match(new RegExp(`(?:^|[;\\s])${prop}:\\s*([^;]+);`))?.[1].trim()
    const range = get('unicode-range')
    return {
      family: get('font-family').replace(/['"]/g, ''),
      weight: +get('font-weight'),
      display: get('font-display'),
      file: join(ROOT, dir, get('src').match(/url\(['"]?([^'")]+)/)[1]),
      range: range ? spans(range) : null,
    }
  })
}
function spans(range) {
  return range.split(',').map((r) => {
    const m = r.trim().match(/^U\+([0-9A-F]{4})(?:-([0-9A-F]{4}))?$/)
    assert.ok(m, `odd unicode-range: ${r}`)
    return [parseInt(m[1], 16), parseInt(m[2] || m[1], 16)]
  })
}
const chars = (range) => range.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => String.fromCodePoint(a + i))).join('')

const all = faces(read('arcade/lib/fonts.css'), 'arcade/lib')
const pixelify = all.filter((f) => f.family === 'Pixelify Sans')
const isCaps = (f) => /arcade-caps/.test(f.file)
// The letters the generator draws, straight from its bitmaps.
const drawn = [...read('scripts/caps-font.py').matchAll(/^ {4}'(.)': """$/gm)].map((m) => m[1]).sort().join('')

test('every font file is there, is a woff2 and shows text while it loads', () => {
  assert.ok(all.length >= 10)
  for (const f of all) {
    assert.ok(existsSync(f.file), `missing ${f.file}`)
    assert.equal(readFileSync(f.file).subarray(0, 4).toString('latin1'), 'wOF2', f.file)
    assert.equal(f.display, 'swap', f.file)
  }
  assert.ok(all.some((f) => f.family === 'Silkscreen' && f.weight === 400 && !f.range))
})

test('each weight has the full font first, then its digits and clearer letters', () => {
  for (const weight of [400, 600, 700]) {
    const [base, ...extra] = pixelify.filter((f) => f.weight === weight)
    assert.match(base.file, new RegExp(`pixelify-sans-latin-${weight}-normal`))
    assert.equal(base.range, null)
    assert.equal(extra.length, 2)
    const digits = extra.find((f) => /silkscreen/.test(f.file))
    assert.equal(chars(digits.range), '0123456789')
    const caps = extra.find(isCaps)
    assert.match(caps.file, new RegExp(`arcade-caps-${weight}\\.`))
    assert.ok(statSync(caps.file).size < 2000, 'the clearer letters stay a tiny file')
  }
})

test('unicode-ranges run in order, never overlap, and match the letters drawn', () => {
  for (const weight of [400, 600, 700]) {
    const ranges = pixelify.filter((f) => f.weight === weight && f.range).map((f) => f.range)
    for (const r of ranges) for (const [a, b] of r) assert.ok(a <= b && a > 0x20 && b < 0x7f)
    for (const r of ranges) for (let i = 1; i < r.length; i++) assert.ok(r[i][0] > r[i - 1][1])
    const flat = ranges.flatMap((r) => [...chars(r)])
    assert.equal(new Set(flat).size, flat.length)
  }
  assert.ok(drawn.length >= 4 && ['B', 'C', 'S', 'Z'].every((c) => drawn.includes(c)))
  for (const f of pixelify.filter(isCaps)) assert.equal(chars(f.range), drawn)
})

test('the page for missing addresses uses the same clearer letters', () => {
  const own = faces(read('404.html'), '.')
  for (const f of own) assert.ok(existsSync(f.file), `missing ${f.file}`)
  const caps = own.find(isCaps)
  assert.equal(caps.weight, 600)
  assert.equal(chars(caps.range), drawn)
  assert.ok(own.indexOf(caps) > 0, 'after the full font, so it wins')
})

test('the hub links the shared fonts before its own styles, and preloads files they use', () => {
  const html = read('index.html')
  assert.doesNotMatch(read('arcade/hub.css'), /@font-face/)
  const at = html.search(/<link rel="stylesheet" href="\.\/arcade\/lib\/fonts\.css(\?v=\w+)?" \/>/)
  assert.ok(at > 0 && at < html.indexOf('./arcade/hub.css'))
  const early = [...html.matchAll(/<link rel="preload" href="([^"]+)" as="font" type="font\/woff2" crossorigin \/>/g)]
  assert.ok(early.length)
  for (const [, href] of early) assert.ok(all.some((f) => f.file === join(ROOT, href)), href)
})
