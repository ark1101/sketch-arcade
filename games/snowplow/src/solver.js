// A plain greedy driver: the night crew. The tests use it to check that every
// town is fair (the bus can make it, and a careful route digs out a good share
// of homes), and the results compare your night with theirs.
import { EDGES, edgeEnds, hops, pathTo, edgeBetween, dirBetween } from './town.js'
import { newRun, cloneRun, move, blocked, quickest, scoreRun, fallen, END, HOME_POINTS, EARLY_POINTS, RESCUE_POINTS } from './plow.js'
import { rng } from './rng.js'

function driveDirs(town, run, dirs) {
  for (const d of dirs) if (!move(town, run, d)) return false
  return true
}

// Streets on the fewest-new-streets way from the garage to school.
function busEdges(town, run) {
  const plowed = (e) => run.firstAt[e] >= 0
  // It hears about the tree when you do.
  const down = (e) => fallen(town, e, run.t)
  // 0-1 BFS: plowed streets are free, others cost one.
  const N = 63
  const cost = new Int16Array(N).fill(9999),
    prev = new Int16Array(N).fill(-1)
  cost[town.garage] = 0
  const dq = [town.garage]
  while (dq.length) {
    const n = dq.shift()
    for (let d = 0; d < 4; d++) {
      const m = [n - 7, n + 1, n + 7, n - 1][d]
      if (m < 0 || m >= N || (d === 1 && m % 7 === 0) || (d === 3 && n % 7 === 0)) continue
      const e = edgeBetween(n, m)
      if (e < 0 || !town.open[e] || down(e)) continue
      const c = cost[n] + (plowed(e) ? 0 : 1)
      if (c < cost[m]) {
        cost[m] = c
        prev[m] = n
        plowed(e) ? dq.unshift(m) : dq.push(m)
      }
    }
  }
  const path = pathTo(prev, town.garage, town.school) || []
  const out = new Set()
  for (let i = 1; i < path.length; i++) {
    const e = edgeBetween(path[i - 1], path[i])
    if (!plowed(e)) out.add(e)
  }
  return out
}

// Works a street or so at a time, handing back between them, so a page can
// spread it over many frames.
function* onePass(town, r, greed) {
  const run = newRun(town)
  for (let guard = 0; guard < 200; guard++) {
    yield
    const bus = busEdges(town, run)
    let best = null
    for (let e = 0; e < EDGES; e++) {
      if (!town.open[e] || run.firstAt[e] >= 0) continue
      let value = town.houses[e] * HOME_POINTS + (bus.has(e) ? 150 / Math.max(1, bus.size) : 0)
      for (const x of town.early) if (x.edge === e) value += EARLY_POINTS
      const call = town.call
      const urgent = call?.kind === 'rescue' && call.edge === e && run.t >= call.at
      if (urgent) value += RESCUE_POINTS
      if (value <= 0) continue
      for (const end of edgeEnds(e)) {
        const dirs = quickest(town, run, end)
        if (!dirs) continue
        const other = edgeEnds(e)[0] === end ? edgeEnds(e)[1] : edgeEnds(e)[0]
        const trial = cloneRun(run)
        if (!driveDirs(town, trial, dirs)) continue
        const d = dirBetween(end, other)
        if (blocked(town, trial, d)) continue
        move(town, trial, d)
        // Leave enough fuel to reach the gas station afterwards.
        const toGas = hops(town.open, trial.at).dist[town.gas]
        if (trial.fuel < toGas && trial.t < END - 20) continue
        let v = value
        for (const x of town.early) if (x.edge === e && trial.firstAt[e] > x.by) v -= EARLY_POINTS
        if (urgent && trial.firstAt[e] > call.by) v -= RESCUE_POINTS
        const score = v / Math.pow(trial.t - run.t, greed) * (0.75 + r() * 0.5)
        if (!best || score > best.score) best = { score, dirs: [...dirs, d] }
      }
    }
    if (!best) {
      // Nothing worth plowing in reach: refuel if that opens anything up.
      if (run.fuel < town.tank && run.at !== town.gas) {
        const dirs = quickest(town, run, town.gas)
        const trial = cloneRun(run)
        if (dirs && driveDirs(town, trial, dirs) && trial.t < END - 8) {
          Object.assign(run, trial)
          continue
        }
      }
      break
    }
    if (!driveDirs(town, run, best.dirs)) break
  }
  return run
}

export function* working(town, { tries = 30, seed = 'bot' } = {}) {
  const r = rng(seed + ':' + town.seed)
  let best = null
  for (let i = 0; i < tries; i++) {
    const run = yield* onePass(town, r, 0.8 + (i % 4) * 0.2)
    const res = scoreRun(town, run)
    if (!best || res.score > best.score) best = { ...res, run, route: run.moves.map((m) => m.d) }
  }
  return best
}
export function solve(town, opts) {
  const w = working(town, opts)
  for (;;) {
    const { done, value } = w.next()
    if (done) return value
  }
}
