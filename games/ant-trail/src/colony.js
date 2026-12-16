// The colony at 30 ticks a second. Forty ants leave the nest one after another
// and follow the scent trail out, wobbling as they go; at the food each picks up a
// crumb and follows the trail home. Ants slow down behind other ants, and much
// more for ants coming the other way, so a narrow gap jams. The beetle knocks
// them flying, and the rain floods new puddles. Only + - * / and sqrt, so every
// browser runs the same afternoon.
import { AW, AH, ANTS, NEST_R, FOOD_R, blockedAt, inGrass, beetleAt, segDist2 } from './field.js'

export const TPS = 30
export const LIMIT = 150 * TPS // two and a half minutes until sunset
export const SPAWN = 12 // ticks between ants leaving the nest
export const SPEED = 0.75
export const BEETLE_R = 8
export const MAX_POINTS = 200
const GRASS = 0.55
const SMELL = 30 // an ant at a trail's end walks straight to food or nest this close
const LOOK = 4
const WOBBLE = 1.6
const STUN = 40

export function newColony(f) {
  const ants = []
  for (let i = 0; i < ANTS; i++)
    ants.push({ i, x: f.nest.x, y: f.nest.y, hx: 0, hy: -1, mode: 'nest', carry: false, si: 0, st: 0, end: false, stun: 0, jam: 0, wob: (i * 37) % 64, trips: 0 })
  const c = { tick: 0, ants, trails: [null, null], crumbs: 0, lost: 0, picked: 0, released: 0, rained: false, done: false, events: [] }
  if (f.picnic) c.sandwich = f.picnic.crumbs // sandwich crumbs left
  return c
}

// Global nearest point on a trail, for an ant joining it.
function join(ant, path) {
  ant.end = false
  ant.si = 0
  ant.st = 0
  if (!path || path.length < 2) return
  let best = Infinity
  for (let k = 0; k + 1 < path.length; k++) {
    const ax = path[k][0],
      ay = path[k][1],
      ex = path[k + 1][0] - ax,
      ey = path[k + 1][1] - ay
    const L2 = ex * ex + ey * ey
    let t = L2 ? ((ant.x - ax) * ex + (ant.y - ay) * ey) / L2 : 1
    t = t < 0 ? 0 : t > 1 ? 1 : t
    const qx = ax + ex * t - ant.x,
      qy = ay + ey * t - ant.y
    const d = qx * qx + qy * qy
    if (d < best - 0.01) {
      best = d
      ant.si = k
      ant.st = t
    }
  }
}

