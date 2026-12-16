// The hi-score server trusts only games/<id>/src/verify.js. These tests check
// that each checker gives the score the game itself shows for the same run, and
// refuses codes that aren't a finished run.
import { test } from 'node:test'
import assert from 'node:assert/strict'

const DAY = '2026-12-14'

async function load(id) {
  return import(`../../games/${id}/src/verify.js`)
}

test('ant trail: checker agrees with the game', async () => {
  const { verify } = await load('ant-trail')
  const { makeField } = await import('../../games/ant-trail/src/field.js')
  const { solve } = await import('../../games/ant-trail/src/solver.js')
  const { encodeSteps } = await import('../../games/ant-trail/src/codec.js')
  const best = solve(makeField(DAY))
  assert.equal(verify(DAY, encodeSteps(best.steps)), best.score)
})

test('downhill: checker agrees with the game', async () => {
  const { verify, LOWER_WINS } = await load('downhill')
  const { makeCourse } = await import('../../games/downhill/src/course.js')
  const { solve } = await import('../../games/downhill/src/solver.js')
  const { encodeLog } = await import('../../games/downhill/src/codec.js')
  const best = solve(makeCourse(DAY))
  assert.equal(LOWER_WINS, true)
  assert.equal(verify(DAY, encodeLog(best.log)), best.score)
  // A code from the old drawn-line game doesn't count; one cut short is a
  // real run, just a slower one.
  assert.equal(verify(DAY, 'AKAUK'), null)
  const cut = verify(DAY, encodeLog(best.log.slice(0, 10)))
  assert.ok(cut == null || cut > best.score)
})

test('firebreak: checker agrees with the game', async () => {
  const { verify } = await load('firebreak')
  const { makeValley } = await import('../../games/firebreak/src/valley.js')
  const { play } = await import('../../games/firebreak/src/crew.js')
  const { fight } = await import('../../games/firebreak/src/solver.js')
  const { encodeLog } = await import('../../games/firebreak/src/codec.js')
  const v = makeValley(DAY)
  const best = fight(v, { tries: 4, rounds: 2 })
  assert.equal(verify(DAY, encodeLog(best.log)), play(v, best.log).score)
  assert.equal(verify(DAY, 'AKAUK'), null, 'old two-phase codes are refused')
})

test('frame job: checker agrees with the game', async () => {
  const { verify } = await load('frame-job')
  const { makeNight } = await import('../../games/frame-job/src/level.js')
  const { solveByRoom } = await import('../../games/frame-job/src/solver.js')
  const { simulate, scoreRun } = await import('../../games/frame-job/src/sim.js')
  const { encodeRuns, decodeRuns } = await import('../../games/frame-job/src/codec.js')
  const night = makeNight(DAY)
  const plans = night.map((w) => {
    const s = solveByRoom(w, 200, 6000)
    // A wing the bot can't crack still gets played: walk in and get caught.
    return s.plan ? { knots: s.plan, adjustments: s.adjustments } : { knots: [{ x: w.start.x, y: w.start.y + 1, wait: 0 }], adjustments: [] }
  })
  const code = encodeRuns(night, plans)
  // The game scores what the code decodes to (positions snap to the grid).
  const want = decodeRuns(night, code).reduce(
    (n, p, i) => n + scoreRun(night[i], simulate(night[i], p.knots, { adjustments: p.adjustments, film: false })).points,
    0,
  )
  assert.equal(verify(DAY, code), want)
  assert.ok(want > 0)
  // A night with a wing missing isn't a finished night.
  assert.equal(verify(DAY, encodeRuns(night.slice(0, 1), plans.slice(0, 1))), null)
})

test('herd: checker agrees with the game', async () => {
  const { verify } = await load('herd')
  const { makeField } = await import('../../games/herd/src/field.js')
  const { solve } = await import('../../games/herd/src/solver.js')
  const { encodeLog, decodeLog } = await import('../../games/herd/src/codec.js')
  const { play } = await import('../../games/herd/src/flock.js')
  const f = makeField(DAY)
  const code = encodeLog(solve(f, { tries: 1 }).log)
  assert.equal(verify(DAY, code), play(f, decodeLog(code)).score)
  // A code from the old drawn-path Herd doesn't count; a log cut short plays
  // on to the time limit and scores no more than the whole run.
  assert.equal(verify(DAY, 'AKAUK'), null)
  const cut = verify(DAY, code.slice(0, 40))
  assert.ok(cut == null || cut <= verify(DAY, code))
})

