// A greedy planner: try short straight breaks near where the fire will be soon,
// keep whichever helps most, repeat while the shovel lasts. The tests use it
// to check every valley rewards digging, and the game uses it for hints.
import { COLS, ROWS, N, idx, line4, digCost, diggable } from './land.js'
import { arrive, runTo, dig, tooHot, finish, cloneFire, HEAD, SHIFT, LIMIT } from './fire.js'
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

export function solve(valley, { tries = 36, rounds = 8, seed = 'bot' } = {}) {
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