// A point a little way along the trail ahead of the ant, never behind it.
function follow(ant, p) {
  const n = p.length
  let best = Infinity,
    bs = ant.si,
    bt = ant.st
  const end = Math.min(n - 1, ant.si + 6)
  for (let k = ant.si; k < end; k++) {
    const ax = p[k][0],
      ay = p[k][1],
      ex = p[k + 1][0] - ax,
      ey = p[k + 1][1] - ay
    const L2 = ex * ex + ey * ey
    let t = L2 ? ((ant.x - ax) * ex + (ant.y - ay) * ey) / L2 : 1
    t = t < 0 ? 0 : t > 1 ? 1 : t
    if (k === ant.si && t < ant.st) t = ant.st
    const qx = ax + ex * t - ant.x,
      qy = ay + ey * t - ant.y
    const d = qx * qx + qy * qy
    if (d < best) {
      best = d
      bs = k
      bt = t
    }
  }
  ant.si = bs
  ant.st = bt
  if (bs >= n - 2 && bt >= 1) {
    ant.end = true
    return null
  }
  let look = LOOK,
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

// A triangle wave in [-1, 1]: the ant's wobble, with no trig.
const tri = (t) => {
  const u = t - Math.floor(t)
  return u < 0.5 ? u * 4 - 1 : 3 - u * 4
}

// Push a spot out of pebbles, puddles and twigs, and keep it in the garden.
function pushOut(f, c, x, y) {
  for (let pass = 0; pass < 2; pass++) {
    for (const list of c.rained ? [f.pebbles, f.puddles, f.rainPuddles] : [f.pebbles, f.puddles])
      for (const o of list) {
        const dx = x - o.x,
          dy = y - o.y,
          rr = o.r + 0.8
        const d2 = dx * dx + dy * dy
        if (d2 >= rr * rr) continue
        const d = Math.sqrt(d2) || 0.001
        x = o.x + (dx / d) * rr
        y = o.y + (dy / d) * rr
      }
    for (const t of f.twigs) {
      const ex = t.bx - t.ax,
        ey = t.by - t.ay
      const L2 = ex * ex + ey * ey
      let u = L2 ? ((x - t.ax) * ex + (y - t.ay) * ey) / L2 : 0
      u = u < 0 ? 0 : u > 1 ? 1 : u
      const qx = t.ax + ex * u,
        qy = t.ay + ey * u
      const dx = x - qx,
        dy = y - qy
      const d2 = dx * dx + dy * dy
      if (d2 >= 2.3 * 2.3) continue
      const d = Math.sqrt(d2) || 0.001
      x = qx + (dx / d) * 2.3
      y = qy + (dy / d) * 2.3
    }
  }
  x = x < 3 ? 3 : x > AW - 3 ? AW - 3 : x
  y = y < 3 ? 3 : y > AH - 3 ? AH - 3 : y
  return [x, y]
}

export function setTrail(c, which, path) {
  c.trails[which] = path && path.length >= 2 ? path : null
  // Ants already on that trail pick up the new scent from where they are.
  const mode = which === 0 ? 'out' : 'home'
  for (const a of c.ants) if (a.mode === mode) join(a, c.trails[which])
}

// One tick. Returns why the afternoon paused: 'food', 'rain' or 'done'.
export function step(f, c) {
  if (c.done) return null
  c.tick++
  let why = null
  if (c.tick === f.rain) {
    c.rained = true
    for (const a of c.ants) if (a.mode !== 'nest') [a.x, a.y] = pushOut(f, c, a.x, a.y)
    c.events.push({ type: 'rain', tick: c.tick })
    why = 'rain'
  }
  // Out of the nest, one at a time, once there's a trail to follow.
  if (c.trails[0] && c.released < ANTS && c.tick % SPAWN === 0) {
    const a = c.ants[c.released++]
    a.mode = 'out'
    a.x = f.nest.x + ((a.i % 5) - 2) * 0.6
    a.y = f.nest.y - 2
    join(a, c.trails[0])
  }
  const bug = beetleAt(f, c.tick)
  const ants = c.ants
  for (const a of ants) {
    if (a.mode === 'nest') continue
    if (a.stun > 0) {
      a.stun--
      continue
    }
    const path = c.trails[a.mode === 'out' ? 0 : 1]
    const goal = a.mode === 'out' ? f.food : f.nest
    let tx = null,
      ty = null
    if (path && !a.end) {
      const t = follow(a, path)
      if (t) {
        tx = t[0]
        ty = t[1]
      }
    }
    if (tx == null && (path || a.mode === 'out')) {
      const dx = goal.x - a.x,
        dy = goal.y - a.y
      if (dx * dx + dy * dy < SMELL * SMELL) {
        tx = goal.x
        ty = goal.y
      }
    }
    if (a.mode === 'home' && !path) {
      // Waiting at the food for a way home.
      a.jam = 0
      continue
    }
    let dx, dy
    if (tx == null) {
      // Lost: wander.
      const turn = tri(c.tick * 0.013 + a.wob / 64) * 0.2
      dx = a.hx - a.hy * turn
      dy = a.hy + a.hx * turn
    } else {
      dx = tx - a.x
      dy = ty - a.y
      const L = Math.sqrt(dx * dx + dy * dy) || 1
      dx /= L
      dy /= L
      // Wobble across the trail.
      const w = tri(c.tick * 0.045 + a.wob / 64) * WOBBLE * 0.35
      dx -= dy * w
      dy += dx * w
    }
    let hx = a.hx * 0.55 + dx * 0.45,
      hy = a.hy * 0.55 + dy * 0.45
    const HL = Math.sqrt(hx * hx + hy * hy) || 1
    hx /= HL
    hy /= HL
    // Traffic: slow for ants just ahead, far more for ants coming the other way.
    let jam = 0,
      px = 0,
      py = 0
    for (const b of ants) {
      if (b === a || b.mode === 'nest') continue
      const rx = b.x - a.x,
        ry = b.y - a.y
      const d2 = rx * rx + ry * ry
      if (d2 > 16) continue
      const d = Math.sqrt(d2) || 0.001
      if (rx * hx + ry * hy > 0) jam += (b.hx * hx + b.hy * hy < 0 ? 2.5 : 1) * (1 - d / 4)
      if (d < 3) {
        px -= (rx / d) * (3 - d) * 0.2
        py -= (ry / d) * (3 - d) * 0.2
      }
    }
    a.jam = jam
    const sp = (SPEED * (inGrass(f, a.x, a.y) ? GRASS : 1)) / (1 + 0.9 * jam)
    const moved = pushOut(f, c, a.x + hx * sp + px, a.y + hy * sp + py)
    a.x = moved[0]
    a.y = moved[1]
    a.hx = hx
    a.hy = hy

    // The beetle bowls ants over, and a crumb is lost.
    const bx = a.x - bug.x,
      by = a.y - bug.y
    if (bx * bx + by * by < BEETLE_R * BEETLE_R) {
      const d = Math.sqrt(bx * bx + by * by) || 1
      ;[a.x, a.y] = pushOut(f, c, bug.x + (bx / d) * (BEETLE_R + 3), bug.y + (by / d) * (BEETLE_R + 3))
      a.stun = STUN
      c.events.push({ type: 'bump', x: a.x, y: a.y, crumb: a.carry, tick: c.tick })
      if (a.carry) {
        a.carry = false
        c.lost++
        a.mode = 'out'
        join(a, c.trails[0])
      }
      continue
    }
    // Arrivals.
    if (a.mode === 'out' && c.sandwich > 0) {
      const sx = a.x - f.picnic.x,
        sy = a.y - f.picnic.y
      if (sx * sx + sy * sy < (f.picnic.r + 2) * (f.picnic.r + 2)) {
        c.sandwich--
        a.carry = 2
        a.mode = 'home'
        c.picked++
        c.events.push({ type: 'pick', x: a.x, y: a.y, tick: c.tick, sandwich: true })
        join(a, c.trails[1])
        if (!c.trails[1] && !why) why = 'food'
        continue
      }
    }
    if (a.mode === 'out') {
      const fx = a.x - f.food.x,
        fy = a.y - f.food.y
      if (fx * fx + fy * fy < (FOOD_R + 2) * (FOOD_R + 2)) {
        a.carry = true
        a.mode = 'home'
        c.picked++
        c.events.push({ type: 'pick', x: a.x, y: a.y, tick: c.tick })
        join(a, c.trails[1])
        if (!c.trails[1] && !why) why = 'food'
      }
    } else if (a.carry) {
      const nx = a.x - f.nest.x,
        ny = a.y - f.nest.y
      if (nx * nx + ny * ny < (NEST_R + 1) * (NEST_R + 1)) {
        c.crumbs += a.carry === 2 ? 2 : 1
        a.carry = false
        a.trips++
        a.mode = 'out'
        c.events.push({ type: 'drop', x: a.x, y: a.y, tick: c.tick })
        join(a, c.trails[0])
      }
    }
  }
  if (c.tick >= LIMIT) {
    c.done = true
    return 'done'
  }
  return why
}

export const scoreOf = (c) => ({ crumbs: c.crumbs, lost: c.lost, score: c.crumbs })

// A step is the trails set at one pause: a list of [which, path].
export function validStep(s) {
  return (
    Array.isArray(s) &&
    s.length <= 2 &&
    s.every(
      (l) =>
        Array.isArray(l) &&
        (l[0] === 0 || l[0] === 1) &&
        Array.isArray(l[1]) &&
        l[1].length >= 2 &&
        l[1].length <= MAX_POINTS &&
        l[1].every((q) => Array.isArray(q) && Number.isInteger(q[0]) && Number.isInteger(q[1]) && q[0] >= 0 && q[0] <= AW && q[1] >= 0 && q[1] <= AH),
    )
  )
}

// Run the whole afternoon from the trails set at each pause.
export function play(f, steps) {
  if (!Array.isArray(steps) || steps.length > 6 || !steps.every(validStep)) return null
  const c = newColony(f)
  const stops = []
  if (!steps.length) return { colony: c, stops, finished: false, ...scoreOf(c) }
  let k = 0
  for (const [w, p] of steps[0]) setTrail(c, w, p)
  while (!c.done) {
    const why = step(f, c)
    if (!why) continue
    stops.push({ why, tick: c.tick })
    if (why === 'done') break
    if (++k >= steps.length) break
    for (const [w, p] of steps[k]) setTrail(c, w, p)
  }
  return { colony: c, stops, finished: c.done, ...scoreOf(c) }
}

export { segDist2 }
