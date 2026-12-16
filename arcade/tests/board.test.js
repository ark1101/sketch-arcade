// The shared hi-score board's pure parts: ranks, score text, watch links and
// initials. (The network side is checked against the live board by hand.)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { place, fmtScore, fmtWeek, runHash, LOWER_WINS, myBoards, weekStart } from '../board.js'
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
