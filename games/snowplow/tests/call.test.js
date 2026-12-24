import test from 'node:test'
import assert from 'node:assert/strict'
import { makeTown, hasCall, hops, edgeEnds, edgeBetween, neighbour, dirBetween, CALL_FROM, CALL_AT, RESCUE_BY } from '../src/town.js'
import { newRun, move, blocked, drive, simulate, scoreRun, busPath, fallen, unheard, WAIT, END, RESCUE_POINTS } from '../src/plow.js'
import { rescueNow, busNeeds, couldHave } from '../src/plan.js'
import { encodeRoute, decodeRoute } from '../src/codec.js'
import { validSave } from '../src/store.js'
import { verify } from '../src/verify.js'
import { solve } from '../src/solver.js'
import { dayShift } from '../src/rng.js'

const days = (n, from = CALL_FROM) => Array.from({ length: n }, (_, i) => dayShift(from, i))
const towns = days(200).map(makeTown)
const tree = towns.find((t) => t.call.kind === 'tree'),
  rescue = towns.find((t) => t.call.kind === 'rescue')

test('the radio only calls from its first night on, and in practice towns', () => {
  assert.equal(hasCall(dayShift(CALL_FROM, -1)), false)
  assert.equal(makeTown(dayShift(CALL_FROM, -1)).call, undefined)
  assert.equal(hasCall(CALL_FROM), true)
  assert.ok(makeTown('practice:abcd1234').call)
})

test('every call is a fair one', () => {
  const kinds = { tree: 0, rescue: 0 }
  for (const town of towns) {
    const { call } = town
    kinds[call.kind]++
    assert.equal(call.at, CALL_AT)
    assert.ok(town.open[call.edge])
    assert.ok(!town.early.some((x) => x.edge === call.edge), town.seed + ': it’s an early shift’s street')
    if (call.kind === 'tree') {
      const left = hops(town.open, town.depot, (e) => e !== call.edge).dist
      assert.ok([...left].every((d) => d >= 0), town.seed + ': the tree cuts the town in two')
    } else {
      assert.equal(call.by, RESCUE_BY)
      assert.ok(town.houses[call.edge] > 0)
    }
  }
  assert.ok(kinds.tree > 60 && kinds.rescue > 60, JSON.stringify(kinds))
})

test('the tree stops the plow and the bus, but only once it’s down', () => {
  const e = tree.call.edge
  const [a, b] = edgeEnds(e)
  const run = { ...newRun(tree), at: a }
  const d = dirBetween(a, b)
  assert.equal(blocked(tree, { ...run, t: CALL_AT - 1 }, d), null)
  assert.equal(blocked(tree, { ...run, t: CALL_AT }, d), 'tree')
  assert.equal(blocked(unheard(tree), { ...run, t: CALL_AT }, d), null)
  // Every street in town cleared: the bus gets there, but not that way.
  const all = newRun(tree)
  all.firstAt.fill(10)
  const { path, onTime } = busPath(tree, all)
  assert.equal(onTime, true)
  assert.ok(path.slice(1).every((n, i) => !fallen(tree, edgeBetween(path[i], n))))
  assert.ok(busNeeds(tree, newRun(tree)).left.every((x) => x !== e))
})

test('the ambulance pays for its street, if it’s open in time', () => {
  const at = (t) => {
    const run = newRun(rescue)
    run.firstAt[rescue.call.edge] = t
    return run
  }
  const homes = rescue.houses[rescue.call.edge] * 10
  assert.equal(scoreRun(rescue, at(RESCUE_BY)).score, homes + RESCUE_POINTS)
  assert.equal(scoreRun(rescue, at(RESCUE_BY + 1)).score, homes)
  assert.equal(scoreRun(rescue, at(5)).score, homes + RESCUE_POINTS) // open before anyone asked
  assert.equal(rescueNow(rescue, at(RESCUE_BY + 1), END).state, 'late')
  assert.ok(couldHave(rescue, at(-1)).some((h) => h.kind === 'rescue'))
  assert.equal(scoreRun(tree, newRun(tree)).rescue, null)
})

test('a plow that finished early waits for the call', () => {
  const d = [0, 1, 2, 3].find((x) => neighbour(tree.depot, x) >= 0 && tree.open[edgeBetween(tree.depot, neighbour(tree.depot, x))])
  const route = [d, WAIT, (d + 2) % 4]
  const res = simulate(tree, route)
  assert.equal(res.run.moves.length, 2)
  assert.equal(res.run.moves[1].t0, CALL_AT)
  assert.equal(verify(tree.seed, encodeRoute(route)), res.score)
  // Once at most, and never on a night without a call.
  assert.equal(drive(tree, [d, WAIT, WAIT]).stop, 2)
  assert.equal(simulate(makeTown('2026-12-15'), [WAIT]), null)
  assert.ok(validSave({ draft: route, sent: [d, WAIT] }))
  assert.ok(!validSave({ draft: route, sent: [9] }))
})

test('a wait survives a share link, in one way only', () => {
  for (const n of [1, 2, 7, 40, 90])
    for (const w of [0, 1, n - 1].filter((x) => x < n)) {
      const r = Array.from({ length: n }, (_, i) => (i * 7 + n) % 4)
      r.splice(w, 0, WAIT)
      assert.deepEqual(decodeRoute(encodeRoute(r)), r)
      assert.match(encodeRoute(r), /^[A-Za-z0-9_.-]+$/)
    }
  const code = encodeRoute([0, 1, 2])
  for (const bad of ['.', '.A', '.AD', '.AAA', '.A!', '.AB.AB']) assert.equal(decodeRoute(code + bad), null, bad)
})

test('what was driven before the call is the same night after it', () => {
  for (const town of towns.slice(0, 12)) {
    const { route, run } = solve(unheard(town), { tries: 1 })
    const sent = route.slice(0, run.moves.filter((m) => m.t0 < CALL_AT).length)
    const a = drive(unheard(town), sent),
      b = drive(town, sent)
    assert.equal(b.why, null)
    assert.deepEqual(a.run, b.run)
  }
})

test('the night crew copes with the call', () => {
  for (const town of towns.slice(0, 5)) {
    const best = solve(town, { tries: 12 })
    assert.equal(best.bus.onTime, true, town.seed)
    assert.equal(simulate(town, best.route).score, best.score)
  }
})
