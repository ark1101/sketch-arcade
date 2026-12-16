// The skier, at 30 ticks a second. You set the way they point, one of
// seventeen headings from straight across the hill to the fall line and back,
// and they turn toward it as hard as the edges hold at their speed. Ask for a
// sharp change and they throw the skis round in a skid that scrubs speed.
// Tuck for speed (but the edges hold less), or snowplough to slow down. Only
// + - * / and sqrt, so every browser skis the same run from its input log.
import { AW, slopeAt, surfaceAt, leftAt, rightAt } from './course.js'

export const TPS = 30
export const LIMIT = 90 * TPS // did not finish after a minute and a half
export const MISS = 1000 // hundredths of a second added for each missed gate
export const DOWN = 45 // ticks lying in the snow after a fall
export const SAMPLE = 3 // the log keeps a change at most every 3 ticks

const G = 0.02 // pull down the fall line on an ordinary slope, px/tick²
const DRAG = 0.0035
// grip: how hard the edges can turn, in radians a tick at unit speed; mu and
// drag: how much the snow itself holds you back.
export const SNOW = {
  snow: { grip: 0.08, mu: 0.0015, drag: 0 },
  ice: { grip: 0.03, mu: 0.0003, drag: 0 },
  powder: { grip: 0.09, mu: 0.004, drag: 0.025 },
}
export const MIN_SPEED = 0.3 // skating along
export const MAX_SPEED = 2.6
export const TUCK_SPEED = 3.0
const CARVE = 0.1 // share of speed lost per radian of carved turn
const SKID = 0.035 // share of speed scrubbed each tick of a skid
const PLOUGH = 0.045 // and each tick of a snowplough
const SKID_DOT = 0.82 // a change of heading sharper than about 35° skids
const BODY = 2
// Moguls: hit one at JUMP_SPEED or more and you fly, about seven ticks for
// each unit of speed, over anything in the way but with no say in where you
// go. Slower, the bump just knocks some speed off.
export const JUMP_SPEED = 1.5
const AIR_PER_SPEED = 7
const BUMP = 0.12

// The headings, left to right: across the hill, down it, across the other way.
const DIRS = [[-1, 0], [-4, 1], [-4, 2], [-4, 3], [-1, 1], [-3, 4], [-2, 4], [-1, 4], [0, 1], [1, 4], [2, 4], [3, 4], [1, 1], [4, 3], [4, 2], [4, 1], [1, 0]]
export const HEADINGS = DIRS.map(([x, y]) => {
  const L = Math.sqrt(x * x + y * y)
  return [x / L, y / L]
})
export const DOWNHILL = 8
// Stances.
export const NORMAL = 0,
  TUCK = 1,
  BRAKE = 2

// The heading nearest a direction (dx, dy). Pointing back up the hill picks
// straight across.
export function headingToward(dx, dy) {
  if (dy <= 0 && Math.abs(dx) < 0.001) return DOWNHILL
  if (dy < 0) return dx < 0 ? 0 : HEADINGS.length - 1
  const L = Math.sqrt(dx * dx + dy * dy)
  let best = DOWNHILL,
    bd = -2
  HEADINGS.forEach(([hx, hy], i) => {
    const d = (hx * dx + hy * dy) / L
    if (d > bd) {
      bd = d
      best = i
    }
  })
  return best
}

export function newRun(course) {
  return {
    x: course.start[0],
    y: course.start[1],
    hx: 0,
    hy: 1,
    s: 0.4,
    tick: 0,
    want: DOWNHILL, // the heading you've asked for
    stance: NORMAL,
    gates: course.gates.map(() => null),
    split: 0,
    splits: [],
    crashes: 0,
    down: 0,
    skid: 0,
    lean: 0,
    done: false,
    finish: null,
    air: 0, // ticks left in the air
    airT: 0, // how long this jump lasts
    bump: -1, // the mogul underfoot
    trail: [],
    events: [],
  }
}

// What you tell the skier this tick: { h } a heading, { st } a stance.
export function command(run, cmd) {
  if (cmd.h != null) run.want = cmd.h
  if (cmd.st != null) run.stance = cmd.st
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

// One tick. Returns 'split', 'crash' (back on their feet), 'done', or null.
export function step(course, run, cmd = null) {
  if (run.done) return null
  if (cmd) command(run, cmd)
  run.tick++
  if (run.down > 0) {
    run.down--
    run.trail.push([run.x, run.y, run.hx, run.hy, 2])
    return run.down ? null : 'crash'
  }
  if (run.air > 0) return fly(course, run)
  const S = SNOW[surfaceAt(course, run.x, run.y)]
  const [dx, dy] = HEADINGS[run.want]
  const tuck = run.stance === TUCK,
    brake = run.stance === BRAKE
  // Turn toward it, as hard as the edges hold. A sharp change throws the
  // skis round in a skid instead: quicker, but it scrubs speed.
  const s = run.s
  let lim = S.grip / (s < 0.5 ? 0.5 : s)
  if (tuck) lim *= 0.6
  if (brake) lim *= 1.25
  if (lim > 0.5) lim = 0.5
  const cross = run.hx * dy - run.hy * dx,
    dot = run.hx * dx + run.hy * dy
  const skid = dot < SKID_DOT
  if (skid) lim *= 2
  let turned = 0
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
  }
  run.lean = cross >= 0 ? turned : -turned

  // Speed: the hill pulls along the skis, the snow and the air hold you back,
  // carving costs a little, skidding and ploughing a lot.
  let v = s + G * slopeAt(course, run.y) * run.hy - S.mu - (DRAG + S.drag) * (tuck ? 0.4 : 1) * s * s
  if (!skid) v -= CARVE * turned * v
  else v -= SKID * v
  if (brake) v -= PLOUGH * v
  const top = tuck ? TUCK_SPEED : MAX_SPEED
  run.s = v < MIN_SPEED ? MIN_SPEED : v > top ? top : v
  const scrub = skid || (brake && run.s > 0.5)
  run.skid = scrub ? (run.skid > 0.66 ? 1 : run.skid + 0.34) : run.skid < 0.2 ? 0 : run.skid - 0.2

  const px = run.x,
    py = run.y,
    nx = px + run.hx * run.s,
    ny = py + run.hy * run.s

  const hit = obstacleAt(course, nx, ny)
  if (hit) return crash(course, run, hit, px, py, nx, ny)
  run.x = nx
  run.y = ny
  run.trail.push([nx, ny, run.hx, run.hy, scrub ? 1 : 0])
  if (course.moguls) mogul(course, run)
  return crossings(course, run, px, py, nx, ny)
}

