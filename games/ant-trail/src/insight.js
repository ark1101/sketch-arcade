// What the ants could tell you, if you asked: where a trail you've drawn runs
// into trouble, when the first of them would get there and where they'd bunch up,
// and, once it's over, what held them up and what might have done better.
// It runs the same afternoon as colony.js on a copy, a few milliseconds at a
// time, so nothing here can change how a run goes. No DOM.
import { TPS, LIMIT, BEETLE_R, newColony, setTrail, step } from './colony.js'
import { blockedAt, inGrass, segDist2, AW, AH } from './field.js'
import { foodName, gapName, gapAt } from './pen.js'
import { plan, route } from './solver.js'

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
  const out = { blocked: [], grass: 0, beetle: false, puddle: false, wet: false, pace: path.length > 1 ? pace(f, path) : 0 }
  const b = f.beetle
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1],
      [bx, by] = path[i]
    const n = Math.max(1, Math.round(Math.max(Math.abs(bx - ax), Math.abs(by - ay))))
    for (let s = 0; s < n; s++) {
      const x = Math.round(ax + ((bx - ax) * s) / n),
        y = Math.round(ay + ((by - ay) * s) / n)
      if (blockedAt(f, x, y, rained)) {
        out.blocked.push([x, y])
        if (rained && !out.wet) out.wet = !blockedAt(f, x, y, false)
      }
      else if (!rained && !out.puddle && blockedAt(f, x, y, true)) out.puddle = true
      if (inGrass(f, x, y)) out.grass++
      if (!out.beetle && segDist2(x, y, b.ax, b.ay, b.bx, b.by) < BEETLE_R * BEETLE_R) out.beetle = true
    }
  }
  return out
}

// Runs a colony on through the trails set at each pause, a slice at a time.
// `each(c)` is called after every tick; return true from it to stop there.
function runner(f, c, steps, each) {
  let k = 0
  for (const [w, p] of steps[0]) setTrail(c, w, p)
  return (until) => {
    for (;;) {
      for (let n = 0; n < 12; n++) {
        const why = step(f, c)
        if (each(c, why) || c.done) return true
        if (why) for (const [w, p] of steps[++k] || []) setTrail(c, w, p)
      }
      if (performance.now() >= until) return false
    }
  }
}

// Sends a copy of the colony down the trails as drawn, up to the next pause.
// Call `work(ms)` until it's true; then `result` is
//   { arrive, sandwich, stuck, queues, stop, tick }
// `arrive` is the tick the first ant reaches the food or, once there's a way
// home, the next one gets a crumb back: null if none does. `sandwich` is whether
// it's the Picnic Sunday sandwich that ant finds first. `stuck` is the spot
// most of them can't get past, if there is one, and which trail it's `on`.
const STUCK = 0.25 // of all the ants' time, spent in one place
export function forecast(f, colony, trails) {
  const c = copyColony(colony)
  const home = !!c.trails[1] || trails.some(([w]) => w === 1)
  const t = tally()
  let arrive = null,
    sandwich = false
  const run = runner(f, c, [trails], (c, why) => {
    count(f, c, t)
    if (arrive == null && c.events.length) {
      const first = c.events.find((e) => e.type === (home ? 'drop' : 'pick'))
      arrive = first?.tick ?? null
      sandwich = !!first?.sandwich
    }
    if (!why) return false
    const spots = queues(t, 3, Math.max(50, t.ticks * 0.012))
    const stuck = spots[0]?.n > t.ticks * STUCK ? spots.shift() : null
    if (stuck) stuck.on = nearest(c.trails, stuck)
    job.result = { arrive, sandwich, stuck, queues: spots.slice(0, 2), stop: why, tick: c.tick }
    return true
  })
  const job = { result: null, work: (ms = 4) => !!job.result || run(performance.now() + ms) }
  return job
}

// Which of the trails runs closest to a spot.
function nearest(trails, o) {
  const away = trails.map((p) => {
    let d = Infinity
    for (let i = 1; i < (p?.length || 0); i++) d = Math.min(d, segDist2(o.x, o.y, ...p[i - 1], ...p[i]))
    return d
  })
  return away[0] <= away[1] ? 0 : 1
}

export const clock = (ticks) => {
  const s = Math.max(0, Math.ceil(ticks / TPS))
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}
const cap = (s) => s[0].toUpperCase() + s.slice(1)

