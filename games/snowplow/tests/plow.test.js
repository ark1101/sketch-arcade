import test from 'node:test'
import assert from 'node:assert/strict'
import { makeTown, NODES, EDGES, neighbour, edgeBetween, edgeEnds, hops } from '../src/town.js'
import { newRun, move, blocked, drive, simulate, scoreRun, busPath, costOf, depthOf, snowAt, quickest, END, REFUEL } from '../src/plow.js'
import { encodeRoute, decodeRoute } from '../src/codec.js'
import { parseHash, dayShift } from '../src/rng.js'
import { solve } from '../src/solver.js'

const days = (n, from = '2026-12-01') => Array.from({ length: n }, (_, i) => dayShift(from, i))
const plain = (town) => JSON.stringify(town, (k, v) => (ArrayBuffer.isView(v) ? Array.from(v) : v))

test('the same day always builds the same town', () => {
  assert.equal(plain(makeTown('2026-12-15')), plain(makeTown('2026-12-15')))
  assert.notEqual(plain(makeTown('2026-12-15')), plain(makeTown('2026-12-16')))
})

test('every town is whole and fair', () => {
  for (const day of days(40)) {
    const town = makeTown(day)
    // Every corner has at least two open streets and the town is one piece.
    for (let n = 0; n < NODES; n++) {
      let deg = 0
      for (let d = 0; d < 4; d++) {
        const m = neighbour(n, d)
        if (m >= 0 && town.open[edgeBetween(n, m)]) deg++
      }
      assert.ok(deg >= 2, day + ': corner ' + n + ' is a dead end')
    }
    const reach = hops(town.open, town.depot).dist
    assert.ok([...reach].every((d) => d >= 0), day + ': town is in pieces')
    const places = new Set([town.depot, town.garage, town.school, town.gas])
    assert.equal(places.size, 4, day + ': two buildings share a corner')
    assert.ok(hops(town.open, town.garage).dist[town.school] >= 5, day + ': school too close to the bus garage')
    assert.equal(town.early.length, 3)
    assert.equal(new Set(town.early.map((x) => x.edge)).size, 3)
    for (const x of town.early) assert.ok(town.open[x.edge] && town.houses[x.edge] > 0)
    const homes = town.houses.reduce((a, b) => a + b, 0)
    assert.ok(homes >= 80 && homes <= 140, day + ': ' + homes + ' homes')
    assert.ok(town.tank >= 13 && town.tank <= 16)
  }
})

test('streets cost more time as snow piles up, and less once plowed', () => {
  assert.equal(costOf(0), 2)
  assert.equal(costOf(20), 4)
  assert.equal(costOf(34), 6)
  const town = makeTown('2026-12-15')
  const run = newRun(town)
  const d = [0, 1, 2, 3].find((d) => !blocked(town, run, d))
  const e = edgeBetween(run.at, neighbour(run.at, d))
  assert.equal(depthOf(town, run, e, 0), town.depth[e])
  assert.ok(depthOf(town, run, e, 170) >= town.depth[e])
  move(town, run, d)
  assert.equal(run.firstAt[e], costOf(town.depth[e]))
  assert.equal(depthOf(town, run, e, run.t), 0)
  assert.equal(depthOf(town, run, e, 180), snowAt(town, 180) - snowAt(town, run.t))
})

