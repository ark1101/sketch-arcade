// What Lamplighter shows and says: the marks on the map, the light, the story
// told at dawn. None of it may disagree with the rules, or change them.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeTown, NIGHT, TILE, OX, OY, HOUSE, STREET, idx, inside, isStreet } from '../src/town.js'
import { newNight, step, canMove, threat, play } from '../src/night.js'
import { stepHints, wayToDark } from '../src/hints.js'
import { storyOf, advice, lostTo } from '../src/report.js'
import { solve, stroll } from '../src/solver.js'
import { surfaceAt, tileCenter, ROOF, FRONT, GROUND } from '../src/paint.js'
import { brightness, band, sees, skyAt, REACH, SPAN } from '../src/light.js'
import { finishedSave, keyFor, write } from '../src/store.js'

const DAYS = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-30']
const copy = (st) => ({ ...st, lit: st.lit.slice() })

// Plays a night, stopping before each turn to look at the state.
function through(town, log, look) {
  const st = newNight(town)
  for (const m of log) {
    look(st, m)
    step(town, st, m)
  }
  return st
}

test('the marks on the streets say what a step really does', () => {
  for (const day of DAYS) {
    const town = makeTown(day)
    through(town, stroll(town).log, (st) => {
      const before = JSON.stringify(st)
      const hints = stepHints(town, st)
      assert.deepEqual(hints.map((h) => h.m).sort(), [...'nesw'].filter((m) => canMove(town, st, m)).concat('z').sort())
      for (const h of hints) {
        const after = copy(st)
        const res = step(town, after, h.m)
        assert.deepEqual([after.x, after.y], [h.x, h.y])
        for (const i of h.lights) assert.ok(!st.lit[i] && after.lit[i], day + ': a flame means a lamp that’s still burning after the wind')
        for (const i of res.lit) assert.ok(h.lights.includes(i) || !after.lit[i])
        for (const i of h.saves) assert.ok(after.lit[i], day + ': a shield means a lamp kept')
      }
      assert.equal(JSON.stringify(st), before, 'looking changes nothing')
    })
  }
})

test('the dots lead along streets to a place she can light a dark lamp from', () => {
  for (const day of DAYS) {
    const town = makeTown(day)
    through(town, 'z'.repeat(3) + stroll(town).log.slice(3), (st) => {
      const way = wayToDark(town, st)
      if (st.lit.every((v) => v)) return assert.equal(way, null)
      assert.deepEqual(way.path[0], [st.x, st.y])
      for (const [k, [x, y]] of way.path.entries()) {
        assert.ok(isStreet(town, x, y))
        if (k) assert.equal(Math.abs(x - way.path[k - 1][0]) + Math.abs(y - way.path[k - 1][1]), 1)
      }
      const [x, y] = way.path.at(-1),
        [lx, ly] = town.lamps[way.lamp]
      assert.ok(!st.lit[way.lamp] && Math.abs(lx - x) + Math.abs(ly - y) <= 1)
    })
  }
})

test('the night’s story adds up to its score', () => {
  for (const day of DAYS) {
    const town = makeTown(day)
    for (const run of [stroll(town), solve(town, { beam: 40 })]) {
      const story = storyOf(town, run.log)
      assert.equal(story.glow.length, NIGHT)
      assert.equal(story.glow.reduce((a, b) => a + b, 0), run.score)
      assert.equal(story.lamps.reduce((a, b) => a + b, 0), run.score, 'and so do the tags on the lamps')
      let out = 0
      through(town, run.log, (st, m) => (out += step(town, copy(st), m).out.length))
      const { wind, rain } = lostTo(story)
      assert.equal(wind + rain, out, 'every lamp that went out has a reason')
      if (!town.showers.length) assert.equal(rain, 0)
    }
  }
})

test('the step it says would have been better, would have been', () => {
  for (const day of DAYS) {
    const town = makeTown(day)
    const { log } = stroll(town)
    const story = storyOf(town, log)
    for (const b of story.blows.filter((b) => b.dodge)) {
      const st = newNight(town)
      for (const m of log.slice(0, b.t - 1)) step(town, st, m)
      assert.ok(canMove(town, st, b.dodge))
      assert.ok(step(town, st, b.dodge).glow > story.glow[b.t - 1])
    }
  }
})

