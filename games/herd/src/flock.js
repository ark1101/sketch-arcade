// The flock, at 30 ticks a second. Each sheep runs from the dog, keeps close
// to its neighbours and matches their pace, and wanders a little while it
// grazes. You work the dog live: she runs to wherever you point, and barks to
// put the wind up every sheep near her. Only + - * / and sqrt are used, so
// every browser agrees on every step and a run replays from its input log.
import { AW, AH, SHEEP, fenceY, segDist, inPen } from './field.js'

export const TPS = 30
export const LIMIT = 150 * TPS
export const DOG_SPEED = 2.2
export const FLEE = 46 // how close the dog can come before sheep run
export const BARK = 64 // a bark reaches this far
export const BARK_COOL = 75 // ticks before she can bark again
export const SAMPLE = 5 // the log keeps where you point at most every 5 ticks
export const PEN_POINTS = 100
export const TIME_POINTS = 5
// Black Sheep Tuesday: the black sheep is stubborn. She ignores the flock,
// wanders off on her own, and stands her ground until the dog is close.
export const BLACK_FLEE = 30
export const BLACK_POINTS = 100 // on top of her pen points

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
    dog: { x: field.dog[0], y: field.dog[1], tx: null, ty: null, dir: 0, cool: 0, barked: -999 },
    sheep: field.start.map(([x, y], i) => ({ x, y, vx: 0, vy: 0, alarm: 0, penned: 0, at: -1, ...(field.stubborn && i === field.black ? { stubborn: 1 } : {}) })),
  }
}

export function cloneHerd(h) {
  return { ...h, dog: { ...h.dog }, sheep: h.sheep.map((s) => ({ ...s })) }
}

const hash = (a, b) => {
  let x = Math.imul(a + 1, 374761393) ^ Math.imul(b + 7, 668265263)
  x = Math.imul(x ^ (x >>> 13), 1274126177)
  return (x ^ (x >>> 16)) >>> 0
}

// The dog runs straight for her target and lies down when she gets there.
function moveDog(d) {
  if (d.tx == null) return
  const dx = d.tx - d.x,
    dy = d.ty - d.y
  const dist = Math.sqrt(dx * dx + dy * dy)
  if (dist <= DOG_SPEED) {
    d.x = d.tx
    d.y = d.ty
    d.tx = d.ty = null
  } else {
    d.x += (dx / dist) * DOG_SPEED
    d.y += (dy / dist) * DOG_SPEED
  }
  if (dist > 0) d.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0
}
export const dogRunning = (h) => h.dog.tx != null

// What you tell her this tick: { to: [x, y] } to run somewhere, { stop: true }
// to lie down, { bark: true } to bark.
export function command(h, input) {
  const d = h.dog
  if (input.stop) d.tx = d.ty = null
  else if (input.to) {
    d.tx = Math.max(2, Math.min(AW - 2, input.to[0]))
    d.ty = Math.max(2, Math.min(AH - 2, input.to[1]))
  }
  if (input.bark && d.cool === 0) {
    d.cool = BARK_COOL
    d.barked = h.tick
    for (const s of h.sheep) {
      if (s.penned) continue
      const dx = s.x - d.x,
        dy = s.y - d.y
      const dd = Math.sqrt(dx * dx + dy * dy)
      if (dd < BARK && dd > 0.01) {
        const f = 1 - dd / BARK
        s.vx += (dx / dd) * f * 1.6
        s.vy += (dy / dd) * f * 1.6
        s.alarm = 1
      }
    }
  }
}

