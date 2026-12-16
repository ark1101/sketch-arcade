// The swim at 30 ticks a second. You steer the minnow live: it swims toward
// wherever you point (slower through kelp), slides along coral it can't pass,
// and darts in a quick burst when you need it. Every brother or sister it
// gathers swims in its wake, spaced out along the way it came. The barracuda
// patrols its beat, and when it spots a fish out in the open ahead of it, it
// tenses and lunges. Morays snap at anything that passes their holes. Kelp and
// the silver shoals hide a fish from the barracuda, never from a moray.
//
// Only + - * / and sqrt, so a swim replays exactly from its input log.
import { AW, AH, RIDGES, MORAY_R, SENSE_R, SHOAL_R, HOME_R, inKelp, shoalAt, blocked, ridgeY, underTurtle } from './reef.js'

export const TPS = 30
export const LIMIT = 60 * TPS
export const SPEED = 1.1
export const KELP_SPEED = 0.7
export const DART_SPEED = 2.4
export const DART_TICKS = 10
export const DART_COOL = 90 // ticks before it can dart again
export const STEP = 1.1 // the wake is marked every 1.1 px the minnow swims
export const GAP = 8 // marks between fish in the line
export const JOIN_R = 12
export const SAMPLE = 3 // the log keeps where you point at most every 3 ticks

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
    tx: null, // where you're steering, or null to hover
    ty: null,
    dart: 0,
    cool: 0,
    darted: -999,
    carry: 0, // how far it has swum since the last mark in its wake
    trail: [f.start.x, f.start.y], // the wake: a mark every STEP pixels, two numbers each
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

// What you tell it this tick: { to: [x, y] } to swim somewhere, { stop: true }
// to hover, { dart: true } to dart.
export function command(s, input) {
  if (input.stop) s.tx = s.ty = null
  else if (input.to) {
    s.tx = input.to[0] < 2 ? 2 : input.to[0] > AW - 2 ? AW - 2 : input.to[0]
    s.ty = input.to[1] < 2 ? 2 : input.to[1] > AH - 2 ? AH - 2 : input.to[1]
  }
  if (input.dart && s.cool === 0) {
    s.dart = DART_TICKS
    s.cool = DART_COOL
    s.darted = s.tick
    s.events.push({ type: 'dart', x: s.x, y: s.y })
  }
}

const swimmingHead = (s) => s.fish[0].state !== 'home'

// Toward the target, sliding along coral it can't swim through. Returns how
// far it went.
function moveHead(f, s) {
  if (s.tx == null || !swimmingHead(s)) return 0
  const speed = s.dart > 0 ? DART_SPEED : inKelp(f, s.x, s.y) ? KELP_SPEED : SPEED
  const dx = s.tx - s.x,
    dy = s.ty - s.y
  const d = Math.sqrt(dx * dx + dy * dy)
  let nx = s.tx,
    ny = s.ty
  const arrive = d <= speed
  if (!arrive) {
    nx = s.x + (dx / d) * speed
    ny = s.y + (dy / d) * speed
  }
  if (blocked(f, nx, ny)) {
    if (!blocked(f, nx, s.y)) ny = s.y
    else if (!blocked(f, s.x, ny)) nx = s.x
    else return 0
  } else if (arrive) s.tx = s.ty = null
  const mx = nx - s.x,
    my = ny - s.y
  const went = Math.sqrt(mx * mx + my * my)
  if (went > 0) {
    // Mark the wake every STEP pixels along the way.
    let along = STEP - s.carry
    while (along <= went) {
      s.trail.push(s.x + (mx * along) / went, s.y + (my * along) / went)
      along += STEP
    }
    s.carry = went - (along - STEP)
  }
  s.x = nx
  s.y = ny
  return went
}

const near2 = (a, b) => (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y)

