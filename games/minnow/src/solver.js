// A plain swimmer used by the tests to check every reef can be crossed: it
// finds paths on a coarse grid that keep clear of coral and morays and shy
// away from the barracuda's beat, tries gathering different sets of the lost
// fish on the way, and keeps whichever swim brings most of them home.
import { AW, AH, FISH_R, MORAY_R, SENSE_R, blocked, crash, inKelp } from './reef.js'
import { play } from './swim.js'
import { simplify } from './codec.js'

const C = 4,
  GW = AW / C,
  GH = AH / C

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

export function solve(f) {
  const cost = costs(f)
  const n = f.siblings.length
  let best = null
  for (let mask = 0; mask < 1 << n; mask++) {
    const picks = f.siblings.filter((_, i) => mask & (1 << i))
    const p = route(f, picks, cost)
    if (!p) continue
    const res = play(f, [p, null, null])
    if (res?.finished && (!best || res.score > best.score)) best = { steps: [p, null, null], score: res.score, home: res.home, res }
  }
  return best
}
