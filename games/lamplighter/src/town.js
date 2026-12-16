// The town for a day: streets, houses, a canal, the lamps and where the
// lamplighter starts, and the wind's rounds for the whole night. All of it
// comes from the date, so everyone who opens the same day lights the same town
// and meets the same gusts.
//
// No DOM here: the hi-score server builds towns with it too.
import { rng, pick, int } from './rng.js'
import { specialOn } from '../../../arcade/specials.js'

export const COLS = 7,
  ROWS = 9,
  TILE = 28
// The town sits in the middle of a 240 x 304 art canvas, with a margin all
// round for the wind's arrows.
export const AW = 240,
  AH = 304,
  OX = (AW - COLS * TILE) / 2,
  OY = (AH - ROWS * TILE) / 2
// Dusk to dawn, twenty minutes a turn.
export const NIGHT = 36
export const LAMPS = 8

export const STREET = 0,
  HOUSE = 1,
  WATER = 2

export const DIRS = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] }
export const SIDES = ['n', 'e', 's', 'w']
// A gust "from the west" comes in at the west edge and blows east.
export const SIDE_NAMES = { n: 'north', e: 'east', s: 'south', w: 'west' }

export const idx = (x, y) => y * COLS + x
export const inside = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS

const NAMES = [
  'Candle Cross',
  'Tallow End',
  'Wickham',
  'Emberley',
  'Oakhythe',
  'Fenwick',
  'Lowmoor',
  'Brindle',
  'Mossbury',
  'Saltney',
  'Hearthwell',
  'Glimmerton',
  'Nethercombe',
  'Rushford',
  'Cinderby',
  'Ashwell',
  'Larkhollow',
  'Moth Lane',
  'Wending',
  'Dimmock',
]

// The cells a gust passes through, from the edge it comes in at.
export function lineCells(g) {
  const out = []
  if (g.from === 'w') for (let x = 0; x < COLS; x++) out.push([x, g.i])
  else if (g.from === 'e') for (let x = COLS - 1; x >= 0; x--) out.push([x, g.i])
  else if (g.from === 'n') for (let y = 0; y < ROWS; y++) out.push([g.i, y])
  else for (let y = ROWS - 1; y >= 0; y--) out.push([g.i, y])
  return out
}

// How far a gust gets: up to the first house, or the lamplighter herself.
// `who` is her [x, y], or null to ignore her.
export function reach(town, g, who = null) {
  const out = []
  for (const [x, y] of lineCells(g)) {
    if (town.grid[idx(x, y)] === HOUSE) return { cells: out, stop: [x, y], by: 'house' }
    if (who && who[0] === x && who[1] === y) return { cells: out, stop: [x, y], by: 'you' }
    out.push([x, y])
  }
  return { cells: out, stop: null, by: null }
}

const walkable = (grid, x, y) => inside(x, y) && grid[idx(x, y)] === STREET

