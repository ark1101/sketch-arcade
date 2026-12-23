import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { GAMES } from '../games.js'
import { LOWER_WINS } from '../board.js'
import { specialOn } from '../specials.js'
import * as T from '../lib/today.js'

const root = fileURLToPath(new URL('../../', import.meta.url))
const DAY = '2026-12-22' // a Tuesday: Herd's special day

// A stand-in for localStorage. Text goes in as it is, anything else as JSON.
function box(entries = {}) {
  const data = new Map(Object.entries(entries).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]))
  return {
    get length() {
      return data.size
    },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  }
}
// What each game really writes when a day is finished.
const SAVES = {
  'frame-job': { wings: [], pending: null, done: true, total: 838 },
  firebreak: { log: [], tick: 900, done: true, score: 1290, saved: 0.7, cabins: 4 },
  snowplow: { route: [0, 1], done: true, score: 940, homes: 9, of: 12, bus: true, early: 2 },
  herd: { log: [], tick: 900, done: true, score: 1185, penned: 9, seconds: 48 },
  downhill: { log: [], tick: 900, done: true, score: 6310, time: 6310, misses: 0, crashes: 0 },
  'ant-trail': { steps: [], done: true, score: 164, lost: 2 },
  'tide-moat': { steps: [], done: true, score: 73, towers: 3 },
  minnow: { log: [], tick: 900, done: true, score: 880, home: 5 },
  lamplighter: { log: [1, 2], done: true, score: 412, burning: 6, of: 8 },
}
const ids = Object.keys(SAVES)
const played = (day, list = ids) => Object.fromEntries(list.map((id) => [T.saveKey(id, day), SAVES[id]]))

test('the dailies are every playable game but the story, in floor order', () => {
  assert.deepEqual(T.DAILIES.map((d) => d.id), ids)
  assert.deepEqual(T.DAILIES.map((d) => d.id), GAMES.filter((g) => !g.story).map((g) => g.id))
  assert.equal(T.DAILIES.find((d) => d.id === 'downhill').short, 'Downhill')
  assert.equal(T.DAILIES.find((d) => d.id === 'herd').short, 'Herd')
  for (const d of T.DAILIES) assert.equal(d.timed, LOWER_WINS.has(d.id), d.id + ' agrees with the board on which way is best')
})

test('saves are looked for where each game keeps them', async () => {
  for (const id of ids) {
    const { keyFor } = await import('../../games/' + id + '/src/store.js')
    assert.equal(T.saveKey(id, DAY), keyFor(DAY), id)
  }
})

test('a finished day is read with its score, an unfinished one is not', () => {
  assert.deepEqual(T.doneOn(DAY, box()), {})
  assert.deepEqual(T.doneOn(DAY, box(played(DAY))), {
    'frame-job': 838,
    firebreak: 1290,
    snowplow: 940,
    herd: 1185,
    downhill: 6310,
    'ant-trail': 164,
    'tide-moat': 73,
    minnow: 880,
    lamplighter: 412,
  })
  const store = box({
    ...played('2026-12-21'),
    [T.saveKey('herd', DAY)]: { log: [[1, 2]], tick: 40 },
    [T.saveKey('minnow', DAY)]: { done: true, score: 0 },
    [T.saveKey('downhill', DAY)]: { done: true, score: 0 },
    [T.saveKey('snowplow', DAY)]: { draft: [0, 1] },
    [T.saveKey('firebreak', DAY)]: 'null',
  })
  assert.deepEqual(T.doneOn(DAY, store), { minnow: 0 }, 'a finished game can score 0, a race with no time was not run')
  assert.deepEqual(T.begunOn(DAY, store), ['snowplow', 'herd'])
  assert.deepEqual(T.doneOn(DAY, null), {}, 'no storage, no fuss')
  assert.deepEqual(T.begunOn(DAY, null), [])
})

test('a time from the drawn-line Downhill is a day played, not a record', () => {
  const store = box({
    'downhill:1:2026-12-14': { done: true, score: 640, paths: [] },
    'downhill:1:2026-12-20': { done: true, score: 1281, log: [] },
    ['downhill:1:' + DAY]: { done: true, score: 1310 },
  })
  const { downhill } = T.readBook(store)
  assert.equal(Object.keys(downhill).length, 3)
  assert.deepEqual(T.raceTimes('downhill', downhill, store).sort(), [1281, 1310])
})

