// The swim at 30 ticks a second. The minnow swims along your path at a steady
// speed (slower through kelp); every brother or sister it gathers swims in its
// wake, a few ticks behind the one in front. The barracuda patrols its beat,
// and when it spots a fish out in the open ahead of it, it tenses and lunges.
// Morays snap at anything that passes their holes. Kelp and the silver shoals
// hide a fish from the barracuda, never from a moray.
//
// Only + - * / and sqrt, so a swim replays exactly from its paths.
import { RIDGES, MORAY_R, SENSE_R, SHOAL_R, HOME_R, inKelp, shoalAt, crash, ridgeY } from './reef.js'

export const TPS = 30
export const LIMIT = 60 * TPS
export const SPEED = 1.1
export const KELP_SPEED = 0.7
export const GAP = 8 // ticks between fish in the line
export const JOIN_R = 12
export const MAX_POINTS = 200
export const REACH = 20 // a path has to start this close to the minnow

const PATROL = 0.55,
  WINDUP = 14,
  LUNGE = 3.4,
  LUNGE_TICKS = 24,
  BITE = 6,
  REST = 50,
  M_WINDUP = 9,
  M_REST = 40

export function newSwim(f) {
  return {
    tick: 0,
    x: f.start.x,
    y: f.start.y,
    path: null,
    si: 0,
    st: 0, // distance along segment si
    lineDone: true,
    doneAt: 0,
    trail: [f.start.x, f.start.y], // where the head has been, two numbers a tick
    fish: [{ id: 0, delay: 0, x: f.start.x, y: f.start.y, state: 'swim', at: 0 }],
    lost: f.siblings.map((s) => ({ x: s.x, y: s.y, found: false })),
    cudas: f.barracudas.map((b) => ({ x: b.ax, y: b.ay, tx: b.bx, ty: b.by, dx: 1, dy: 0, state: 'patrol', t: 0, aimX: 0, aimY: 0, prey: -1 })),
    morays: f.morays.map(() => ({ state: 'idle', t: 0, prey: -1 })),
    ridge: 0, // the next ridge to cross
    home: 0,
    eaten: 0,
    lastHome: 0,
    events: [],
  }
}

// Start a new path from where the minnow is. A path that starts a little way
// off gets a straight bit from the minnow to its start.
export function setPath(s, path) {
  const p = path.map((q) => q.slice())
  if (p.length && (p[0][0] - s.x) * (p[0][0] - s.x) + (p[0][1] - s.y) * (p[0][1] - s.y) > 0.25) p.unshift([s.x, s.y])
  s.path = p
  s.si = 0
  s.st = 0
  s.lineDone = p.length < 2
  if (s.lineDone) s.doneAt = s.tick
}

// The rest of the current path, from the minnow on.
export function pathLeft(s) {
  if (!s.path || s.lineDone) return []
  const p = s.path
  return [[Math.round(s.x), Math.round(s.y)], ...p.slice(s.si + 1).map((q) => q.slice())]
}

export function checkPath(f, s, path) {
  if (path.length < 2) return { error: 'Draw a path first: drag from the minnow.' }
  const dx = path[0][0] - s.x,
    dy = path[0][1] - s.y
  if (dx * dx + dy * dy > REACH * REACH) return { error: 'Start the path at the minnow.' }
  const hit = crash(f, [[s.x, s.y], ...path])
  if (hit) return { error: 'That path runs into the coral. Swim through a gap.', at: hit }
  return { ok: true }
}

function moveHead(f, s) {
  if (s.lineDone) return
  let left = inKelp(f, s.x, s.y) ? KELP_SPEED : SPEED
  const p = s.path
  while (left > 0 && s.si < p.length - 1) {
    const [ax, ay] = p[s.si],
      [bx, by] = p[s.si + 1]
    const len = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay))
    const room = len - s.st
    if (left < room) {
      s.st += left
      left = 0
      s.x = ax + ((bx - ax) * s.st) / len
      s.y = ay + ((by - ay) * s.st) / len
    } else {
      left -= room
      s.si++
      s.st = 0
      s.x = bx
      s.y = by
    }
  }
  if (s.si >= p.length - 1) {
    s.lineDone = true
    s.doneAt = s.tick
  }
}

const near2 = (a, b) => (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y)

export function hidden(f, fish, tick) {
  if (inKelp(f, fish.x, fish.y)) return true
  for (const sh of f.shoals) {
    const c = shoalAt(sh, tick)
    if (near2(fish, c) < SHOAL_R * SHOAL_R) return true
  }
  return false
}

