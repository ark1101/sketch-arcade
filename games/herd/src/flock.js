// The flock, at 30 ticks a second. Each sheep runs from the dog, keeps close
// to its neighbours and matches their pace, and wanders a little while it
// grazes. Only + - * / and sqrt are used, so every browser agrees on every
// step and a run can be replayed from the dog's paths alone.
import { AW, AH, SHEEP, fenceY, segDist, inPen } from './field.js'

export const TPS = 30
export const LIMIT = 150 * TPS
export const DOG_SPEED = 2.2
export const FLEE = 46 // how close the dog can come before sheep run
export const IDLE = 40 // ticks the dog sits at the end of a path before you redraw
export const PEN_POINTS = 100
export const TIME_POINTS = 5

const R = 2.6 // a sheep's radius, for walls
const S = Math.SQRT1_2
const WANDER = [
  [1, 0],
  [S, S],
  [0, 1],
  [-S, S],
  [-1, 0],
  [-S, -S],
  [0, -1],
  [S, -S],
]

export function newHerd(field) {
  return {
    tick: 0,
    gate: 0, // the next fence the flock has to get through
    dog: { x: field.dog[0], y: field.dog[1], path: null, seg: 0, idle: IDLE, dir: 0 },
    sheep: field.start.map(([x, y]) => ({ x, y, vx: 0, vy: 0, alarm: 0, penned: 0, at: -1 })),
  }
}

export function cloneHerd(h) {
  return { ...h, dog: { ...h.dog, path: h.dog.path && h.dog.path.map((p) => p.slice()) }, sheep: h.sheep.map((s) => ({ ...s })) }
}

// Give the dog a path: it runs from where it stands through each point.
export function setPath(h, points) {
  h.dog.path = [[h.dog.x, h.dog.y], ...points]
  h.dog.seg = 1
  h.dog.idle = 0
}

const hash = (a, b) => {
  let x = Math.imul(a + 1, 374761393) ^ Math.imul(b + 7, 668265263)
  x = Math.imul(x ^ (x >>> 13), 1274126177)
  return (x ^ (x >>> 16)) >>> 0
}

function moveDog(d) {
  if (!d.path || d.seg >= d.path.length) {
    d.idle++
    return
  }
  let left = DOG_SPEED
  while (left > 0 && d.seg < d.path.length) {
    const [tx, ty] = d.path[d.seg]
    const dx = tx - d.x,
      dy = ty - d.y
    const dist = Math.sqrt(dx * dx + dy * dy)
    if (dist <= left) {
      d.x = tx
      d.y = ty
      left -= dist
      d.seg++
    } else {
      d.x += (dx / dist) * left
      d.y += (dy / dist) * left
      left = 0
    }
    if (dist > 0) d.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0
  }
}

export function step(field, h) {
  const { sheep, dog } = h
  moveDog(dog)
  const n = sheep.length
  const ax = new Float64Array(n),
    ay = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const s = sheep[i]
    if (s.penned) continue
    // The dog.
    const dx = s.x - dog.x,
      dy = s.y - dog.y
    const dd = Math.sqrt(dx * dx + dy * dy)
    if (dd < FLEE && dd > 0.01) {
      const f = 1 - dd / FLEE
      ax[i] += (dx / dd) * f * 0.5
      ay[i] += (dy / dd) * f * 0.5
      s.alarm = 1
    }
    // Neighbours: keep apart, stay together, keep pace.
    let cx = 0,
      cy = 0,
      cn = 0,
      vx = 0,
      vy = 0,
      vn = 0,
      spread = 0
    for (let j = 0; j < n; j++) {
      if (j === i) continue
      const o = sheep[j]
      if (o.penned) continue
      const ox = s.x - o.x,
        oy = s.y - o.y
      const d2 = ox * ox + oy * oy
      if (d2 > 60 * 60) continue
      const d = Math.sqrt(d2)
      if (d < 10 && d > 0.01) {
        ax[i] += (ox / d) * ((10 - d) / 10) * 0.3
        ay[i] += (oy / d) * ((10 - d) / 10) * 0.3
      }
      cx += o.x
      cy += o.y
      cn++
      if (d < 18) {
        vx += o.vx
        vy += o.vy
        vn++
        if (o.alarm > spread) spread = o.alarm
      }
    }
    if (cn) {
      const k = s.alarm > 0.2 ? 0.014 : 0.002
      ax[i] += (cx / cn - s.x) * k
      ay[i] += (cy / cn - s.y) * k
    }
    if (vn) {
      ax[i] += (vx / vn - s.vx) * 0.07
      ay[i] += (vy / vn - s.vy) * 0.07
    }
    // Alarm spreads through the flock, and fades once the dog is gone.
    if (spread * 0.85 > s.alarm) s.alarm = spread * 0.85
    // Grazing: a slow wander that changes every half second.
    if (s.alarm < 0.3) {
      const w = WANDER[hash(i, h.tick >> 4) & 7]
      ax[i] += w[0] * 0.025
      ay[i] += w[1] * 0.025
    }
  }
  for (let i = 0; i < n; i++) {
    const s = sheep[i]
    if (s.penned) {
      // Penned sheep mill about inside.
      const w = WANDER[hash(i + 40, h.tick >> 5) & 7]
      s.vx = (s.vx + w[0] * 0.02) * 0.9
      s.vy = (s.vy + w[1] * 0.02) * 0.9
      const nx = s.x + s.vx,
        ny = s.y + s.vy
      if (inPen(field.pen, nx, ny)) {
        s.x = nx
        s.y = ny
      }
      continue
    }
    s.vx = (s.vx + ax[i]) * 0.86
    s.vy = (s.vy + ay[i]) * 0.86
    const max = 0.3 + s.alarm * 1.25
    const sp = Math.sqrt(s.vx * s.vx + s.vy * s.vy)
    if (sp > max) {
      s.vx = (s.vx / sp) * max
      s.vy = (s.vy / sp) * max
    }
    s.x += s.vx
    s.y += s.vy
    collide(field, s)
    s.alarm = s.alarm > 0.012 ? s.alarm - 0.012 : 0
    if (inPen(field.pen, s.x, s.y)) {
      s.penned = 1
      s.at = h.tick
      s.alarm = 0
    }
  }
  h.tick++
}

