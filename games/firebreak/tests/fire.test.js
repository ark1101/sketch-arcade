import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeValley } from '../src/valley.js'
import { simulate, arrive, tooHot, windWeights, SHIFT, HEAD, LIMIT } from '../src/fire.js'
import { COLS, ROWS, N, BURNS, CABIN, WATER, FOREST, GRASS, idx, line4, digCost } from '../src/land.js'
import { encodeLog, decodeLog } from '../src/codec.js'
import { fight } from '../src/solver.js'
import { newRun, step, command, recorder, play, stepLog, hotAt, DIG_T, DROPS, DROP_T, WET_T, PLAN, UNPLAN, DROP } from '../src/crew.js'
import { verify } from '../src/verify.js'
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

// A flat meadow with the wind blowing east and a fire lit on the west edge.
function meadow(strike = idx(3, 19)) {
  const land = new Uint8Array(N)
  return { seed: 'flat', land, strike, cabins: [], shovel: [40, 20], wind: [{ dir: 2, strength: 2 }, { dir: 2, strength: 2 }] }
}
const ticks = (r, n) => {
  for (let k = 0; k < n && !r.done; k++) step(r)
}

test('the crew digs marked cells in order, one load every few ticks, pines twice as slow', () => {
  const v = meadow()
  v.land[idx(25, 5)] = FOREST
  const r = newRun(v)
  const cells = [idx(25, 3), idx(25, 4), idx(25, 5)]
  command(r, { plan: cells })
  assert.deepEqual(r.queue, cells)
  ticks(r, DIG_T - 1)
  assert.equal(r.fire.dug[cells[0]], 0)
  ticks(r, 1)
  assert.equal(r.fire.dug[cells[0]], 1, 'first cell dug after one load')
  assert.equal(r.spent, 1)
  ticks(r, DIG_T)
  assert.equal(r.fire.dug[cells[1]], 1)
  ticks(r, DIG_T)
  assert.equal(r.fire.dug[cells[2]], 0, 'pines take two loads')
  ticks(r, DIG_T)
  assert.equal(r.fire.dug[cells[2]], 1)
  assert.equal(r.spent, 4)
  assert.equal(r.queue.length, 0)
  // Unmarking the cell being dug starts the next one from scratch.
  command(r, { plan: [idx(26, 3), idx(26, 4)] })
  ticks(r, 3)
  command(r, { unplan: [idx(26, 3)] })
  assert.deepEqual(r.queue, [idx(26, 4)])
  assert.equal(r.work, 0)
})

test('the crew passes over cells that are too hot, already dug, or past the shovel', () => {
  const v = meadow()
  v.shovel = [2, 0]
  const r = newRun(v)
  const hot = [...Array(N).keys()].find((i) => r.fire.start[i] < 0 && hotAt(r.fire, i))
  assert.ok(hot != null)
  command(r, { plan: [hot, idx(28, 2), idx(28, 3), idx(28, 4)] })
  step(r)
  const skips = r.events.filter((e) => e.type === 'skip')
  assert.deepEqual(skips.map((e) => [e.c, e.why]), [[hot, 'hot']])
  ticks(r, DIG_T * 3)
  assert.equal(r.spent, 2)
  assert.equal(r.fire.dug[idx(28, 4)], 0, 'no shovel left for the third')
  assert.ok(r.events.some((e) => e.type === 'skip' && e.c === idx(28, 4) && e.why === 'shovel'))
  // Burning, burnt, rock and water can't even be marked.
  const burning = r.fire.burning[0]
  v.land[idx(29, 37)] = WATER
  command(r, { plan: [burning, idx(29, 37)] })
  assert.equal(r.queue.length, 0)
})

test('a water drop puts out the fire under it and keeps the ground from catching', () => {
  const v = meadow()
  v.land.fill(FOREST) // pines burn long enough to still be alight when the water lands
  const r = newRun(v)
  ticks(r, 30)
  // The freshest flame, so it is still alight when the water lands.
  const at = r.fire.burning.reduce((a, b) => (r.fire.start[b] > r.fire.start[a] ? b : a))
  command(r, { drop: at })
  assert.equal(r.drops, DROPS - 1)
  ticks(r, DROP_T + 1)
  const drop = r.events.find((e) => e.type === 'drop')
  assert.ok(drop && drop.out > 0, 'something was put out')
  assert.ok(r.fire.out[at] >= 0)
  const x = at % COLS,
    y = (at / COLS) | 0
  const near = idx(Math.min(COLS - 1, x + 1), y)
  if (r.fire.start[near] < 0) {
    assert.ok(r.fire.wet[near] > r.t, 'the ground round it is soaked')
    ticks(r, Math.min(WET_T - 60, 400))
    assert.equal(r.fire.start[near], -1, 'and does not catch while it is wet')
  }
  command(r, { drop: idx(20, 20) })
  command(r, { drop: idx(21, 20) })
  assert.equal(r.drops, 0, 'only two drops a fire')
  assert.equal(r.flying.length, 1)
})

