// The night shift, in whole minutes from 4:00 (0) to 7:00 (END). The plow's
// route is a list of directions from the depot. Driving it is deterministic, so
// a route alone is enough to rebuild, score and replay a run.
import { NODES, EDGES, neighbour, edgeBetween, hops, pathTo } from './town.js'

export const END = 180
export const START_HOUR = 4
export const REFUEL = 3
export const HOME_POINTS = 10
export const EARLY_POINTS = 40
export const BUS_POINTS = 150
export const RESCUE_POINTS = 100
// In a route, beside the four directions: stand still until the depot's call.
// Only a plow that had finished early when the call came needs it.
export const WAIT = 4
export const MAX_MOVES = 120

// Centimetres of fresh snow since 4:00.
export function snowAt(town, t) {
  let s = 0
  const k = Math.min(18, Math.floor(t / 10))
  for (let i = 0; i < k; i++) s += town.fall[i]
  return s
}

export function depthOf(town, run, e, t) {
  if (run.saltAt && run.saltAt[e] >= 0) return 0 // salted: new snow melts
  const p = run.plowedAt[e]
  return p < 0 ? town.depth[e] + snowAt(town, t) : snowAt(town, t) - snowAt(town, p)
}

// Minutes to drive a street: quick on a clear road, slow through deep snow.
export const CLEAR = 8
export const DEEP = 30
export const costOf = (depth) => (depth < CLEAR ? 2 : depth < DEEP ? 4 : 6)

export function newRun(town) {
  return {
    at: town.depot,
    t: 0,
    fuel: town.tank,
    plowedAt: new Int16Array(EDGES).fill(-1),
    firstAt: new Int16Array(EDGES).fill(-1),
    moves: [],
    // Salt Saturday: grit left, and when each street was salted.
    ...(town.salt ? { salt: town.salt, saltAt: new Int16Array(EDGES).fill(-1) } : {}),
  }
}

export function cloneRun(run) {
  const c = { ...run, plowedAt: run.plowedAt.slice(), firstAt: run.firstAt.slice(), moves: run.moves.slice() }
  if (run.saltAt) c.saltAt = run.saltAt.slice()
  return c
}

// Whether the tree in the depot's call lies across a street at minute t.
export const fallen = (town, e, t = END) => town.call?.kind === 'tree' && town.call.edge === e && t >= town.call.at

// The town as anyone knows it before the call.
export const unheard = (town) => ({ ...town, call: null })

// Why a move can't be made, or null if it can.
export function blocked(town, run, d) {
  if (d === WAIT) return town.call && run.t < town.call.at ? null : 'edge'
  const to = neighbour(run.at, d)
  if (to < 0) return 'edge'
  const e = edgeBetween(run.at, to)
  if (!town.open[e]) return 'closed'
  if (fallen(town, e, run.t)) return 'tree'
  if (run.fuel < 1) return 'fuel'
  if (run.t + costOf(depthOf(town, run, e, run.t)) > END) return 'time'
  if (run.moves.length >= MAX_MOVES) return 'long'
  return null
}

// Drive one street. Passing the gas station fills the tank.
export function move(town, run, d) {
  if (blocked(town, run, d)) return false
  if (d === WAIT) {
    run.t = town.call.at
    return true
  }
  const from = run.at,
    to = neighbour(from, d)
  const e = edgeBetween(from, to)
  const t0 = run.t
  const cost = costOf(depthOf(town, run, e, t0))
  const fresh = run.firstAt[e] < 0
  run.t += cost
  run.fuel -= 1
  run.plowedAt[e] = run.t
  if (fresh) run.firstAt[e] = run.t
  // The first streets cleared get the salt, and stay clear from then on.
  const salted = fresh && run.salt > 0
  if (salted) {
    run.salt--
    run.saltAt[e] = run.t
  }
  run.at = to
  let refuel = 0
  if (to === town.gas && run.fuel < town.tank) {
    refuel = Math.min(REFUEL, END - run.t)
    run.t += refuel
    run.fuel = town.tank
  }
  run.moves.push({ d, from, to, e, t0, t1: t0 + cost, fresh, refuel, fuel: run.fuel, ...(salted ? { salted } : {}) })
  return true
}