function carveTown(r) {
  const grid = new Uint8Array(COLS * ROWS).fill(HOUSE)
  // Streets: a few running down the town and a few across it.
  const lines = (n) => {
    const out = []
    let at = int(r, 0, 1)
    while (at < n) {
      out.push(at)
      at += int(r, 2, 4)
    }
    if (n - 1 - out[out.length - 1] >= 2 && r() < 0.6) out.push(n - 1)
    return out
  }
  const cols = lines(COLS),
    rows = lines(ROWS)
  for (const x of cols) for (let y = 0; y < ROWS; y++) grid[idx(x, y)] = STREET
  for (const y of rows) for (let x = 0; x < COLS; x++) grid[idx(x, y)] = STREET
  // Some stretches between crossings are built over, so not every street runs
  // edge to edge.
  const cut = (x0, y0, x1, y1) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) grid[idx(x, y)] = HOUSE
  }
  for (const x of cols) {
    const stops = [-1, ...rows, ROWS]
    for (let k = 0; k + 1 < stops.length; k++) {
      const a = stops[k] + 1,
        b = stops[k + 1] - 1
      if (b >= a && r() < 0.22) cut(x, a, x, b)
    }
  }
  for (const y of rows) {
    const stops = [-1, ...cols, COLS]
    for (let k = 0; k + 1 < stops.length; k++) {
      const a = stops[k] + 1,
        b = stops[k + 1] - 1
      if (b >= a && r() < 0.22) cut(a, y, b, y)
    }
  }
  // Alleys: a house knocked through between two streets.
  for (let n = int(r, 2, 4), tries = 0; n > 0 && tries < 60; tries++) {
    const x = int(r, 0, COLS - 1),
      y = int(r, 0, ROWS - 1)
    if (grid[idx(x, y)] !== HOUSE) continue
    const ns = walkable(grid, x, y - 1) && walkable(grid, x, y + 1)
    const ew = walkable(grid, x - 1, y) && walkable(grid, x + 1, y)
    if (ns || ew) {
      grid[idx(x, y)] = STREET
      n--
    }
  }
  // A square, two by two.
  for (let tries = 0; tries < 30; tries++) {
    const x = int(r, 0, COLS - 2),
      y = int(r, 1, ROWS - 3)
    const cells = [idx(x, y), idx(x + 1, y), idx(x, y + 1), idx(x + 1, y + 1)]
    const houses = cells.filter((i) => grid[i] === HOUSE).length
    if (houses >= 2 && houses <= 3) {
      for (const i of cells) grid[i] = STREET
      break
    }
  }
  // Often a canal: one row of houses gives way to water, which the wind
  // crosses but nobody can walk on. Where a street meets it, there's a bridge.
  let canal = null
  if (r() < 0.55) {
    const options = []
    for (let y = 2; y < ROWS - 2; y++) {
      const houses = [...Array(COLS).keys()].filter((x) => grid[idx(x, y)] === HOUSE).length
      if (houses >= 5) options.push(y)
    }
    if (options.length) {
      canal = pick(r, options)
      for (let x = 0; x < COLS; x++) if (grid[idx(x, canal)] === HOUSE) grid[idx(x, canal)] = WATER
    }
  }
  return { grid, canal }
}

// Every street the lamplighter can reach from `start`, with its distance.
export function distances(grid, start) {
  const dist = new Int16Array(COLS * ROWS).fill(-1)
  const q = [start]
  dist[idx(...start)] = 0
  for (let k = 0; k < q.length; k++) {
    const [x, y] = q[k]
    for (const [dx, dy] of Object.values(DIRS)) {
      const nx = x + dx,
        ny = y + dy
      if (!walkable(grid, nx, ny) || dist[idx(nx, ny)] >= 0) continue
      dist[idx(nx, ny)] = dist[idx(x, y)] + 1
      q.push([nx, ny])
    }
  }
  return dist
}

function placeLamps(r, grid, start, dist) {
  const town = { grid }
  const open = []
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++) {
      if (dist[idx(x, y)] < 1) continue
      // Lamps the wind can reach are the interesting ones.
      let exposed = 0
      for (const from of SIDES) {
        const i = from === 'w' || from === 'e' ? y : x
        if (reach(town, { from, i }).cells.some(([cx, cy]) => cx === x && cy === y)) exposed++
      }
      if (exposed) open.push({ x, y, w: exposed + r() * 1.5 })
    }
  open.sort((a, b) => b.w - a.w)
  const lamps = []
  // Spread them out: no two lamps side by side or corner to corner.
  for (const c of open) {
    if (lamps.length >= LAMPS) break
    if (lamps.some((l) => Math.max(Math.abs(l[0] - c.x), Math.abs(l[1] - c.y)) < 2)) continue
    if (c.x === start[0] && c.y === start[1]) continue
    lamps.push([c.x, c.y])
  }
  return lamps
}

// The wind's rounds: which gusts blow after each turn. It prevails from one
// side for a while, then swings round. Gusts only ever blow down lines with a
// lamp to put out, and the same line never blows twice running.
function windRounds(r, town) {
  const useful = []
  for (const from of SIDES) {
    const n = from === 'w' || from === 'e' ? ROWS : COLS
    for (let i = 0; i < n; i++) {
      const g = { from, i }
      const hits = reach(town, g).cells.filter(([x, y]) => town.lampAt[idx(x, y)] >= 0).length
      if (hits) useful.push({ ...g, hits })
    }
  }
  const rounds = []
  let prevailing = pick(r, SIDES),
    last = []
  for (let t = 1; t <= NIGHT; t++) {
    if (t > 1 && (t - 1) % 9 === 0) {
      // The wind backs or veers a quarter turn.
      const k = SIDES.indexOf(prevailing)
      prevailing = SIDES[(k + (r() < 0.5 ? 1 : 3)) % 4]
    }
    // Calm at dusk, then gusts now and then, more often towards dawn.
    const roll = r()
    const n = t <= 2 ? 0 : t <= 12 ? +(roll < 0.3) : t <= 24 ? +(roll < 0.5) : roll < 0.1 ? 2 : +(roll < 0.65)
    const out = []
    for (let k = 0; k < n; k++) {
      const fresh = useful.filter((g) => !out.some((o) => o.from === g.from && o.i === g.i) && !last.some((o) => o.from === g.from && o.i === g.i))
      if (!fresh.length) break
      const main = fresh.filter((g) => g.from === prevailing)
      const pool = main.length && r() < 0.75 ? main : fresh
      let total = pool.reduce((s, g) => s + g.hits, 0),
        roll = r() * total
      let chosen = pool[pool.length - 1]
      for (const g of pool) {
        roll -= g.hits
        if (roll < 0) {
          chosen = g
          break
        }
      }
      out.push({ from: chosen.from, i: chosen.i })
    }
    rounds.push(out)
    last = out
  }
  return { rounds, useful: useful.length }
}

