// The skier. Each tick they steer toward a point a little way along your line,
// turn as hard as the snow lets them at their speed, and pick up speed going
// down the fall line. Turn harder than the edges can hold and they skid wide,
// scrubbing speed. Only + - * / and sqrt, so every browser skis the same run.
import { AW, slopeAt, surfaceAt, leftAt, rightAt } from './course.js'

export const TPS = 30
export const LIMIT = 90 * TPS // did not finish after a minute and a half
export const MAX_POINTS = 160
export const MAX_LINES = 30
export const MISS = 1000 // hundredths of a second added for each missed gate
export const DOWN = 45 // ticks lying in the snow after a fall

const G = 0.02 // pull down the fall line on an ordinary slope, px/tick²
const DRAG = 0.0035
// grip: how hard the edges can turn, in px/tick² of sideways pull; mu and drag:
// how much the snow itself holds you back.
export const SNOW = {
  snow: { grip: 0.08, mu: 0.0015, drag: 0 },
  ice: { grip: 0.03, mu: 0.0003, drag: 0 },
  powder: { grip: 0.09, mu: 0.004, drag: 0.025 },
}
export const MIN_SPEED = 0.3 // skating along
export const MAX_SPEED = 2.6
const CARVE = 0.1 // share of speed lost per radian of carved turn
const SKID = 0.035 // share of speed scrubbed each tick of a skid
const BODY = 2

export function newRun(course) {
  return {
    x: course.start[0],
    y: course.start[1],
    hx: 0,
    hy: 1,
    s: 0.4,
    tick: 0,
    path: null,
    si: 0,
    st: 0,
    lineDone: true,
    gates: course.gates.map(() => null),
    split: 0,
    splits: [],
    crashes: 0,
    down: 0,
    skid: 0,
    lean: 0,
    done: false,
    finish: null,
    trail: [],
    events: [],
  }
}

export function setPath(run, path) {
  // A single tap is a straight line from where the skier is.
  run.path = path.length === 1 ? [[Math.round(run.x), Math.round(run.y)], path[0]] : path
  run.si = 0
  run.st = 0
  run.lineDone = !path.length
}

// Where the line goes from here: the point a speed-dependent distance ahead of
// the skier's spot on the line. Never looks back along the line.
function follow(run) {
  const p = run.path
  if (!p || run.lineDone) return null
  const n = p.length
  let best = Infinity,
    bs = run.si,
    bt = run.st
  const end = Math.min(n - 1, run.si + 8)
  for (let k = run.si; k < end; k++) {
    const ax = p[k][0],
      ay = p[k][1],
      ex = p[k + 1][0] - ax,
      ey = p[k + 1][1] - ay
    const L2 = ex * ex + ey * ey
    let t = L2 ? ((run.x - ax) * ex + (run.y - ay) * ey) / L2 : 1
    t = t < 0 ? 0 : t > 1 ? 1 : t
    if (k === run.si && t < run.st) t = run.st
    const qx = ax + ex * t - run.x,
      qy = ay + ey * t - run.y
    const d = qx * qx + qy * qy
    if (d < best) {
      best = d
      bs = k
      bt = t
    }
  }
  run.si = bs
  run.st = bt
  if (bs >= n - 2 && bt >= 1) {
    run.lineDone = true
    return null
  }
  let look = 3 + 3 * run.s,
    k = bs
  let cx = p[k][0] + (p[k + 1][0] - p[k][0]) * bt,
    cy = p[k][1] + (p[k + 1][1] - p[k][1]) * bt
  for (;;) {
    const ex = p[k + 1][0] - cx,
      ey = p[k + 1][1] - cy
    const L = Math.sqrt(ex * ex + ey * ey)
    if (L >= look) return [cx + (ex * look) / L, cy + (ey * look) / L]
    look -= L
    k++
    cx = p[k][0]
    cy = p[k][1]
    if (k >= n - 1) return [cx, cy]
  }
}

// What's left of the line ahead of the skier, to draw again after a split.
export function lineLeft(run) {
  const p = run.path
  if (!p || run.lineDone) return []
  const k = run.si,
    t = run.st
  const q = [Math.round(p[k][0] + (p[k + 1][0] - p[k][0]) * t), Math.round(p[k][1] + (p[k + 1][1] - p[k][1]) * t)]
  return [q, ...p.slice(k + 1).map((v) => v.slice())]
}

function obstacleAt(course, x, y) {
  for (const t of course.trees) {
    const dx = x - t.x,
      dy = y - t.y,
      d = t.r + BODY
    if (dx * dx + dy * dy < d * d) return { what: 'tree', o: t }
  }
  for (const t of course.rocks) {
    const dx = x - t.x,
      dy = y - t.y,
      d = t.r + BODY
    if (dx * dx + dy * dy < d * d) return { what: 'rock', o: t }
  }
  if (x < leftAt(course, y) + BODY || x > rightAt(course, y) - BODY || x < 1 || x > AW - 1) return { what: 'net' }
  return null
}

