// A plain forager, for tests, for checking each day's garden, and for a tip once
// a run is over (insight.js): it plans the trail out and the trail home on a grid,
// round pebbles, puddles (the rain's too) and twigs, going easy through grass,
// giving the beetle's beat a wide berth, and keeping the two trails apart where
// it can.
import { AW, AH, blockedAt, inGrass, segDist2 } from './field.js'
import { play } from './colony.js'

const C = 4 // grid cell, in art pixels
const GW = Math.floor(AW / C) + 1,
  GH = Math.floor(AH / C) + 1

function grid(f, avoid) {
  const cost = new Float64Array(GW * GH)
  for (let j = 0; j < GH; j++)
    for (let i = 0; i < GW; i++) {
      const x = i * C,
        y = j * C
      if (blockedAt(f, x, y, true, 2.2)) {
        cost[j * GW + i] = Infinity
        continue
      }
      let k = inGrass(f, x, y) ? 1.8 : 1
      const b = f.beetle
      if (segDist2(x, y, b.ax, b.ay, b.bx, b.by) < 16 * 16) k += 4
      if (avoid) for (let s = 0; s + 1 < avoid.length; s++) if (segDist2(x, y, avoid[s][0], avoid[s][1], avoid[s + 1][0], avoid[s + 1][1]) < 6 * 6) {
        k += 1.2
        break
      }
      cost[j * GW + i] = k
    }
  return cost
}

function astar(cost, from, to) {
  const start = Math.round(from[1] / C) * GW + Math.round(from[0] / C)
  const goal = Math.round(to[1] / C) * GW + Math.round(to[0] / C)
  const g = new Float64Array(GW * GH).fill(Infinity)
  const prev = new Int32Array(GW * GH).fill(-1)
  const open = [[0, start]]
  g[start] = 0
  const gx = goal % GW,
    gy = Math.floor(goal / GW)
  while (open.length) {
    // A small binary heap would be quicker; the grid is small enough.
    let bi = 0
    for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i
    const [, cur] = open[bi]
    open[bi] = open[open.length - 1]
    open.pop()
    if (cur === goal) break
    const cx = cur % GW,
      cy = Math.floor(cur / GW)
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue
        const nx = cx + dx,
          ny = cy + dy
        if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue
        const n = ny * GW + nx
        const k = cost[n]
        if (k === Infinity && n !== goal) continue
        const step = (dx && dy ? 1.414 : 1) * (k === Infinity ? 1 : k)
        if (g[cur] + step < g[n]) {
          g[n] = g[cur] + step
          prev[n] = cur
          const h = Math.sqrt((nx - gx) * (nx - gx) + (ny - gy) * (ny - gy))
          open.push([g[n] + h, n])
        }
      }
  }
  if (prev[goal] < 0) return null
  const cells = []
  for (let n = goal; n >= 0; n = prev[n]) cells.push([(n % GW) * C, Math.floor(n / GW) * C])
  return cells.reverse()
}

// Pull the string: drop points while the straight line stays clear.
function straighten(f, pts) {
  const clear = (a, b) => {
    const n = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) / 2)
    for (let s = 1; s < n; s++) if (blockedAt(f, a[0] + ((b[0] - a[0]) * s) / n, a[1] + ((b[1] - a[1]) * s) / n, true, 2)) return false
    return true
  }
  const out = [pts[0]]
  let i = 0
  while (i < pts.length - 1) {
    let j = pts.length - 1
    while (j > i + 1 && !clear(pts[i], pts[j])) j--
    out.push(pts[j])
    i = j
  }
  return out.map(([x, y]) => [Math.round(x), Math.round(y)])
}

// The easiest way between two spots, keeping off the trail `avoid`, and through
// the spots in `via` on the way.
export function route(f, from, to, { avoid = null, via = [] } = {}) {
  const cost = grid(f, avoid)
  const spots = [from, ...via, to]
  const cells = []
  for (let i = 1; i < spots.length; i++) {
    const leg = astar(cost, spots[i - 1], spots[i])
    if (!leg) return null
    cells.push(...(i > 1 ? leg.slice(1) : leg))
  }
  return straighten(f, cells)
}

export function plan(f) {
  const nest = [f.nest.x, f.nest.y],
    food = [f.food.x, f.food.y]
  const outCells = astar(grid(f, null), nest, food)
  if (!outCells) return null
  const out = straighten(f, outCells)
  const homeCells = astar(grid(f, out), food, nest)
  const home = homeCells ? straighten(f, homeCells) : out.slice().reverse()
  return { out, home }
}

export function solve(f) {
  const p = plan(f)
  if (!p) return null
  const steps = [[[0, p.out]], [[1, p.home]], []]
  return { steps, ...play(f, steps) }
}
