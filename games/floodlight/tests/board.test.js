// Floodlight on the shared hi-score board: arcade runs pack into share codes,
// and the server's replay of a code scores it exactly as the page did.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { encodeRun, decodeRun } from '../src/code.js'
import { verify } from '../src/verify.js'
import { ARCADE_AREAS, playArcade } from '../src/arcade.js'
import { MISSIONS_AREAS } from '../src/levels.js'
import { loadout, newRaid } from '../src/sim.js'
import { ARCADE_CONTINUES, CONTINUE_COST } from '../src/store.js'
import { playArea, HUMAN, STEADY } from './bot.js'

// Plays an arcade run the way the page keeps score: a failed area costs a
// continue and is played again; out of continues, the run ends.
function botRun(day, { mode = 'normal', up = {}, skill = STEADY, stopAt = Infinity } = {}) {
  const gear = loadout(up)
  const attempts = []
  let score = 0,
    continues = ARCADE_CONTINUES,
    seed = 1
  for (let i = 0; i < ARCADE_AREAS.length && i < stopAt; ) {
    const { mission, area } = ARCADE_AREAS[i]
    const { raid, log } = playArea(MISSIONS_AREAS[mission][area], { gear, areaIndex: area, skill, mode, day, seed: seed++ })
    attempts.push(log)
    if (raid.result.how === 'clear') {
      score += raid.result.score
      i++
    } else if (continues > 0) {
      continues--
      score = Math.max(0, score - CONTINUE_COST)
    } else return { attempts, score, finished: false, mode, up }
  }
  return { attempts, score, finished: true, mode, up }
}

test('an arcade run survives the trip through a share code', () => {
  const run = botRun('2026-12-18', { stopAt: 2 })
  const code = encodeRun(run)
  assert.match(code, /^[A-Za-z0-9_-]+$/)
  assert.deepEqual(decodeRun(code), { mode: 'normal', up: { mag: 0, reload: 0, plates: 0, flash: 0, sight: 0 }, attempts: run.attempts })
})

test('the server scores a whole arcade run exactly as the page did', () => {
  for (const [day, opts] of [
    ['2026-12-18', { skill: STEADY }],
    ['2026-12-19', { mode: 'hard', up: { mag: 2, reload: 1, plates: 2, flash: 1, sight: 1 }, skill: HUMAN }],
  ]) {
    const run = botRun(day, opts)
    const code = encodeRun(run)
    assert.ok(code.length < 40000, 'fits the board: ' + code.length)
    assert.equal(verify(day, code), run.score, day)
    assert.ok(run.score > 0)
  }
})

test('a run only replays to its score on the day it was played', () => {
  const run = botRun('2026-12-18', { skill: HUMAN })
  const code = encodeRun(run)
  const other = verify('2026-12-25', code)
  assert.notEqual(other, run.score)
})

test('the day changes the fight’s small chances, and only on arcade runs', () => {
  const area = MISSIONS_AREAS[0][0]
  const a = newRaid(area, { seed: '2026-12-18' }).rand()
  const b = newRaid(area, { seed: '2026-12-19' }).rand()
  const story = newRaid(area).rand()
  assert.notEqual(a, b)
  assert.notEqual(a, story)
  assert.equal(newRaid(area).rand(), story)
})

test('codes the page could never make are turned down', () => {
  const day = '2026-12-18'
  const run = botRun(day, { stopAt: 1 })
  const one = run.attempts[0]
  // A run that stops after a cleared area, short of the end.
  assert.equal(verify(day, encodeRun({ mode: 'normal', attempts: [one] })), null)
  // Upgrades the stash doesn't sell.
  assert.equal(playArcade(day, { mode: 'normal', up: { mag: 3, reload: 0, plates: 0, flash: 0, sight: 0 }, attempts: [one] }), null)
  // Story mode isn't an arcade mode.
  assert.equal(playArcade(day, { mode: 'story', up: { mag: 0, reload: 0, plates: 0, flash: 0, sight: 0 }, attempts: [one] }), null)
  // Five failures in a row: one more than three continues allow.
  const nothing = [[1, { duck: true }]]
  assert.equal(verify(day, encodeRun({ mode: 'normal', attempts: Array(5).fill(nothing) })), null)
  // Four is fine: three continues, then game over at the first area, scoring nothing.
  assert.equal(verify(day, encodeRun({ mode: 'normal', attempts: Array(4).fill(nothing) })), 0)
  // Junk, padding with data in it, a future version, an empty entry.
  const code = encodeRun({ mode: 'normal', attempts: Array(4).fill(nothing) })
  for (const bad of ['', '!!!', code + 'A', code.slice(0, -1) + '_', 'P' + code.slice(1)]) assert.equal(verify(day, bad), null, bad)
  assert.equal(verify(day, encodeRun({ mode: 'normal', attempts: [[[1, {}]]] })), null)
  assert.equal(verify('not a day', code), null)
})