export function step(field, h, input = null) {
  const { sheep, dog } = h
  if (input) command(h, input)
  if (dog.cool > 0) dog.cool--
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
    if (s.stubborn) {
      stubborn(s, i, dx, dy, dd, h.tick, ax, ay)
      continue
    }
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
      if (o.stubborn) {
        // The rest keep clear of her but don't follow her.
        const ox = s.x - o.x,
          oy = s.y - o.y
        const d2 = ox * ox + oy * oy
        if (d2 < 100 && d2 > 0.0001) {
          const d = Math.sqrt(d2)
          ax[i] += (ox / d) * ((10 - d) / 10) * 0.3
          ay[i] += (oy / d) * ((10 - d) / 10) * 0.3
        }
        continue
      }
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
    const max = (s.stubborn ? 0.42 : 0.3) + s.alarm * 1.25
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

// The stubborn sheep: no flocking. She drifts off in one direction for a few
// seconds at a time, and only bolts when the dog gets right up to her.
function stubborn(s, i, dx, dy, dd, tick, ax, ay) {
  if (dd < BLACK_FLEE && dd > 0.01) {
    const f = 1 - dd / BLACK_FLEE
    ax[i] += (dx / dd) * f * 0.8
    ay[i] += (dy / dd) * f * 0.8
    s.alarm = 1
  }
  if (s.alarm < 0.3) {
    const w = WANDER[hash(i + 90, tick >> 6) & 7]
    ax[i] += w[0] * 0.05
    ay[i] += w[1] * 0.05
  }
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

// What just happened: 'done', 'time', 'gate' (the whole flock is through the
// next gate), or null.
export function progress(field, h) {
  if (allPenned(h)) return 'done'
  if (h.tick >= LIMIT) return 'time'
  if (h.gate < field.fences.length && h.sheep.every((s) => s.penned || beyond(field.fences[h.gate], s))) {
    h.gate++
    while (h.gate < field.fences.length && h.sheep.every((s) => s.penned || beyond(field.fences[h.gate], s))) h.gate++
    return 'gate'
  }
  return null
}

// The input log: [tick, x, y] to run somewhere, [tick, STOP] to lie down and
// [tick, BARK_CMD] to bark, in tick order. A recorder keeps it small: a new
// target at most every SAMPLE ticks, and only when it has moved.
export const STOP = -1,
  BARK_CMD = -2
export function recorder(from = []) {
  const log = from.slice()
  let last = null,
    lastT = -SAMPLE,
    running = false
  // Picking up a saved run: carry on from where its log left the dog.
  for (const e of log) {
    if (e[1] === STOP) running = false
    else if (e[1] !== BARK_CMD) {
      last = [e[1], e[2]]
      lastT = e[0]
      running = true
    }
  }
  return {
    log,
    // `to` is where you're pointing (or null), `bark` a bark this tick.
    // Returns the command to apply this tick.
    note(tick, to, bark) {
      const cmd = {}
      if (to) {
        const x = Math.round(to[0]),
          y = Math.round(to[1])
        const moved = !last || Math.abs(x - last[0]) + Math.abs(y - last[1]) >= 2
        if (!running || (moved && tick - lastT >= SAMPLE)) {
          log.push([tick, x, y])
          last = [x, y]
          lastT = tick
          running = true
          cmd.to = [x, y]
        }
      } else if (running) {
        log.push([tick, STOP])
        running = false
        cmd.stop = true
      }
      if (bark) {
        log.push([tick, BARK_CMD])
        cmd.bark = true
      }
      return cmd
    },
  }
}

// Plays from where a herd stands through the log's entries for the next tick.
export function stepLog(field, h, log, i) {
  const t = h.tick + 1
  const cmd = {}
  while (i < log.length && log[i][0] === t) {
    const e = log[i++]
    if (e[1] === STOP) {
      cmd.stop = true
      delete cmd.to
    } else if (e[1] === BARK_CMD) cmd.bark = true
    else {
      cmd.to = [e[1], e[2]]
      delete cmd.stop
    }
  }
  step(field, h, cmd)
  return i
}

export function scoreOf(h) {
  const penned = h.sheep.filter((s) => s.penned).length
  const all = penned === h.sheep.length
  const left = all ? Math.max(0, Math.floor((LIMIT - h.tick) / TPS)) : 0
  const black = h.sheep.some((s) => s.stubborn && s.penned) ? 1 : 0
  return { penned, of: h.sheep.length, all, seconds: Math.ceil(h.tick / TPS), left, black, score: penned * PEN_POINTS + left * TIME_POINTS + black * BLACK_POINTS }
}

export function validLog(log) {
  if (!Array.isArray(log) || log.length > 4000) return false
  let t = 0
  for (const e of log) {
    if (!Array.isArray(e) || !Number.isInteger(e[0]) || e[0] < t || e[0] < 1 || e[0] > LIMIT) return false
    t = e[0]
    if (e.length === 2 && (e[1] === STOP || e[1] === BARK_CMD)) continue
    if (e.length !== 3 || !Number.isInteger(e[1]) || !Number.isInteger(e[2]) || e[1] < 0 || e[1] > AW || e[2] < 0 || e[2] > AH) return false
  }
  return true
}

// Replays a run from its log, up to `until` ticks (default: to the end). Null
// if the log is malformed. `finished` is true once the flock is in or time's up.
export function play(field, log, until = LIMIT) {
  if (!validLog(log)) return null
  const h = newHerd(field)
  let i = 0,
    why = null
  const gates = []
  while (h.tick < until) {
    i = stepLog(field, h, log, i)
    why = progress(field, h)
    if (why === 'gate') gates.push(h.tick)
    if (why === 'done' || why === 'time') break
  }
  const finished = why === 'done' || why === 'time'
  return { herd: h, gates, finished, used: i, ...scoreOf(h) }
}

export { SHEEP }