test('a fight replays exactly from its log, orders landing in the order given', () => {
  const v = makeValley(FROM)
  const r = newRun(v)
  const rec = recorder()
  const free = [...Array(N).keys()].filter((i) => digCost(v.land[i]) === 1 && r.fire.start[i] < 0 && !hotAt(r.fire, i))
  let k = 0
  while (!r.done) {
    const cmd = {}
    if (r.t % 37 === 0 && k < free.length) cmd.plan = free.slice(k, (k += 3))
    if (r.t % 111 === 0 && r.queue.length) cmd.unplan = [r.queue[r.queue.length - 1]]
    if (r.t === HEAD + 200) cmd.drop = r.fire.burning[0]
    step(r, rec.note(r.t + 1, cmd))
  }
  const res = play(v, rec.log)
  assert.ok(res.finished)
  assert.equal(res.used, rec.log.length)
  assert.deepEqual(res.run.fire.start, r.fire.start)
  assert.deepEqual(res.run.fire.dug, r.fire.dug)
  // Mark then unmark in one tick leaves it unmarked; the other way round, marked.
  const c = free[free.length - 1]
  const a = newRun(v)
  stepLog(a, [[HEAD + 1, PLAN, c], [HEAD + 1, UNPLAN, c]], 0)
  assert.equal(a.queue.length, 0)
  const b = newRun(v)
  stepLog(b, [[HEAD + 1, UNPLAN, c], [HEAD + 1, PLAN, c]], 0)
  assert.deepEqual(b.queue, [c], 'the crew took the cell this tick and is digging it')
  assert.equal(b.work, 1)
  // Logs that go back in time, run past the end or name a missing cell are refused.
  assert.equal(play(v, [[HEAD + 5, PLAN, 1], [HEAD + 4, PLAN, 2]]), null)
  assert.equal(play(v, [[LIMIT + 1, PLAN, 1]]), null)
  assert.equal(play(v, [[HEAD + 1, PLAN, N]]), null)
  assert.equal(play(v, [[HEAD, PLAN, 1]]), null)
  assert.equal(play(v, [[HEAD + 1, DROP + 1, 1]]), null)
})

test('orders given over and over compact to the same fight, and a short code', () => {
  let seed = 1
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
  for (const day of days(FROM, 3)) {
    const v = makeValley(day)
    const r = newRun(v),
      rec = recorder()
    const cells = [...Array(N).keys()].filter((i) => digCost(v.land[i]) > 0)
    let given = 0
    while (!r.done) {
      const k = rnd() < (r.t === HEAD ? 1 : 0.15) ? 1 + Math.floor(rnd() * 40) : 0
      for (let j = 0; j < k; j++, given++) {
        const x = rnd()
        rec.give(
          r,
          x < 0.5
            ? { plan: [cells[Math.floor(rnd() * cells.length)]] }
            : x < 0.8 && r.queue.length
              ? { unplan: [r.queue[Math.floor(rnd() * Math.min(3, r.queue.length))]] }
              : x < 0.83
                ? { drop: cells[Math.floor(rnd() * cells.length)] }
                : x < 0.9
                  ? { unplan: r.queue.slice() }
                  : { plan: r.queue.slice(0, 2) },
        )
      }
      step(r)
    }
    const res = play(v, rec.log)
    assert.ok(res.finished && res.used === rec.log.length, day)
    assert.deepEqual(res.run.fire.start, r.fire.start, day + ': same fire')
    assert.deepEqual(res.run.fire.dug, r.fire.dug, day + ': same trenches')
    assert.equal(res.run.drops, r.drops)
    assert.ok(given > 2000 && encodeLog(rec.log).length < 4000, day + ': ' + given + ' orders, ' + encodeLog(rec.log).length + ' characters')
  }
})

test('share codes round-trip and reject junk', () => {
  const log = [
    [HEAD + 1, PLAN, 5],
    [HEAD + 1, PLAN, 6],
    [HEAD + 1, PLAN, 36],
    [HEAD + 90, DROP, N - 1],
    [HEAD + 90, UNPLAN, 6],
    [LIMIT, PLAN, 0],
  ]
  const code = encodeLog(log)
  assert.match(code, /^2~[A-Za-z0-9_-]+$/)
  assert.deepEqual(decodeLog(code), log)
  assert.deepEqual(decodeLog(encodeLog([])), [])
  assert.equal(decodeLog(''), null, 'old two-phase codes are refused')
  assert.equal(decodeLog('AKAUK'), null)
  assert.equal(decodeLog('2~!!'), null)
  assert.equal(decodeLog('2~_'), null, 'cut off mid-number')
  assert.equal(decodeLog('2~A'), null, 'a header with no cell')
  assert.deepEqual(parseHash('#day/2026-12-10/1290/' + code, '2026-12-15'), {
    mode: 'daily',
    day: '2026-12-10',
    target: 1290,
    digs: code,
  })
  assert.equal(parseHash('#day/2027-01-01/5', '2026-12-15').day, '2026-12-15')
  assert.equal(parseHash('#practice/abcd1234/700/' + code, '2026-12-15').id, 'abcd1234')
  assert.equal(parseHash('#practice/abcd1234/700/' + code, '2026-12-15').digs, code)
})

test('fighting pays: a simple crew boss beats doing nothing on every valley', () => {
  for (const day of days(FROM, 6)) {
    const v = makeValley(day)
    const none = play(v, [])
    assert.ok(none.finished)
    const bot = fight(v, { tries: 24, rounds: 6 })
    assert.equal(verify(day, encodeLog(bot.log)), bot.score, day + ': the fight replays to the same score')
    assert.ok(bot.score >= none.score + 250, day + ': ' + none.score + ' -> ' + bot.score)
    assert.ok(bot.saved < 1, day + ': the fire is never simply put out')
  }
})