// Wet Wednesday: two showers drift across the town, a tile a turn. Any lamp
// under one goes out at the end of the turn, unless she's standing at it.
function showers(r) {
  const out = []
  for (const start of [8, 21]) {
    const across = r() < 0.5
    const dir = r() < 0.5 ? 1 : -1
    const lane = across ? int(r, 0, ROWS - 2) : int(r, 0, COLS - 2)
    const span = across ? COLS : ROWS
    // Enters from off the town and leaves the other side.
    const path = []
    for (let k = 0; k <= span + 1; k++) {
      const p = dir > 0 ? k - 1 : span - 1 - k
      path.push(across ? [p, lane] : [lane, p])
    }
    out.push({ start, path, w: 2, h: 2 })
  }
  return out
}

// Where each shower is during turn t (1-based), as [x, y] of its top-left, or null.
export function showerAt(s, t) {
  const k = t - s.start
  return k >= 0 && k < s.path.length ? s.path[k] : null
}
export function rainCells(town, t) {
  const out = []
  for (const s of town.showers) {
    const at = showerAt(s, t)
    if (!at) continue
    for (let dy = 0; dy < s.h; dy++) for (let dx = 0; dx < s.w; dx++) if (inside(at[0] + dx, at[1] + dy)) out.push([at[0] + dx, at[1] + dy])
  }
  return out
}

export function makeTown(seed) {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(seed)) ? String(seed) : null
  const r = rng('lamplighter:' + seed)
  const special = day ? specialOn('lamplighter', day) : null
  for (let attempt = 0; attempt < 200; attempt++) {
    const { grid, canal } = carveTown(r)
    // She sets out from her lodge on the bottom street, as near the middle as can be.
    let start = null
    for (let y = ROWS - 1; y >= 0 && !start; y--) {
      const xs = [...Array(COLS).keys()].filter((x) => grid[idx(x, y)] === STREET).sort((a, b) => Math.abs(a - (COLS - 1) / 2) - Math.abs(b - (COLS - 1) / 2))
      if (xs.length) start = [xs[0], y]
    }
    if (!start || start[1] < ROWS - 2) continue
    const dist = distances(grid, start)
    // Streets she can't get to are built over.
    for (let i = 0; i < grid.length; i++) if (grid[i] === STREET && dist[i] < 0) grid[i] = HOUSE
    const streets = grid.filter((c) => c === STREET).length
    if (streets < 22 || streets > 44) continue
    const lamps = placeLamps(r, grid, start, dist)
    if (lamps.length < LAMPS) continue
    const lampAt = new Int8Array(COLS * ROWS).fill(-1)
    lamps.forEach(([x, y], i) => (lampAt[idx(x, y)] = i))
    const town = { seed: String(seed), day, name: pick(r, NAMES), grid, canal, start, lamps, lampAt, special, showers: [] }
    const wind = windRounds(r, town)
    if (wind.useful < 6) continue
    town.gusts = wind.rounds
    if (special) town.showers = showers(r)
    // A look for each house: roof colour and chimney, from the same seed.
    town.looks = Array.from(grid, () => Math.floor(r() * 1000))
    return town
  }
  throw new Error('no town for ' + seed)
}

// The gusts due after turn t (1-based), or none once the night is over.
export const gustsFor = (town, t) => (t >= 1 && t <= NIGHT ? town.gusts[t - 1] : [])
export const isStreet = (town, x, y) => walkable(town.grid, x, y)
