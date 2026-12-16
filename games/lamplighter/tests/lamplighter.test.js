// Lamplighter: towns, the rules of a turn, codes and links, and the bots.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeTown, COLS, ROWS, NIGHT, LAMPS, HOUSE, WATER, STREET, idx, distances, reach, gustsFor, rainCells } from '../src/town.js'
import { newNight, step, play, threat, canMove, clockAt, validLog } from '../src/night.js'
import { encodeLog, decodeLog } from '../src/codec.js'
import { verify } from '../src/verify.js'
import { solve, stroll } from '../src/solver.js'
import { parseHash } from '../src/rng.js'

const days = (from, n) => Array.from({ length: n }, (_, k) => new Date(Date.parse(from + 'T00:00:00Z') + k * 864e5).toISOString().slice(0, 10))

// A tiny hand-made town for the rules: one street across the middle.
function lane() {
  const grid = new Uint8Array(COLS * ROWS).fill(HOUSE)
  for (let x = 0; x < COLS; x++) grid[idx(x, 4)] = STREET
  grid[idx(3, 5)] = STREET
  const lamps = [[1, 4], [5, 4]]
  const lampAt = new Int8Array(COLS * ROWS).fill(-1)
  lamps.forEach(([x, y], i) => (lampAt[idx(x, y)] = i))
  const gusts = Array.from({ length: NIGHT }, () => [])
  return { grid, lamps, lampAt, start: [3, 5], gusts, showers: [], canal: null }
}

test('the same day always builds the same town', () => {
  for (const d of days('2026-12-10', 6)) {
    const a = makeTown(d),
      b = makeTown(d)
    assert.deepEqual([...a.grid], [...b.grid])
    assert.deepEqual(a.lamps, b.lamps)
    assert.deepEqual(a.gusts, b.gusts)
  }
  assert.notDeepEqual(makeTown('2026-12-10').lamps, makeTown('2026-12-11').lamps)
})

test('every town is walkable, with its lamps apart and the wind able to reach them', () => {
  for (const d of [...days('2026-11-01', 60), 'practice:abc123', 'practice:zz99']) {
    const t = makeTown(d)
    assert.equal(t.grid[idx(...t.start)], STREET, d + ' starts on a street')
    assert.equal(t.lamps.length, LAMPS, d)
    const dist = distances(t.grid, t.start)
    t.grid.forEach((c, i) => c === STREET && assert.ok(dist[i] >= 0, d + ': every street can be reached'))
    for (const [i, [x, y]] of t.lamps.entries()) {
      assert.equal(t.grid[idx(x, y)], STREET, d + ' lamps stand on streets')
      for (const [ox, oy] of t.lamps.slice(i + 1)) assert.ok(Math.max(Math.abs(ox - x), Math.abs(oy - y)) >= 2, d + ' lamps are spread out')
    }
    assert.equal(t.gusts.length, NIGHT)
    assert.deepEqual(gustsFor(t, 1), [], 'dusk is calm')
    const all = t.gusts.flat()
    assert.ok(all.length >= 8 && all.length <= 32, d + ': ' + all.length + ' gusts')
    // Every gust has a lamp in its way, if nobody stands there.
    for (const g of all) assert.ok(reach(t, g).cells.some(([x, y]) => t.lampAt[idx(x, y)] >= 0), d + ' ' + JSON.stringify(g))
    if (t.canal != null) assert.ok(t.grid.some((c) => c === WATER))
  }
})

test('a step lights the lamp she is at and the ones beside her, never through walls', () => {
  const t = lane()
  const st = newNight(t)
  assert.equal(canMove(t, st, 'e'), false, 'houses either side of the lodge')
  assert.equal(step(t, st, 'e'), null)
  const r = step(t, st, 'n') // onto the street at (3, 4): neither lamp is next to her
  assert.deepEqual(r.lit, [])
  step(t, st, 'e') // (4, 4): the lamp at (5, 4) is beside her
  assert.deepEqual([...st.lit], [0, 1])
  assert.equal(st.glow, 1)
  step(t, st, 'z')
  assert.equal(st.glow, 2, 'each turn every burning lamp adds one')
})