// One tick. Returns why the run paused, if it did: 'split', 'crash' or 'done'.
export function step(course, run) {
  if (run.done) return null
  run.tick++
  if (run.down > 0) {
    run.down--
    run.trail.push([run.x, run.y, run.hx, run.hy, 2])
    return run.down ? null : 'crash'
  }
  const S = SNOW[surfaceAt(course, run.x, run.y)]
  const target = follow(run)
  let dx = 0,
    dy = 1
  if (target) {
    dx = target[0] - run.x
    dy = target[1] - run.y
    const L = Math.sqrt(dx * dx + dy * dy)
    if (L > 0.001) {
      dx /= L
      dy /= L
    } else {
      dx = run.hx
      dy = run.hy
    }
  }
  // Turn toward it, as hard as the edges hold. With no line, drift slowly
  // round to the fall line.
  const s = run.s
  let lim = S.grip / (s < 0.5 ? 0.5 : s)
  if (!target) lim *= 0.5
  if (lim > 0.5) lim = 0.5
  const cross = run.hx * dy - run.hy * dx,
    dot = run.hx * dx + run.hy * dy
  let turned = 0,
    skid = false
  if (dot > 0 && (cross < 0 ? -cross : cross) <= lim) {
    turned = cross < 0 ? -cross : cross
    run.hx = dx
    run.hy = dy
  } else {
    const sn = cross >= 0 ? lim : -lim,
      cs = Math.sqrt(1 - lim * lim)
    const hx = run.hx * cs - run.hy * sn,
      hy = run.hx * sn + run.hy * cs
    const L = Math.sqrt(hx * hx + hy * hy)
    run.hx = hx / L
    run.hy = hy / L
    turned = lim
    skid = !!target
  }
  run.lean = cross >= 0 ? turned : -turned

  // Speed: the hill pulls along the skis, the snow and the air hold you back,
  // carving costs a little and skidding costs a lot.
  let v = s + G * slopeAt(course, run.y) * run.hy - S.mu - (DRAG + S.drag) * s * s
  v -= CARVE * turned * v
  if (skid) v -= SKID * v
  run.s = v < MIN_SPEED ? MIN_SPEED : v > MAX_SPEED ? MAX_SPEED : v
  run.skid = skid ? (run.skid > 0.66 ? 1 : run.skid + 0.34) : run.skid < 0.2 ? 0 : run.skid - 0.2

  const px = run.x,
    py = run.y,
    nx = px + run.hx * run.s,
    ny = py + run.hy * run.s

  const hit = obstacleAt(course, nx, ny)
  if (hit) {
    run.crashes++
    run.down = DOWN
    run.events.push({ type: 'crash', what: hit.what, x: nx, y: ny, tick: run.tick })
    // Land just clear of whatever you hit, skis pointing down the hill.
    if (hit.o) {
      let ax = px - hit.o.x,
        ay = py - hit.o.y
      const L = Math.sqrt(ax * ax + ay * ay) || 1
      const d = hit.o.r + BODY + 1.5
      run.x = hit.o.x + (ax / L) * d
      run.y = hit.o.y + (ay / L) * d
    } else {
      const l = leftAt(course, py) + BODY + 2,
        rt = rightAt(course, py) - BODY - 2
      run.x = px < l ? l : px > rt ? rt : px
    }
    run.hx = 0
    run.hy = 1
    run.s = MIN_SPEED
    run.path = null
    run.lineDone = true
    run.trail.push([run.x, run.y, run.hx, run.hy, 2])
    return null
  }
  run.x = nx
  run.y = ny
  run.trail.push([nx, ny, run.hx, run.hy, skid ? 1 : 0])

  let why = null
  // Gates count the first time you cross their line going down.
  course.gates.forEach((g, i) => {
    if (run.gates[i] != null || !(py < g.y && ny >= g.y)) return
    const x = px + ((nx - px) * (g.y - py)) / (ny - py)
    const ok = x >= g.x1 && x <= g.x2
    run.gates[i] = ok ? 'ok' : 'miss'
    run.events.push({ type: ok ? 'gate' : 'miss', i, x, y: g.y, tick: run.tick })
  })
  const sy = course.splits[run.split]
  if (sy != null && py < sy && ny >= sy) {
    run.splits.push(run.tick - 1 + (sy - py) / (ny - py))
    run.split++
    why = 'split'
  }
  if (py < course.finish && ny >= course.finish) {
    run.finish = run.tick - 1 + (course.finish - py) / (ny - py)
    run.done = true
    return 'done'
  }
  if (run.tick >= LIMIT) {
    run.done = true
    return 'done'
  }
  return why
}

export const hundredths = (ticks) => Math.round((ticks * 100) / TPS)

export function scoreOf(run) {
  const of = run.gates.length
  const ok = run.gates.filter((g) => g === 'ok').length
  const dnf = run.done && run.finish == null
  // Gates never reached count as missed once the run is over.
  const misses = run.done ? of - ok : run.gates.filter((g) => g === 'miss').length
  const time = hundredths(run.finish ?? run.tick)
  return { ok, of, misses, time, crashes: run.crashes, dnf, score: (dnf ? hundredths(LIMIT) : time) + misses * MISS }
}

export function validPath(p) {
  return Array.isArray(p) && p.length >= 1 && p.length <= MAX_POINTS && p.every((q) => Array.isArray(q) && Number.isInteger(q[0]) && Number.isInteger(q[1]) && q[0] >= 0 && q[0] <= 240 && q[1] >= 0 && q[1] <= 304)
}

// Ski a whole run from the lines, one line per stretch between pauses.
export function play(course, paths) {
  if (!Array.isArray(paths) || paths.length > MAX_LINES || !paths.every(validPath)) return null
  const run = newRun(course)
  const stops = []
  if (!paths.length) return { run, stops, finished: false, ...scoreOf(run) }
  let k = 0
  setPath(run, paths[0])
  while (!run.done) {
    const why = step(course, run)
    if (!why) continue
    stops.push({ why, tick: run.tick })
    if (why === 'done') break
    if (++k >= paths.length) break
    setPath(run, paths[k])
  }
  return { run, stops, finished: run.done, ...scoreOf(run) }
}
