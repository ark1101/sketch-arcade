// The valley: a 30 x 38 grid of land built from the day's seed. Meadow, scrub
// and pine burn at different speeds; rock, water and dirt tracks don't burn.
import { rng, int, pick } from './rng.js'
import { COLS, ROWS, N, GRASS, BRUSH, FOREST, CABIN, ROCK, WATER, ROAD, DIRS, idx, inside, line4 } from './land.js'
import { arrive, runTo, simulate, HEAD, SHIFT, LIMIT } from './fire.js'
import { specialOn } from '../../../arcade/specials.js'

const PLACES_A = ['Cedar', 'Juniper', 'Aspen', 'Larch', 'Sage', 'Hollow', 'Bracken', 'Elk', 'Owl', 'Fox', 'Copper', 'Willow', 'Thistle', 'Granite', 'Bluebell', 'Antler']
const PLACES_B = ['Valley', 'Hollow', 'Flats', 'Basin', 'Gulch', 'Meadows', 'Draw', 'Bottoms', 'Park', 'Bend']

// Smooth value noise in [0, 1), seeded.
function noise(r, scale) {
  const gw = Math.ceil(COLS / scale) + 2,
    gh = Math.ceil(ROWS / scale) + 2
  const g = Array.from({ length: gw * gh }, () => r())
  const s = (t) => t * t * (3 - 2 * t)
  return (x, y) => {
    const fx = x / scale,
      fy = y / scale
    const ix = Math.floor(fx),
      iy = Math.floor(fy)
    const tx = s(fx - ix),
      ty = s(fy - iy)
    const a = g[iy * gw + ix],
      b = g[iy * gw + ix + 1],
      c = g[(iy + 1) * gw + ix],
      d = g[(iy + 1) * gw + ix + 1]
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty
  }
}

function riverOf(r, land) {
  // A meandering river from one edge to the opposite one, two cells wide.
  const vertical = r() < 0.6
  const len = vertical ? ROWS : COLS,
    span = vertical ? COLS : ROWS
  const a = int(r, 5, span - 6),
    b = int(r, 5, span - 6)
  const amp = 1.5 + r() * 2.5,
    freq = 0.12 + r() * 0.1,
    phase = r() * 6.28
  let prev = null
  for (let t = 0; t < len; t++) {
    const c = a + ((b - a) * t) / (len - 1) + amp * Math.sin(t * freq + phase)
    const lo = Math.round(c - 1),
      hi = Math.round(c)
    // Keep the banks touching row to row, so the water is one piece.
    const from = prev ? Math.min(lo, prev[1]) : lo,
      to = prev ? Math.max(hi, prev[0]) : hi
    for (let s = from; s <= to; s++) {
      const [x, y] = vertical ? [s, t] : [t, s]
      if (inside(x, y)) land[idx(x, y)] = WATER
    }
    prev = [lo, hi]
  }
}

function pondOf(r, land) {
  const cx = int(r, 5, COLS - 6),
    cy = int(r, 5, ROWS - 6),
    rx = 1.6 + r() * 1.6,
    ry = 1.4 + r() * 1.4
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++)
      if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) land[idx(x, y)] = WATER
}

function rocksOf(r, land) {
  const clusters = int(r, 3, 6)
  for (let k = 0; k < clusters; k++) {
    let x = int(r, 1, COLS - 2),
      y = int(r, 1, ROWS - 2)
    const n = int(r, 2, 6)
    for (let i = 0; i < n; i++) {
      if (inside(x, y) && land[idx(x, y)] !== WATER) land[idx(x, y)] = ROCK
      const [dx, dy] = DIRS[int(r, 0, 3) * 2]
      x += dx
      y += dy
    }
  }
}

function burnShare(land, s) {
  let total = 0,
    burnt = 0
  for (let i = 0; i < N; i++)
    if (land[i] !== ROCK && land[i] !== WATER && land[i] !== ROAD) {
      total++
      if (s.start[i] >= 0) burnt++
    }
  return burnt / total
}

const project = (x, y, dir) => x * DIRS[dir][0] + y * DIRS[dir][1]

// Everything about one valley. `seed` is a date or a practice id. A valley
// where the fire would fizzle out on its own, or spare most cabins, is redrawn.
export function makeValley(seed) {
  let v = null
  for (let attempt = 0; attempt < 12; attempt++) {
    v = build(seed, attempt)
    if (v.trialBurn >= 0.3 && simulate(v).cabinsSaved <= v.cabins.length - 2) break
  }
  delete v.trialBurn
  if (specialOn('firebreak', seed)) v.gusts = gustsFor(seed, v.wind)
  return v
}

// Gusty Monday: three gusts, one before the wind turns and two after. Each
// swings the wind 45 degrees and whips it up for a few seconds. They come from
// their own random numbers, so the valley is the same one it would have been.
export const GUST_T = 75 // ticks a gust lasts
export const GUST_WARN = 90 // ticks of warning before one
function gustsFor(seed, wind) {
  const r = rng('firebreak:gusts:' + seed)
  const at = [int(r, HEAD + 150, SHIFT - 120), int(r, SHIFT + 180, SHIFT + 600), int(r, SHIFT + 750, SHIFT + 1300)]
  return at.map((t) => {
    const w = wind[t < SHIFT ? 0 : 1]
    return { at: t, len: GUST_T, wind: { dir: (w.dir + (r() < 0.5 ? 1 : 7)) % 8, strength: Math.min(4, w.strength + 2) } }
  })
}