test('one broken save never hides the others', () => {
  const store = box({
    'herd:1:2026-12-19': '{"log":[[1',
    ...played('2026-12-20', ['herd']),
    'herd:1:2026-12-18': 'undefined',
    ...played(DAY, ['herd', 'minnow']),
    'minnow:1:2026-12-17': '7',
    'arcade:tokens': '3',
    'herd:seen-help': 'true',
    'floodlight:1': '{"done":true}',
    'someone-else:1:2026-12-20': '{"done":true,"score":9}',
    'herd:1:2026-99-99': '{"done":true,"score":9}',
    'herd:1:2026-02-30': '{"done":true,"score":9}',
  })
  const book = T.readBook(store)
  assert.deepEqual(book.herd, { '2026-12-20': 1185, [DAY]: 1185 })
  assert.deepEqual(book.minnow, { [DAY]: 880 })
  assert.deepEqual(Object.keys(book), ids, 'every daily has a page, played or not')
  assert.deepEqual(T.playedDays(book), ['2026-12-20', DAY])
  assert.deepEqual(T.playedDays(T.readBook(null)), [])
})

test('a full day is every machine that was on the floor then', () => {
  const book = T.readBook(
    box({
      ...played('2026-12-16', ids.filter((id) => id !== 'lamplighter')), // before Lamplighter arrived
      ...played('2026-12-17', ids.filter((id) => id !== 'lamplighter')),
      ...played('2026-12-18'),
      ...played('2026-12-19', ['herd']),
    }),
  )
  assert.deepEqual(T.fullDays(book), ['2026-12-16', '2026-12-18'])
})

test('streaks: today keeps one going, yesterday keeps it alive, a gap ends it', () => {
  const s = (days, today = DAY) => T.streakOf(days, today)
  assert.deepEqual(s([]), { current: 0, best: 0 })
  assert.deepEqual(s([DAY]), { current: 1, best: 1 })
  assert.deepEqual(s(['2026-12-20', '2026-12-21']), { current: 2, best: 2 }, 'today is still to play')
  assert.deepEqual(s(['2026-12-20', '2026-12-21', DAY]), { current: 3, best: 3 })
  assert.deepEqual(s(['2026-12-19', '2026-12-20']), { current: 0, best: 2 })
  assert.deepEqual(s([DAY, '2026-12-01', '2026-12-03', '2026-12-02', '2026-12-02']), { current: 1, best: 3 }, 'any order, repeats and all')
  assert.deepEqual(s(['2026-12-31', '2027-01-01', '2027-01-02'], '2027-01-02'), { current: 3, best: 3 }, 'over the new year')
  assert.deepEqual(s(['2028-02-28', '2028-02-29', '2028-03-01'], '2028-03-01'), { current: 3, best: 3 }, 'and a leap day')
})

test('the next machine is the first one still to play, going round', () => {
  const next = (id, store) => T.nextUp(id, DAY, store)?.id ?? null
  assert.equal(next('frame-job', box()), 'firebreak')
  assert.equal(next('lamplighter', box()), 'frame-job', 'past the end, back to the start')
  assert.equal(next('floodlight', box()), 'frame-job', 'the story starts the round from the top')
  assert.equal(next('firebreak', box(played(DAY, ['snowplow', 'herd']))), 'downhill')
  assert.equal(next('herd', box(played(DAY, ids.filter((id) => id !== 'firebreak')))), 'firebreak')
  assert.equal(next('herd', box(played(DAY, ids.filter((id) => id !== 'herd')))), 'herd', 'the only one left is the one you are on')
  assert.equal(next('herd', box(played(DAY))), null)
  assert.equal(T.nextUp('herd', '2026-12-10', box(played('2026-12-10', ids.filter((id) => id !== 'lamplighter')))), null, 'a machine not here yet is not asked for')
  assert.equal(T.nextUp('frame-job', DAY, box()).title, 'Firebreak')
})

test('walking to a machine leaves a note for its page and goes there', () => {
  const note = new Map()
  globalThis.sessionStorage = { setItem: (k, v) => note.set(k, v) }
  globalThis.location = { href: '' }
  T.goTo('herd')
  assert.deepEqual([...note], [['arcade:enter', 'herd'], ['arcade:at', 'herd']])
  assert.ok(location.href.endsWith('/games/herd/'), location.href)
  assert.ok(existsSync(root + 'games/herd/index.html'))
  T.goTo('minnow', '#day/2026-12-20')
  assert.ok(location.href.endsWith('/games/minnow/#day/2026-12-20'))
  T.goTo('nowhere')
  assert.ok(location.href.endsWith('#day/2026-12-20'), 'an unknown machine goes nowhere')
  delete globalThis.sessionStorage
  T.goTo('floodlight')
  assert.ok(location.href.endsWith('/games/floodlight/'), 'and it works without storage')
  delete globalThis.location
})