export function hidden(f, fish, tick) {
  if (inKelp(f, fish.x, fish.y)) return true
  if (f.turtle && underTurtle(f, fish, tick)) return true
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

// One tick. Returns 'ridge' when the minnow crosses a ridge, or 'done' when
// every fish is home or gone, or time's up.
export function step(f, s, input = null) {
  if (input) command(s, input)
  if (s.cool > 0) s.cool--
  if (s.dart > 0) s.dart--
  moveHead(f, s)
  s.tick++
  const T = s.tick
  // Once the minnow is home, the wake keeps leading in, so the rest follow.
  if (!swimmingHead(s)) s.trail.push(s.x, s.y)
  const last = s.trail.length / 2 - 1

  // The line of fish, each GAP marks behind the one in front.
  for (const m of s.fish) {
    const k = last - m.delay > 0 ? last - m.delay : 0
    if (m.id === 0 && m.state === 'swim') {
      m.x = s.x
      m.y = s.y
    } else if (m.state === 'swim') {
      m.x = s.trail[k * 2]
      m.y = s.trail[k * 2 + 1]
    } else if (m.state === 'join') {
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
      if (line.some((m) => m.state === 'swim' && near2(m, hole) < MORAY_R * MORAY_R && !(f.turtle && underTurtle(f, m, T)))) {
        e.state = 'windup'
        e.t = M_WINDUP
      }
    } else if (e.state === 'windup') {
      if (--e.t <= 0) {
        let got = null,
          bd = (MORAY_R + 2) * (MORAY_R + 2)
        for (const m of line) {
          if (m.state !== 'swim' && m.state !== 'join') continue
          if (f.turtle && underTurtle(f, m, T)) continue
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

  // Crossing a ridge.
  let why = null
  if (s.ridge < RIDGES && s.y < ridgeY(f, s.ridge, s.x) - 10) {
    s.ridge++
    why = 'ridge'
  }
  if (!swimming(s).length || T >= LIMIT) return 'done'
  return why
}

// Score: a hundred for every fish home, and a second for each second to spare.
export function scoreOf(s) {
  if (!s.home) return 0
  return s.home * 100 + Math.floor((LIMIT - s.lastHome) / TPS)
}

// The input log: [tick, x, y] to swim somewhere, [tick, STOP] to hover and
// [tick, DART] to dart, in tick order. A recorder keeps it small: a new target
// at most every SAMPLE ticks, and only when it has moved.
export const STOP = -1,
  DART = -2
export function recorder(from = []) {
  const log = from.slice()
  let last = null,
    lastT = -SAMPLE,
    going = false
  for (const e of log) {
    if (e[1] === STOP) going = false
    else if (e[1] !== DART) {
      last = [e[1], e[2]]
      lastT = e[0]
      going = true
    }
  }
  return {
    log,
    // `to` is where you're pointing (or null), `dart` a dart this tick.
    // Returns the command to apply this tick.
    note(tick, to, dart) {
      const cmd = {}
      if (to) {
        const x = Math.round(to[0]),
          y = Math.round(to[1])
        const moved = !last || Math.abs(x - last[0]) + Math.abs(y - last[1]) >= 2
        if (!going || (moved && tick - lastT >= SAMPLE)) {
          log.push([tick, x, y])
          last = [x, y]
          lastT = tick
          going = true
          cmd.to = [x, y]
        }
      } else if (going) {
        log.push([tick, STOP])
        going = false
        cmd.stop = true
      }
      if (dart) {
        log.push([tick, DART])
        cmd.dart = true
      }
      return cmd
    },
  }
}

// One tick, with whatever the log says for it. Returns [next index, why].
export function stepLog(f, s, log, i) {
  const t = s.tick + 1
  const cmd = {}
  while (i < log.length && log[i][0] === t) {
    const e = log[i++]
    if (e[1] === STOP) {
      cmd.stop = true
      delete cmd.to
    } else if (e[1] === DART) cmd.dart = true
    else {
      cmd.to = [e[1], e[2]]
      delete cmd.stop
    }
  }
  return [i, step(f, s, cmd)]
}

export function validLog(log) {
  if (!Array.isArray(log) || log.length > 4000) return false
  let t = 1
  for (const e of log) {
    if (!Array.isArray(e) || !Number.isInteger(e[0]) || e[0] < t || e[0] > LIMIT) return false
    t = e[0]
    if (e.length === 2 && (e[1] === STOP || e[1] === DART)) continue
    if (e.length !== 3 || !Number.isInteger(e[1]) || !Number.isInteger(e[2]) || e[1] < 0 || e[1] > AW || e[2] < 0 || e[2] > AH) return false
  }
  return true
}

// Swims a whole run from its log, up to `until` ticks. Null if the log is
// malformed. `used` counts the log entries it got through.
export function play(f, log, until = LIMIT) {
  if (!validLog(log)) return null
  const s = newSwim(f)
  let i = 0,
    why = null
  while (s.tick < until) {
    ;[i, why] = stepLog(f, s, log, i)
    if (why === 'done') break
  }
  return { swim: s, used: i, finished: why === 'done', score: scoreOf(s), home: s.home, eaten: s.eaten }
}
