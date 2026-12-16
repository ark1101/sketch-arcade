// The live fight. The fire spreads tick by tick while you work: you mark
// cells for the crew to dig, and they dig them in the order you marked them,
// one shovel-load every DIG_T ticks (pines take two), from one shovel for the
// whole fire. A cell that's too close to the flames when the crew gets to it
// is passed over. Twice a fire you can call in a water drop: it lands a
// moment later, puts out what's burning under it and soaks the ground round
// it so it can't catch for a while. The wind turns at the same moment as ever.
//
// Whole numbers only, so a fight replays exactly from its input log.
import { N, COLS, ROWS, DIRS, BURNS, digCost, diggable } from './land.js'
import { arrive, cloneFire, step as burn, windWeights, finish, HEAD, SHIFT, LIMIT } from './fire.js'

export const DIG_T = 6 // ticks for one shovel-load
export const DROPS = 2
export const DROP_T = 45 // ticks from the call to the drop
export const WET_T = 900 // how long a drop keeps the ground wet
export const SPLASH = 4 // a drop soaks cells within this squared distance
export const QUEUE_MAX = 200
// Log entry kinds.
export const PLAN = 0,
  UNPLAN = 1,
  DROP = 2

export function newRun(valley) {
  const fire = arrive(valley)
  return {
    valley,
    fire,
    t: fire.t,
    queue: [], // cells to dig, in order
    work: 0, // shovel-loads into the first one, in ticks
    spent: 0,
    budget: valley.shovel[0] + valley.shovel[1],
    drops: DROPS,
    flying: [], // { c, at }: drops on their way
    turned: false, // still burning when the wind turned
    done: false,
    events: [],
    weights: [windWeights(valley.wind[0]), windWeights(valley.wind[1])],
  }
}

export const wind = (r) => r.valley.wind[r.t < SHIFT ? 0 : 1]
export const left = (r) => r.budget - r.spent

// Can't dig here: it's burning or burnt, or right next to something burning.
export function hotAt(s, i) {
  if (s.start[i] >= 0) return true
  const x = i % COLS,
    y = (i / COLS) | 0
  for (const [dx, dy] of DIRS) {
    const nx = x + dx,
      ny = y + dy
    if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue
    const n = ny * COLS + nx
    if (s.start[n] >= 0 && s.out[n] < 0) return true
  }
  return false
}

// What you tell the crew this tick: { plan: [cells], unplan: [cells], drop: cell }.
export function command(r, cmd) {
  const { land } = r.valley,
    s = r.fire
  for (const c of cmd.unplan || []) {
    const k = r.queue.indexOf(c)
    if (k < 0) continue
    r.queue.splice(k, 1)
    if (k === 0) r.work = 0
  }
  for (const c of cmd.plan || []) {
    if (!(c >= 0 && c < N) || !diggable(land[c]) || s.dug[c] || s.start[c] >= 0 || r.queue.length >= QUEUE_MAX || r.queue.includes(c)) continue
    r.queue.push(c)
  }
  if (cmd.drop != null && cmd.drop >= 0 && cmd.drop < N && r.drops > 0 && !r.done) {
    r.drops--
    r.flying.push({ c: cmd.drop, at: r.t + DROP_T })
    r.events.push({ type: 'call', c: cmd.drop, at: r.t + DROP_T })
  }
}

function douse(r, c) {
  const s = r.fire,
    { land } = r.valley
  const cx = c % COLS,
    cy = (c / COLS) | 0
  let out = 0
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      if (dx * dx + dy * dy > SPLASH) continue
      const x = cx + dx,
        y = cy + dy
      if (x < 0 || y < 0 || x >= COLS || y >= ROWS) continue
      const i = y * COLS + x
      if (s.start[i] >= 0 && s.out[i] < 0) {
        s.out[i] = r.t
        out++
      } else if (BURNS[land[i]] && s.start[i] < 0) {
        s.wet[i] = r.t + WET_T
        s.heat[i] = 0
      }
    }
  if (out) s.burning = s.burning.filter((i) => s.out[i] < 0)
  r.events.push({ type: 'drop', c, out })
}

