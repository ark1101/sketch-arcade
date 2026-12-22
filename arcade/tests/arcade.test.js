import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { ATTRACTIONS, GAMES, layout, cameraFor, legacyTarget, playable, dayOf } from '../games.js'
import { textWidth } from '../pixel.js'

const root = fileURLToPath(new URL('../../', import.meta.url))

// A canvas that only records what is drawn, so the attract screens can run here.
function stubCanvas() {
  const calls = []
  const ctx = new Proxy(
    { calls, globalAlpha: 1 },
    {
      get: (o, k) => (k in o ? o[k] : (...args) => calls.push([k, args])),
      set: (o, k, v) => ((o[k] = v), true),
    },
  )
  return { width: 0, height: 0, getContext: () => ctx, ctx }
}
globalThis.document = { createElement: () => stubCanvas() }

test('every machine has a place on the floor, left to right, without overlaps', () => {
  const { items, width } = layout()
  assert.equal(items.length, ATTRACTIONS.length)
  for (let i = 1; i < items.length; i++) assert.ok(items[i].x >= items[i - 1].x + items[i - 1].w + 8, items[i].id)
  assert.ok(width > items.at(-1).x + items.at(-1).w)
  assert.equal(new Set(items.map((it) => it.id)).size, items.length, 'ids are unique')
})

test('playable games exist on disk, and the rest are marked coming soon', () => {
  assert.ok(GAMES.some(playable.bind(null)) || GAMES.some((g) => g.status === 'play'))
  for (const g of GAMES) {
    assert.ok(['play', 'soon'].includes(g.status), g.id)
    if (g.status === 'play') assert.ok(existsSync(root + g.href + 'index.html'), g.href + 'index.html exists')
    else assert.equal(g.href, undefined, g.id + ' has no page yet')
    for (const line of g.marquee) assert.ok(textWidth(line, 'big') <= 52, g.id + ' marquee fits: ' + line)
    for (const k of ['tagline', 'blurb', 'draw', 'twist', 'color', 'side']) assert.ok(g[k], g.id + ' has ' + k)
  }
})

test('the camera stays inside the room', () => {
  assert.equal(cameraFor(0, 300, 1000), 150)
  assert.equal(cameraFor(990, 300, 1000), 850)
  assert.equal(cameraFor(500, 300, 1000), 500)
  assert.equal(cameraFor(500, 1200, 1000), 500)
})

test('old Frame Job links at the site root still land in the game', () => {
  assert.equal(legacyTarget('#night/2026-12-15/838/abc'), 'games/frame-job/#night/2026-12-15/838/abc')
  assert.equal(legacyTarget('#practice/k3x9ab12'), 'games/frame-job/#practice/k3x9ab12')
  assert.equal(legacyTarget('#endless'), 'games/frame-job/#endless')
  assert.equal(legacyTarget('#nightly'), null)
  assert.equal(legacyTarget(''), null)
})

test('days are local calendar days', () => {
  assert.equal(dayOf(new Date(2026, 11, 5, 23, 59)), '2026-12-05')
})

test('every attract screen draws for a whole loop without errors', async () => {
  const { drawScreen, SW, SH } = await import('../screens.js')
  for (const g of GAMES) {
    const c = stubCanvas()
    for (let t = 0; t < 12; t += 0.37) drawScreen(c.ctx, g.id, t, { label: 'DEMO', title: ['FLOOD', 'LIGHT'] })
    const bad = c.ctx.calls.filter(([k, a]) => k === 'fillRect' && a.some((v) => !Number.isFinite(v)))
    assert.equal(bad.length, 0, g.id + ' draws only finite rectangles')
    assert.ok(c.ctx.calls.length > 100, g.id + ' draws something')
  }
  assert.equal(SW, 38)
  assert.equal(SH, 32)
})

test('the blinking labels on the cabinet screens fit inside them', async () => {
  const { fitsScreen } = await import('../screens.js')
  const { SCREEN_LABELS } = await import('../scene.js')
  for (const label of Object.values(SCREEN_LABELS)) assert.ok(fitsScreen(label), label + ' fits')
  assert.ok(!fitsScreen('PRESS START'))
})

test('tickets add up, and prizes cost what they say', async () => {
  const { SHOP, ticketsFor, buy, toggle, preview, cleanState, DEFAULT_LOOK } = await import('../prizes.js')
  assert.equal(ticketsFor({ puzzles: 3, plush: 2, spent: 0 }), 40)
  assert.equal(ticketsFor({ puzzles: 1, plush: 0, spent: 30 }), 0, 'never below zero')
  assert.equal(ticketsFor({ puzzles: 7, plush: 0, full: 1, spent: 0 }), 7 * 10 + 25, 'a full day earns a bonus')
  assert.equal(ticketsFor({ puzzles: 7, plush: 0, spent: 0 }), 70, 'older callers without full days still add up')
  let state = cleanState(null)
  assert.deepEqual(state, { owned: [], spent: 0, look: DEFAULT_LOOK })
  assert.match(buy(state, 'tuxedo', 19).error, /1 more/)
  assert.match(buy(state, 'nope', 99).error, /No such/)
  state = buy(state, 'tuxedo', 25)
  assert.deepEqual(state.owned, ['tuxedo'])
  assert.equal(state.spent, 20)
  assert.equal(state.look.cat, 'tuxedo', 'a new prize goes straight into use')
  assert.match(buy(state, 'tuxedo', 99).error, /Already/)
  assert.equal(toggle(state.look, 'tuxedo').cat, 'ginger', 'putting it away brings back the default')
  assert.equal(toggle(DEFAULT_LOOK, 'bonus'), DEFAULT_LOOK, 'songs are not worn')
  assert.equal(preview(DEFAULT_LOOK, 'stars').carpet, 'stars')
  // Stale or hand-edited saves are tidied up.
  const odd = cleanState({ owned: ['grey', 'grey', 'gold-cat'], spent: -4, look: { cat: 'calico', neon: 'grey' } })
  assert.deepEqual(odd.owned, ['grey'])
  assert.equal(odd.spent, 20)
  assert.equal(odd.look.cat, 'ginger', 'cannot wear what you do not own')
  assert.equal(odd.look.neon, 'classic')
  const { PEG } = await import('../scene.js')
  assert.ok(SHOP.length <= PEG.cols * PEG.rows, 'a hook for every prize')
})

