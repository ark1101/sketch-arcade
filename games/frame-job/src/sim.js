import { ENTER_Y, EXIT_Y, roomAt } from './grid.js'
import { ROUND_LIMIT } from './level.js'
import { makeThief, setRoute, stepThief, cloneThief, isLoud, LIFT } from './thief.js'
import { initGuard, stepGuard, hear, sight, cloneGuard, ghostAt, SPOT_AT } from './guards.js'

// Fixed 60 Hz steps: the same route gives the same night on every device.
export const FPS = 60
export const DT = 1 / FPS
const LIMIT = ROUND_LIMIT * FPS

function snapshot(t, th, guards, mask) {
  return {
    t,
    thief: {
      x: th.x,
      y: th.y,
      a: th.heading,
      moving: th.moving,
      loud: isLoud(th),
      lift: th.liftLeft > 0,
      liftP: th.liftLeft > 0 ? 1 - th.liftLeft / LIFT : 0,
      wait: th.waitLeft > 0,
    },
    guards: guards.map((g) => ({ x: g.x, y: g.y, a: g.a, sus: g.sus, mode: g.mode })),
    mask,
    key: th.key,
  }
}

// Run a whole attempt at once and record every frame; the screen only plays it back.
// The run pauses as the thief steps into each new gallery. Resuming replays the
// committed choices from the start, so nothing mid-run ever needs saving.
// adjustments[k] is the route drawn at pause k, or null to keep going.
export function simulate(wing, knots, { interactive = false, adjustments = [], film = true } = {}) {
  const th = makeThief(wing.start, knots)
  const guards = wing.guards.map(initGuard)
  const taken = wing.paintings.map(() => false)
  const frames = [],
    events = [],
    pauses = []
  const guides = [{ from: 0, path: th.path }]
  let room = 0,
    reason = 'time',
    caught = null,
    mask = 0,
    lastStep = -99,
    lastGrab = -1,
    last = LIMIT
  if (film) frames.push(snapshot(0, th, guards, mask))
  for (let step = 1; step <= LIMIT; step++) {
    const t = step * DT
    const moved = stepThief(th, wing.paintings, taken, DT, wing.lock)
    if (moved.key) events.push({ type: 'key', t, x: th.x, y: th.y })
    if (moved.grab >= 0) {
      mask |= 1 << moved.grab
      lastGrab = moved.grab
      events.push({ type: 'grab', i: moved.grab, t, x: th.x, y: th.y })
    }
    if (moved.noise) {
      lastStep = t
      const noise = { x: th.x, y: th.y }
      events.push({ type: 'step', t, ...noise })
      guards.forEach((g, i) => {
        if (hear(g, wing.grid, noise, t, wing.guards[i])) events.push({ type: 'heard', g: i, t })
      })
    }
    if (th.y < EXIT_Y) {
      reason = 'escaped'
      last = step
      if (film) frames.push(snapshot(t, th, guards, mask))
      break
    }
    for (let i = 0; i < guards.length; i++) stepGuard(guards[i], wing.guards[i], DT)
    for (let i = 0; i < guards.length; i++) {
      const g = guards[i],
        def = wing.guards[i]
      const d = sight(g, def, wing.grid, th)
      if (d === 0) {
        g.sus = 1
        caught = { guard: i, touch: true }
        break
      }
      if (d > 0) {
        // Closer is faster. Holding still in the light buys a moment.
        g.sus = Math.min(1, g.sus + (1 + 2 * (1 - d / def.range)) * (th.moving ? 1 : 0.7) * DT)
        if (g.sus >= 1) {
          caught = { guard: i, touch: false }
          break
        }
        if (g.sus > SPOT_AT && def.kind === 'camera') {
          // A camera keeps sweeping; it just raises the alarm once.
          if (!g.alarm) events.push({ type: 'spot', g: i, t })
          g.alarm = true
        } else if (g.sus > SPOT_AT) {
          if (g.mode !== 'spot') events.push({ type: 'spot', g: i, t })
          g.mode = 'spot'
          g.look = Math.atan2(th.y - g.y, th.x - g.x)
          g.hold = 1
        }
      } else {
        g.sus = Math.max(0, g.sus - 0.45 * DT)
        if (g.sus < SPOT_AT / 2) g.alarm = false
      }
    }
    if (film) frames.push(snapshot(t, th, guards, mask))
    if (caught) {
      reason = 'caught'
      last = step
      caught = {
        ...caught,
        t,
        x: th.x,
        y: th.y,
        room: roomAt(th.y),
        lifting: th.liftLeft > 0 ? lastGrab : -1,
        still: !th.moving,
        stopped: th.done,
        loud: t - lastStep < 0.8,
        heard: guards[caught.guard].heard > t - 3,
      }
      break
    }
    const next = room + 1
    if (next < ENTER_Y.length && th.y < ENTER_Y[next]) {
      room = next
      const k = pauses.length
      pauses.push(step)
      if (interactive && k >= adjustments.length) {
        reason = 'pause'
        last = step
        break
      }
      const cut = adjustments[k]
      if (cut && cut.length) {
        setRoute(th, cut)
        guides.push({ from: step, path: th.path })
      }
    }
  }
  const paused = reason === 'pause'
  return {
    reason,
    time: last * DT,
    frames,
    events,
    pauses,
    guides,
    caught,
    taken: taken.slice(),
    mask,
    stopped: th.done,
    locked: th.locked,
    end: { x: th.x, y: th.y },
    room,
    state: paused
      ? { t: last * DT, room, thief: cloneThief(th), guards: guards.map(cloneGuard), taken: taken.slice() }
      : null,
    adjustments: adjustments.slice(),
  }
}

