// The shared hi-score board: ranks, score text, watch links, initials, places,
// and signing over a bad connection (with a pretend server and storage; the
// live board is never called).
import { test, beforeEach, afterEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import {
  place, fmtScore, fmtWeek, runHash, LOWER_WINS, myBoards, weekStart, addDays, ago, sharedPlaces, standing, spread,
  stillAccepted, unsent, withRun, settled, queuedRuns, whyStatus, submitRun, fetchBoard, fetchPlace, sendRuns, flushRuns, localDay,
} from '../board.js'
import { tidy } from '../tidy.js'
import { cleanInitials, okInitials } from '../initials.js'
import { GAMES as CABINETS } from '../games.js'

// Every daily puzzle in the arcade.
const GAMES = CABINETS.filter((g) => g.status === 'play' && !g.story)
  .map((g) => g.id)
  .sort()

test('the daily puzzles are the ones the board knows', () => {
  assert.deepEqual(GAMES, ['ant-trail', 'downhill', 'firebreak', 'frame-job', 'herd', 'lamplighter', 'minnow', 'snowplow', 'tide-moat'])
})

test('ranks read like an arcade', () => {
  const got = [1, 2, 3, 4, 10, 11, 12, 13, 21, 22, 23, 101, 111, 112].map(place)
  assert.deepEqual(got, ['1ST', '2ND', '3RD', '4TH', '10TH', '11TH', '12TH', '13TH', '21ST', '22ND', '23RD', '101ST', '111TH', '112TH'])
})

test('scores read as each game shows them', () => {
  assert.equal(fmtScore('downhill', 1281), '12.81')
  assert.equal(fmtScore('downhill', 6512), '1:05.12')
  assert.equal(fmtScore('tide-moat', 99), '99%')
  assert.equal(fmtScore('minnow', 444), '444')
  assert.deepEqual([...LOWER_WINS], ['downhill'])
})

test('your boards list the days this browser signed, newest first', () => {
  const data = {
    'arcade:hs:herd:2026-12-14': JSON.stringify({ code: '2~a', rank: 3, score: 210, initials: 'ABC' }),
    'arcade:hs:herd:2026-12-16': JSON.stringify({ code: '2~b', rank: 1, score: 260, initials: 'ABC' }),
    'arcade:hs:herd:2026-12-15': JSON.stringify({ code: '2~c' }), // sent but never placed
    'arcade:hs:herd:2026-12-13': JSON.stringify({ code: '2~d', refused: 'no' }),
    'arcade:hs:herd:junk': JSON.stringify({ rank: 1, score: 1 }),
    'arcade:hs:minnow:2026-12-16': JSON.stringify({ code: '2~e', rank: 2, score: 400, initials: 'ABC' }),
    'arcade:hs:herd:2026-12-12': '{broken',
  }
  const keys = Object.keys(data)
  const store = { length: keys.length, key: (i) => keys[i], getItem: (k) => data[k] }
  const got = myBoards('herd', store)
  assert.deepEqual(
    got.map((r) => [r.day, r.rank, r.score]),
    [
      ['2026-12-16', 1, 260],
      ['2026-12-14', 3, 210],
    ],
  )
  assert.equal(runHash('herd', got[0]), '#day/2026-12-16/260/2~b', 'each one links to its run')
  assert.deepEqual(myBoards('herd', null), [], 'no storage, no history')
})

test('initials are three capital letters, and a few are off the board', () => {
  assert.equal(cleanInitials('a1b c'), 'ABC')
  assert.equal(cleanInitials('zzzz'), 'ZZZ')
  assert.equal(cleanInitials(null), '')
  assert.ok(okInitials('ABC'))
  assert.ok(!okInitials('AB'))
  assert.ok(!okInitials('abc'))
  assert.ok(!okInitials('FUK'))
})

test('every game loads the watch links the board makes', async () => {
  const today = '2026-12-15'
  for (const game of GAMES) {
    const { parseHash } = await import(`../../games/${game}/src/rng.js`)
    // Each game's codes use its own letters: Frame Job's have no dots, three games use ~.
    const code = game === 'frame-job' ? 'AbC-_9' : ['minnow', 'ant-trail', 'tide-moat'].includes(game) ? 'AbC-_.9~' : 'AbC-_.9'
    const row = { day: '2026-12-14', score: 412, code }
    const h = parseHash(runHash(game, row), today)
    assert.equal(h.mode, 'daily', game)
    assert.equal(h.day, '2026-12-14', game)
    assert.equal(h.target, 412, game)
    assert.equal(h.digs ?? h.runs ?? h.moves, row.code, game)
  }
  assert.equal(runHash('firebreak', { day: '2026-12-14', score: 3, code: '' }), null)
  // A Floodlight arcade run has no page to be watched on.
  assert.equal(runHash('floodlight', { day: '2026-12-14', score: 3, code: 'AbC' }), null)
})

test('Floodlight scores read like they do in the game', () => {
  assert.equal(fmtScore('floodlight', 125984), '125,984')
  assert.equal(fmtWeek('floodlight', 1259840), '1,259,840')
})

// The server function imports the games' rules from the repo at one commit.
// If those rules change, the server must move to the new commit and be
// redeployed, or it will turn down real runs (see README, "Shared hi-scores").
test('the hi-score server checks runs with the rules the site plays', async (t) => {
  const { readFileSync } = await import('node:fs')
  const { execFileSync } = await import('node:child_process')
  const root = new URL('../../', import.meta.url)
  const server = readFileSync(new URL('supabase/functions/submit/index.ts', root), 'utf8')
  const shas = new Set([...server.matchAll(/sketch-arcade\/([0-9a-f]{40})\//g)].map((m) => m[1]))
  assert.equal(shas.size, 1, 'every import names the same commit')
  const [sha] = shas
  // Every file the checkers load, following their imports.
  const files = new Set(['arcade/initials.js'])
  // Every game the server checks: the daily puzzles and Floodlight's arcade run.
  const served = [...server.matchAll(/games\/([\w-]+)\/src\/verify\.js/g)].map((m) => m[1]).sort()
  assert.deepEqual(served, [...GAMES, 'floodlight'].sort())
  const todo = served.map((g) => `games/${g}/src/verify.js`)
  while (todo.length) {
    const f = todo.pop()
    if (files.has(f)) continue
    files.add(f)
    for (const m of readFileSync(new URL(f, root), 'utf8').matchAll(/from '(\.\.?\/[\w./-]+\.js)'/g)) todo.push(new URL(m[1], new URL(f, root)).href.slice(root.href.length))
  }
  let changed
  try {
    changed = execFileSync('git', ['diff', '--name-only', sha, '--', ...files], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return t.skip('this checkout does not have commit ' + sha.slice(0, 7))
  }
  assert.equal(changed, '', 'game rules changed since the hi-score server was deployed: point it at the new commit and redeploy')
})

test('the weekly board runs Monday to Sunday', () => {
  assert.equal(weekStart('2026-12-14'), '2026-12-14') // a Monday
  assert.equal(weekStart('2026-12-16'), '2026-12-14')
  assert.equal(weekStart('2026-12-20'), '2026-12-14') // Sunday ends it
  assert.equal(weekStart('2026-12-21'), '2026-12-21')
  assert.equal(weekStart('2027-01-01'), '2026-12-28') // across a new year
  assert.equal(weekStart('2028-03-01'), '2028-02-28') // and a leap day
})

test('a week of Tide Moat adds up to points, not a percentage', () => {
  assert.equal(fmtWeek('tide-moat', 412), '412')
  assert.equal(fmtWeek('herd', 900), '900')
  assert.equal(fmtWeek('downhill', 12345), fmtScore('downhill', 12345))
})

// ---------- places ----------

test('equal scores share a place', () => {
  const rows = [99, 97, 97, 90, 90, 90, 12].map((score) => ({ score }))
  assert.deepEqual(sharedPlaces(rows), [1, 2, 2, 4, 4, 4, 7])
  assert.deepEqual(sharedPlaces([]), [])
})

test('where a score stands: its place, who it beats and the next one up', () => {
  const day = [300, 280, 280, 250, 200, 200, 150, 100, 90, 80, 10]
  assert.deepEqual(standing(day, 200), { place: 5, total: 11, ties: 1, beat: 50, next: { place: 4, gap: 50 }, lead: null })
  assert.deepEqual(standing(day, 250).next, { place: 2, gap: 30 }, 'the next place up is shared')
  assert.deepEqual(standing(day, 300), { place: 1, total: 11, ties: 0, beat: 100, next: null, lead: 20 })
  assert.equal(standing(day, 10).beat, 0)
  // A race: lower wins.
  assert.deepEqual(standing([1200, 1250, 1300, 1450], 1300, true), { place: 3, total: 4, ties: 0, beat: 33, next: { place: 2, gap: 50 }, lead: null })
  assert.equal(standing([1200, 1250], 1200, true).lead, 50)
  // On your own, there's nobody to beat.
  assert.deepEqual(standing([5], 5), { place: 1, total: 1, ties: 0, beat: 0, next: null, lead: null })
  // Only the best thousand scores are read; the rest are all worse.
  assert.equal(standing([9, 8, 7], 7, false, 101).beat, 98)
  assert.equal(standing(day, 123), null, 'an entry pulled off the board has no place')
})

test('percentages never round up to a brag', () => {
  // Ahead of 199 of 200 others: 99%, not 100%.
  const day = Array.from({ length: 201 }, (_, i) => i)
  assert.equal(standing(day, 199).beat, 99)
})

test('the day’s spread runs from worst to best, with your column marked', () => {
  const sp = spread([10, 20, 30, 40, 50, 60], 60, false, 5)
  assert.deepEqual(sp, { counts: [1, 1, 1, 1, 2], mine: 4 })
  assert.equal(spread([10, 20, 30, 40, 50, 60], 10, true, 5).mine, 4, 'in a race the fastest is on the right')
  assert.equal(spread([5, 5, 5], 5), null, 'nothing to show when everyone tied')
  // One terrible run doesn't squash the others together.
  const many = [...Array.from({ length: 40 }, (_, i) => 1000 + i * 10), 90000]
  const race = spread(many, null, true, 12)
  assert.ok(race.counts.filter(Boolean).length > 8)
  assert.equal(race.counts.reduce((a, b) => a + b), many.length)
  assert.equal(race.mine, -1)
})

test('how long ago a run was signed', () => {
  const now = Date.parse('2026-12-16T12:00:00Z')
  const back = (min) => ago(new Date(now - min * 60000).toISOString(), now)
  assert.deepEqual([0, 5, 59, 60, 300, 2879, 2880].map(back), ['just now', '5m ago', '59m ago', '1h ago', '5h ago', '47h ago', '2d ago'])
  assert.equal(ago('junk', now), '')
})

// ---------- signing over a bad connection ----------

const HERE = { day: localDay() }
const KEY = 'arcade:hs:herd:' + HERE.day
let data
let calls
let answer // what the pretend server does with a request

const fakeStore = (map) => ({
  get length() {
    return map.size
  },
  key: (i) => [...map.keys()][i] ?? null,
  getItem: (k) => map.get(k) ?? null,
  setItem: (k, v) => void map.set(k, String(v)),
  removeItem: (k) => void map.delete(k),
})
const json = (status, body, head = {}) => new Response(body == null ? null : JSON.stringify(body), { status, headers: head })
const entry = (key = KEY) => (data.has(key) ? JSON.parse(data.get(key)) : null)
const put = (key, v) => data.set(key, JSON.stringify(v))
const was = { fetch: globalThis.fetch, localStorage: Object.getOwnPropertyDescriptor(globalThis, 'localStorage') }

beforeEach(() => {
  mock.timers.reset() // a skipped test never gets to its afterEach
  data = new Map([['arcade:initials', '"ZOE"']])
  calls = []
  answer = (b) => json(200, { score: 200, initials: b.initials, rank: 3 })
  Object.defineProperty(globalThis, 'localStorage', { value: fakeStore(data), configurable: true, writable: true })
  globalThis.fetch = async (url, opts = {}) => {
    const body = opts.body ? JSON.parse(opts.body) : null
    calls.push({ url: String(url), body })
    return answer(body, opts)
  }
  // Retries wait a minute or more: keep them out of the tests' way.
  mock.timers.enable({ apis: ['setTimeout'] })
})
afterEach(() => {
  mock.timers.reset()
  globalThis.fetch = was.fetch
  if (was.localStorage) Object.defineProperty(globalThis, 'localStorage', was.localStorage)
  else delete globalThis.localStorage
})

test('each way of failing gets its own word', async () => {
  assert.deepEqual([400, 409, 413, 422].map(whyStatus), Array(4).fill('refused'))
  assert.equal(whyStatus(429), 'busy')
  assert.deepEqual([408, 504].map(whyStatus), ['timeout', 'timeout'])
  // The gateway's own errors aren't the board's verdict on a run.
  assert.deepEqual([401, 403, 404, 500, 502, 503].map(whyStatus), Array(6).fill('down'))

  answer = () => json(422, { error: "That run doesn't check out." })
  assert.deepEqual(await submitRun({}), { ok: false, status: 422, why: 'refused', error: "That run doesn't check out." })
  answer = () => Promise.reject(new TypeError('Failed to fetch'))
  assert.equal((await submitRun({})).why, 'unreachable')
  answer = () => new Response('<html>oops', { status: 200 })
  assert.equal((await submitRun({})).why, 'down', 'an answer that isn’t the board’s')
  answer = () => json(503, null)
  await assert.rejects(fetchBoard('herd', HERE.day), { why: 'down' })
})

test('a request that never answers is given up on', async () => {
  answer = (_, { signal }) => new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason)))
  const read = fetchBoard('herd', HERE.day)
  const sent = submitRun({})
  mock.timers.tick(8000)
  await assert.rejects(read, { why: 'timeout' })
  mock.timers.tick(17000)
  assert.equal((await sent).why, 'timeout')
})

test('reading a board, and a place on it', async () => {
  answer = () => json(200, [{ score: 5 }], { 'content-range': '0-0/57' })
  assert.deepEqual(await fetchBoard('herd', HERE.day), { rows: [{ score: 5 }], total: 57 })
  answer = () => json(200, null, { 'content-range': '*/16' })
  assert.equal(await fetchPlace('downhill', 1300), 17)
  assert.match(calls.at(-1).url, /score=lt\.1300/, 'faster runs are ahead in a race')
  await fetchPlace('herd', 210)
  assert.match(calls.at(-1).url, /score=gt\.210/)
})

test('what an entry holds as runs are finished and answered', () => {
  const placed = { code: 'a', rank: 4, score: 100, initials: 'ZOE' }
  assert.deepEqual(withRun(null, 'a'), { code: 'a' })
  assert.equal(withRun(placed, 'a'), placed, 'the same run again changes nothing')
  assert.deepEqual(withRun({ code: 'x', refused: 'no' }, 'a'), { code: 'a' })
  // Floodlight: another run waits beside the one that's on the board.
  const two = withRun(placed, 'b')
  assert.deepEqual(two, { ...placed, next: ['b'] })
  assert.deepEqual(unsent(two), ['b'])
  assert.deepEqual(unsent(withRun({ code: 'a', queued: 1 }, 'b')), ['a', 'b'], 'and a run that never got through isn’t lost')
  // A worse run: the first one stands, and keeps its own code.
  assert.deepEqual(settled(two, 'b', { ok: true, already: true, rank: 5, score: 100, initials: 'ZOE' }), { ...placed, rank: 5 })
  assert.deepEqual(settled(two, 'b', { ok: true, better: true, rank: 1, score: 300, initials: 'ZOE' }), { code: 'b', rank: 1, score: 300, initials: 'ZOE' })
  assert.deepEqual(settled(two, 'b', { ok: false, error: 'no' }), placed, 'a refused run doesn’t take the good one with it')
  assert.deepEqual(settled({ code: 'a' }, 'a', { ok: false, error: "doesn't" }), { code: 'a', refused: 'doesn’t' })
  assert.deepEqual(unsent({ code: 'a', refused: 'no' }), [])
})

test('a run that can’t be sent waits, and goes when the board is back', async () => {
  put(KEY, { code: '2~run' })
  answer = () => Promise.reject(new TypeError('Failed to fetch'))
  assert.equal(await sendRuns('herd', HERE.day), false)
  assert.deepEqual(entry(), { code: '2~run', queued: 1 })
  assert.deepEqual(queuedRuns(), [{ game: 'herd', day: HERE.day }])
  for (const status of [429, 500, 404]) {
    answer = () => json(status, { error: 'x' })
    await flushRuns()
    assert.deepEqual(entry(), { code: '2~run', queued: 1 }, 'still waiting after a ' + status)
  }
  // It had arrived after all, and the answer got lost: the server says so.
  answer = (b) => json(200, { score: 210, initials: b.initials, rank: 2, already: true })
  await flushRuns()
  assert.deepEqual(entry(), { code: '2~run', rank: 2, score: 210, initials: 'ZOE' })
  assert.deepEqual(queuedRuns(), [])
  const n = calls.length
  await flushRuns()
  assert.equal(calls.length, n, 'nothing is sent twice')
})

test('a run that’s turned down is not sent again', async () => {
  put(KEY, { code: '2~run' })
  answer = () => json(422, { error: "That run doesn't check out." })
  await sendRuns('herd', HERE.day)
  assert.deepEqual(entry(), { code: '2~run', refused: 'That run doesn’t check out.' })
  assert.deepEqual(queuedRuns(), [])
  // Unless it was only the initials.
  put(KEY, { code: '2~run' })
  answer = () => json(400, { error: 'Pick other initials.' })
  await sendRuns('herd', HERE.day)
  assert.deepEqual(entry(), { code: '2~run' })
})

test('the same run is never on its way twice', async () => {
  put(KEY, { code: '2~run' })
  let open
  answer = (b) => new Promise((yes) => (open = () => yes(json(200, { score: 1, initials: b.initials, rank: 1 }))))
  const first = sendRuns('herd', HERE.day)
  assert.equal(await sendRuns('herd', HERE.day), true)
  await flushRuns()
  assert.equal(calls.length, 1)
  assert.equal(calls[0].body.code, '2~run')
  assert.match(calls[0].body.player, /^[0-9a-f-]{36}$/)
  open()
  await first
  assert.equal(entry().rank, 1)
})

test('two Floodlight runs from offline are both sent, in order', async () => {
  const key = 'arcade:hs:floodlight:' + HERE.day
  put(key, { code: 'one', queued: 1, next: ['two'] })
  answer = (b) => json(200, b.code === 'one' ? { score: 900, initials: 'ZOE', rank: 1 } : { score: 900, initials: 'ZOE', rank: 1, already: true })
  await flushRuns()
  assert.deepEqual(calls.map((c) => c.body.code), ['one', 'two'])
  assert.deepEqual(entry(key), { code: 'one', rank: 1, score: 900, initials: 'ZOE' })
})

test('a run the server chokes on doesn’t hold up the ones behind it', async () => {
  const stuck = 'arcade:hs:ant-trail:' + HERE.day
  put(stuck, { code: 'bad', queued: 1 })
  put(KEY, { code: '2~run', queued: 1 })
  answer = (b) => (b.code === 'bad' ? json(546, {}) : json(200, { score: 1, initials: b.initials, rank: 1 }))
  await flushRuns()
  assert.equal(entry().rank, 1)
  assert.deepEqual(entry(stuck), { code: 'bad', queued: 1 }, 'and keeps its own place in the queue')
})

test('without initials nothing is sent', async () => {
  data.delete('arcade:initials')
  put(KEY, { code: '2~run' })
  await sendRuns('herd', HERE.day)
  assert.equal(calls.length, 0)
})

test('a waiting run is dropped once the server won’t take its day', () => {
  const now = Date.parse('2026-12-16T12:00:00Z')
  assert.ok(stillAccepted('2026-12-16', now) && stillAccepted('2026-12-15', now) && stillAccepted('2026-12-17', now))
  assert.ok(!stillAccepted('2026-12-14', now) && !stillAccepted('2026-12-18', now))
  assert.ok(stillAccepted('2026-12-15', Date.parse('2026-12-16T17:59:00Z')))
  assert.ok(!stillAccepted('2026-12-15', Date.parse('2026-12-16T18:01:00Z')))
  assert.ok(!stillAccepted('junk', now))

  put('arcade:hs:herd:2026-12-15', { code: 'a', queued: 1 })
  put('arcade:hs:minnow:2026-12-10', { code: 'b', queued: 1 })
  put('arcade:hs:floodlight:2026-12-10', { code: 'c', rank: 2, score: 9, initials: 'ZOE', next: ['d'], queued: 1 })
  put('arcade:hs:snowplow:2026-12-16', { code: 'e' }) // never tried: it's still for the player to sign
  assert.deepEqual(queuedRuns(localStorage, now), [{ game: 'herd', day: '2026-12-15' }])
  assert.equal(entry('arcade:hs:minnow:2026-12-10'), null)
  assert.deepEqual(entry('arcade:hs:floodlight:2026-12-10'), { code: 'c', rank: 2, score: 9, initials: 'ZOE' })
  assert.deepEqual(queuedRuns(null, now), [])
})

test('tidying an old entry clears what never got sent, not the place', () => {
  put('arcade:hs:floodlight:2026-01-01', { code: 'a', rank: 2, score: 9, initials: 'ZOE', next: ['b'], queued: 1 })
  put('arcade:hs:herd:2026-01-01', { code: 'a', queued: 1 })
  put('arcade:hs:herd:2026-12-15', { code: 'a', queued: 1 })
  assert.equal(tidy(localStorage, '2026-12-16'), 2)
  assert.deepEqual(entry('arcade:hs:floodlight:2026-01-01'), { rank: 2, score: 9, initials: 'ZOE' })
  assert.equal(entry('arcade:hs:herd:2026-01-01'), null)
  assert.deepEqual(entry('arcade:hs:herd:2026-12-15'), { code: 'a', queued: 1 })
  assert.equal(tidy(localStorage, '2026-12-16'), 0)
})

test('a full or locked store still lets a run be signed', async () => {
  localStorage.setItem = () => {
    throw new DOMException('full', 'QuotaExceededError')
  }
  put(KEY, { code: '2~run' })
  assert.equal(await sendRuns('herd', HERE.day), true)
  assert.equal(calls.length, 1, 'and is only sent once')
})

test('days step over months and years', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(addDays('2028-03-01', -1), '2028-02-29')
})

test('a browser that blocks storage still gets a page', async () => {
  const { tidy } = await import('../tidy.js')
  const { myBoards, queuedRuns } = await import('../board.js')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw new Error('blocked')
    },
  })
  assert.deepEqual(myBoards('herd'), [])
  assert.deepEqual(queuedRuns(), [])
  assert.equal(tidy(), 0)
})