function crash(course, run, hit, px, py, nx, ny) {
  run.crashes++
  run.down = DOWN
  run.air = 0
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
  run.trail.push([run.x, run.y, run.hx, run.hy, 2])
  return null
}

// Over a mogul: fly if you're quick, lose some speed if you're not. A bump
// counts once, as you get onto it.
function mogul(course, run) {
  let k = -1
  for (let i = 0; i < course.moguls.length; i++) {
    const m = course.moguls[i],
      dx = run.x - m.x,
      dy = run.y - m.y
    if (dx * dx + dy * dy < m.r * m.r) {
      k = i
      break
    }
  }
  if (k === run.bump) return
  run.bump = k
  if (k < 0) return
  if (run.s >= JUMP_SPEED) {
    run.air = run.airT = Math.round(run.s * AIR_PER_SPEED)
    run.events.push({ type: 'jump', x: run.x, y: run.y, tick: run.tick })
  } else {
    const v = run.s - BUMP * run.s
    run.s = v < MIN_SPEED ? MIN_SPEED : v
    run.events.push({ type: 'bump', x: run.x, y: run.y, tick: run.tick })
  }
}

// A tick in the air: no turning and no snow to slow you, but the nets still
// stop you, and you land on whatever is there.
function fly(course, run) {
  run.air--
  let v = run.s + G * 0.5 * slopeAt(course, run.y) * run.hy - DRAG * run.s * run.s
  run.s = v < MIN_SPEED ? MIN_SPEED : v > TUCK_SPEED ? TUCK_SPEED : v
  const px = run.x,
    py = run.y,
    nx = px + run.hx * run.s,
    ny = py + run.hy * run.s
  if (nx < leftAt(course, ny) + BODY || nx > rightAt(course, ny) - BODY || nx < 1 || nx > AW - 1) return crash(course, run, { what: 'net' }, px, py, nx, ny)
  if (!run.air) {
    const hit = obstacleAt(course, nx, ny)
    if (hit) return crash(course, run, hit, px, py, nx, ny)
    run.events.push({ type: 'land', x: nx, y: ny, tick: run.tick })
  }
  run.x = nx
  run.y = ny
  run.trail.push([nx, ny, run.hx, run.hy, run.air ? 3 : 0])
  if (!run.air) run.bump = -1
  return crossings(course, run, px, py, nx, ny)
}

// Gates, splits and the finish line crossed between two points.
function crossings(course, run, px, py, nx, ny) {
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

// The input log: [tick, c] in tick order, where c is a heading (0 to 16) or
// 17 + a stance. A recorder keeps it small: a change at most every SAMPLE
// ticks, and only when it is one.
export const STANCE = HEADINGS.length
export function recorder(from = []) {
  const log = from.slice()
  let lastH = -SAMPLE,
    lastS = -SAMPLE
  for (const [t, c] of log) {
    if (c < STANCE) lastH = t
    else lastS = t
  }
  return {
    log,
    // `h` and `st` are the heading and stance you want (null: no change).
    // Returns the command to apply this tick.
    note(tick, run, h, st) {
      const cmd = {}
      if (h != null && h !== run.want && tick - lastH >= SAMPLE) {
        log.push([tick, h])
        lastH = tick
        cmd.h = h
      }
      if (st != null && st !== run.stance && tick - lastS >= SAMPLE) {
        log.push([tick, STANCE + st])
        lastS = tick
        cmd.st = st
      }
      return cmd
    },
  }
}

// One tick, with whatever the log says for it.
export function stepLog(course, run, log, i) {
  const t = run.tick + 1
  const cmd = {}
  while (i < log.length && log[i][0] === t) {
    const c = log[i++][1]
    if (c < STANCE) cmd.h = c
    else cmd.st = c - STANCE
  }
  return [i, step(course, run, cmd)]
}

export function validLog(log) {
  if (!Array.isArray(log) || log.length > 4000) return false
  let t = 1
  for (const e of log) {
    if (!Array.isArray(e) || e.length !== 2 || !Number.isInteger(e[0]) || !Number.isInteger(e[1])) return false
    if (e[0] < t || e[0] > LIMIT || e[1] < 0 || e[1] > STANCE + BRAKE) return false
    t = e[0]
  }
  return true
}

// Skis a whole run from its log, up to `until` ticks. Null if the log is
// malformed. `used` counts the log entries it got through.
export function play(course, log, until = LIMIT) {
  if (!validLog(log)) return null
  const run = newRun(course)
  let i = 0
  while (!run.done && run.tick < until) [i] = stepLog(course, run, log, i)
  return { run, used: i, finished: run.done, ...scoreOf(run) }
}
