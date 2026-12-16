// Special days: the schedule, old days left alone, and special-day runs that
// the hi-score server's checkers accept.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { START, SPECIALS, specialOn, specialsOn, weekday } from '../specials.js'
import { GAMES } from '../games.js'

const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10)
const firstFor = (game) => {
  for (let k = 0; k < 7; k++) if (specialOn(game, addDays(START, k))) return addDays(START, k)
}

test('one special a day from the start, each for a daily game, none before it', () => {
  const days = new Set(SPECIALS.map((s) => s.dow))
  assert.equal(days.size, SPECIALS.length, 'no two specials share a day of the week')
  for (const s of SPECIALS) {
    assert.ok(GAMES.some((g) => g.id === s.game && g.status === 'play'), s.game + ' has a cabinet')
    assert.ok(s.name && s.tag && s.blurb)
  }
  for (let k = 0; k < 14; k++) {
    const day = addDays(START, k)
    assert.equal(specialsOn(day).length, days.has(weekday(day)) ? 1 : 0, day)
    assert.deepEqual(specialsOn(addDays(START, -1 - k)), [], 'nothing before ' + START)
  }
  assert.equal(specialOn('herd', 'practice:12'), null, 'practice levels never have one')
  assert.equal(specialOn('herd', 'nonsense'), null)
})

// For each game: what marks its special in the level, how its bot plays a
// level, and how a run turns into the share code the server checks.
const CASES = {
  firebreak: async () => {
    const { makeValley } = await import('../../games/firebreak/src/valley.js')
    const { fight } = await import('../../games/firebreak/src/solver.js')
    const { encodeLog } = await import('../../games/firebreak/src/codec.js')
    return { make: makeValley, has: (v) => !!v.gusts, run: (v) => { const r = fight(v); return [r.score, encodeLog(r.log)] } }
  },
  herd: async () => {
    const { makeField } = await import('../../games/herd/src/field.js')
    const { solve } = await import('../../games/herd/src/solver.js')
    const { encodeLog } = await import('../../games/herd/src/codec.js')
    return { make: makeField, has: (f) => !!f.stubborn, run: (f) => { const r = solve(f, { tries: 1 }); return [r.score, encodeLog(r.log)] } }
  },
  downhill: async () => {
    const { makeCourse } = await import('../../games/downhill/src/course.js')
    const { solve } = await import('../../games/downhill/src/solver.js')
    const { encodeLog } = await import('../../games/downhill/src/codec.js')
    return { make: makeCourse, has: (c) => c.moguls?.length > 10, run: (c) => { const r = solve(c); return [r.score, encodeLog(r.log)] } }
  },
  'tide-moat': async () => {
    const { makeBeach } = await import('../../games/tide-moat/src/beach.js')
    const { solve } = await import('../../games/tide-moat/src/solver.js')
    const { encodeSteps } = await import('../../games/tide-moat/src/codec.js')
    return { make: makeBeach, has: (b) => !!b.storm, run: (b) => { const r = solve(b); return [r.score, encodeSteps(r.steps)] } }
  },
  minnow: async () => {
    const { makeReef } = await import('../../games/minnow/src/reef.js')
    const { solve } = await import('../../games/minnow/src/solver.js')
    const { encodeLog } = await import('../../games/minnow/src/codec.js')
    return { make: makeReef, has: (f) => !!f.turtle, run: (f) => { const r = solve(f); return [r.score, encodeLog(r.log)] } }
  },
  snowplow: async () => {
    const { makeTown } = await import('../../games/snowplow/src/town.js')
    const { solve } = await import('../../games/snowplow/src/solver.js')
    const { encodeRoute } = await import('../../games/snowplow/src/codec.js')
    return { make: makeTown, has: (t) => t.salt > 0, run: (t) => { const r = solve(t, { tries: 6 }); return [r.score, encodeRoute(r.route)] } }
  },
  'ant-trail': async () => {
    const { makeField } = await import('../../games/ant-trail/src/field.js')
    const { solve } = await import('../../games/ant-trail/src/solver.js')
    const { encodeSteps } = await import('../../games/ant-trail/src/codec.js')
    return { make: makeField, has: (f) => !!f.picnic, run: (f) => { const r = solve(f); return [r.score, encodeSteps(r.steps)] } }
  },
}

for (const s of SPECIALS) {
  test(`${s.name}: only on its day, and the hi-score check takes its runs`, async () => {
    const g = await CASES[s.game]()
    const { verify } = await import(`../../games/${s.game}/src/verify.js`)
    const day = firstFor(s.game)
    const level = g.make(day)
    assert.ok(g.has(level), day + ' has the special')
    assert.ok(!g.has(g.make(addDays(day, -7))), 'the same weekday before the start does not')
    assert.ok(!g.has(g.make(addDays(day, 1))), 'the next day does not')
    const [score, code] = g.run(level)
    assert.equal(verify(day, code), score, 'the server scores the run the same')
  })
}