// Drive a whole route. `stop` is the index of the first move that couldn't be
// made (route.length if all of them could) and `why` says what stopped it.
export function drive(town, route) {
  const run = newRun(town)
  for (let i = 0; i < route.length; i++) {
    const why = blocked(town, run, route[i])
    if (why) return { run, stop: i, why }
    move(town, run, route[i])
  }
  return { run, stop: route.length, why: null }
}

// The bus leaves the garage at 7:00 and needs plowed streets all the way to
// school. Without them it goes as far as it can and gets stuck.
export function busPath(town, run) {
  const plowed = (e) => run.firstAt[e] >= 0 && !fallen(town, e)
  const clear = hops(town.open, town.garage, plowed)
  const path = pathTo(clear.prev, town.garage, town.school)
  if (path) return { path, onTime: true }
  // Stuck: follow the shortest way in, as far as the plowed streets go.
  const any = hops(town.open, town.garage, (e) => !fallen(town, e))
  const full = pathTo(any.prev, town.garage, town.school) || [town.garage]
  let k = 0
  while (k + 1 < full.length && plowed(edgeBetween(full[k], full[k + 1]))) k++
  return { path: full.slice(0, k + 2), onTime: false, stuckAt: k }
}

export function homesOf(town, run) {
  let n = 0
  for (let e = 0; e < EDGES; e++) if (run.firstAt[e] >= 0) n += town.houses[e]
  return n
}
export function earlyOf(town, run) {
  return town.early.map((x) => run.firstAt[x.edge] >= 0 && run.firstAt[x.edge] <= x.by)
}
// Whether the ambulance's street was open in time, or null if none was called.
export function rescued(town, run) {
  const c = town.call
  return c?.kind === 'rescue' ? run.firstAt[c.edge] >= 0 && run.firstAt[c.edge] <= c.by : null
}
export const totalHomes = (town) => town.houses.reduce((a, b) => a + b, 0)

export function scoreRun(town, run) {
  const homes = homesOf(town, run)
  const early = earlyOf(town, run)
  const earlyCount = early.filter(Boolean).length
  const bus = busPath(town, run)
  const rescue = rescued(town, run)
  const score = homes * HOME_POINTS + earlyCount * EARLY_POINTS + (bus.onTime ? BUS_POINTS : 0) + (rescue ? RESCUE_POINTS : 0)
  return { rescue, homes, of: totalHomes(town), early, earlyCount, bus, score, end: run.t, moves: run.moves.length }
}

// A full result for a route, or null if the route can't be driven.
export function simulate(town, route) {
  const d = drive(town, route)
  if (d.stop !== route.length) return null
  return { ...scoreRun(town, d.run), run: d.run }
}

// Clock text for a minute of the night.
export function clock(t) {
  const m = START_HOUR * 60 + Math.max(0, Math.floor(t))
  return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0')
}

// Quickest way from the plow's position to a node, by the minutes each street
// would take right now. Returns the list of directions, or null.
export function quickest(town, run, to) {
  const best = new Float64Array(NODES).fill(Infinity),
    prev = new Int16Array(NODES).fill(-1),
    done = new Uint8Array(NODES)
  best[run.at] = 0
  for (;;) {
    let n = -1
    for (let i = 0; i < NODES; i++) if (!done[i] && best[i] < Infinity && (n < 0 || best[i] < best[n])) n = i
    if (n < 0 || n === to) break
    done[n] = 1
    for (let d = 0; d < 4; d++) {
      const m = neighbour(n, d)
      if (m < 0 || done[m]) continue
      const e = edgeBetween(n, m)
      if (!town.open[e] || fallen(town, e, Math.ceil(run.t + best[n]))) continue
      // A tiny tie-break toward fresh snow, so a quick path plows what it can.
      const c = best[n] + costOf(depthOf(town, run, e, run.t + best[n])) - (run.firstAt[e] < 0 ? 0.01 : 0)
      if (c < best[m]) {
        best[m] = c
        prev[m] = n
      }
    }
  }
  if (best[to] === Infinity) return null
  const nodes = [to]
  while (nodes[0] !== run.at) nodes.unshift(prev[nodes[0]])
  const dirs = []
  for (let i = 1; i < nodes.length; i++) for (let d = 0; d < 4; d++) if (neighbour(nodes[i - 1], d) === nodes[i]) dirs.push(d)
  return dirs
}
