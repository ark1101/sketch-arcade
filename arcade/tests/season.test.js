// The seasons: which one a day falls in, what it brings out, and that the room
// can be painted on any day of the year without a hitch.
import { test } from 'node:test'
import assert from 'node:assert/strict'

// A canvas that only records what is drawn on it.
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

const { seasonOn, monthOf, festiveOn, gapProp, SEASONS, DECOR, flagsFor, MONTH_NAMES } = await import('../season.js')
const { SHOP, onSale, backIn, seasonNews, buy, toggle, preview, cleanState, DEFAULT_LOOK } = await import('../prizes.js')
const { layout, GAMES } = await import('../games.js')
const { drawRoom, PEG, pegSlot, frameGap, floorStrip, tickerPages, textWidth, PLUSH_KINDS, FINISHES, NEON } = await import('../scene.js')
const { topperRows, TOPPER } = await import('../decor.js')

const days = Array.from({ length: 366 }, (_, k) => new Date(Date.UTC(2028, 0, 1 + k)).toISOString().slice(0, 10))

test('every day of the year has a season, going by the month', () => {
  const by = Object.fromEntries(MONTH_NAMES.map((name, i) => [name, seasonOn('2026-' + String(i + 1).padStart(2, '0') + '-15')]))
  assert.deepEqual(by, {
    January: 'winter',
    February: 'winter',
    March: 'spring',
    April: 'spring',
    May: 'spring',
    June: 'summer',
    July: 'summer',
    August: 'summer',
    September: 'autumn',
    October: 'october',
    November: 'autumn',
    December: 'winter',
  })
  for (const d of days) assert.ok(SEASONS.includes(seasonOn(d)), d)
  assert.equal(seasonOn('2026-11-30'), 'autumn')
  assert.equal(seasonOn('2026-12-01'), 'winter', 'the snow is there from the first')
  assert.equal(seasonOn('2028-02-29'), 'winter')
  assert.equal(seasonOn('2028-03-01'), 'spring')
})

test('without a proper date the room is left plain', () => {
  for (const d of [undefined, null, '', 'today', '2026-13-01', '2026-00-10', '21/12/2026']) {
    assert.equal(monthOf(d), 0)
    assert.equal(seasonOn(d), null)
    assert.equal(festiveOn(d), false)
    assert.equal(gapProp(d, 1), null)
  }
  assert.equal(flagsFor(null).length, 5)
})

test('the tree has its lights from December until Twelfth Night', () => {
  const lit = days.filter(festiveOn)
  assert.equal(lit.length, 31 + 6)
  assert.ok(festiveOn('2026-12-01') && festiveOn('2027-01-06'))
  assert.ok(!festiveOn('2026-11-30') && !festiveOn('2027-01-07'))
})

test('the little things between machines leave most gaps empty', () => {
  for (const d of days) {
    const out = Array.from({ length: 13 }, (_, k) => gapProp(d, k))
    assert.ok(out.filter(Boolean).length <= 5, d)
    for (const p of out) if (p) assert.ok(DECOR.includes(p), p)
  }
})

test('seasonal prizes are sold only in their month, and kept for good', () => {
  const seasonal = SHOP.filter((p) => p.month)
  assert.ok(seasonal.length >= 2)
  const fresh = cleanState(null)
  for (const p of seasonal) {
    const inMonth = `2026-${String(p.month).padStart(2, '0')}-10`
    const after = `2027-${String((p.month % 12) + 1).padStart(2, '0')}-01`
    for (const d of days) assert.equal(onSale(p, d), monthOf(d) === p.month)
    assert.match(buy(fresh, p.id, 999, after).error, /^Back in /, p.id)
    assert.match(buy(fresh, p.id, 999).error, /^Back in /, 'no date, no sale')
    assert.match(buy(fresh, p.id, 0, inMonth).error, /more tickets/)
    const got = buy(fresh, p.id, p.price, inMonth)
    assert.deepEqual(got.owned, [p.id])
    assert.equal(got.look[p.group], p.id, 'straight into use')
    // Reloaded in any other month, it's still owned and still worn.
    assert.deepEqual(cleanState(JSON.parse(JSON.stringify(got))), got)
    assert.equal(toggle(got.look, p.id)[p.group], DEFAULT_LOOK[p.group])
    assert.equal(preview(DEFAULT_LOOK, p.id)[p.group], p.id, 'can be tried on all year')
    assert.match(backIn(p), new RegExp(MONTH_NAMES[p.month - 1]))
    assert.equal(seasonNews(inMonth).length, 1)
  }
  // Everything else is on sale every day, date or no date.
  for (const p of SHOP) if (!p.month) assert.ok(onSale(p, '2026-05-05') && onSale(p))
  assert.deepEqual(seasonNews('2026-05-05'), [])
})