test('every prize has something to show for it', async () => {
  const { SHOP } = await import('../prizes.js')
  const { COATS, NEON, paintCarpet, CEILINGS, FINISHES, OUTFITS } = await import('../scene.js')
  const { SONGS } = await import('../audio.js')
  for (const p of SHOP) {
    if (p.group === 'cat') assert.ok(COATS[p.id], p.id)
    else if (p.group === 'neon') assert.ok(NEON[p.id], p.id)
    else if (p.group === 'carpet') assert.ok(paintCarpet(p.id), p.id)
    else if (p.group === 'song') assert.ok(SONGS.some((s) => s.prize === p.id), p.id)
    else if (p.group === 'ceiling') assert.ok(CEILINGS.includes(p.id), p.id)
    else if (p.group === 'cabinet') assert.ok(FINISHES[p.id], p.id)
    else if (p.group === 'visitor') assert.ok(COATS[p.id], p.id)
    else if (p.group === 'outfit') assert.ok(OUTFITS.includes(p.id), p.id)
    else assert.fail('unknown group ' + p.group)
    assert.ok(p.price > 0 && p.price % 5 === 0, p.id + ' costs a round number')
  }
})

test('old saves shrink to their scores, and recent ones are left alone', async () => {
  const { tidy, KEEP_DAYS } = await import('../tidy.js')
  const data = new Map(
    Object.entries({
      'herd:1:2026-01-01': JSON.stringify({ log: [[1, 2]], tick: 90, done: true, score: 210, penned: 9 }),
      'herd:1:2026-01-02': JSON.stringify({ log: [[1, 2]], tick: 40 }),
      'herd:1:2026-12-01': JSON.stringify({ log: [[1, 2]], tick: 90, done: true, score: 260 }),
      'frame-job:1:2026-01-01': JSON.stringify({ routes: [[1]], done: true, total: 500 }),
      'arcade:hs:herd:2026-01-01': JSON.stringify({ code: '2~abc', rank: 2, score: 210, initials: 'ABC' }),
      'arcade:hs:minnow:2026-01-01': JSON.stringify({ code: '2~def' }),
      'arcade:hs:herd:2026-12-01': JSON.stringify({ code: '2~ghi', rank: 1, score: 260, initials: 'ABC' }),
      'arcade:initials': JSON.stringify('ABC'),
    }),
  )
  const store = {
    get length() {
      return data.size
    },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  }
  const get = (k) => JSON.parse(data.get(k))
  assert.equal(tidy(store, '2026-12-16'), 4)
  assert.deepEqual(get('herd:1:2026-01-01'), { done: true, score: 210, penned: 9 }, 'the replay goes, the score stays')
  assert.ok(!data.has('herd:1:2026-01-02'), 'an old unfinished run is dropped')
  assert.ok(get('herd:1:2026-12-01').log, 'recent runs keep their replay')
  assert.ok(get('frame-job:1:2026-01-01').routes, 'plan games are small and left alone')
  assert.deepEqual(get('arcade:hs:herd:2026-01-01'), { rank: 2, score: 210, initials: 'ABC' })
  assert.ok(!data.has('arcade:hs:minnow:2026-01-01'))
  assert.equal(get('arcade:hs:herd:2026-12-01').code, '2~ghi')
  assert.equal(tidy(store, '2026-12-16'), 0, 'tidying twice changes nothing')
  assert.equal(KEEP_DAYS, 60)
  assert.equal(tidy(null), 0, 'no storage, no fuss')
})

test('the weekend visitor and cabinet finishes are worn like any prize', async () => {
  const { buy, toggle, cleanState, DEFAULT_LOOK } = await import('../prizes.js')
  assert.equal(DEFAULT_LOOK.visitor, 'none')
  assert.equal(DEFAULT_LOOK.cabinet, 'classic')
  let state = { owned: [], spent: 0, look: DEFAULT_LOOK }
  state = buy(state, 'snowball', 100)
  assert.equal(state.look.visitor, 'snowball')
  assert.equal(toggle(state.look, 'snowball').visitor, 'none', 'sent home')
  state = buy(state, 'chrome', 100)
  assert.equal(state.look.cabinet, 'chrome')
  // A save from before these prizes existed loads with the default look.
  assert.deepEqual(cleanState({ owned: ['grey'], spent: 20, look: { cat: 'grey' } }).look, { ...DEFAULT_LOOK, cat: 'grey' })
})