test('the advice fits the night', () => {
  const town = makeTown('2026-12-22')
  const { log, score } = stroll(town)
  const story = storyOf(town, log)
  assert.match(advice(town, story, score, 167), /^The \w+ wind at \d+:\d\d [AP]M took .* glow before .* lit again\. .*about 167\.$/)
  assert.match(advice(town, story, 167, 167), /^Hardly a night in \w/)
  const idle = { glow: Array(NIGHT).fill(0), lamps: Array(8).fill(0), blows: [] }
  assert.match(advice(town, idle, 0, 167), /^Not a lamp was lit/)
  assert.match(advice(town, { ...idle, glow: Array(NIGHT).fill(1) }, 36, 167), /never three lamps/)
  assert.match(advice(town, { ...idle, glow: [...Array(20).fill(1), ...Array(16).fill(3)] }, 68, 167), /until 1:00 AM/)
})

test('lamplight is brightest at the lamp and never gets through a house', () => {
  const town = makeTown('2026-12-21')
  for (const lamp of town.lamps) {
    const [cx, cy] = tileCenter(...lamp)
    const light = brightness(town, lamp)
    const here = light[REACH * SPAN + REACH]
    assert.ok(here > 3 && here === Math.max(...light))
    // A street tile with a house square between it and the lamp stays dark.
    for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
      const [x, y] = [lamp[0] + dx, lamp[1] + dy]
      if (!inside(x, y) || town.grid[idx(x, y)] !== STREET || town.grid[idx(lamp[0] + dx / 2, lamp[1] + dy / 2)] !== HOUSE) continue
      const [px, py] = tileCenter(x, y)
      assert.equal(sees(town, lamp, px, py, GROUND), false)
      const k = (py - cy + REACH) * SPAN + (px - cx + REACH)
      if (Math.abs(px - cx) < REACH && Math.abs(py - cy) < REACH) assert.equal(light[k], 0)
    }
  }
  for (let v = 0; v < 4; v += 0.1) assert.ok(band(v, 3, 5) >= 0 && band(v, 3, 5) <= 3)
})

test('house fronts face the street below them', () => {
  const town = makeTown('2026-12-21')
  town.grid.forEach((cell, i) => {
    const x = i % 7,
      y = (i / 7) | 0
    const at = (dy) => surfaceAt(town, OX + x * TILE + 5, OY + y * TILE + dy)
    if (cell !== HOUSE) return assert.notEqual(at(2), ROOF)
    assert.equal(at(2), ROOF)
    assert.equal(at(TILE - 2), inside(x, y + 1) && town.grid[idx(x, y + 1)] === HOUSE ? ROOF : FRONT)
  })
})

test('the sky darkens from sunset to midnight, then pales', () => {
  const sum = (t) => skyAt(t).reduce((a, b) => a + b, 0)
  for (let t = -6; t < 12; t++) assert.ok(sum(t) >= sum(t + 1), 'getting darker at ' + t)
  for (let t = 29; t < 40; t++) assert.ok(sum(t) <= sum(t + 1), 'getting lighter at ' + t)
  assert.deepEqual(skyAt(-20), skyAt(-6))
  assert.deepEqual(skyAt(99), skyAt(40))
})

test('a step the results call better could have ended the night brighter', () => {
  // On this night the step that saved most lamps walked away from better ones.
  const town = makeTown('practice:lv39'),
    { log } = stroll(town)
  let told = 0
  for (const [t, l] of [[town, log], ...DAYS.map((day) => [makeTown(day), stroll(makeTown(day)).log])]) {
    const story = storyOf(t, l)
    const worst = story.blows.reduce((a, b) => (b.dark > (a?.dark ?? 2) ? b : a), null)
    if (!worst?.dodge) continue
    told++
    const from = (m) => solve(t, { beam: 60, from: play(t, l.slice(0, worst.t - 1) + m).night }).score
    assert.ok(from(worst.dodge) > from(l[worst.t - 1]), `${worst.dodge} at ${worst.t}`)
  }
  assert.ok(told, 'some nights have one')
  assert.ok(!/would have been better/.test(advice(town, storyOf(town, log), 0, 999)))
})

test('looking ahead asks the rules, and changes nothing', () => {
  const town = makeTown('2026-12-23')
  const st = newNight(town)
  const was = JSON.stringify(st)
  threat(town, st)
  wayToDark(town, st)
  stepHints(town, st)
  assert.equal(JSON.stringify(st), was)
})

test('a night finished in another tab is found, and one under way isn’t', () => {
  const kept = {}
  globalThis.localStorage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => (kept[k] = v) }
  assert.equal(finishedSave('2026-12-15'), null)
  write(keyFor('2026-12-15'), { log: 'nn' })
  assert.equal(finishedSave('2026-12-15'), null)
  write(keyFor('2026-12-15'), { log: 'z'.repeat(36), done: true, score: 40 })
  assert.equal(finishedSave('2026-12-15').score, 40)
  delete globalThis.localStorage
})