// Walk only the thief, for drawing the plan: speed (loud or quiet), lifts and
// arrival times. Guards never change the thief's motion, so this is exact.
// knots === null keeps the route the thief is already on.
export function preview(wing, state, knots) {
  const th = state ? cloneThief(state.thief) : makeThief(wing.start)
  if (knots) setRoute(th, knots)
  const taken = state ? state.taken.slice() : wing.paintings.map(() => false)
  const t0 = state ? state.t : 0
  const samples = [{ x: th.x, y: th.y, t: t0, loud: false }]
  const grabs = []
  let t = t0,
    escaped = false,
    key = null
  while (t < ROUND_LIMIT - 1e-9) {
    t += DT
    const moved = stepThief(th, wing.paintings, taken, DT, wing.lock)
    if (moved.grab >= 0) grabs.push({ i: moved.grab, x: th.x, y: th.y, t })
    if (moved.key) key = { x: th.x, y: th.y, t }
    samples.push({ x: th.x, y: th.y, t, loud: isLoud(th) })
    if (th.y < EXIT_Y) {
      escaped = true
      break
    }
    if (th.done && th.waitLeft <= 0 && th.liftLeft <= 0) break
  }
  return { samples, grabs, t0, end: t, escaped, key, lockedAt: th.locked ? { x: th.x, y: th.y } : null }
}

// Guards as they will stand `t` seconds into the night, if nothing alarms them.
export function ghosts(wing, state, t) {
  const guards = state ? state.guards : wing.guards.map(initGuard)
  const t0 = state ? state.t : 0
  return guards.map((g, i) => ghostAt(g, wing.guards[i], Math.max(0, t - t0)))
}

export function scoreRun(wing, run) {
  const loot = wing.paintings.filter((_, i) => run.taken[i])
  if (run.reason !== 'escaped') return { points: 0, escaped: false, loot, lootValue: 0, bonus: 0, mark: 'caught' }
  const lootValue = loot.reduce((n, p) => n + p.value, 0)
  const bonus = Math.max(0, Math.round((ROUND_LIMIT - run.time) * 4))
  const mark = loot.length === wing.paintings.length ? 'clean' : loot.length ? 'partial' : 'empty'
  return { points: 150 + lootValue + bonus, escaped: true, loot, lootValue, bonus, mark }
}

// Every result says why, in plain words.
export function explain(wing, run) {
  const s = scoreRun(wing, run)
  const total = wing.paintings.length
  if (run.reason === 'escaped') {
    const title = s.mark === 'clean' ? 'Clean sweep!' : s.loot.length ? 'Escaped!' : 'Escaped empty-handed'
    const missed = total - s.loot.length
    return {
      title,
      detail:
        'Out in ' +
        run.time.toFixed(1) +
        's with ' +
        s.loot.length +
        ' of ' +
        total +
        (total === 1 ? ' painting.' : ' paintings.') +
        (missed ? ' Walk right up to a gold frame to lift it.' : ''),
    }
  }
  if (run.reason === 'caught') {
    const c = run.caught,
      g = wing.guards[c.guard],
      room = wing.rooms[c.room]?.name || 'gallery'
    let detail
    if (g.kind === 'camera')
      detail =
        (c.lifting >= 0 ? 'The camera in the ' + room + ' saw you lifting “' + wing.paintings[c.lifting].title + '”.' : 'The camera in the ' + room + ' caught you.') +
        ' Cameras can’t hear, but they never blink. Watch the sweep and cross while it looks away.'
    else if (c.touch)
      detail = 'You walked right into ' + g.name + ' in the ' + room + '. Give guards a wider berth.'
    else if (c.lifting >= 0)
      detail =
        g.name +
        '’s light found you lifting “' +
        wing.paintings[c.lifting].title +
        '”. Lifting takes almost a second, so time it for when the beam points away.'
    else if (c.heard)
      detail =
        g.name +
        ' heard your footsteps and turned around. Long straight lines build speed, and speed is loud. Add a bend to slow down.'
    else if (c.still)
      detail = 'You were standing in the open when ' + g.name + '’s light swept past. Wait behind a plinth or a wall.'
    else detail = g.name + '’s flashlight caught you in the ' + room + '. Cross behind the beam, not in front of it.'
    return { title: 'Caught!', detail }
  }
  return {
    title: 'Out of time',
    detail: run.locked
      ? 'The shortcut door was locked. Pick up the gold key first, or go round by the open doorway.'
      : run.stopped
      ? 'Your route ended in the ' + (wing.rooms[roomAt(run.end.y)]?.name || 'gallery') + '. Draw all the way to the green exit.'
      : 'The night shift swept the building after ' + ROUND_LIMIT + ' seconds.',
  }
}
