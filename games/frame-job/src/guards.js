import { angleDiff, clamp, lerp, turnToward } from './geom.js'
import { lineOfSight, OUTSIDE_Y } from './grid.js'

export const PATROL_TURN = 3.0 // rad/s on rounds
export const CAMERA_TURN = 0.8 // rad/s for a camera's sweep
export const REACT_TURN = 4.5 // rad/s when a guard hears or sees something
export const TOUCH = 0.6 // bumping into a guard is always a catch
export const NOISE_RADIUS = 2.8
export const LISTEN_HOLD = 1.4
export const SPOT_AT = 0.3 // suspicion above this and the guard turns to stare

// A patrol is a loop of timed segments, so a guard's position is a pure
// function of its clock. That makes previews ("where will Rosa be in 4s?") exact.
function turn(segs, t, p, from, to, rate, minDur) {
  const delta = angleDiff(to, from)
  const dur = Math.max(minDur, Math.abs(delta) / rate)
  if (dur > 0) segs.push({ t0: t, dur, x0: p.x, y0: p.y, x1: p.x, y1: p.y, a0: from, a1: from + delta })
  return [t + dur, from + delta]
}
function hold(segs, t, p, a, dur) {
  if (dur > 0) segs.push({ t0: t, dur, x0: p.x, y0: p.y, x1: p.x, y1: p.y, a0: a, a1: a })
  return t + dur
}
function build(points, speed, rate, a) {
  const segs = []
  let t = 0
  for (let i = 0; i < points.length; i++) {
    const p = points[i],
      q = points[(i + 1) % points.length]
    const moving = Math.hypot(q.x - p.x, q.y - p.y) > 1e-6
    const heading = moving ? Math.atan2(q.y - p.y, q.x - p.x) : a
    if (p.look != null) {
      ;[t, a] = turn(segs, t, p, a, p.look, rate, 0)
      t = hold(segs, t, p, a, p.dwell || 0)
      if (moving) [t, a] = turn(segs, t, p, a, heading, rate, 0)
    } else if (moving) {
      // Without a set look, the guard sweeps the light around during the pause.
      ;[t, a] = turn(segs, t, p, a, heading, rate, p.dwell || 0)
    } else t = hold(segs, t, p, a, p.dwell || 0)
    if (moving) {
      const dur = Math.hypot(q.x - p.x, q.y - p.y) / speed
      segs.push({ t0: t, dur, x0: p.x, y0: p.y, x1: q.x, y1: q.y, a0: a, a1: a })
      t += dur
    }
  }
  return { segs, period: t, end: a }
}
export function compilePatrol(points, speed, rate = PATROL_TURN) {
  // Two passes so the loop starts facing the way it ends.
  const { end } = build(points, speed, rate, 0)
  const { segs, period } = build(points, speed, rate, end)
  return { segs, period, points }
}
export function patrolAt(patrol, clock) {
  const { segs, period } = patrol
  if (!segs.length || !(period > 0)) {
    const p = patrol.points[0]
    return { x: p.x, y: p.y, a: p.look ?? 0 }
  }
  const c = ((clock % period) + period) % period
  let s = segs[segs.length - 1]
  for (const seg of segs)
    if (c < seg.t0 + seg.dur) {
      s = seg
      break
    }
  const u = s.dur ? clamp((c - s.t0) / s.dur, 0, 1) : 1
  return { x: lerp(s.x0, s.x1, u), y: lerp(s.y0, s.y1, u), a: lerp(s.a0, s.a1, u) }
}

export function initGuard(def) {
  const p = patrolAt(def.patrol, def.phase)
  return { clock: def.phase, mode: 'patrol', x: p.x, y: p.y, a: p.a, look: 0, hold: 0, sus: 0, heard: -99 }
}
export const cloneGuard = (g) => ({ ...g })

export function stepGuard(g, def, dt) {
  if (g.mode === 'patrol') {
    g.clock += dt
    const p = patrolAt(def.patrol, g.clock)
    g.x = p.x
    g.y = p.y
    g.a = p.a
    return
  }
  if (g.mode === 'return') {
    const [a, done] = turnToward(g.a, patrolAt(def.patrol, g.clock).a, REACT_TURN * dt)
    g.a = a
    if (done) g.mode = 'patrol'
    return
  }
  // Listening or staring: stand still, face the target, then go back to the rounds.
  g.a = turnToward(g.a, g.look, REACT_TURN * dt)[0]
  g.hold -= dt
  if (g.hold <= 0) g.mode = 'return'
}

// Footsteps carry through open floor, and half as far through a wall.
export function hear(g, grid, noise, t, def) {
  if (g.mode === 'spot' || def?.kind === 'camera') return false
  const d = Math.hypot(noise.x - g.x, noise.y - g.y)
  const radius = lineOfSight(grid, g, noise) ? NOISE_RADIUS : NOISE_RADIUS / 2
  if (d > radius) return false
  g.mode = 'listen'
  g.look = Math.atan2(noise.y - g.y, noise.x - g.x)
  g.hold = LISTEN_HOLD
  g.heard = t
  return true
}

// Distance to the thief if this guard can see them, 0 for a touch, -1 if not.
export function sight(g, def, grid, thief) {
  if (thief.y > OUTSIDE_Y) return -1
  const dx = thief.x - g.x,
    dy = thief.y - g.y
  const d = Math.hypot(dx, dy)
  if (d < TOUCH && def.kind !== 'camera') return 0
  if (d > def.range) return -1
  if (Math.abs(angleDiff(Math.atan2(dy, dx), g.a)) > def.half) return -1
  return lineOfSight(grid, g, thief) ? d : -1
}

// Where a guard will be after `ahead` seconds, assuming nothing new alarms them.
export function ghostAt(g, def, ahead) {
  if (g.mode === 'patrol') return patrolAt(def.patrol, g.clock + ahead)
  const wait = g.mode === 'return' ? 0.3 : Math.max(0, g.hold) + 0.3
  if (ahead <= wait) return { x: g.x, y: g.y, a: g.a }
  return patrolAt(def.patrol, g.clock + ahead - wait)
}
