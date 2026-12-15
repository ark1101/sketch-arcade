// A plain racer for tests and for checking each day's run: at every pause it
// tries lines through the gates still ahead, crossing each a little left,
// centre or right, and keeps the one that reaches the next pause soonest with
// no missed gates and no fall.
import { newRun, setPath, step, scoreOf, MISS, TPS } from './ski.js'

function cloneRun(run) {
  return { ...run, gates: run.gates.slice(), splits: run.splits.slice(), trail: [], events: [] }
}

const OFFSETS = [-7, 0, 7]

// A smooth curve through the points (Catmull-Rom), the way a person draws.
export function smooth(p, n = 5) {
  const out = []
  for (let i = 0; i + 1 < p.length; i++) {
    const p0 = p[i - 1] ?? p[i],
      p1 = p[i],
      p2 = p[i + 1],
      p3 = p[i + 2] ?? p2
    for (let k = 0; k < n; k++) {
      const t = k / n,
        t2 = t * t,
        t3 = t2 * t
      out.push([0, 1].map((j) => Math.round(0.5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t3))))
    }
  }
  out.push(p[p.length - 1].slice())
  return out.map(([x, y]) => [x < 0 ? 0 : x > 240 ? 240 : x, y < 0 ? 0 : y > 304 ? 304 : y])
}

function lineFor(course, run, picks) {
  const ahead = course.gates.filter((g, i) => run.gates[i] == null)
  const pts = [[Math.round(run.x), Math.round(run.y)]]
  ahead.forEach((g, j) => pts.push([g.x + (j < picks.length ? picks[j] : 0), g.y]))
  const last = pts[pts.length - 1]
  pts.push([last[0], course.finish + 8])
  return smooth(pts.filter((p, i) => i === 0 || p[1] > pts[0][1] + 2)).slice(0, 150)
}

// Ski a stretch and rate it in ticks: lower is better.
function rate(course, run, path) {
  const r = cloneRun(run)
  setPath(r, path)
  const before = r.gates.filter((g) => g === 'miss').length
  let why = null
  while (!r.done && !(why = step(course, r)));
  const misses = r.gates.filter((g) => g === 'miss').length - before
  const end = r.finish ?? r.tick
  return { cost: end + (misses * MISS * TPS) / 100 + (why === 'crash' ? 400 : 0) - r.s * 25, run: r, why }
}

export function planStep(course, run) {
  const depth = Math.min(3, run.gates.filter((g) => g == null).length)
  let best = null
  const combos = [[]]
  for (let d = 0; d < depth; d++) {
    const next = []
    for (const c of combos) for (const o of OFFSETS) next.push([...c, o])
    combos.splice(0, combos.length, ...next)
  }
  for (const picks of combos) {
    const path = lineFor(course, run, picks)
    const res = rate(course, run, path)
    if (!best || res.cost < best.cost) best = { cost: res.cost, path }
  }
  return best.path
}

export function solve(course) {
  const run = newRun(course)
  const paths = []
  while (!run.done && paths.length < 12) {
    const path = planStep(course, run)
    paths.push(path)
    setPath(run, path)
    let why = null
    while (!run.done && !(why = step(course, run)));
  }
  return { paths, run, ...scoreOf(run) }
}