const swimming = (s) => s.fish.filter((m) => m.state === 'swim' || m.state === 'join')

function eat(s, m, by) {
  m.state = 'eaten'
  m.at = s.tick
  s.eaten++
  s.events.push({ type: 'eaten', x: m.x, y: m.y, by, id: m.id })
}

// One tick. Returns 'ridge' when the minnow crosses a ridge (a pause), or
// 'done' when every fish is home or gone, or time's up.
export function step(f, s) {
  moveHead(f, s)
  s.tick++
  s.trail.push(s.x, s.y)
  const T = s.tick

  // The line of fish, each in the minnow's wake.
  for (const m of s.fish) {
    if (m.state === 'swim') {
      const k = T - m.delay > 0 ? T - m.delay : 0
      m.x = s.trail[k * 2]
      m.y = s.trail[k * 2 + 1]
    } else if (m.state === 'join') {
      const k = T - m.delay > 0 ? T - m.delay : 0
      const gx = s.trail[k * 2],
        gy = s.trail[k * 2 + 1]
      const dx = gx - m.x,
        dy = gy - m.y
      const d = Math.sqrt(dx * dx + dy * dy)
      if (d <= 1.8) {
        m.state = 'swim'
        m.x = gx
        m.y = gy
      } else {
        m.x += (dx / d) * 1.8
        m.y += (dy / d) * 1.8
      }
    }
  }
  // Home.
  for (const m of s.fish)
    if ((m.state === 'swim' || m.state === 'join') && near2(m, f.home) < HOME_R * HOME_R) {
      m.state = 'home'
      m.at = T
      s.home++
      s.lastHome = T
      s.events.push({ type: 'home', x: m.x, y: m.y, id: m.id })
    }
  // Lost fish join the line when any fish swims close.
  const line = swimming(s)
  for (let i = 0; i < s.lost.length; i++) {
    const l = s.lost[i]
    if (l.found || !line.some((m) => m.state === 'swim' && near2(m, l) < JOIN_R * JOIN_R)) continue
    l.found = true
    const tail = line.reduce((n, m) => (m.delay > n ? m.delay : n), 0)
    const m = { id: i + 1, delay: tail + GAP, x: l.x, y: l.y, state: 'join', at: T }
    s.fish.push(m)
    line.push(m)
    s.events.push({ type: 'join', x: l.x, y: l.y, id: m.id })
  }

  // Barracudas.
  for (let b = 0; b < s.cudas.length; b++) {
    const c = s.cudas[b],
      beat = f.barracudas[b]
    if (c.state === 'patrol' || c.state === 'return') {
      const dx = c.tx - c.x,
        dy = c.ty - c.y
      const d = Math.sqrt(dx * dx + dy * dy)
      if (d <= PATROL) {
        c.x = c.tx
        c.y = c.ty
        if (c.state === 'return') c.state = 'patrol'
        const atA = c.tx === beat.ax && c.ty === beat.ay
        c.tx = atA ? beat.bx : beat.ax
        c.ty = atA ? beat.by : beat.ay
      } else {
        c.dx = dx / d
        c.dy = dy / d
        c.x += c.dx * PATROL
        c.y += c.dy * PATROL
      }
      // Anything out in the open ahead of it?
      let best = -1,
        bd = SENSE_R * SENSE_R
      for (const m of line) {
        if (m.state !== 'swim') continue
        const ex = m.x - c.x,
          ey = m.y - c.y
        const dd = ex * ex + ey * ey
        if (dd >= bd || ex * c.dx + ey * c.dy <= 0 || hidden(f, m, T)) continue
        best = m.id
        bd = dd
      }
      if (best >= 0) {
        c.state = 'windup'
        c.t = WINDUP
        c.prey = best
        s.events.push({ type: 'spot', x: c.x, y: c.y })
      }
    } else if (c.state === 'windup') {
      const m = s.fish.find((q) => q.id === c.prey)
      if (m && (m.state === 'swim' || m.state === 'join')) {
        const ex = m.x - c.x,
          ey = m.y - c.y
        const d = Math.sqrt(ex * ex + ey * ey) || 1
        c.dx = ex / d
        c.dy = ey / d
        c.aimX = m.x
        c.aimY = m.y
      }
      if (--c.t <= 0) {
        c.state = 'lunge'
        c.t = LUNGE_TICKS
      }
    } else if (c.state === 'lunge') {
      const dx = c.aimX - c.x,
        dy = c.aimY - c.y
      const d = Math.sqrt(dx * dx + dy * dy)
      const go = d < LUNGE ? d : LUNGE
      if (d > 0) {
        c.x += (dx / d) * go
        c.y += (dy / d) * go
      }
      // The first fish in its jaws.
      let got = null
      for (const m of line) {
        if (m.state !== 'swim' && m.state !== 'join') continue
        if (near2(m, c) < BITE * BITE) {
          got = m
          break
        }
      }
      if (got) eat(s, got, 'cuda')
      if (got || --c.t <= 0 || d <= LUNGE) {
        c.state = 'rest'
        c.t = REST
      }
    } else if (c.state === 'rest') {
      if (--c.t <= 0) {
        // Back to the nearer end of its beat.
        const da = (c.x - beat.ax) * (c.x - beat.ax) + (c.y - beat.ay) * (c.y - beat.ay),
          db = (c.x - beat.bx) * (c.x - beat.bx) + (c.y - beat.by) * (c.y - beat.by)
        c.tx = da < db ? beat.ax : beat.bx
        c.ty = da < db ? beat.ay : beat.by
        c.state = 'return'
      }
    }
  }

  // Morays.
  for (let k = 0; k < s.morays.length; k++) {
    const e = s.morays[k],
      hole = f.morays[k]
    if (e.state === 'idle') {
      if (line.some((m) => m.state === 'swim' && near2(m, hole) < MORAY_R * MORAY_R)) {
        e.state = 'windup'
        e.t = M_WINDUP
      }
    } else if (e.state === 'windup') {
      if (--e.t <= 0) {
        let got = null,
          bd = (MORAY_R + 2) * (MORAY_R + 2)
        for (const m of line) {
          if (m.state !== 'swim' && m.state !== 'join') continue
          const dd = near2(m, hole)
          if (dd < bd) {
            bd = dd
            got = m
          }
        }
        if (got) eat(s, got, 'moray')
        e.state = 'strike'
        e.t = 8
        e.prey = got ? got.id : -1
      }
    } else if (e.state === 'strike') {
      if (--e.t <= 0) {
        e.state = 'rest'
        e.t = M_REST
      }
    } else if (e.state === 'rest') {
      if (--e.t <= 0) e.state = 'idle'
    }
  }

  // Crossing a ridge pauses the reef.
  if (s.ridge < RIDGES && s.y < ridgeY(f, s.ridge, s.x) - 10) {
    s.ridge++
    return 'ridge'
  }
  const left = swimming(s)
  if (!left.length || T >= LIMIT) return 'done'
  // The path's run out and the line has caught up: whoever isn't home is stranded.
  const tail = left.reduce((n, m) => (m.delay > n ? m.delay : n), 0)
  if (s.lineDone && T - s.doneAt > tail + 45) return 'done'
  return null
}