test('a gust puts out every lamp in its way until a house, or her', () => {
  const t = lane()
  const st = newNight(t)
  st.lit.fill(1)
  st.x = 3
  st.y = 5 // off the street
  t.gusts[0] = [{ from: 'w', i: 4 }]
  let th = threat(t, st)
  assert.deepEqual(th.out.sort(), [0, 1], 'nothing stops it: both go out')
  // Standing between the lamps, she takes the gust: the far lamp stays lit.
  st.x = 3
  st.y = 4
  th = threat(t, st)
  assert.deepEqual(th.out, [0])
  assert.equal(th.gusts[0].by, 'you')
  // A house in the way stops it too: the lamp before the house goes out, the
  // one beyond stays lit.
  t.grid[idx(2, 4)] = HOUSE
  st.x = 3
  st.y = 5
  assert.deepEqual(threat(t, st).out, [0])
})

test('rain douses what it is over, except the lamp she stands at', () => {
  const t = lane()
  t.showers = [{ start: 1, path: [[0, 3]], w: 2, h: 2 }]
  const st = newNight(t)
  st.lit.fill(1)
  st.x = 3
  st.y = 5
  assert.deepEqual(rainCells(t, 1).length, 4)
  assert.deepEqual(threat(t, st).out, [0])
  st.x = 1
  st.y = 4
  assert.deepEqual(threat(t, st).out, [], 'she shelters the lamp she is at')
})

test('Wet Wednesday brings showers, other days do not', () => {
  const wed = makeTown('2026-12-23'),
    thu = makeTown('2026-12-24')
  assert.equal(wed.special?.name, 'Wet Wednesday')
  assert.equal(wed.showers.length, 2)
  assert.equal(thu.showers.length, 0)
  assert.equal(makeTown('2026-12-16').showers.length, 0, 'not before the specials start')
})

test('codes round-trip and the checker scores them as the game does', () => {
  for (const d of days('2026-12-14', 8)) {
    const t = makeTown(d)
    const s = solve(t, { beam: 60 })
    assert.equal(s.log.length, NIGHT)
    const code = encodeLog(s.log)
    assert.ok(/^[A-Za-z0-9_.~-]+$/.test(code) && code.length === NIGHT + 1)
    assert.equal(decodeLog(code), s.log)
    assert.equal(play(t, s.log).score, s.score)
    assert.equal(verify(d, code), s.score)
  }
  assert.equal(decodeLog('2nnn'), null)
  assert.equal(decodeLog('1nnx'), null)
  assert.equal(validLog('z'.repeat(NIGHT + 1)), false)
  assert.equal(verify('2026-12-14', '1' + 'z'.repeat(NIGHT - 1)), null, 'unfinished')
  const idle = 'z'.repeat(NIGHT)
  assert.equal(verify('2026-12-14', '1' + idle), play(makeTown('2026-12-14'), idle).score, 'a night spent waiting is still a night')
})

test('a walk into a wall is not a run', () => {
  const t = makeTown('2026-12-14')
  const blocked = 'nesw'.split('').find((m) => !canMove(t, newNight(t), m))
  assert.ok(blocked)
  assert.equal(play(t, blocked + 'z'.repeat(NIGHT - 1)), null)
})

test('looking ahead beats ignoring the wind', () => {
  let a = 0,
    b = 0
  for (const d of days('2026-12-17', 10)) {
    const t = makeTown(d)
    const s = solve(t),
      w = stroll(t)
    assert.ok(s.score >= w.score, d)
    a += w.score
    b += s.score
  }
  assert.ok(b > a * 1.2, `search ${b} vs stroll ${a}`)
})

test('links', () => {
  const today = '2026-12-20'
  assert.deepEqual(parseHash('', today), { mode: 'daily', day: today, target: null, moves: null })
  assert.deepEqual(parseHash('#day/2026-12-18/140/1nnez', today), { mode: 'daily', day: '2026-12-18', target: 140, moves: '1nnez' })
  assert.equal(parseHash('#day/2026-12-25/140', today).day, today, 'no future days')
  const p = parseHash('#practice/ab12cd/90/1zz', today)
  assert.equal(p.mode, 'practice')
  assert.equal(p.id, 'ab12cd')
  assert.equal(p.moves, '1zz')
})

test('the clock runs from dusk to dawn', () => {
  assert.equal(clockAt(0), '6:00 PM')
  assert.equal(clockAt(3), '7:00 PM')
  assert.equal(clockAt(18), '12:00 AM')
  assert.equal(clockAt(NIGHT), '6:00 AM')
})