// The forecast in words, worst news first: a list of { kind, text }, where kind
// is ok, bad, slow or rain. `w` is the trail it's mostly about.
export function inWords(f, w, { arrive, sandwich, stuck, queues }, trouble, rained) {
  const out = []
  const food = foodName(f),
    trail = w ? 'the trail home' : 'the trail out'
  // The trail out can't be touched until the rain, however badly it's going.
  if (stuck && stuck.on !== w && !rained) out.push({ kind: 'slow', text: 'The trail out has them stuck, where it’s ringed. You can draw it again once the rain comes.' })
  else if (stuck) out.push({ kind: 'bad', text: `${arrive == null ? 'They’d' : 'Most of them would'} get stuck at the ringed spot. Draw ${rained ? trail : 'the trail'} round it.` })
  else if (arrive == null) out.push({ kind: 'bad', text: rained ? 'Not one more crumb would get home.' : w ? `No crumb would be home before the rain at ${clock(f.rain)}.` : `Nobody would find ${food} before the rain.` })
  else if (!rained) {
    const spare = Math.floor((f.rain - arrive) / TPS)
    out.push({ kind: 'ok', text: w ? `First crumb home at ${clock(arrive)}, ${spare} second${spare === 1 ? '' : 's'} before the rain.` : `First ant at ${sandwich ? 'the sandwich' : food} at ${clock(arrive)}.` })
    if (!w && arrive > trouble?.pace * 1.7 + 60) out.push({ kind: 'slow', text: 'That’s slow: something’s holding them up.' })
  }
  if (queues.length) out.push({ kind: 'slow', text: queues.length > 1 ? 'They’ll queue at the two ringed spots.' : 'They’ll queue at the ringed spot.' })
  if (trouble?.beetle) out.push({ kind: 'slow', text: `${cap(trail)} crosses the beetle’s beat.` })
  if (trouble?.blocked.length && !stuck) out.push({ kind: 'slow', text: `${trouble.wet ? 'A puddle lies across' : 'Something’s in the way of'} ${trail}, in red. They’ll have to edge round.` })
  if (trouble?.puddle) out.push({ kind: 'rain', text: `The rain will leave a puddle on it at ${clock(f.rain)}.` })
  if (trouble?.grass > 24) out.push({ kind: 'slow', text: 'Long grass slows them part of the way.' })
  if (!out.length) out.push({ kind: 'ok', text: 'All clear.' })
  return out
}

// ---------- once it's over ----------

// The gaps a trail goes through, one a row: [top, bottom], or null.
export function gapsOf(f, path) {
  const seen = [null, null]
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1],
      [bx, by] = path[i]
    const n = Math.max(1, Math.round(Math.max(Math.abs(bx - ax), Math.abs(by - ay))))
    for (let s = 0; s <= n; s++) {
      const g = gapAt(f, ax + ((bx - ax) * s) / n, ay + ((by - ay) * s) / n)
      if (g) seen[f.gaps.indexOf(g) < 3 ? 0 : 1] ??= g
    }
  }
  return seen
}

// How long an ant takes over a trail with nobody in its way, near enough.
function pace(f, path) {
  const b = f.beetle
  let t = 0
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1],
      [bx, by] = path[i]
    const len = Math.sqrt((bx - ax) ** 2 + (by - ay) ** 2)
    const n = Math.ceil(len / 3)
    for (let s = 0; s < n; s++) {
      const x = ax + ((bx - ax) * (s + 0.5)) / n,
        y = ay + ((by - ay) * (s + 0.5)) / n
      t += len / n / 0.75 / (inGrass(f, x, y) ? 0.55 : 1)
      if (segDist2(x, y, b.ax, b.ay, b.bx, b.by) < 100) t += (len / n) * 3
    }
  }
  return t
}