function build(seed, attempt) {
  const r = rng('firebreak:' + seed + (attempt ? ':' + attempt : ''))
  const land = new Uint8Array(N)

  // Fuel from two octaves of noise, cut at percentiles so every valley has a
  // mix: open meadow, scrub, and stands of pine.
  const n1 = noise(r, 7),
    n2 = noise(r, 3)
  const v = new Float32Array(N)
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) v[idx(x, y)] = 0.68 * n1(x, y) + 0.32 * n2(x, y)
  const sorted = Array.from(v).sort((a, b) => a - b)
  const forestShare = 0.28 + r() * 0.16,
    brushShare = 0.2 + r() * 0.1
  const tForest = sorted[Math.floor(N * (1 - forestShare))],
    tBrush = sorted[Math.floor(N * (1 - forestShare - brushShare))]
  for (let i = 0; i < N; i++) land[i] = v[i] >= tForest ? FOREST : v[i] >= tBrush ? BRUSH : GRASS

  const water = r()
  if (water < 0.65) riverOf(r, land)
  else if (water < 0.9) pondOf(r, land)
  rocksOf(r, land)

  // Wind: it carries the fire from the strike toward the cabins, then turns.
  const dir1 = int(r, 0, 7)
  const strength1 = pick(r, [1, 2, 2, 2, 3, 3])
  const dir2 = (dir1 + pick(r, [2, 6, 3, 5]) + 8) % 8
  const strength2 = pick(r, [1, 2, 2, 3, 3])

  // The strike lands in the upwind part of the valley, on something that burns.
  const cells = []
  for (let y = 3; y < ROWS - 3; y++)
    for (let x = 3; x < COLS - 3; x++) if (land[idx(x, y)] === FOREST || land[idx(x, y)] === BRUSH) cells.push([x, y])
  cells.sort((a, b) => project(a[0], a[1], dir1) - project(b[0], b[1], dir1) || a[1] - b[1] || a[0] - b[0])
  const pool = cells.slice(0, Math.max(1, Math.floor(cells.length * 0.3)))
  const [sx, sy] = pool[Math.floor(r() * pool.length)]
  const strike = idx(sx, sy)

  // Cabins go where the fire would reach them if nobody dug: a trial burn of
  // the bare valley picks spots it reaches after the first few seconds.
  const wind = [
    { dir: dir1, strength: strength1 },
    { dir: dir2, strength: strength2 },
  ]
  const trial = arrive({ land, strike, wind, cabins: [] })
  runTo(trial, SHIFT, wind[0])
  runTo(trial, LIMIT, wind[1])
  const cabins = []
  const want = int(r, 3, 5)
  const spots = []
  for (let y = 2; y < ROWS - 2; y++)
    for (let x = 2; x < COLS - 2; x++) {
      const i = idx(x, y)
      if (land[i] === WATER || land[i] === ROCK || Math.hypot(x - sx, y - sy) < 8) continue
      const t = trial.start[i]
      const reached = t >= HEAD + 240 && t <= HEAD + 1800
      spots.push({ x, y, score: (reached ? 10 : 0) + r() * 6 })
    }
  spots.sort((a, b) => b.score - a.score)
  for (const s of spots) {
    if (cabins.length >= want) break
    if (cabins.some((c) => Math.hypot(c.x - s.x, c.y - s.y) < 6)) continue
    cabins.push({ x: s.x, y: s.y })
  }
  for (const c of cabins) {
    for (const [dx, dy] of DIRS) {
      const x = c.x + dx,
        y = c.y + dy
      if (inside(x, y) && land[idx(x, y)] === FOREST) land[idx(x, y)] = GRASS
    }
    land[idx(c.x, c.y)] = CABIN
  }
  // Tracks run from each cabin to the closest edge, round water and rock.
  for (const c of cabins) {
    const options = [
      [c.x, 0],
      [c.x, ROWS - 1],
      [0, c.y],
      [COLS - 1, c.y],
    ].sort((a, b) => Math.abs(a[0] - c.x) + Math.abs(a[1] - c.y) - (Math.abs(b[0] - c.x) + Math.abs(b[1] - c.y)))
    const [ex, ey] = options[0]
    const path = line4(c.x, c.y, ex, ey).slice(1)
    // Short tracks only: they lead somewhere but leave gaps for the fire.
    const keep = Math.min(path.length, int(r, 3, 7))
    for (let i = 0; i < keep; i++) {
      const [x, y] = path[i]
      const k = idx(x, y)
      if (land[k] === CABIN || land[k] === ROCK) break
      land[k] = ROAD
    }
  }
  land[strike] = FOREST

  const name = pick(r, PLACES_A) + ' ' + pick(r, PLACES_B)
  // Shovel: enough to shield most of the valley if spent well, never all of it.
  const shovel1 = 44 + int(r, 0, 3) * 4
  const shovel2 = 20 + int(r, 0, 2) * 4

  return {
    seed: String(seed),
    name,
    land,
    strike,
    cabins: cabins.map((c) => idx(c.x, c.y)),
    trialBurn: burnShare(land, trial),
    wind,
    shovel: [shovel1, shovel2],
  }
}