function collide(field, s) {
  for (const o of field.obstacles) {
    const dx = s.x - o.x,
      dy = s.y - o.y
    const min = o.r + R
    const d2 = dx * dx + dy * dy
    if (d2 < min * min) {
      const d = Math.sqrt(d2) || 0.01
      s.x = o.x + (dx / d) * min
      s.y = o.y + (dy / d) * min
      const dot = (s.vx * dx + s.vy * dy) / d
      if (dot < 0) {
        s.vx -= (dx / d) * dot
        s.vy -= (dy / d) * dot
      }
    }
  }
  for (const [ax, ay, bx, by] of field.walls) {
    const [d, cx, cy] = segDist(s.x, s.y, ax, ay, bx, by)
    if (d < R) {
      const nx = d > 0.001 ? (s.x - cx) / d : 0,
        ny = d > 0.001 ? (s.y - cy) / d : 1
      s.x = cx + nx * R
      s.y = cy + ny * R
      const dot = s.vx * nx + s.vy * ny
      if (dot < 0) {
        s.vx -= nx * dot
        s.vy -= ny * dot
      }
    }
  }
  if (s.x < 4) s.x = 4
  if (s.x > AW - 4) s.x = AW - 4
  if (s.y < 4) s.y = 4
  if (s.y > AH - 4) s.y = AH - 4
}

export const beyond = (f, s) => s.y < fenceY(f, s.x) - 3
export const allPenned = (h) => h.sheep.every((s) => s.penned)

// Why the run should stop for you now, or null to keep going.
export function pauseReason(field, h) {
  if (allPenned(h)) return 'done'
  if (h.tick >= LIMIT) return 'time'
  if (h.gate < field.fences.length && h.sheep.every((s) => s.penned || beyond(field.fences[h.gate], s))) {
    h.gate++
    while (h.gate < field.fences.length && h.sheep.every((s) => s.penned || beyond(field.fences[h.gate], s))) h.gate++
    return 'gate'
  }
  if (h.dog.idle >= IDLE) return 'idle'
  return null
}

// Run one of your paths until the next pause.
export function runPath(field, h, points) {
  setPath(h, points)
  for (;;) {
    step(field, h)
    const why = pauseReason(field, h)
    if (why) return why
  }
}

export function scoreOf(h) {
  const penned = h.sheep.filter((s) => s.penned).length
  const all = penned === h.sheep.length
  const left = all ? Math.max(0, Math.floor((LIMIT - h.tick) / TPS)) : 0
  return { penned, of: h.sheep.length, all, seconds: Math.ceil(h.tick / TPS), left, score: penned * PEN_POINTS + left * TIME_POINTS }
}

// Replay a whole run from its paths. Null if the paths don't fit the field.
export function play(field, paths) {
  const h = newHerd(field)
  const stops = []
  let why = null
  for (const p of paths) {
    if (why === 'done' || why === 'time') return null
    if (!validPath(p)) return null
    why = runPath(field, h, p)
    stops.push({ why, tick: h.tick })
  }
  if (why !== 'done' && why !== 'time') return { herd: h, stops, finished: false, ...scoreOf(h) }
  return { herd: h, stops, finished: true, ...scoreOf(h) }
}

export const MAX_POINTS = 120
export function validPath(p) {
  return (
    Array.isArray(p) &&
    p.length >= 1 &&
    p.length <= MAX_POINTS &&
    p.every((q) => Array.isArray(q) && Number.isInteger(q[0]) && Number.isInteger(q[1]) && q[0] >= 0 && q[0] <= AW && q[1] >= 0 && q[1] <= AH)
  )
}

export { SHEEP }
