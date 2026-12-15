// A blunt solver for the tests: random whole-wing routes, plus the gallery-by-gallery
// solver the game also uses for hints.
import { rng, int } from '../src/rng.js'
import { WALL_ROWS } from '../src/grid.js'
import { buildPath, blockedAt } from '../src/thief.js'
import { simulate } from '../src/sim.js'
import { simplify } from '../src/geom.js'
import { tilePath, freeSpot } from '../src/solver.js'
export { solveByRoom, hint } from '../src/solver.js'

export function randomRoute(wing, r, { greedy = 0 } = {}) {
  const goals = []
  for (let k = 1; k <= 3; k++) {
    const room = k - 1
    const art = wing.paintings.find((p) => p.room === room)
    if (art && r() < greedy) goals.push({ x: art.x, y: art.y })
    for (let n = int(r, 0, 2); n > 0; n--) {
      const p = freeSpot(wing, room, r)
      if (p) goals.push(p)
    }
    const door = wing.doors[k]
    goals.push({ x: door + (r() < 0.5 ? 0.5 : 1.5), y: WALL_ROWS[k] + 0.5 })
  }
  let at = { x: wing.start.x - 0.5, y: wing.start.y }
  const knots = []
  for (const g of goals) {
    const leg = tilePath(wing, at, g).slice(1)
    if (leg.length) leg[leg.length - 1].goal = true
    knots.push(...leg)
    at = g
  }
  knots.push({ x: knots.at(-1).x, y: 0.3 })
  // Smooth the tile staircase, but keep every goal (that is where waits go).
  const out = []
  let run = [{ x: wing.start.x, y: wing.start.y }]
  for (const k of knots) {
    run.push(k)
    if (k.goal) {
      out.push(...simplify(run, 0.3).slice(1))
      run = [k]
    }
  }
  out.push(...simplify(run, 0.3).slice(1))
  for (const p of out) {
    delete p.goal
    if (r() < 0.12) p.wait = int(r, 1, 3)
  }
  return out
}

export function solve(wing, tries = 600, greedy = 0) {
  const r = rng('bot:' + wing.seed + ':' + wing.index + ':' + greedy)
  let valid = 0
  for (let n = 0; n < tries; n++) {
    const route = randomRoute(wing, r, { greedy })
    if (blockedAt(wing.grid, buildPath(wing.start, route)) >= 0) continue
    valid++
    const run = simulate(wing, route, { film: false })
    if (run.reason === 'escaped') return { route, run, tries: n + 1, valid }
  }
  return { route: null, tries, valid }
}