// One tick: your orders, any drop that's due, the crew's digging, then the
// fire. Returns 'turn' when the wind turns, 'done' when the fire's out or
// time's up, or null.
export function step(r, cmd = null) {
  if (r.done) return 'done'
  if (cmd) command(r, cmd)
  const s = r.fire,
    { land } = r.valley
  for (const d of r.flying) if (d.at <= r.t) douse(r, d.c)
  if (r.flying.length) r.flying = r.flying.filter((d) => d.at > r.t)
  // The crew: pass over what can't be dug, then dig the first cell.
  while (r.queue.length) {
    const c = r.queue[0]
    const why = s.dug[c] ? 'dug' : hotAt(s, c) ? 'hot' : r.spent + digCost(land[c]) > r.budget ? 'shovel' : null
    if (!why) break
    r.queue.shift()
    r.work = 0
    r.events.push({ type: 'skip', c, why })
  }
  if (r.queue.length) {
    const c = r.queue[0]
    if (++r.work >= DIG_T * digCost(land[c])) {
      s.dug[c] = 1
      r.spent += digCost(land[c])
      r.queue.shift()
      r.work = 0
      r.events.push({ type: 'dug', c })
    }
  }
  const k = r.t < SHIFT ? 0 : 1
  if (s.burning.length) burn(s, r.valley.wind[k], r.weights[k])
  else s.t++
  r.t = s.t
  if (!s.burning.length || r.t >= LIMIT) {
    r.done = true
    return 'done'
  }
  if (r.t === SHIFT) {
    r.turned = true
    return 'turn'
  }
  return null
}

export const resultOf = (r) => finish(r.fire, r.turned)

// The input log: [tick, kind, cell], in tick order, where kind is PLAN,
// UNPLAN or DROP. The recorder turns each tick's orders into entries.
export function recorder(from = []) {
  const log = from.slice()
  return {
    log,
    note(tick, cmd) {
      for (const c of cmd.unplan || []) log.push([tick, UNPLAN, c])
      for (const c of cmd.plan || []) log.push([tick, PLAN, c])
      if (cmd.drop != null) log.push([tick, DROP, cmd.drop])
      return cmd
    },
  }
}

// One log entry, applied as an order. Entries apply one at a time in log
// order, so orders given live and orders replayed land the same way.
export function apply(r, [, kind, c]) {
  command(r, kind === PLAN ? { plan: [c] } : kind === UNPLAN ? { unplan: [c] } : { drop: c })
}

// One tick, with whatever the log says for it. Returns [next index, why].
export function stepLog(r, log, i) {
  const t = r.t + 1
  while (i < log.length && log[i][0] === t) apply(r, log[i++])
  return [i, step(r)]
}

// A copy to look ahead with: the forecast runs one forward without touching
// the real fight.
export function cloneRun(r) {
  return { ...r, fire: cloneFire(r.fire), queue: r.queue.slice(), flying: r.flying.map((d) => ({ ...d })), events: [] }
}

export function validLog(log) {
  if (!Array.isArray(log) || log.length > 4000) return false
  let t = HEAD + 1
  for (const e of log) {
    if (!Array.isArray(e) || e.length !== 3 || !e.every(Number.isInteger)) return false
    if (e[0] < t || e[0] > LIMIT || e[1] < 0 || e[1] > DROP || e[2] < 0 || e[2] >= N) return false
    t = e[0]
  }
  return true
}

// Fights a whole fire from its log, up to tick `until`. Null if the log is
// malformed. `used` counts the log entries it got through.
export function play(valley, log, until = LIMIT) {
  if (!validLog(log)) return null
  const r = newRun(valley)
  let i = 0,
    why = null
  while (!r.done && r.t < until) [i, why] = stepLog(r, log, i)
  return { run: r, used: i, finished: r.done, ...resultOf(r) }
}
