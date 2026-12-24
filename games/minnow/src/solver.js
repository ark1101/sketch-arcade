// A plain swimmer. The tests use it to check every reef can be crossed, and the
// results to show how a careful swim of the same reef would have gone. It
// finds paths on a coarse grid that keep clear of coral and morays and shy
// away from the barracuda's beat, tries gathering different sets of the lost
// fish on the way, swims each one live through the same recorder as you, and
// keeps whichever swim brings most of them home.
import { AW, AH, FISH_R, MORAY_R, SENSE_R, blocked, crash, inKelp } from './reef.js'
import { newSwim, step, recorder, scoreOf } from './swim.js'

const C = 4,
  GW = AW / C,
  GH = AH / C

// Ramer-Douglas-Peucker: keep only the points that bend the path, on whole pixels.
function simplify(points, eps = 1.5) {
  if (points.length < 3) return points.map(([x, y]) => [Math.round(x), Math.round(y)])
  const keep = new Uint8Array(points.length)
  keep[0] = keep[points.length - 1] = 1
  const stack = [[0, points.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()
    let best = -1,
      far = eps
    const [ax, ay] = points[a],
      [bx, by] = points[b]
    const dx = bx - ax,
      dy = by - ay
    const len = Math.sqrt(dx * dx + dy * dy) || 1
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((points[i][0] - ax) * dy - (points[i][1] - ay) * dx) / len
      if (d > far) {
        far = d
        best = i
      }
    }
    if (best > 0) {
      keep[best] = 1
      stack.push([a, best], [best, b])
    }
  }
  const out = []
  for (let i = 0; i < points.length; i++) {
    if (!keep[i]) continue
    const q = [Math.round(points[i][0]), Math.round(points[i][1])]
    const last = out[out.length - 1]
    if (!last || last[0] !== q[0] || last[1] !== q[1]) out.push(q)
  }
  return out
}

function segD2(px, py, ax, ay, bx, by) {
  const dx = bx - ax,
    dy = by - ay
  const L = dx * dx + dy * dy
  let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0
  t = t < 0 ? 0 : t > 1 ? 1 : t
  const ex = ax + dx * t - px,
    ey = ay + dy * t - py
  return ex * ex + ey * ey
}

function costs(f) {
  const cost = new Float64Array(GW * GH)
  for (let y = 0; y < GH; y++)
    for (let x = 0; x < GW; x++) {
      const px = x * C + 2,
        py = y * C + 2
      if (blocked(f, px, py, FISH_R + 1.5)) {
        cost[y * GW + x] = Infinity
        continue
      }
      let c = 1
      for (const m of f.morays) if ((px - m.x) ** 2 + (py - m.y) ** 2 < (MORAY_R + 7) ** 2) c += 60
      for (const b of f.barracudas) if (segD2(px, py, b.ax, b.ay, b.bx, b.by) < (SENSE_R * 0.8) ** 2) c += 2
      if (inKelp(f, px, py)) c -= 0.3
      cost[y * GW + x] = c
    }
  return cost
}

function astar(cost, from, to) {
  const N = GW * GH
  const g = new Float64Array(N).fill(Infinity),
    prev = new Int32Array(N).fill(-1),
    done = new Uint8Array(N)
  const cell = ([x, y]) => Math.max(0, Math.min(GH - 1, Math.floor(y / C))) * GW + Math.max(0, Math.min(GW - 1, Math.floor(x / C)))
  const s = cell(from),
    t = cell(to)
  const tx = t % GW,
    ty = Math.floor(t / GW)
  const h = (i) => Math.sqrt(((i % GW) - tx) ** 2 + (Math.floor(i / GW) - ty) ** 2) * 0.7
  g[s] = 0
  const open = [[h(s), s]]
  while (open.length) {
    let bi = 0
    for (let k = 1; k < open.length; k++) if (open[k][0] < open[bi][0]) bi = k
    const [, i] = open[bi]
    open[bi] = open[open.length - 1]
    open.pop()
    if (done[i]) continue
    done[i] = 1
    if (i === t) break
    const x = i % GW,
      y = Math.floor(i / GW)
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue
        const nx = x + dx,
          ny = y + dy
        if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue
        const j = ny * GW + nx
        if (done[j] || cost[j] === Infinity) continue
        if (dx && dy && (cost[y * GW + nx] === Infinity || cost[ny * GW + x] === Infinity)) continue
        const ng = g[i] + cost[j] * (dx && dy ? 1.414 : 1)
        if (ng < g[j]) {
          g[j] = ng
          prev[j] = i
          open.push([ng + h(j), j])
        }
      }
  }
  if (!done[t]) return null
  const out = []
  for (let i = t; i >= 0; i = prev[i]) out.push([(i % GW) * C + 2, Math.floor(i / GW) * C + 2])
  out.reverse()
  out[0] = [Math.round(from[0]), Math.round(from[1])]
  out[out.length - 1] = [Math.round(to[0]), Math.round(to[1])]
  return out
}

// A path through some of the lost fish, bottom to top, then home.
export function route(f, picks, cost = costs(f)) {
  const stops = [[f.start.x, f.start.y], ...picks.map((s) => [s.x, s.y]).sort((a, b) => b[1] - a[1]), [f.home.x, f.home.y]]
  let path = []
  for (let k = 1; k < stops.length; k++) {
    const leg = astar(cost, stops[k - 1], stops[k])
    if (!leg) return null
    path = path.concat(k > 1 ? leg.slice(1) : leg)
  }
  let p = simplify(path, 1.5)
  if (crash(f, p)) p = simplify(path, 0.5)
  if (crash(f, p)) return null
  return p.slice(0, 200)
}

// Swims along a path, point by point, as if you were holding the pointer there.
export function makeBot(path) {
  let k = 1
  return (s) => {
    while (k < path.length && (path[k][0] - s.x) ** 2 + (path[k][1] - s.y) ** 2 < 4) k++
    return { to: k < path.length ? path[k] : null, dart: false }
  }
}

export function swimPath(f, path) {
  const s = newSwim(f)
  const bot = makeBot(path)
  const rec = recorder()
  for (;;) {
    const w = bot(s)
    if (step(f, s, rec.note(s.tick + 1, w.to, w.dart)) === 'done') break
  }
  return { log: rec.log, swim: s, score: scoreOf(s), home: s.home, eaten: s.eaten }
}

// Works through every set of lost fish, one each time it's asked, so a page can
// do it between frames. Ends with the best swim it found.
export function* careful(f) {
  const cost = costs(f)
  const n = f.siblings.length
  let best = null
  for (let mask = 0; mask < 1 << n; mask++) {
    const picks = f.siblings.filter((_, i) => mask & (1 << i))
    const p = route(f, picks, cost)
    const res = p && swimPath(f, p)
    if (res && (!best || res.score > best.score)) best = { ...res, path: p }
    yield
  }
  return best
}

export function solve(f) {
  const work = careful(f)
  for (;;) {
    const { done, value } = work.next()
    if (done) return value
  }
}