// Score: a hundred for every fish home, and a second for each second to spare.
export function scoreOf(s) {
  if (!s.home) return 0
  return s.home * 100 + Math.floor((LIMIT - s.lastHome) / TPS)
}

export function validStep(p) {
  return (
    p === null ||
    (Array.isArray(p) &&
      p.length >= 1 &&
      p.length <= MAX_POINTS &&
      p.every((q) => Array.isArray(q) && q.length === 2 && q.every((v) => Number.isInteger(v) && v >= 0 && v <= 304)))
  )
}

// Play a whole swim from the path set at each pause; a missing one means carry
// on. Returns null if a path runs into coral.
export function play(f, steps) {
  if (!Array.isArray(steps) || steps.length > RIDGES + 1 || !steps.every(validStep) || !steps[0]) return null
  const s = newSwim(f)
  const stops = []
  let k = 0
  const use = (p) => {
    if (!p) return true
    if (!checkPath(f, s, p).ok) return false
    setPath(s, p)
    return true
  }
  if (!use(steps[0])) return null
  for (;;) {
    const why = step(f, s)
    if (!why) continue
    stops.push({ tick: s.tick, why })
    if (why === 'done') break
    k++
    if (k >= steps.length) return { swim: s, stops, finished: false, score: scoreOf(s) }
    if (!use(steps[k])) return null
  }
  return { swim: s, stops, finished: true, score: scoreOf(s), home: s.home, eaten: s.eaten }
}
