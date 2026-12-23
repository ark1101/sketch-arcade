// Helps a hand-drawn route keep off the walls: finds the way round when one is
// needed, and tidies a line that only clipped a corner. It never touches how a
// route is walked, only which bends get drawn.
import { dist } from './geom.js'
import { COLS, ROWS, FLOOR, LOCK, tileAt, clearOf } from './grid.js'
import { RADIUS, buildPath, blockedAt } from './thief.js'
import { snap } from './codec.js'

const ROOM = RADIUS + 0.06 // a little more than the thief needs, for the rounded bends
const at = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })

export const lengthOf = (pts) => pts.reduce((n, p, i) => (i ? n + dist(pts[i - 1], p) : 0), 0)

// A straight walk from a to b that touches nothing. With `key`, the locked door
// is just a door.
export function clearLine(grid, a, b, key = false) {
  const n = Math.max(1, Math.ceil(dist(a, b) / 0.08))
  for (let k = 0; k <= n; k++) {
    const p = at(a, b, k / n)
    // The ends are where they are, however tight.
    const r = Math.min(dist(p, a), dist(p, b)) < 0.35 ? RADIUS + 0.005 : ROOM
    if (!clearOf(grid, p, r, key)) return false
  }
  return true
}

// The nearest spot to p with standing room, up to `reach` tiles off, or null.
export function nudge(grid, p, reach = 0.9, r = ROOM) {
  if (clearOf(grid, p, r)) return p
  for (let d = 0.1; d <= reach; d += 0.1)
    for (let k = 0; k < 24; k++) {
      const a = (k * Math.PI) / 12
      const q = { x: snap(p.x + Math.cos(a) * d), y: snap(p.y + Math.sin(a) * d) }
      if (clearOf(grid, q, r)) return q
    }
  return null
}

// The way from one point to another as a list of bends ending at `to`: straight
// there if it can be, round the furniture if not, null if there's no way at all.
export function wayRound(grid, from, to, key = false) {
  if (clearLine(grid, from, to, key)) return [to]
  const id = (i, j) => j * COLS + i
  const open = (i, j) => {
    const t = tileAt(grid, i, j)
    return t === FLOOR || (key && t === LOCK)
  }
  const start = id(Math.floor(from.x), Math.floor(from.y)),
    goal = id(Math.floor(to.x), Math.floor(to.y))
  if (!open(goal % COLS, Math.floor(goal / COLS))) return null
  const far = new Array(COLS * ROWS).fill(Infinity),
    prev = new Array(COLS * ROWS).fill(-1),
    todo = new Set([start])
  far[start] = 0
  while (todo.size) {
    let c = -1
    for (const k of todo) if (c < 0 || far[k] < far[c]) c = k
    todo.delete(c)
    if (c === goal) break
    const i = c % COLS,
      j = Math.floor(c / COLS)
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        if ((!di && !dj) || i + di < 0 || i + di >= COLS || j + dj < 0 || j + dj >= ROWS || !open(i + di, j + dj)) continue
        if (di && dj && (!open(i + di, j) || !open(i, j + dj))) continue
        const n = id(i + di, j + dj),
          d = far[c] + Math.hypot(di, dj)
        if (d < far[n] - 1e-9) {
          far[n] = d
          prev[n] = c
          todo.add(n)
        }
      }
  }
  if (far[goal] === Infinity) return null
  const tiles = []
  for (let c = goal; c >= 0; c = prev[c]) tiles.unshift({ x: (c % COLS) + 0.5, y: Math.floor(c / COLS) + 0.5 })
  // Pull it tight: from each bend, on to the farthest point in plain view.
  const pts = [...tiles, to],
    out = []
  let here = from,
    i = 0
  while (here !== to) {
    let j = pts.length - 1
    while (j > i && !clearLine(grid, here, pts[j], key)) j--
    here = pts[j]
    out.push(here)
    i = j + 1
  }
  return out
}

const fits = (grid, origin, knots) => !knots.length || blockedAt(grid, buildPath(origin, knots)) < 0

// Tidies a route that clips a corner here and there: bends move out of the
// woodwork, and a line through a plinth goes round it when round isn't far.
// A line drawn clean through a wall is left as it is, for the player to see.
export function mend(grid, origin, knots, limit = 40) {
  if (fits(grid, origin, knots)) return knots
  const move = (k, q) => ({ ...k, x: q.x, y: q.y })
  let out = knots.map((k) => {
    if (clearOf(grid, k, RADIUS + 0.02, true)) return k
    const q = nudge(grid, k, 0.5)
    return q ? move(k, q) : k
  })
  const rounded = () => {
    const next = []
    let from = origin
    for (const k of out) {
      if (blockedAt(grid, [from, k]) >= 0) {
        const way = wayRound(grid, from, k)
        if (way && lengthOf([from, ...way]) <= dist(from, k) * 1.6 + 1.5) next.push(...way.slice(0, -1).map((p) => ({ x: p.x, y: p.y, wait: 0 })))
      }
      next.push(k)
      from = k
    }
    return next
  }
  out = rounded()
  // What's left may be a bend so close to a corner that rounding it off clips it.
  for (let tries = 0; tries < 6 && !fits(grid, origin, out); tries++) {
    const path = buildPath(origin, out)
    const p = path[blockedAt(grid, path)]
    let n = -1
    out.forEach((k, i) => {
      if (dist(k, p) < 0.5 && (n < 0 || dist(k, p) < dist(out[n], p))) n = i
    })
    const q = n < 0 ? null : nudge(grid, out[n], 0.5, 0.42)
    if (!q || q === out[n]) break
    out = out.map((k, i) => (i === n ? move(k, q) : k))
    out = rounded()
  }
  return out.length > limit ? knots : out
}