test('saves from before outfits load with none, and a coat still goes with one', () => {
  const old = cleanState({ owned: ['grey', 'mint'], spent: 50, look: { cat: 'grey', neon: 'mint' } })
  assert.deepEqual(old, { owned: ['grey', 'mint'], spent: 50, look: { ...DEFAULT_LOOK, cat: 'grey', neon: 'mint' } })
  const dressed = buy(old, 'woolly', 25, '2026-12-21')
  assert.equal(dressed.look.cat, 'grey')
  assert.equal(dressed.look.outfit, 'woolly')
  assert.equal(cleanState({ owned: ['grey'], look: { outfit: 'grey' } }).look.outfit, 'none')
})

test('every prize has a hook on the pegboard, above the counter top', () => {
  const counter = layout().items.find((it) => it.kind === 'counter')
  assert.ok(SHOP.length <= PEG.cols * PEG.rows)
  SHOP.forEach((p, i) => {
    const s = pegSlot(i)
    assert.ok(s.x + PEG.w <= counter.w - 2 && s.y + PEG.h <= counter.h - 40, p.id)
  })
})

test('every cabinet has a figure on its roof that fits', () => {
  for (const g of GAMES) {
    const frames = topperRows(g.id)
    assert.ok(frames.length, g.id)
    for (const rows of frames) {
      assert.equal(rows.length, TOPPER.h, g.id)
      for (const row of rows) assert.equal(row.length, TOPPER.w, g.id + ': ' + row)
    }
  }
})

test('the room paints in every season, look and size', () => {
  const { items, width } = layout()
  const at = (id) => items.findIndex((it) => it.id === id)
  const base = {
    items,
    hover: -1,
    spot: 200,
    power: {},
    flicker: 0,
    floorTokens: [{ x: 300 }],
    cat: { mode: 'sleep', x: 300, y: 80 },
    visitor: { mode: 'jump', x: 340, y: 80 },
    claw: { phase: 'idle', x: 10, drop: 0, open: 2, pile: [{ kind: PLUSH_KINDS[0], x: 6, y: 68 }], held: null, won: null },
    music: { playing: true, song: 0 },
    particles: [],
    prizes: [],
    ticker: 'HELLO',
    scores: {},
    insert: null,
    daily: true,
    specials: {},
    worldWidth: width,
  }
  for (const day of ['2026-12-21', '2027-01-20', '2026-04-10', '2026-07-10', '2026-09-10', '2026-10-31', undefined])
    for (const [AW, AH, floorY] of [[195, 422, 250], [640, 400, 238], [188, 334, 160]])
      for (const [k, sel] of [[0, at('frame-job')], [1, at('counter')], [2, at('jukebox')]]) {
        const c = stubCanvas()
        const look = { cat: 'calico', outfit: ['none', 'woolly', 'pumpkin'][k], neon: Object.keys(NEON)[k], cabinet: Object.keys(FINISHES)[k], carpet: ['confetti', 'stars', 'checker'][k], ceiling: k ? 'disco' : 'none' }
        const camX = Math.round(Math.max(0, Math.min(width - AW, items[sel].cx - AW / 2)))
        for (const calm of [false, true])
          for (const t of [0.4, 3.7, 14.9])
            drawRoom(c.ctx, { ...base, AW, AH, floorY, camX, t, sel, look, saved: look, day, calm, shop: { items: SHOP, owned: ['pumpkin'], browse: 12 + (k % 2), tickets: 20, bellAt: -9, print: null } })
        assert.ok(c.ctx.calls.length > 60)
        for (const [name, args] of c.ctx.calls) if (name === 'fillRect') assert.ok(args.every(Number.isFinite), day + ' ' + args)
      }
})

test('an idle room takes fewer frames than a moving one', () => {
  assert.equal(frameGap(true, false), 0)
  assert.equal(frameGap(true, true), 0, 'the camera and claw stay smooth')
  // Just under two frames at 60 a second, so every other one is drawn.
  assert.ok(frameGap(false, false) > 1000 / 60 && frameGap(false, false) < 2000 / 60)
  assert.ok(frameGap(false, true) > frameGap(false, false))
})

test('machines step back from the card only where there is height to spare', () => {
  assert.equal(floorStrip(160), 0)
  assert.equal(floorStrip(212), 0)
  assert.ok(floorStrip(220) > 0)
  assert.equal(floorStrip(400), 12)
})

test('with less motion the ticker turns whole words at a time', () => {
  const text = 'WELCOME TO SKETCH ARCADE  *  NEW! LAMPLIGHTER: A STEP, THEN THE WIND  *  TIDE MOAT: SAVE THE SANDCASTLE'
  const starts = [...text.matchAll(/\S+/g)].map((m) => [m[0], m.index ? textWidth(text.slice(0, m.index)) + 1 : 0])
  for (const width of [90, 180, 300, 2000]) {
    const pages = tickerPages(text, width)
    for (const [from, to] of pages) assert.ok(to > from && to - from <= width, width + ': ' + from + '-' + to)
    for (const [word, from] of starts) {
      if (word === '*') continue
      assert.ok(pages.some(([a, b]) => from >= a && from + textWidth(word) <= b), word + ' is whole on a page at ' + width)
    }
  }
  assert.equal(tickerPages(text, 2000).length, 1)
  assert.deepEqual(tickerPages('', 100), [])
})
