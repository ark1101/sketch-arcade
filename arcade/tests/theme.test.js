// The games share one stylesheet (arcade/lib/theme.css). Each page links the
// fonts, the theme and then its own sheet, which only holds what's its own.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT } from '../../scripts/stamp.mjs'

const read = (p) => readFileSync(join(ROOT, p), 'utf8')
const bare = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '')
const games = readdirSync(join(ROOT, 'games')).filter((g) => existsSync(join(ROOT, 'games', g, 'index.html')))
const theme = bare(read('arcade/lib/theme.css'))
const fonts = bare(read('arcade/lib/fonts.css'))
const sheet = (g) => bare(read(`games/${g}/style.css`))
const defined = (css) => new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]))
const used = (css) => new Set([...css.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]))
// The simple rules at the top level of a sheet: selector and body, spaces squeezed.
const rules = (css) =>
  [...css.replace(/@[^{;]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [m[1], m[2]].map((s) => s.replace(/\s+/g, ' ').trim()))

test('every game links the fonts, the theme and its own sheet, in that order', () => {
  assert.ok(games.length >= 10)
  for (const g of games) {
    // The exact shape scripts/stamp.mjs looks for.
    const links = [...read(`games/${g}/index.html`).matchAll(/<link rel="stylesheet" href="([^"?]+)(?:\?v=[^"]*)?" \/>/g)].map((m) => m[1])
    assert.deepEqual(links, ['../../arcade/lib/fonts.css', '../../arcade/lib/theme.css', './style.css'], g)
  }
})

test('the font files are named in one place', () => {
  assert.match(fonts, /@font-face/)
  for (const family of ['Pixelify Sans', 'Silkscreen']) assert.ok(fonts.includes(`font-family: '${family}'`), family)
  for (const [, url] of fonts.matchAll(/url\(['"]?([^'")]+)/g)) assert.ok(existsSync(join(ROOT, 'arcade/lib', url)), url)
  assert.doesNotMatch(theme, /@font-face/)
  for (const g of games) assert.doesNotMatch(sheet(g), /@font-face/, g)
})

test('every token a sheet uses is one the theme has', () => {
  const have = defined(theme)
  for (const t of ['--accent', '--night', '--sky-1', '--sky-4', '--bar-track', '--bar-fill', '--time-fill', '--ink', '--panel', '--text', '--soft', '--muted', '--gold', '--mint', '--red', '--orange', '--yellow', '--label', '--frame-panel', '--frame-well', '--frame-gold'])
    assert.ok(have.has(t), t)
  for (const t of used(theme)) assert.ok(have.has(t), 'theme.css uses ' + t)
  for (const g of games) {
    const own = defined(sheet(g))
    for (const t of used(sheet(g))) assert.ok(have.has(t) || own.has(t), g + ' uses ' + t)
    // A misspelt token would quietly do nothing.
    for (const t of own) assert.ok(have.has(t) || used(sheet(g)).has(t), g + ' sets ' + t)
  }
  // The hi-score sheet (arcade/board.js) is drawn with the same tokens.
  for (const t of used(read('arcade/board.js'))) assert.ok(have.has(t), 'board.js uses ' + t)
})

test('a game’s sheet doesn’t repeat a rule the theme already has', () => {
  const shared = new Set(rules(theme).map((r) => r.join('{')))
  for (const g of games) for (const r of rules(sheet(g))) assert.ok(!shared.has(r.join('{')), `${g} repeats ${r[0]}`)
})