// Looks back over a finished afternoon. Call `work(ms)` until it's true. First
// `held` comes in: what the ants' time went on, as shares of it, how many crumbs
// came from the sandwich, and the worst queue. Then `better`: the best of a few
// other pairs of trails, tried out for real, if any of them did better.
const TRIES = 6
export function review(f, steps, score) {
  const t = tally()
  let sandwiches = 0,
    had = 0,
    seen = 0
  const c = newColony(f)
  const job = { held: null, better: null, done: false }
  let run = runner(f, c, steps, (c) => {
    count(f, c, t)
    if (c.crumbs > had) {
      let drops = 0
      for (; seen < c.events.length; seen++) if (c.events[seen].type === 'drop') drops++
      sandwiches += c.crumbs - had - drops
      had = c.crumbs
    }
  })
  let tries = null
  const gaps = [0, 1, 2].flatMap((a) => [3, 4, 5].map((b) => [f.gaps[a], f.gaps[b]]))
  const [nest, food] = [f.nest, f.food].map((o) => [o.x, o.y])

  // Every pair of gaps there is, then the pairs worth a try. Finding a way is
  // slow, so it stops for breath after each one.
  function* scout() {
    const routes = []
    for (const [a, b] of gaps) {
      const path = route(f, nest, food, { via: [[b.x, b.y], [a.x, a.y]] })
      routes.push({ a, b, path, t: path ? pace(f, path) : Infinity })
      yield
    }
    const pairs = []
    const shared = (g, h) => (g !== h ? 0 : g.w > 14 ? 40 : 120)
    for (const o of routes) for (const h of routes) pairs.push({ o, h, t: o.t + h.t + shared(o.a, h.a) + shared(o.b, h.b) })
    pairs.sort((x, y) => x.t - y.t)
    const list = []
    const own = plan(f)
    if (own) list.push(own)
    yield
    const known = new Set()
    for (const { o, h, t } of pairs) {
      if (list.length > TRIES || t === Infinity) break
      const key = o.path.join() + '|' + h.path.join()
      if (known.has(key)) continue
      known.add(key)
      const home = route(f, food, nest, { avoid: o.path, via: [[h.a.x, h.a.y], [h.b.x, h.b.y]] })
      if (home) list.push({ out: o.path, home })
      yield
      // On Picnic Sunday, the same again with the sandwich on the way.
      if (!f.picnic || list.length > 4) continue
      const out = route(f, nest, food, { via: [[o.b.x, o.b.y], [f.picnic.x, f.picnic.y], [o.a.x, o.a.y]] })
      if (out && home) list.push({ out, home })
      yield
    }
    tries = list
  }
  const scouting = scout()
  function next() {
    const { out, home } = tries.shift()
    const steps = [[[0, out]], [[1, home]], []]
    const c = newColony(f)
    const go = runner(f, c, steps, () => false)
    run = (until) => {
      if (!go(until)) return false
      if (c.crumbs > Math.max(score, job.better?.score ?? 0)) job.better = { score: c.crumbs, steps }
      return true
    }
  }

  job.work = (ms = 4) => {
    const until = performance.now() + ms
    while (!job.done && performance.now() < until) {
      if (run) {
        if (!run(until)) return false
        run = null
        if (!job.held) {
          const share = (v) => v / (t.ticks || 1)
          job.held = { queue: share(t.queue), grass: share(t.grass), beetle: share(t.beetle), astray: share(t.astray), sandwiches, trips: Math.round((c.ants.reduce((n, a) => n + a.trips, 0) / c.ants.length) * 10) / 10, spot: queues(t, 1, t.ticks * 0.012)[0] || null }
          job.held.stuck = !!job.held.spot && job.held.spot.n > t.ticks * STUCK
          return false
        }
      } else if (!tries) scouting.next()
      else if (tries.length) next()
      else job.done = true
    }
    return job.done
  }
  return job
}

// What held them up most, in a sentence. `lost` is the crumbs the beetle had.
export function heldUp(f, held, { crumbs = 0, lost = 0 } = {}) {
  if (held.stuck) return 'Most of them got stuck in one place, ringed on the map.'
  if (lost > 4 && lost > crumbs * 0.08) return `The beetle cost them ${lost} trips. A trail across its beat pays for it.`
  const [most, share] = ['queue', 'grass', 'beetle', 'astray'].map((k) => [k, held[k]]).sort((a, b) => b[1] - a[1])[0]
  if (share < 0.03) return 'Hardly anything held them up.'
  if (most === 'queue') return `Queues held them up most${held.spot ? ', the worst where it’s ringed' : ''}.`
  return { grass: 'Long grass held them up most.', beetle: 'The beetle held them up most.', astray: 'Wandering off the end of a trail held them up most.' }[most]
}

// The better trails, in words: which gaps to use.
export function wayRound(f, { steps }) {
  const say = (path) => {
    const [top, bottom] = gapsOf(f, path)
    if (!top || !bottom) return null
    const side = (g) => gapName(f, g).split(' ')[1]
    return side(top) === side(bottom) ? `the ${side(top)} gaps` : null
  }
  const long = (path, up) => {
    const [top, bottom] = gapsOf(f, path)
    if (!top || !bottom) return null
    const [first, then] = up ? [bottom, top] : [top, bottom]
    const side = (g) => gapName(f, g).split(' ')[1]
    return `the ${side(first)} gap, then the ${side(then)}`
  }
  const out = say(steps[0][0][1]) || long(steps[0][0][1], true),
    home = say(steps[1][0][1]) || long(steps[1][0][1], false)
  return out && home ? `Out by ${out}, and home by ${home}` : 'Another pair of trails'
}

export { cap }
