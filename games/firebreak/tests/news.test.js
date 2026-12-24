// What the page says about a fight: the wind to come, and where the points went.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeValley, GUST_WARN } from '../src/valley.js'
import { HEAD, SHIFT, TPS, LIMIT, CABIN_POINTS } from '../src/fire.js'
import { newRun, step, wind, play } from '../src/crew.js'
import { fight } from '../src/solver.js'
import { dayShift } from '../src/rng.js'
import { finishedSave, keyFor, write } from '../src/store.js'
import { windNews } from '../src/wind.js'
import { review, advice } from '../src/review.js'

const week = Array.from({ length: 7 }, (_, i) => makeValley(dayShift('2026-12-15', i)))
const gusty = week.find((v) => v.gusts?.length)
const calm = week.find((v) => !v.gusts?.length)

test('the wind bar always shows the wind that’s really blowing', () => {
  for (const v of [calm, gusty]) {
    const r = newRun(v)
    while (r.t < LIMIT && step(r)) assert.deepEqual(windNews(v, r.t).now, wind(r), 'tick ' + r.t)
  }
})

test('the wind bar counts down to the turn, and speaks up at five seconds', () => {
  const [first, then] = calm.wind
  const start = windNews(calm, HEAD)
  assert.deepEqual(start, { now: first, gust: false, next: { kind: 'turn', wind: then, secs: 15, soon: false } })
  assert.equal(windNews(calm, SHIFT - 5 * TPS - 1).next.soon, false)
  assert.equal(windNews(calm, SHIFT - 5 * TPS).next.soon, true)
  assert.equal(windNews(calm, SHIFT - 1).next.secs, 1)
  assert.deepEqual(windNews(calm, SHIFT), { now: then, gust: false, next: null })
})

test('a gust is news before it comes, and says what follows it', () => {
  assert.ok(gusty, 'one day in the week has gusts')
  const g = gusty.gusts[0]
  assert.notEqual(windNews(gusty, g.at - GUST_WARN - 1).next?.kind, 'gust')
  assert.deepEqual(windNews(gusty, g.at - GUST_WARN).next, { kind: 'gust', wind: g.wind, secs: 3, soon: true })
  const during = windNews(gusty, g.at)
  assert.equal(during.gust, true)
  assert.deepEqual(during.now, g.wind)
  assert.equal(during.next.kind, 'back')
  assert.deepEqual(windNews(gusty, g.at + g.len).now, gusty.wind[g.at + g.len < SHIFT ? 0 : 1])
})

test('every point is somewhere in the results: kept, or gone to a part of the fire', () => {
  for (const v of week.slice(0, 4))
    for (const log of [[], fight(v).log]) {
      const r = review(v, log)
      const lost = Object.values(r.costs)
      assert.ok(lost.every((n) => n >= 0))
      assert.equal(r.land + r.cabins, play(v, log).score)
      assert.equal(r.land + r.cabins + lost.reduce((a, b) => a + b), 1000 + v.cabins.length * CABIN_POINTS)
      assert.ok(r.costs[r.worst] >= Math.max(r.costs.before, r.costs.after, r.costs.cabins))
    }
})

test('the advice is about the plainest thing left undone', () => {
  const idle = review(calm, [])
  assert.equal(idle.shovel, idle.budget)
  assert.match(advice(idle, 'west'), /never dug/)
  const base = { costs: { head: 40, before: 200, after: 300, cabins: 150 }, worst: 'after', late: 0, shovel: 0, budget: 70, drops: 0 }
  assert.match(advice(base, 'west'), /west side/)
  assert.match(advice({ ...base, drops: 1 }, 'west'), /a water drop left/)
  assert.match(advice({ ...base, drops: 2, shovel: 40 }, 'west'), /2 water drops and 40 of your 70 shovel/)
  assert.match(advice({ ...base, late: 9 }, 'west'), /9 marked cells/)
  assert.match(advice({ ...base, worst: 'cabins' }, 'west'), /15%/)
  assert.match(advice({ ...base, costs: { head: 40, before: 60, after: 20, cabins: 0 } }, 'west'), /Only 80 points/)
})

test('a day finished in another tab is found, and one under way isn’t', () => {
  const kept = {}
  globalThis.localStorage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => (kept[k] = v) }
  assert.equal(finishedSave('2026-12-15'), null)
  write(keyFor('2026-12-15'), { log: [], tick: 300 })
  assert.equal(finishedSave('2026-12-15'), null)
  write(keyFor('2026-12-15'), { log: [], tick: 900, done: true, score: 700 })
  assert.equal(finishedSave('2026-12-15').score, 700)
  delete globalThis.localStorage
})
