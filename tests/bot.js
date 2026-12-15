// A blunt solver: pick random waypoints and waits, connect them with grid
// pathfinding, and keep trying until a route escapes. Used to check that the
// generator only makes nights a person can beat.
import { rng, int } from '../src/rng.js'
import { WALL_ROWS, ROOM_TOPS, COLS, ROWS, tileAt, FLOOR } from '../src/grid.js'
import { buildPath, blockedAt } from '../src/thief.js'
import { simulate } from '../src/sim.js'
import { simplify } from '../src/geom.js'

const free = (wing, i, j) => tileAt(wing.grid, i, j) === FLOOR

// Breadth-first search over tiles, 8-connected without cutting corners.
function tilePath(wing, from, to) {
  const key = (i, j) => j * COLS + i
  const start = [Math.floor(from.x), Math.floor(from.y)],
    goal = [Math.floor(to.x), Math.floor(to.y)]
  const prev = new Map([[key(...start), null]])
  const queue = [start]
  while (queue.length) {
    const [i, j] = queue.shift()
    if (i === goal[0] && j === goal[1]) break
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const ni = i + di,
        nj = j + dj
      if (ni < 0 || nj < 0 || ni >= COLS || nj >= ROWS || !free(wing, ni, nj) || prev.has(key(ni, nj))) continue
      if (di && dj && (!free(wing, i + di, j) || !free(wing, i, j + dj))) continue
      prev.set(key(ni, nj), [i, j])
      queue.push([ni, nj])
    }
  }
  const out = []
  for (let c = goal; c; c = prev.get(key(...c))) out.unshift({ x: c[0] + 0.5, y: c[1] + 0.5 })
  return out
}

function freeSpot(wing, room, r) {
  for (let tries = 0; tries < 50; tries++) {
    const i = int(r, 1, 13),
      j = ROOM_TOPS[room] + int(r, 0, 4)
    if (free(wing, i, j)) return { x: i + 0.5, y: j + 0.5 }
  }
  return null
}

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

// Play like a person: plan one gallery at a time, re-planning at each pause.
function legRoute(wing, from, k, r) {
  const room = k - 1
  const goals = []
  for (let n = int(r, 0, 2); n > 0; n--) {
    const p = freeSpot(wing, room, r)
    if (p) goals.push(p)
  }
  const door = wing.doors[k]
  const x = door + (r() < 0.5 ? 0.5 : 1.5)
  goals.push({ x, y: WALL_ROWS[k] + 0.5 })
  let at = from
  const knots = []
  for (const g of goals) {
    const leg = tilePath(wing, at, g).slice(1)
    knots.push(...leg)
    at = g
  }
  knots.push({ x, y: k < 3 ? WALL_ROWS[k] - 1.5 : 0.3 })
  const out = simplify([from, ...knots], 0.3).slice(1)
  if (r() < 0.5) out.unshift({ x: from.x, y: from.y, wait: int(r, 1, 3) })
  for (const p of out.slice(1)) if (r() < 0.15) p.wait = int(r, 1, 2)
  return out
}

export function solveByRoom(wing, triesPerLeg = 120, budget = 3000) {
  const r = rng('roombot:' + wing.seed + ':' + wing.index)
  let sims = 0
  function search(first, cuts, from, k) {
    for (let n = 0; n < triesPerLeg && sims < budget; n++) {
      const leg = legRoute(wing, from, k, r)
      const start = first ? { x: from.x, y: from.y } : from
      if (blockedAt(wing.grid, buildPath(start, leg)) >= 0) continue
      sims++
      const plan = first ? leg : cuts[0]
      const adjustments = first ? [] : [...cuts.slice(1), leg]
      const run = simulate(wing, plan, { interactive: true, adjustments, film: false })
      if (run.reason === 'escaped') return { plan, adjustments, run, sims }
      if (run.reason === 'pause') {
        const found = search(false, first ? [leg] : [...cuts, leg], run.state.thief, k + 1)
        if (found) return found
      }
    }
    return null
  }
  return search(true, [], wing.start, 1) || { plan: null, sims }
}