test('closed streets, fuel and the clock all stop the plow', () => {
  const town = makeTown('2026-12-15')
  // A closed street.
  const closed = [...town.open].findIndex((v) => !v)
  const [a, b] = edgeEnds(closed)
  const at = { ...newRun(town), at: a }
  assert.equal(blocked(town, at, [0, 1, 2, 3].find((d) => neighbour(a, d) === b)), 'closed')
  // Fuel: drive back and forth on one street until the tank is empty.
  const run = newRun(town)
  const d = [0, 1, 2, 3].find((d) => !blocked(town, run, d))
  const route = []
  for (let i = 0; i < town.tank; i++) route.push(i % 2 ? (d + 2) % 4 : d)
  const full = drive(town, route)
  assert.equal(full.stop, route.length)
  assert.equal(full.run.fuel, 0)
  assert.equal(blocked(town, full.run, d), 'fuel')
  // The clock: a long shuttle can't run past 7:00.
  const long = []
  for (let i = 0; i < 100; i++) long.push(i % 2 ? (d + 2) % 4 : d)
  const t = drive({ ...town, tank: 999 }, long)
  assert.ok(t.why === 'time' && t.run.t <= END)
})

test('passing the gas station fills the tank', () => {
  const town = makeTown('2026-12-15')
  const run = newRun(town)
  for (const d of quickest(town, run, town.gas)) assert.ok(move(town, run, d))
  assert.equal(run.at, town.gas)
  assert.equal(run.fuel, town.tank)
  const last = run.moves[run.moves.length - 1]
  assert.equal(last.refuel, REFUEL)
  assert.equal(run.t, last.t1 + REFUEL)
})

test('homes, early shifts and the bus are scored from the route', () => {
  const town = makeTown('2026-12-15')
  const empty = scoreRun(town, newRun(town))
  assert.equal(empty.score, 0)
  assert.equal(empty.bus.onTime, false)
  // Drive the quickest way from the depot to the garage and on to school,
  // with a tank big enough not to worry about the gas station.
  const big = { ...town, tank: 99 }
  const run = newRun(big)
  for (const d of quickest(big, run, town.garage)) assert.ok(move(big, run, d))
  for (const d of quickest(big, run, town.school)) assert.ok(move(big, run, d))
  const res = scoreRun(town, run)
  assert.equal(busPath(town, run).onTime, true)
  let homes = 0
  for (let e = 0; e < EDGES; e++) if (run.firstAt[e] >= 0) homes += town.houses[e]
  assert.equal(res.homes, homes)
  assert.equal(res.score, homes * 10 + res.earlyCount * 40 + 150)
  // An early shift only counts if the street was plowed by its time.
  const x = town.early[0]
  const late = newRun(town)
  late.firstAt[x.edge] = x.by + 1
  assert.equal(scoreRun(town, late).early[0], false)
  late.firstAt[x.edge] = x.by
  assert.equal(scoreRun(town, late).early[0], true)
})

test('routes survive a share link, and junk does not', () => {
  for (let n = 0; n < 60; n++) {
    const r = Array.from({ length: n }, (_, i) => (i * 7 + n) % 4)
    assert.deepEqual(decodeRoute(encodeRoute(r)), r)
    assert.match(encodeRoute(r), /^[A-Za-z0-9_-]+$/)
  }
  assert.equal(decodeRoute(''), null)
  assert.equal(decodeRoute('A!'), null)
  assert.equal(decodeRoute('AD'), null) // says 3 moves, carries none
  assert.equal(decodeRoute('AB_'), null) // stray bits past the last move
  const h = parseHash('#day/2026-12-10/640/' + encodeRoute([0, 1, 2]), '2026-12-15')
  assert.deepEqual([h.mode, h.day, h.target, decodeRoute(h.digs)], ['daily', '2026-12-10', 640, [0, 1, 2]])
  const town = makeTown('2026-12-10')
  assert.equal(simulate(town, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), null) // drives off the map
})

test('a plain greedy driver gets the bus through but leaves plenty to beat', () => {
  for (const day of days(6, '2026-12-10')) {
    const town = makeTown(day)
    const best = solve(town, { tries: 6 })
    assert.equal(best.bus.onTime, true, day + ': bot could not get the bus through')
    assert.ok(best.score >= 450, day + ': bot only scored ' + best.score)
    assert.ok(best.homes < best.of * 0.7, day + ': bot dug out too much of town')
    assert.equal(simulate(town, best.route).score, best.score)
  }
})
