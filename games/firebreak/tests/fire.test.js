import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeValley } from '../src/valley.js'
import { simulate, arrive, tooHot, windWeights, SHIFT, HEAD } from '../src/fire.js'
import { COLS, ROWS, N, BURNS, CABIN, WATER, idx, line4, digCost } from '../src/land.js'
import { encodeDigs, decodeDigs } from '../src/codec.js'
import { solve } from '../src/solver.js'
import { parseHash, dayShift } from '../src/rng.js'

const days = (from, n) => Array.from({ length: n }, (_, i) => dayShift(from, i))
const FROM = '2026-12-15'

test('the same day makes the same valley and the same fire', () => {
  const a = makeValley(FROM),
    b = makeValley(FROM)
  assert.deepEqual(a, b)
  const hot = tooHot(arrive(a))
  const dig = line4(5, 20, 20, 20)
    .map(([x, y]) => idx(x, y))
    .filter((i) => !hot[i] && digCost(a.land[i]) === 1)
  const r1 = simulate(a, dig.slice(0, 20), []),
    r2 = simulate(b, dig.slice(0, 20), [])
  assert.ok(r1)
  assert.equal(r1.score, r2.score)
  assert.deepEqual(r1.fire.start, r2.fire.start)
  assert.notDeepEqual(makeValley(dayShift(FROM, 1)).land, a.land)
})

test('valleys are fair: a strike that burns, threatened cabins, and room to dig', () => {
  for (const day of days(FROM, 40)) {
    const v = makeValley(day)
    assert.ok(BURNS[v.land[v.strike]], day + ': strike lands on fuel')
    assert.ok(v.cabins.length >= 3, day + ': at least three cabins')
    for (const c of v.cabins) assert.equal(v.land[c], CABIN)
    const none = simulate(v)
    assert.ok(none.saved < 0.85, day + ': the fire spreads if nobody digs (' + none.saved + ')')
    assert.ok(none.cabinsSaved < v.cabins.length, day + ': at least one cabin is in danger')
    assert.ok(none.end > SHIFT, day + ': still burning when the wind turns')
    const s = arrive(v)
    assert.equal(s.t, HEAD)
    assert.ok(s.burning.length > 1, day + ': the fire has a head start')
  }
})

test('wind pushes the fire: downwind gets the most heat, upwind almost none', () => {
  for (let dir = 0; dir < 8; dir++)
    for (const strength of [1, 2, 3]) {
      const w = windWeights({ dir, strength })
      if (dir % 2 === 0) assert.equal(Math.max(...w), w[dir])
      const ahead = w[dir] + w[(dir + 1) % 8] + w[(dir + 7) % 8]
      const behind = w[(dir + 4) % 8] + w[(dir + 3) % 8] + w[(dir + 5) % 8]
      assert.ok(ahead > 2 * behind, `dir ${dir} strength ${strength}: ${w}`)
      assert.ok(w[(dir + 4) % 8] <= 9 && w.every((x) => x >= 1))
    }
})

test('a four-connected break stops the fire, and embers jump a thin one in strong wind', () => {
  // A flat meadow, wind blowing east, a north-south break.
  const land = new Uint8Array(N)
  const base = { seed: 'flat', land, strike: idx(4, 19), cabins: [], shovel: [999, 999] }
  const wall = (x) => Array.from({ length: ROWS }, (_, y) => idx(x, y))
  const steady = { ...base, wind: [{ dir: 2, strength: 2 }, { dir: 2, strength: 2 }] }
  const res = simulate(steady, wall(12), [])
  for (let y = 0; y < ROWS; y++) for (let x = 13; x < COLS; x++) assert.equal(res.fire.start[idx(x, y)], -1)
  // A diagonal break drawn with line4 is just as tight.
  const diag = line4(10, 0, 24, ROWS - 1).map(([x, y]) => idx(x, y))
  const res2 = simulate(steady, diag, [])
  assert.equal(res2.fire.start[idx(COLS - 1, 0)], -1)
  // Pines in a strong wind throw embers over a one-cell break, not a two-cell one.
  const pines = new Uint8Array(N).fill(2)
  const gale = { ...base, land: pines, wind: [{ dir: 2, strength: 3 }, { dir: 2, strength: 3 }] }
  const thin = simulate(gale, wall(12), [])
  assert.ok(thin.fire.start[idx(13, 19)] >= 0, 'embers cross one cell')
  const thick = simulate(gale, [...wall(12), ...wall(13)], [])
  assert.equal(thick.fire.start[idx(14, 19)], -1, 'but not two')
})

test('digging rules: no digging next to the flames or past the shovel', () => {
  const v = makeValley(FROM)
  const s = arrive(v)
  const hot = tooHot(s)
  const near = [...Array(N).keys()].find((i) => hot[i] && v.land[i] < 3)
  assert.equal(simulate(v, [near], []), null)
  const cheap = [...Array(N).keys()].filter((i) => !hot[i] && digCost(v.land[i]) === 1)
  assert.equal(simulate(v, cheap.slice(0, v.shovel[0] + 1), []), null)
  assert.ok(simulate(v, cheap.slice(0, v.shovel[0]), []))
  assert.equal(simulate(v, [v.land.indexOf(WATER) >= 0 ? v.land.indexOf(WATER) : v.strike], []), null)
})

test('share codes round-trip and reject junk', () => {
  const a = [5, 6, 7, 37, 900, N - 1],
    b = [100, 3, 2]
  const code = encodeDigs(a, b)
  assert.match(code, /^[A-Za-z0-9_.-]+$/)
  assert.deepEqual(decodeDigs(code), [a, [2, 3, 100]])
  assert.deepEqual(decodeDigs(encodeDigs([], [])), [[], []])
  assert.deepEqual(decodeDigs(encodeDigs([9, 4], [])), [[4, 9], []])
  assert.doesNotMatch(encodeDigs([9, 4], []), /\.$/)
  assert.equal(decodeDigs('a.b.c'), null)
  assert.equal(decodeDigs('!!'), null)
  assert.equal(decodeDigs('_____'), null)
  assert.equal(decodeDigs('9999'), null)
  assert.deepEqual(parseHash('#day/2026-12-10/1290/' + code, '2026-12-15'), {
    mode: 'daily',
    day: '2026-12-10',
    target: 1290,
    digs: code,
  })
  assert.equal(parseHash('#day/2027-01-01/5', '2026-12-15').day, '2026-12-15')
  assert.equal(parseHash('#practice/abcd1234/700/' + code, '2026-12-15').id, 'abcd1234')
})

test('digging pays: a simple planner beats doing nothing on every valley', () => {
  for (const day of days(FROM, 8)) {
    const v = makeValley(day)
    const none = simulate(v)
    const bot = solve(v, { tries: 24, rounds: 6 })
    const again = simulate(v, bot.digs1, bot.digs2)
    assert.equal(again.score, bot.result.score, day + ': the plan replays to the same score')
    assert.ok(bot.result.score >= none.score + 250, day + ': ' + none.score + ' -> ' + bot.result.score)
    assert.ok(bot.result.saved < 1, day + ': the fire is never simply boxed in')
  }
})
