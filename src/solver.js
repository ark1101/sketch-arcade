// Finds ways through a wing the way a careful player would: one gallery at a
// time, picking waypoints and waits, joining them with grid pathfinding, and
// keeping the first try that slips through. The tests use it to prove every
// night can be beaten; the game uses it to show a stuck player a way through.
import { rng, int } from './rng.js'
import { WALL_ROWS, ROOM_TOPS, COLS, ROWS, tileAt, FLOOR } from './grid.js'
import { buildPath, blockedAt } from './thief.js'
import { simulate } from './sim.js'
import { simplify } from './geom.js'

const free = (wing, i, j) => tileAt(wing.grid, i, j) === FLOOR

// Breadth-first search over tiles, 8-connected without cutting corners.
export function tilePath(wing, from, to) {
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

export function freeSpot(wing, room, r) {
  for (let tries = 0; tries < 50; tries++) {
    const i = int(r, 1, 13),
      j = ROOM_TOPS[room] + int(r, 0, 4)
    if (free(wing, i, j)) return { x: i + 0.5, y: j + 0.5 }
  }
  return null
}

// Play like a person: plan one gallery at a time, re-planning at each pause.
export function legRoute(wing, from, k, r, art = null) {
  const room = k - 1
  const goals = []
  if (art) goals.push({ x: art.x, y: art.y })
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
  // Step into the next gallery: two rows in, or one where a case stands there.
  const inside = k < 3 && free(wing, Math.floor(x), WALL_ROWS[k] - 2) ? 1.5 : 0.5
  knots.push({ x, y: k < 3 ? WALL_ROWS[k] - inside : 0.3 })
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

// A route through the gallery the thief is in, from where it stands, that
// reaches the next doorway unseen and leaves the rest of the wing beatable.
// Tries lifting this gallery's painting first. Returns the knots, or null.
export function hint(wing, { knots = [], adjustments = [], state = null } = {}, budget = 1200) {
  const r = rng('hint:' + wing.seed + ':' + wing.index + ':' + (state ? state.t : 0))
  const from = state ? state.thief : wing.start
  const room = state ? state.room : 0
  const art = wing.paintings.find((p, i) => p.room === room && !(state && state.taken[i]))
  let sims = 0,
    fallback = null
  for (let n = 0; sims < budget && n < budget * 3; n++) {
    const leg = legRoute(wing, from, room + 1, r, art && n % 3 !== 2 ? art : null)
    if (blockedAt(wing.grid, buildPath({ x: from.x, y: from.y }, leg)) >= 0) continue
    sims++
    const plan = state ? knots : leg
    const adj = state ? [...adjustments, leg] : []
    const run = simulate(wing, plan, { interactive: true, adjustments: adj, film: false })
    if (run.reason === 'escaped') return leg
    if (run.reason !== 'pause') continue
    fallback ??= leg
    // Make sure the next galleries can still be crossed from where this leaves you.
    if (rest(wing, plan, adj, run.state, r, Math.min(300, budget - sims))) return leg
    sims += 40
  }
  return fallback
}

function rest(wing, plan, adjustments, state, r, budget) {
  let sims = 0
  function search(cuts, from, k) {
    for (let n = 0; n < 60 && sims < budget; n++) {
      const leg = legRoute(wing, from, k, r)
      if (blockedAt(wing.grid, buildPath(from, leg)) >= 0) continue
      sims++
      const run = simulate(wing, plan, { interactive: true, adjustments: [...adjustments, ...cuts, leg], film: false })
      if (run.reason === 'escaped') return true
      if (run.reason === 'pause' && search([...cuts, leg], run.state.thief, k + 1)) return true
    }
    return false
  }
  return search([], state.thief, state.room + 1)
}