test('the round adds the day up', async () => {
  const { roundOf, EMOJI, unitOf } = await import('../round.js')
  const r = roundOf({ day: DAY, done: { herd: 1185, downhill: 6310 }, begun: ['minnow', 'herd'], days: [DAY, '2026-12-21'], placeOf: (id) => ({ herd: 2, minnow: 1 })[id] ?? null })
  assert.equal(r.count, 2)
  assert.equal(r.total, 9)
  assert.equal(r.left, 7)
  assert.deepEqual(r.streak, { current: 2, best: 2 })
  const by = Object.fromEntries(r.rows.map((x) => [x.id, x]))
  assert.equal(by.downhill.score, '1:03.10', 'a race shows its time')
  assert.equal(by.herd.place, 2)
  assert.equal(by.minnow.place, null, 'no place without a finished run')
  assert.ok(by.minnow.begun && !by.herd.begun)
  assert.equal(by.herd.special, specialOn('herd', DAY))
  assert.equal(roundOf({ day: '2026-12-10', done: {} }).total, 8, 'before Lamplighter there were eight')
  for (const id of ids) assert.ok(EMOJI[id], id + ' has a picture for messages')
  assert.equal(unitOf('herd'), 'points')
})

test('the day reads well as a message, and gives nothing away', async () => {
  const { roundOf, dayText } = await import('../round.js')
  const done = Object.fromEntries(ids.map((id) => [id, SAVES[id].score ?? SAVES[id].total]))
  const url = 'https://example.test/arcade/'
  assert.equal(
    dayText(roundOf({ day: DAY, done: { herd: 1185 }, days: [DAY] }), url),
    'Sketch Arcade · Dec 22\n🐑 Herd 1185\n1 of 9 done\n' + url,
  )
  const all = dayText(roundOf({ day: DAY, done, days: ['2026-12-20', '2026-12-21', DAY], placeOf: (id) => ({ herd: 1, minnow: 8 })[id] ?? null }), url).split('\n')
  assert.equal(all.length, 12)
  assert.ok(all.includes('⛷️ Downhill 1:03.10'))
  assert.ok(all.includes('🏰 Tide Moat 73%'))
  assert.ok(all.includes('🐜 Ant Trail 164 crumbs'))
  assert.ok(all.includes('💡 Lamplighter 412 glow'))
  assert.ok(all.includes('🐑 Herd 1185 🥇'), 'a medal for a place in the top three')
  assert.ok(all.includes('🐟 Minnow 880'), 'and none for 8th')
  assert.equal(all.at(-2), 'All 9 done ⭐ · 3 days in a row')
})

test('the wait for new puzzles counts down in hours and minutes', async () => {
  const { waitFor } = await import('../round.js')
  assert.equal(waitFor(8 * 3600e3 + 12.4 * 60e3), '8h 13m')
  assert.equal(waitFor(3600e3), '1h 0m')
  assert.equal(waitFor(90e3), '2m')
  assert.equal(waitFor(200), '1m')
})

test('the lights on the button follow the round', async () => {
  const { roundOf, lights } = await import('../round.js')
  const svg = lights(roundOf({ day: DAY, done: { herd: 5 } }))
  assert.equal(svg.match(/<path/g).length, 9)
  assert.equal(svg.match(/#9be36b/g).length, 1, 'only Herd is lit')
  assert.match(svg, /viewBox="0 0 11 11"/)
})

test('the picture of the day has a cabinet for every daily, with its name on it', async () => {
  const calls = []
  const ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (...a) => calls.push([k, a])), set: (o, k, v) => ((o[k] = v), true) })
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }), addEventListener() {} }
  const { drawWall, CELL } = await import('../daycard.js')
  const { roundOf } = await import('../round.js')
  const { textWidth } = await import('../pixel.js')
  for (const d of T.DAILIES) assert.ok(textWidth(d.short.toUpperCase()) <= CELL.w - 4, d.short + ' fits its marquee')
  const wall = drawWall(roundOf({ day: DAY, done: { herd: 1185, downhill: 6310 }, days: [DAY] }))
  assert.equal(wall.width, 160, 'three across, and three pixels to one in the frame')
  assert.equal(wall.height, 190)
  assert.ok(calls.filter(([k, a]) => k === 'fillRect' && a.some((v) => !Number.isFinite(v))).length === 0)
  delete globalThis.document
})