test('minnow: checker agrees with the game', async () => {
  const { verify } = await load('minnow')
  const { makeReef } = await import('../../games/minnow/src/reef.js')
  const { solve } = await import('../../games/minnow/src/solver.js')
  const { encodeLog } = await import('../../games/minnow/src/codec.js')
  const best = solve(makeReef(DAY))
  assert.equal(verify(DAY, encodeLog(best.log)), best.score)
  // A code from the old drawn-path game doesn't count.
  assert.equal(verify(DAY, 'AKAUK~~'), null)
})

test('snowplow: checker agrees with the game', async () => {
  const { verify } = await load('snowplow')
  const { makeTown } = await import('../../games/snowplow/src/town.js')
  const { solve } = await import('../../games/snowplow/src/solver.js')
  const { encodeRoute } = await import('../../games/snowplow/src/codec.js')
  const best = solve(makeTown(DAY), { tries: 4 })
  assert.equal(verify(DAY, encodeRoute(best.route)), best.score)
})

test('tide moat: checker agrees with the game', async () => {
  const { verify } = await load('tide-moat')
  const { makeBeach } = await import('../../games/tide-moat/src/beach.js')
  const { solve } = await import('../../games/tide-moat/src/solver.js')
  const { encodeSteps } = await import('../../games/tide-moat/src/codec.js')
  const best = solve(makeBeach(DAY))
  assert.equal(verify(DAY, encodeSteps(best.steps)), best.score)
})

test('lamplighter: checker agrees with the game', async () => {
  const { verify } = await load('lamplighter')
  const { makeTown } = await import('../../games/lamplighter/src/town.js')
  const { solve } = await import('../../games/lamplighter/src/solver.js')
  const { encodeLog } = await import('../../games/lamplighter/src/codec.js')
  const best = solve(makeTown(DAY))
  assert.equal(verify(DAY, encodeLog(best.log)), best.score)
  // Half a night isn't a finished run.
  assert.equal(verify(DAY, encodeLog(best.log.slice(0, 20))), null)
})

test('every checker refuses junk and other days', async () => {
  const { GAMES } = await import('../games.js')
  const ids = GAMES.filter((g) => g.status === 'play' && !g.story).map((g) => g.id)
  assert.ok(ids.includes('lamplighter'))
  for (const id of ids) {
    const { verify } = await load(id)
    for (const bad of ['', 'x', '~~~~', 'A'.repeat(3000)]) {
      let got
      assert.doesNotThrow(() => (got = verify(DAY, bad)), id + ' threw on ' + bad.slice(0, 8))
      assert.ok(got == null || Number.isFinite(got), id)
      if (bad === 'x' || bad === '') assert.equal(got ?? null, null, id + ' accepted ' + JSON.stringify(bad))
    }
  }
})

// The live games log every input. Even a player who never stops moving, for a
// whole run, makes a code the board takes.
test('the busiest live runs still fit on the board', async () => {
  const server = (await import('node:fs')).readFileSync(new URL('../../supabase/functions/submit/index.ts', import.meta.url), 'utf8')
  const max = Number(server.match(/game === 'floodlight' \? \d+ : (\d+)/)[1])
  assert.equal(max, 8000)
  const G = '../../games/'
  for (const id of ['herd', 'minnow']) {
    const sim = await import(G + id + '/src/' + (id === 'herd' ? 'flock' : 'swim') + '.js')
    const { encodeLog, decodeLog } = await import(G + id + '/src/codec.js')
    const rec = sim.recorder()
    // Jump between opposite corners every time the recorder will take it.
    for (let t = 1; t <= sim.LIMIT; t++) rec.note(t, Math.floor(t / sim.SAMPLE) % 2 ? [0, 0] : [240, 304], t % 76 === 0)
    const code = encodeLog(rec.log)
    assert.ok(code.length < max, id + ': ' + code.length)
    assert.deepEqual(decodeLog(code), rec.log, id)
  }
  const ski = await import(G + 'downhill/src/ski.js')
  const dc = await import(G + 'downhill/src/codec.js')
  const rec = ski.recorder(),
    run = { want: 8, stance: 0 }
  for (let t = 1; t <= ski.LIMIT; t++) {
    const cmd = rec.note(t, run, Math.floor(t / 3) % 2 ? 0 : 16, Math.floor(t / 3) % 3)
    if (cmd.h != null) run.want = cmd.h
    if (cmd.st != null) run.stance = cmd.st
  }
  const code = dc.encodeLog(rec.log)
  assert.ok(code.length < max, 'downhill: ' + code.length)
  assert.deepEqual(dc.decodeLog(code), rec.log)
  const { MAX_CODE } = await import(G + 'firebreak/src/codec.js')
  assert.equal(MAX_CODE, max, 'Firebreak stops taking orders before its code outgrows the board')
})
