import test from 'node:test'
import assert from 'node:assert/strict'
import { makeReef, AW, AH, SIBLINGS } from '../src/reef.js'
import { newSwim, step, play, LIMIT, STOP } from '../src/swim.js'
import { solve, careful } from '../src/solver.js'
import { aim, lift, isTap, ahead, LIFT } from '../src/steer.js'
import { familyNames, before, closeCalls, story, tips, whereabouts } from '../src/family.js'
import { dayShift } from '../src/rng.js'
import { finishedSave, keyFor, write } from '../src/store.js'

const days = (n, from = '2026-12-01') => Array.from({ length: n }, (_, i) => dayShift(from, i))

test('everyone has a name of their own, the same all day', () => {
  for (const day of days(30)) {
    const f = makeReef(day)
    const names = familyNames(f)
    assert.equal(names.length, SIBLINGS + 1)
    assert.equal(new Set(names).size, names.length, day)
    assert.equal(names[0], f.hero)
    assert.deepEqual(familyNames(makeReef(day)), names)
  }
})

test('the story agrees with the swim it tells', () => {
  for (const day of days(6)) {
    const f = makeReef(day)
    const best = solve(f)
    const res = play(f, best.log)
    const st = story(f, best.log)
    const count = (...fates) => st.fish.filter((m) => fates.includes(m.fate)).length
    assert.equal(st.score, res.score, day)
    assert.equal(count('home'), res.home, day)
    assert.equal(count('cuda', 'moray'), res.eaten, day)
    assert.equal(count('lost'), SIBLINGS + 1 - res.swim.fish.length, day)
    assert.equal(st.fish.length, SIBLINGS + 1)
  }
})

test('a fish still swimming when time runs out is late, not eaten or lost', () => {
  // Hover at the start: most days nothing gets that far.
  const day = days(30).find((d) => !play(makeReef(d), [[1, STOP]]).eaten)
  const f = makeReef(day)
  const st = story(f, [])
  assert.equal(st.fish[0].fate, 'late')
  assert.ok(tips(f, st).some((t) => t.includes('ran out of time') || t.includes('never found')))
})

test('a lunge that misses is a close call, one that lands is not', () => {
  const f = { morays: [{ x: 50, y: 50 }] }
  const swim = (state, events = []) => ({
    cudas: [{ state, x: 100, y: 100, prey: 0 }],
    morays: [{ state: 'idle', prey: -1 }],
    fish: [{ id: 0, state: 'swim', x: 112, y: 100 }],
    events,
  })
  assert.deepEqual(closeCalls(before(swim('lunge')), f, swim('rest')), [{ by: 'cuda', x: 112, y: 100 }])
  assert.deepEqual(closeCalls(before(swim('lunge')), f, swim('rest', [{ type: 'eaten', by: 'cuda', x: 102, y: 101, id: 1 }])), [])
  assert.deepEqual(closeCalls(before(swim('rest')), f, swim('rest')), [])
  // And a moray's snap at nothing, with somebody just out of its reach.
  const eel = (state) => ({ cudas: [], morays: [{ state, prey: -1 }], fish: [{ id: 0, state: 'swim', x: 74, y: 50 }], events: [] })
  assert.equal(closeCalls(before(eel('windup')), f, eel('strike')).length, 1)
})

test('the tips say what was left to score', () => {
  const f = makeReef('2026-12-22')
  const st = (fates) => ({ fish: familyNames(f).map((name, id) => ({ id, name, fate: fates[id] })), dodged: 0 })
  const all = (fate) => Array(SIBLINGS + 1).fill(fate)
  assert.match(tips(f, st(all('home')))[0], /Everyone home/)
  const one = all('home')
  one[5] = 'lost'
  assert.match(tips(f, st(one))[0], new RegExp(familyNames(f)[5] + ' was past the last ridge, on the right'))
  const eaten = all('home')
  eaten[2] = 'moray'
  assert.match(tips(f, st(eaten))[0], /moray/i)
  assert.ok(tips(f, st(['late', 'cuda', 'moray', 'lost', 'lost', 'lost'])).length <= 2)
  assert.equal(whereabouts(f, f.start), 'before the first ridge, on the left')
})

test('working out a careful swim in pieces ends where doing it at once does', () => {
  const f = makeReef('2026-12-20')
  const work = careful(f)
  let r,
    n = 0
  do {
    r = work.next()
    n++
  } while (!r.done)
  assert.equal(n, 2 ** SIBLINGS + 1)
  assert.equal(r.value.score, solve(f).score)
  assert.equal(play(f, r.value.log).score, r.value.score, 'its log is worth what it says')
})

test('the mark starts under a finger, then slides clear of it; a mouse’s never moves', () => {
  const box = { left: 10, top: 20, width: AW * 2, height: AH * 2 }
  const at = { x: 10 + 200, y: 20 + 300, since: 1000 }
  assert.deepEqual(aim({ ...at, touch: false }, 5000, box), [100, 150])
  assert.deepEqual(aim({ ...at, touch: true }, 1050, box), [100, 150])
  assert.deepEqual(aim({ ...at, touch: true }, 5000, box), [100, 150 - LIFT / 2])
  assert.equal(lift(0), 0)
  assert.equal(lift(1e6), LIFT)
  // Off the edge of the map still points somewhere on it.
  assert.deepEqual(aim({ x: -50, y: 9999, touch: false, since: 0 }, 0, box), [0, AH])
  assert.ok(isTap(90, 3))
  assert.ok(!isTap(400, 3))
  assert.ok(!isTap(90, 40))
})

test('a dart with nowhere to go goes the way the minnow faces, and stays on the map', () => {
  const f = makeReef('2026-12-22')
  const s = newSwim(f)
  assert.deepEqual(ahead(s, 20), [s.x, s.y - 20], 'up, to start with')
  step(f, s, { to: [Math.round(s.x) + 30, Math.round(s.y)] })
  for (let k = 0; k < 15; k++) step(f, s)
  const [x, y] = ahead(s, 20)
  assert.ok(x > s.x + 15 && Math.abs(y - s.y) < 4)
  const [ex] = ahead({ ...s, x: AW - 5 }, 20)
  assert.ok(ex <= AW - 2)
  assert.ok(s.tick < LIMIT)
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
