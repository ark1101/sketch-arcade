// Every page pins the files it loads to hashes of their contents (see
// scripts/stamp.mjs), so a deploy never serves a mix of old and new code.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pages, stale, graph, ROOT } from '../../scripts/stamp.mjs'

test('every page is stamped with the current version of each file it loads', () => {
  assert.deepEqual(stale(), [], 'run `npm run stamp`')
})

test('the import map covers every module a page pulls in', () => {
  for (const page of pages()) {
    const html = readFileSync(join(ROOT, page), 'utf8')
    const entry = html.match(/<script type="module" src="(\.[^"?]+)/)?.[1]
    if (page === '404.html') continue // no scripts to stamp
    assert.ok(entry, page + ' has an entry script')
    const map = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports
    const mods = graph(join(ROOT, page, '..', entry))
    assert.equal(Object.keys(map).length, mods.length - 1, page)
    for (const [k, v] of Object.entries(map)) assert.match(v, new RegExp('^' + k.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&') + '\\?v=[0-9a-f]{10}$'), page + ' ' + k)
  }
})
