// The fire. A fixed-step simulation in whole numbers, so every browser burns the
// same valley the same way.
//
// Each tick, every burning cell sends heat to its eight neighbours, more of it
// downwind and almost none upwind. A cell catches when its heat passes what its
// fuel needs, burns for a while, then goes out. In strong wind, burning trees
// and cabins also throw embers over a one-cell gap straight downwind.
import { COLS, ROWS, N, DIRS, BURNS, FOREST, CABIN, GRASS, BRUSH, digCost, diggable } from './land.js'

export const TPS = 30 // ticks per second, watched at normal speed
export const HEAD = 240 // the fire's head start: it's 8 seconds old when you arrive
export const SHIFT = HEAD + 450 // the wind turns 15 seconds after that
export const LIMIT = 4200

// E: heat given each tick, I: heat needed to catch, D: ticks spent burning.
export const FUEL = []
FUEL[GRASS] = { E: 2, I: 3300, D: 60 }
FUEL[BRUSH] = { E: 3, I: 5400, D: 96 }
FUEL[FOREST] = { E: 4, I: 9600, D: 210 }
FUEL[CABIN] = { E: 5, I: 7000, D: 240 }

// How much of the heat goes each way, out of 16, for a wind blowing toward
// `dir`. Diagonal neighbours are farther, so they get 70%.
export function windWeights({ dir, strength }) {
  const k = 0.45 * strength
  const [wx, wy] = DIRS[dir]
  const wl = Math.hypot(wx, wy)
  return DIRS.map(([dx, dy], i) => {
    const dot = (dx * wx + dy * wy) / (Math.hypot(dx, dy) * wl)
    return Math.round(16 * Math.max(0.12, 1 + k * dot) * (i % 2 ? 0.7 : 1))
  })
}

// A run in progress. `start[i]` is the tick a cell caught (-1: never),
// `out[i]` the tick it went out, and `dug[i]` the phase it was dug in (0: not).
export function newFire(valley) {
  const s = {
    valley,
    t: 0,
    heat: new Int32Array(N),
    start: new Int16Array(N).fill(-1),
    out: new Int16Array(N).fill(-1),
    dug: new Uint8Array(N),
    seen: new Int16Array(N).fill(-1),
    wet: new Int16Array(N), // a water drop keeps a cell from heating until this tick
    burning: [valley.strike],
  }
  s.start[valley.strike] = 0
  return s
}

export function cloneFire(s) {
  return {
    valley: s.valley,
    t: s.t,
    heat: s.heat.slice(),
    start: s.start.slice(),
    out: s.out.slice(),
    dug: s.dug.slice(),
    seen: s.seen.slice(),
    wet: s.wet.slice(),
    burning: s.burning.slice(),
  }
}

// The fire as you find it: burning for a while already.
export function arrive(valley) {
  return runTo(newFire(valley), HEAD, valley.wind[0])
}

export const burnable = (s, i) => BURNS[s.valley.land[i]] && !s.dug[i]

// Advance one tick with the given wind.
export function step(s, wind, weights = windWeights(wind)) {
  const { land } = s.valley
  const touched = []
  const ember = wind.strength >= 3
  const [ex, ey] = DIRS[wind.dir]
  for (const c of s.burning) {
    const E = FUEL[land[c]].E
    const cx = c % COLS,
      cy = (c / COLS) | 0
    for (let k = 0; k < 8; k++) {
      const x = cx + DIRS[k][0],
        y = cy + DIRS[k][1]
      if (x < 0 || y < 0 || x >= COLS || y >= ROWS) continue
      const n = y * COLS + x
      if (s.start[n] >= 0 || !burnable(s, n) || s.wet[n] > s.t) continue
      if (s.seen[n] !== s.t) {
        s.seen[n] = s.t
        touched.push(n)
      }
      s.heat[n] += E * weights[k]
    }
    if (ember && (land[c] === FOREST || land[c] === CABIN)) {
      const mx = cx + ex,
        my = cy + ey,
        x = cx + 2 * ex,
        y = cy + 2 * ey
      if (x < 0 || y < 0 || x >= COLS || y >= ROWS) continue
      const m = my * COLS + mx,
        n = y * COLS + x
      if (burnable(s, m) || s.start[n] >= 0 || !burnable(s, n) || s.wet[n] > s.t) continue
      if (s.seen[n] !== s.t) {
        s.seen[n] = s.t
        touched.push(n)
      }
      s.heat[n] += (E * weights[wind.dir]) >> 1
    }
  }
  const t = s.t + 1
  const still = []
  for (const c of s.burning) {
    if (t - s.start[c] >= FUEL[land[c]].D) s.out[c] = t
    else still.push(c)
  }
  for (const n of touched) {
    if (s.start[n] < 0 && s.heat[n] >= FUEL[land[n]].I) {
      s.start[n] = t
      still.push(n)
    }
  }
  s.burning = still
  s.t = t
}

export function runTo(s, until, wind) {
  const w = windWeights(wind)
  while (s.t < until && s.burning.length) step(s, wind, w)
  return s
}

// Cells too close to the flames to dig at time t: burning, burnt, or right
// next to something burning.
export function tooHot(s) {
  const hot = new Uint8Array(N)
  for (let i = 0; i < N; i++) if (s.start[i] >= 0) hot[i] = 1
  for (const c of s.burning) {
    const cx = c % COLS,
      cy = (c / COLS) | 0
    for (const [dx, dy] of DIRS) {
      const x = cx + dx,
        y = cy + dy
      if (x >= 0 && y >= 0 && x < COLS && y < ROWS) hot[y * COLS + x] = 1
    }
  }
  return hot
}

// Dig a phase's cells. Returns false if any can't be dug or the shovel runs out.
export function dig(s, cells, phase) {
  const { land, shovel } = s.valley
  const hot = tooHot(s)
  let spent = 0
  for (const i of cells) {
    if (i < 0 || i >= N || s.dug[i] || !diggable(land[i]) || hot[i]) return false
    spent += digCost(land[i])
    s.dug[i] = phase
  }
  return spent <= shovel[phase - 1]
}

// The whole run: phase 1's breaks, the fire until the wind turns, phase 2's
// breaks, then the fire until it's out.
export function simulate(valley, digs1 = [], digs2 = []) {
  const s = arrive(valley)
  if (!dig(s, digs1, 1)) return null
  runTo(s, SHIFT, valley.wind[0])
  const paused = s.burning.length > 0
  if (paused && !dig(s, digs2, 2)) return null
  runTo(s, LIMIT, valley.wind[1])
  return finish(s, paused)
}

export function finish(s, paused = true) {
  const { land, cabins } = s.valley
  let total = 0,
    burnt = 0
  for (let i = 0; i < N; i++) {
    if (!BURNS[land[i]]) continue
    total++
    if (s.start[i] >= 0) burnt++
  }
  const saved = (total - burnt) / total
  const cabinsSaved = cabins.filter((c) => s.start[c] < 0).length
  return {
    fire: s,
    end: s.t,
    paused,
    total,
    burnt,
    saved,
    cabinsSaved,
    score: scoreOf(saved, cabinsSaved),
  }
}

export const CABIN_POINTS = 150
export const landPoints = (saved) => Math.round(saved * 1000)
export const scoreOf = (saved, cabinsSaved) => landPoints(saved) + CABIN_POINTS * cabinsSaved

// What a cell looks like at time t: 0 untouched, 1 burning, 2 burnt.
export function stateAt(s, i, t) {
  const a = s.start[i]
  if (a < 0 || a > t) return 0
  const b = s.out[i]
  return b >= 0 && b <= t ? 2 : 1
}
