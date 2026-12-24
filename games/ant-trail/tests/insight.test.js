import test from 'node:test'
import assert from 'node:assert/strict'
import { makeField } from '../src/field.js'
import { newColony, setTrail, step, play } from '../src/colony.js'
import { plan, route } from '../src/solver.js'
import { forecast, troubles, inWords, review, heldUp, wayRound, gapsOf, copyColony, clock } from '../src/insight.js'

const day = '2026-12-15'
const f = makeField(day)
const p = plan(f)
const finish = (job) => {
  while (!job.work(50));
  return job
}
// The garden as it is when the first ant finds the food.
const found = () => {
  const c = newColony(f)
  setTrail(c, 0, p.out)
  while (!step(f, c));
  return c
}

test('the forecast is what then happens, and leaves the colony alone', () => {
  const c = newColony(f)
  const before = JSON.stringify(c)
  const { result } = finish(forecast(f, c, [[0, p.out]]))
  assert.equal(JSON.stringify(c), before)
  const run = play(f, [[[0, p.out]], [[1, p.home]], []])
  assert.equal(result.stop, 'food')
  assert.equal(result.arrive, run.stops[0].tick)
  // The same for the first crumb home.
  const home = finish(forecast(f, found(), [[1, p.home]])).result
  assert.equal(home.stop, 'rain')
  assert.equal(home.arrive, run.colony.events.find((e) => e.type === 'drop').tick)
  assert.equal(home.stuck, null)
})

test('two ways on one trail queue, and the forecast says where', () => {
  const job = finish(forecast(f, found(), [[1, p.out.slice().reverse()]]))
  assert.ok(job.result.queues.length > 0)
  assert.ok(inWords(f, 1, job.result, null, false).some((l) => /queue/.test(l.text)))
})

test('ants that would get stuck are found out before they’re sent', () => {
  // Christmas Eve's widest gaps, with a loose stone in the way of the trail home.
  const g = makeField('2026-12-24')
  const c = newColony(g)
  const [top, bottom] = [g.gaps.slice(0, 3), g.gaps.slice(3)].map((r) => r.slice().sort((a, b) => b.w - a.w))
  const thru = (a, b) => [[g.nest.x, g.nest.y - 6], [b.x, b.y + 14], [b.x, b.y - 14], [a.x, a.y + 14], [a.x, a.y - 14], [g.food.x, g.food.y]]
  setTrail(c, 0, thru(top[0], bottom[0]))
  while (!step(g, c));
  const home = thru(top[1], bottom[1]).reverse()
  const { result } = finish(forecast(g, c, [[1, home]]))
  assert.equal(result.arrive, null)
  assert.equal(result.stuck.on, 1)
  const says = inWords(g, 1, result, troubles(g, home, false), false)
  assert.equal(says[0].kind, 'bad')
  assert.match(says[0].text, /stuck/)
  // Stuck on the other trail, it says so instead, and when that can be mended.
  assert.match(inWords(g, 1, { arrive: null, queues: [], stuck: { ...result.stuck, on: 0 } }, null, false)[0].text, /trail out .* rain/)
})

test('what a trail runs into', () => {
  assert.deepEqual(troubles(f, p.out, false).blocked, [])
  const o = f.pebbles[4],
    r = f.rainPuddles[0]
  assert.ok(troubles(f, [[o.x, o.y - 20], [o.x, o.y + 20]], false).blocked.length > 4)
  const over = [[r.x - 1, r.y], [r.x + 1, r.y]]
  assert.equal(troubles(f, over, false).puddle, true)
  assert.equal(troubles(f, over, true).wet, true)
  const b = f.beetle
  assert.equal(troubles(f, [[b.ax, b.ay], [b.bx, b.by]], false).beetle, true)
})

test('looking back: what held them up, and a better way that’s true', () => {
  const steps = [[[0, p.out]], [[1, p.out.slice().reverse()]], []]
  const { score } = play(f, steps)
  const job = finish(review(f, steps, score))
  assert.ok(job.held.queue > 0.1)
  assert.match(heldUp(f, job.held), /^Queues held them up most/)
  assert.match(heldUp(f, job.held, { crumbs: 100, lost: 20 }), /beetle cost them 20/)
  assert.ok(job.better.score > score)
  assert.equal(play(f, job.better.steps).score, job.better.score)
  assert.match(wayRound(f, job.better), /^Out by the .*, and home by the /)
  for (const [[, path]] of job.better.steps.slice(0, 2)) assert.ok(gapsOf(f, path).every(Boolean))
})

test('small things', () => {
  const c = newColony(f)
  copyColony(c).ants[0].x = 5
  assert.notEqual(c.ants[0].x, 5)
  assert.equal(clock(0), '0:00')
  assert.equal(clock(61 * 30), '1:01')
})

test('on Picnic Sunday the forecast says when it’s the sandwich they find first', () => {
  const g = makeField('2027-01-03')
  const out = route(g, [g.nest.x, g.nest.y], [g.food.x, g.food.y], { via: [[g.picnic.x, g.picnic.y]] })
  const { result } = finish(forecast(g, newColony(g), [[0, out]]))
  assert.ok(result.sandwich)
  assert.match(inWords(g, 0, result, null, false)[0].text, /^First ant at the sandwich at 0:\d\d\.$/)
})
