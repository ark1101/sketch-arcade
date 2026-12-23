// A greedy planner: try short straight breaks near where the fire will be soon,
// keep whichever helps most, repeat while the shovel lasts. Then `fight` plays
// those breaks live through the crew, as you would. The tests use it to check
// every valley rewards digging.
import { COLS, ROWS, N, idx, line4, digCost, diggable } from './land.js'
import { arrive, runTo, dig, tooHot, finish, cloneFire, HEAD, SHIFT, LIMIT } from './fire.js'
import { newRun, step, recorder, resultOf } from './crew.js'
import { rng } from './rng.js'

const cost = (land, cells) => cells.reduce((n, i) => n + digCost(land[i]), 0)

function run1(start, digs1) {
  const s = cloneFire(start)
  if (!dig(s, digs1, 1)) return null
  runTo(s, SHIFT, s.valley.wind[0])
  return s
}
function run2(at, digs2) {
  const s = cloneFire(at)
  const paused = s.burning.length > 0
  if (paused && !dig(s, digs2, 2)) return null
  runTo(s, LIMIT, s.valley.wind[1])
  return finish(s, paused)
}

// Candidate breaks: straight lines through cells the fire reaches between
// `from` and `to` ticks in the plan so far.
function candidates(r, valley, reach, from, to, blocked, count) {
  const { land } = valley
  const pool = []
  for (let i = 0; i < N; i++) if (reach[i] >= from && reach[i] <= to) pool.push(i)
  if (!pool.length) return []
  const out = []
  for (let k = 0; k < count; k++) {
    const c = pool[Math.floor(r() * pool.length)]
    const cx = c % COLS,
      cy = (c / COLS) | 0
    const a = r() * Math.PI,
      len = 3 + r() * 10
    const dx = Math.round((Math.cos(a) * len) / 2),
      dy = Math.round((Math.sin(a) * len) / 2)
    const cells = []
    for (const [x, y] of line4(cx - dx, cy - dy, cx + dx, cy + dy)) {
      if (x < 0 || y < 0 || x >= COLS || y >= ROWS) continue
      const i = idx(x, y)
      if (diggable(land[i]) && !blocked[i]) cells.push(i)
    }
    if (cells.length) out.push(cells)
  }
  return out
}

// Tries one break at a time, handing back between them, so a page can spread it
// over many frames.
function* solving(valley, { tries = 36, rounds = 8, seed = 'bot' } = {}) {
  const r = rng(seed + ':' + valley.seed)
  const { land, shovel } = valley

  // Phase 1, from the moment you arrive.
  const start = arrive(valley)
  const hot1 = tooHot(start)
  let digs1 = []
  let at = run1(start, digs1)
  let best = run2(at, [])
  for (let round = 0; round < rounds; round++) {
    const left = shovel[0] - cost(land, digs1)
    if (left <= 0) break
    const blocked = hot1.slice()
    for (const i of digs1) blocked[i] = 1
    let pick = null
    for (const cand of candidates(r, valley, best.fire.start, HEAD + 20, HEAD + 1500, blocked, tries)) {
      yield
      let cells = cand
      while (cells.length && cost(land, cells) > left) cells = cells.slice(0, -1)
      if (!cells.length) continue
      const s = run1(start, digs1.concat(cells))
      if (!s) continue
      const res = run2(s, [])
      if (!pick || res.score > pick.res.score) pick = { cells, s, res }
    }
    if (!pick || pick.res.score <= best.score) break
    digs1 = digs1.concat(pick.cells)
    at = pick.s
    best = pick.res
  }

  // Phase 2, from the moment the wind turns.
  let digs2 = []
  if (at.burning.length) {
    for (let round = 0; round < rounds; round++) {
      const left = shovel[1] - cost(land, digs2)
      if (left <= 0) break
      const hot = tooHot(at)
      for (const i of digs2) hot[i] = 1
      let pick = null
      for (const cand of candidates(r, valley, best.fire.start, SHIFT + 10, SHIFT + 1500, hot, tries)) {
        yield
        let cells = cand
        while (cells.length && cost(land, cells) > left) cells = cells.slice(0, -1)
        if (!cells.length) continue
        const res = run2(at, digs2.concat(cells))
        if (res && (!pick || res.score > pick.res.score)) pick = { cells, res }
      }
      if (!pick || pick.res.score <= best.score) break
      digs2 = digs2.concat(pick.cells)
      best = pick.res
    }
  }
  return { digs1, digs2, result: best }
}
// The whole of a piece of work like that, at once.
function all(work) {
  for (;;) {
    const { done, value } = work.next()
    if (done) return value
  }
}
export const solve = (valley, opts) => all(solving(valley, opts))

// The water drop: on whatever's burning closest to a cabin that's still standing.
function dropSpot(r) {
  const s = r.fire,
    { cabins } = r.valley
  let best = null,
    bd = Infinity
  for (const i of s.burning)
    for (const c of cabins) {
      if (s.start[c] >= 0) continue
      const d = ((i % COLS) - (c % COLS)) ** 2 + (((i / COLS) | 0) - ((c / COLS) | 0)) ** 2
      if (d < bd) {
        bd = d
        best = i
      }
    }
  return best
}

// Fights a fire live: the planner's first breaks straight away, nearest the
// fire first, its second ones when the wind turns, and a drop at each.
export function* fighting(valley, opts = {}) {
  const plan = yield* solving(valley, opts)
  // When the fire would reach each cell if nobody dug.
  const bare = runTo(runTo(arrive(valley), SHIFT, valley.wind[0]), LIMIT, valley.wind[1])
  const when = (i) => (bare.start[i] < 0 ? LIMIT * 2 : bare.start[i])
  const order = (cells) => cells.slice().sort((a, b) => when(a) - when(b))
  const r = newRun(valley)
  const rec = recorder()
  for (;;) {
    const t = r.t + 1
    const cmd = {}
    if (t === HEAD + 1) cmd.plan = order(plan.digs1)
    if (t === SHIFT + 1) cmd.plan = order(plan.digs2)
    if (t === HEAD + 90 || t === SHIFT + 30) cmd.drop = dropSpot(r)
    if (cmd.drop == null) delete cmd.drop
    if (step(r, rec.note(t, cmd)) === 'done') break
  }
  return { log: rec.log, run: r, plan, ...resultOf(r) }
}
export const fight = (valley, opts) => all(fighting(valley, opts))
