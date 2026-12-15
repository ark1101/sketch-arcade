import { angleDiff, clamp, dist } from './geom.js'
import { clearOf } from './grid.js'

// Tiles per second. Long straight lines build speed, and speed makes noise.
export const CREEP = 1.55
export const DASH = 3.3
export const ACCEL = 1.0
export const TURN_COST = 1.9 // speed lost per radian of turning
export const LOUD = 2.7
export const LIFT = 0.8 // seconds to lift a painting off the wall
export const GRAB_RADIUS = 0.5
export const RADIUS = 0.24
export const STEP_EVERY = 0.3
export const MAX_WAIT = 3

// Knots are the editable bends of a route: { x, y, wait }. Corners are rounded,
// except where the thief stops to wait, so the line on screen is the path walked.
export function buildPath(origin, knots) {
  const out = [{ x: origin.x, y: origin.y, wait: 0 }]
  const pts = [origin, ...knots]
  for (let i = 1; i < pts.length; i++) {
    const b = pts[i]
    if (i === pts.length - 1 || b.wait > 0) {
      out.push({ x: b.x, y: b.y, wait: b.wait || 0 })
      continue
    }
    const a = pts[i - 1],
      c = pts[i + 1]
    const ab = dist(a, b),
      bc = dist(b, c)
    const d = Math.min(0.45, ab * 0.33, bc * 0.33)
    if (d < 1e-4) {
      out.push({ x: b.x, y: b.y, wait: 0 })
      continue
    }
    const l = { x: b.x + ((a.x - b.x) * d) / ab, y: b.y + ((a.y - b.y) * d) / ab }
    const r = { x: b.x + ((c.x - b.x) * d) / bc, y: b.y + ((c.y - b.y) * d) / bc }
    for (let k = 0; k <= 6; k++) {
      const t = k / 6,
        u = 1 - t
      out.push({ x: u * u * l.x + 2 * u * t * b.x + t * t * r.x, y: u * u * l.y + 2 * u * t * b.y + t * t * r.y, wait: 0 })
    }
  }
  return out
}

// Index of the first path sample that clips a wall or plinth, or -1.
export function blockedAt(grid, path) {
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i]
    const n = Math.max(1, Math.ceil(dist(a, b) / 0.08))
    for (let k = 1; k <= n; k++) {
      const p = { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n }
      if (!clearOf(grid, p, RADIUS, true)) return i
    }
  }
  return -1
}

export function makeThief(origin, knots = []) {
  const th = {
    x: origin.x,
    y: origin.y,
    heading: -Math.PI / 2,
    speed: CREEP,
    moving: false,
    path: null,
    idx: 1,
    waitLeft: 0,
    liftLeft: 0,
    stepIn: 0,
    done: false,
    key: false,
    locked: false,
  }
  setRoute(th, knots)
  return th
}
export const cloneThief = (th) => ({ ...th, path: th.path })

// True while the thief is in (or pressing into) the locked doorway.
export const atLock = (lock, x, y) => x > lock.x && x < lock.x + 2 && y > lock.row - RADIUS && y < lock.row + 1 + RADIUS
export function setRoute(th, knots) {
  th.path = buildPath({ x: th.x, y: th.y }, knots)
  th.idx = 1
  th.done = th.path.length < 2
  th.locked = false
}
export const isLoud = (th) => th.moving && th.speed > LOUD

// One fixed tick. The thief never reacts to guards, so their motion depends
// only on the route. Returns the painting grabbed (-1 if none) and whether a
// loud footstep landed this tick.
export function stepThief(th, paintings, taken, dt, lock = null) {
  const out = { grab: -1, noise: false, key: false }
  const fromX = th.x,
    fromY = th.y
  if (th.liftLeft > 0) {
    th.liftLeft -= dt
    th.moving = false
    return out
  }
  if (th.waitLeft > 0) {
    th.waitLeft -= dt
    th.moving = false
    return out
  }
  if (th.idx >= th.path.length) {
    th.done = true
    th.moving = false
    th.speed = CREEP
    return out
  }
  let budget = th.speed * dt,
    heading = th.heading,
    waited = false
  while (budget > 1e-9 && th.idx < th.path.length) {
    const q = th.path[th.idx]
    const dx = q.x - th.x,
      dy = q.y - th.y,
      d = Math.hypot(dx, dy)
    if (d > 1e-9) heading = Math.atan2(dy, dx)
    if (d <= budget) {
      th.x = q.x
      th.y = q.y
      budget -= d
      th.idx++
      if (q.wait > 0) {
        th.waitLeft = q.wait
        waited = true
        break
      }
    } else {
      th.x += (dx / d) * budget
      th.y += (dy / d) * budget
      budget = 0
    }
  }
  if (lock) {
    if (!th.key && Math.hypot(th.x - lock.key.x, th.y - lock.key.y) < GRAB_RADIUS) {
      th.key = true
      out.key = true
    }
    // Without the key, the shortcut door stops the thief where it stands.
    if (!th.key && atLock(lock, th.x, th.y)) {
      th.x = fromX
      th.y = fromY
      th.idx = th.path.length
      th.waitLeft = 0
      th.locked = true
      th.done = true
      th.moving = false
      th.speed = CREEP
      return out
    }
  }
  const turned = Math.abs(angleDiff(heading, th.heading))
  th.heading = heading
  th.speed = waited ? CREEP : clamp(th.speed + ACCEL * dt - turned * TURN_COST, CREEP, DASH)
  th.moving = true
  for (let i = 0; i < paintings.length; i++) {
    if (taken[i]) continue
    if (Math.hypot(th.x - paintings[i].x, th.y - paintings[i].y) < GRAB_RADIUS) {
      taken[i] = true
      th.liftLeft = LIFT
      th.speed = CREEP
      out.grab = i
      return out
    }
  }
  if (th.speed > LOUD) {
    th.stepIn -= dt
    if (th.stepIn <= 0) {
      th.stepIn = STEP_EVERY
      out.noise = true
    }
  } else th.stepIn = 0
  return out
}
