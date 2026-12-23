// What the ants could tell you, if you asked: where a trail you've drawn runs
// into trouble, when the first of them would get there and where they'd bunch up,
// and, once it's over, what held them up and what might have done better.
// It runs the same afternoon as colony.js on a copy, a few milliseconds at a
// time, so nothing here can change how a run goes. No DOM.
import { TPS, LIMIT, BEETLE_R, newColony, setTrail, step } from './colony.js'
import { blockedAt, inGrass, segDist2, AW, AH } from './field.js'

export const copyColony = (c) => ({ ...c, ants: c.ants.map((a) => ({ ...a })), trails: c.trails.slice(), events: [] })

const CELL = 12
const GW = Math.ceil(AW / CELL) + 1
const BUSY = 1.3 // an ant slowed this much is in a queue, not just behind another

// Keeps count of where the ants stand about, and why.
export function tally() {
  return { ticks: 0, queue: 0, grass: 0, beetle: 0, astray: 0, heat: new Map() }
}
export function count(f, c, t) {
  for (const a of c.ants) {
    if (a.mode === 'nest') continue
    t.ticks++
    if (a.stun > 0) {
      t.beetle++
      continue
    }
    const goal = a.mode === 'out' ? f.food : f.nest
    if (a.end && (a.x - goal.x) ** 2 + (a.y - goal.y) ** 2 > 30 * 30) t.astray++
    const pace = inGrass(f, a.x, a.y) ? 0.55 : 1
    t.grass += 1 - pace
    t.queue += pace * (1 - 1 / (1 + 0.9 * a.jam))
    if (a.jam < BUSY) continue
    const k = Math.floor(a.y / CELL) * GW + Math.floor(a.x / CELL)
    const h = t.heat.get(k) || { n: 0, x: 0, y: 0 }
    h.n++
    h.x += a.x
    h.y += a.y
    t.heat.set(k, h)
  }
}
// The worst spots: each busy patch with the ones round it, biggest first. `n`
// is ant-ticks spent waiting there.
export function queues(t, most = 2, least = 0) {
  const left = new Map(t.heat)
  const out = []
  while (out.length < most) {
    let best = null
    for (const [k, h] of left) if (!best || h.n > left.get(best).n) best = k
    if (best == null) break
    const spot = { n: 0, x: 0, y: 0 }
    for (const dy of [-1, 0, 1])
      for (const dx of [-1, 0, 1]) {
        const k = best + dy * GW + dx
        const h = left.get(k)
        if (!h) continue
        spot.n += h.n
        spot.x += h.x
        spot.y += h.y
        left.delete(k)
      }
    if (spot.n < least) break
    out.push({ x: Math.round(spot.x / spot.n), y: Math.round(spot.y / spot.n), n: spot.n })
  }
  return out
}

// Where a drawn trail runs into things, without sending anyone down it.
export function troubles(f, path, rained) {
  const out = { blocked: [], grass: 0, beetle: false, puddle: false }
  const b = f.beetle
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1],
      [bx, by] = path[i]
    const n = Math.max(1, Math.round(Math.max(Math.abs(bx - ax), Math.abs(by - ay))))
    for (let s = 0; s < n; s++) {
      const x = Math.round(ax + ((bx - ax) * s) / n),
        y = Math.round(ay + ((by - ay) * s) / n)
      if (blockedAt(f, x, y, rained)) out.blocked.push([x, y])
      else if (!rained && !out.puddle && blockedAt(f, x, y, true)) out.puddle = true
      if (inGrass(f, x, y)) out.grass++
      if (!out.beetle && segDist2(x, y, b.ax, b.ay, b.bx, b.by) < BEETLE_R * BEETLE_R) out.beetle = true
    }
  }
  return out
}

// Sends a copy of the colony down the trails as drawn, up to the next pause.
// Call `work(ms)` until it's true; then `result` is
//   { arrive, crumbs, queues, stop, tick }
// where `arrive` is the tick the first ant reaches the food (or, once there's a
// way home, the first of them gets a crumb back), or null if none does.
export function forecast(f, colony, trails, { now = () => performance.now() } = {}) {
  const c = copyColony(colony)
  for (const [w, p] of trails) setTrail(c, w, p)
  const home = !!c.trails[1]
  const t = tally()
  const from = c.tick,
    had = c.crumbs
  const job = {
    result: null,
    work(ms = 4) {
      if (job.result) return true
      const until = now() + ms
      let arrive = job.arrive ?? null
      for (;;) {
        for (let k = 0; k < 12; k++) {
          const why = step(f, c)
          count(f, c, t)
          if (arrive == null && c.events.length) {
            const e = c.events.find((e) => e.type === (home ? 'drop' : 'pick'))
            if (e) job.arrive = arrive = e.tick
          }
          if (!why) continue
          // A patch counts once there's been a fair crowd in it for its length.
          job.result = { arrive, crumbs: c.crumbs - had, queues: queues(t, 2, Math.max(60, (c.tick - from) * 0.9)), stop: why, tick: c.tick, tally: t }
          return true
        }
        if (now() >= until) return false
      }
    },
  }
  return job
}

export { TPS, LIMIT, newColony }
