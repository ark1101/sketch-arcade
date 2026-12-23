// The town in daylight colours, painted once: cobbles and pavements, terraces
// with fronts, windows and chimneys, the canal, the fields and trees round the
// edge. What hour it is, and where the lamps throw their light, is laid over it
// afterwards (light.js). Also the things that stand on it: lamp posts, the
// wind's signs and the rain clouds.
import { makeCanvas, ctx2d, R, h3, shade, dither, drawText } from './pixel.js'
import { COLS, ROWS, TILE, OX, OY, AW, AH, HOUSE, WATER, idx, inside } from './town.js'

export const PAL = {
  ink: '#07060d',
  street: '#8f8c98',
  sett: ['#827f8c', '#8f8c98', '#8f8c98', '#9a97a3', '#a19da6'],
  joint: '#76737f',
  pave: '#aba7af',
  kerb: '#6a6775',
  grass: '#4b6b4c',
  grassDark: '#3e5b44',
  grassHi: '#5f8156',
  hedge: '#36543f',
  hedgeHi: '#4f7a4c',
  trunk: '#5a4332',
  water: '#3b6796',
  waterLo: '#305680',
  waterHi: '#6b9ac6',
  bank: '#9a96a0',
  bankLo: '#6c6977',
  plank: '#a67c50',
  plankLo: '#7a5838',
  rail: '#c79a64',
  glass: '#2b3350',
  flame: '#fff7d0',
  warm: '#ffd36b',
  ember: '#e2963c',
  wind: '#bfe6ff',
  windLo: '#7ea6c6',
  step: '#fff2b8',
}

// [tiles, the lit slope, the shaded edge]
const ROOFS = [
  ['#a85a44', '#c67658', '#7c3e30'],
  ['#5f6c8e', '#7b89ac', '#444f6c'],
  ['#617f58', '#7d9c6e', '#465e40'],
  ['#86607c', '#a57b98', '#62445a'],
  ['#96794f', '#b69769', '#6e5838'],
]
// [plaster, its shade, timbers or trim]
const WALLS = [
  ['#d8c7a2', '#a8966f', '#6b4a34'],
  ['#b5705a', '#8a5040', '#e0d2b6'],
  ['#a9b2c4', '#7d879c', '#4a5270'],
  ['#d3a566', '#a37a42', '#5f3f28'],
  ['#cfd0c4', '#9b9d92', '#58483a'],
]
const DOORS = ['#7c3f34', '#3f6a5c', '#4a5a8a', '#8a6a34']

// How much of a house's tile is its front wall, where it faces the street below.
export const WALL = 11

export const px = (x) => OX + x * TILE
export const py = (y) => OY + y * TILE
export const tileCenter = (x, y) => [px(x) + TILE / 2, py(y) + TILE / 2]

// What a pixel is part of, which is all the light needs to know.
export const GROUND = 0,
  ROOF = 1,
  FRONT = 2,
  CANAL = 3
export function surfaceAt(town, x, y) {
  const tx = Math.floor((x - OX) / TILE),
    ty = Math.floor((y - OY) / TILE)
  if (!inside(tx, ty)) return GROUND
  const cell = town.grid[idx(tx, ty)]
  if (cell === WATER) return CANAL
  if (cell !== HOUSE) return GROUND
  return hasFront(town, tx, ty) && y - py(ty) >= TILE - WALL ? FRONT : ROOF
}
const isHouse = (town, x, y) => inside(x, y) && town.grid[idx(x, y)] === HOUSE
const hasFront = (town, x, y) => isHouse(town, x, y) && !isHouse(town, x, y + 1)

// ---------- streets ----------

function cobbles(g, town, x, y) {
  const x0 = px(x),
    y0 = py(y)
  R(g, x0, y0, TILE, TILE, PAL.joint)
  // Setts five wide and three deep, every other course shifted. They run on
  // from tile to tile, so a street is one surface.
  for (let sy = y0 - ((((y0 - OY) % 4) + 4) % 4); sy < y0 + TILE; sy += 4) {
    const off = (sy >> 2) % 2 ? 3 : 0
    for (let sx = x0 - 6 + off; sx < x0 + TILE; sx += 6) {
      const n = h3(sx, sy, 3)
      const l = Math.max(x0, sx),
        r = Math.min(x0 + TILE, sx + 5)
      if (r <= l) continue
      R(g, l, sy, r - l, 3, PAL.sett[Math.floor(n * PAL.sett.length)])
      if (n > 0.72) R(g, l, sy, r - l, 1, shade(PAL.sett[4], 0.12))
    }
  }
  // A pavement along every wall, and the shadow the wall drops on it.
  const wall = (dx, dy) => isHouse(town, x + dx, y + dy)
  if (wall(-1, 0)) {
    R(g, x0, y0, 4, TILE, PAL.pave)
    R(g, x0 + 4, y0, 1, TILE, PAL.kerb)
    R(g, x0, y0, 2, TILE, PAL.kerb)
  }
  if (wall(1, 0)) {
    R(g, x0 + TILE - 4, y0, 4, TILE, PAL.pave)
    R(g, x0 + TILE - 5, y0, 1, TILE, PAL.kerb)
  }
  if (wall(0, -1)) {
    R(g, x0, y0, TILE, 4, PAL.pave)
    R(g, x0, y0 + 4, TILE, 1, PAL.kerb)
    R(g, x0, y0, TILE, 1, PAL.kerb)
    for (let k = 6; k < TILE; k += 7) R(g, x0 + k, y0 + 1, 1, 3, shade(PAL.pave, -0.15))
  }
  if (wall(0, 1)) {
    R(g, x0, y0 + TILE - 3, TILE, 3, PAL.pave)
    R(g, x0, y0 + TILE - 4, TILE, 1, PAL.kerb)
  }
  // Corner stones where two walls meet the crossing.
  for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    if (!wall(dx, dy) || wall(dx, 0) || wall(0, dy)) continue
    R(g, dx < 0 ? x0 : x0 + TILE - 4, dy < 0 ? y0 : y0 + TILE - 3, 4, dy < 0 ? 4 : 3, PAL.pave)
  }
}

function canal(g, town, x, y) {
  const x0 = px(x),
    y0 = py(y)
  R(g, x0, y0, TILE, TILE, PAL.water)
  for (let k = 0; k < 8; k++) {
    const wx = x0 + Math.floor(h3(x, y, k) * (TILE - 6)),
      wy = y0 + 5 + Math.floor(h3(y, x, k + 9) * (TILE - 10))
    R(g, wx, wy, 3 + (k % 3), 1, k % 3 ? PAL.waterLo : PAL.waterHi)
  }
  const dry = (dy) => !inside(x, y + dy) || town.grid[idx(x, y + dy)] !== WATER
  if (dry(-1)) {
    R(g, x0, y0, TILE, 3, PAL.bankLo)
    R(g, x0, y0, TILE, 1, PAL.bank)
    R(g, x0, y0 + 3, TILE, 2, PAL.waterLo)
  }
  if (dry(1)) {
    R(g, x0, y0 + TILE - 3, TILE, 3, PAL.bank)
    for (let k = 4; k < TILE; k += 7) R(g, x0 + k, y0 + TILE - 3, 1, 3, PAL.bankLo)
  }
}

// A narrowboat, moored where there's room for one.
function boat(g, x0, y0, hull) {
  R(g, x0 + 1, y0 + 1, 30, 9, PAL.ink)
  R(g, x0, y0 + 3, 34, 5, PAL.ink)
  R(g, x0 + 2, y0 + 2, 28, 7, hull)
  R(g, x0 + 1, y0 + 4, 32, 3, hull)
  R(g, x0 + 2, y0 + 8, 28, 1, shade(hull, -0.35))
  R(g, x0 + 6, y0 + 1, 19, 6, PAL.ink)
  R(g, x0 + 7, y0 + 1, 17, 5, '#c9b48e')
  R(g, x0 + 7, y0 + 1, 17, 1, '#e4d3ae')
  R(g, x0 + 21, y0 - 1, 2, 3, '#4a4250')
}

function bridge(g, x, y, railW, railE) {
  const x0 = px(x),
    y0 = py(y)
  R(g, x0, y0, TILE, TILE, PAL.water)
  R(g, x0 + (railW ? 2 : 0), y0, TILE - (railW ? 2 : 0) - (railE ? 2 : 0), TILE, PAL.plank)
  for (let yy = y0 + 3; yy < y0 + TILE; yy += 4) {
    R(g, x0 + (railW ? 2 : 0), yy, TILE - (railW ? 2 : 0) - (railE ? 2 : 0), 1, PAL.plankLo)
    const nail = Math.floor(h3(x0, yy) * 16) + 6
    R(g, x0 + nail, yy - 2, 1, 1, PAL.plankLo)
  }
  const rail = (rx) => {
    R(g, rx - 1, y0, 4, TILE, PAL.ink)
    R(g, rx, y0, 2, TILE, PAL.rail)
    for (const yy of [2, 13, 24]) R(g, rx - 1, y0 + yy, 4, 3, PAL.rail), R(g, rx - 1, y0 + yy + 3, 4, 1, PAL.plankLo)
  }
  if (railW) rail(x0 + 1)
  if (railE) rail(x0 + TILE - 3)
}

// ---------- houses ----------

// Which house a tile belongs to. A row of houses is a terrace, cut into one,
// two or three tiles at a time; a lone column runs up and down instead.
function houseOf(town, x, y) {
  const row = isHouse(town, x - 1, y) || isHouse(town, x + 1, y)
  const across = row || !(isHouse(town, x, y - 1) || isHouse(town, x, y + 1))
  let ax = x,
    ay = y
  if (across) while (isHouse(town, ax - 1, y) && town.looks[idx(ax, y)] % 5 > 1) ax--
  else while (isHouse(town, x, ay - 1) && !isHouse(town, x - 1, ay - 1) && !isHouse(town, x + 1, ay - 1)) ay--
  const look = town.looks[idx(ax, ay)]
  return { across, first: across ? ax === x : ay === y, look, roof: ROOFS[look % ROOFS.length], wall: WALLS[(look >> 4) % WALLS.length] }
}

function house(g, town, x, y, out) {
  const x0 = px(x),
    y0 = py(y)
  const { across, first, look: hl, roof, wall } = houseOf(town, x, y)
  const look = town.looks[idx(x, y)]
  const [base, hi, lo] = roof
  const front = hasFront(town, x, y)
  const open = (dx, dy) => !isHouse(town, x + dx, y + dy)
  const l = x0,
    r = x0 + TILE,
    b = y0 + (front ? TILE - WALL : TILE)
  if (across) {
    const mid = y0 + Math.round((b - y0) / 2)
    R(g, l, y0, TILE, mid - y0, base)
    R(g, l, mid, TILE, b - mid, hi)
    // Courses of tiles, lapped like fish scales.
    for (let yy = y0 + 2; yy < b; yy += 3)
      for (let xx = l + ((yy - y0) % 2 ? 0 : 2); xx < r; xx += 4) R(g, xx, yy, 2, 1, yy < mid ? lo : base)
    R(g, l, mid - 1, TILE, 2, shade(hi, 0.25))
    R(g, l, mid + 1, TILE, 1, lo)
    if (first && !open(-1, 0)) {
      // The wall between two houses stands proud of the roof.
      R(g, l, y0, 1, b - y0, lo)
      R(g, l + 1, y0, 1, b - y0, shade(hi, 0.35))
    }
  } else {
    const mid = x0 + TILE / 2
    R(g, l, y0, mid - l, b - y0, hi)
    R(g, mid, y0, r - mid, b - y0, base)
    for (let xx = l + 2; xx < r; xx += 3)
      for (let yy = y0 + ((xx - l) % 2 ? 0 : 2); yy < b; yy += 4) R(g, xx, yy, 1, 2, xx < mid ? base : lo)
    R(g, mid - 1, y0, 2, b - y0, shade(hi, 0.25))
    if (first && !open(0, -1)) R(g, l, y0, TILE, 1, lo)
  }
  // Edges that show: ink outside, a lit rim inside.
  if (open(0, -1)) {
    R(g, l, y0, TILE, 1, PAL.ink)
    R(g, l, y0 + 1, TILE, 1, shade(base, 0.2))
  }
  if (front) {
    const [plaster, dark, trim] = wall
    const t = b
    R(g, l, t, TILE, WALL, plaster)
    R(g, l, t - 1, TILE, 1, lo)
    R(g, l, t, TILE, 2, dark) // under the eaves
    R(g, l, t + WALL - 1, TILE, 1, shade(dark, -0.35))
    if ((hl >> 4) % WALLS.length !== 1) for (const xx of [0, TILE - 1]) R(g, l + xx, t + 2, 1, WALL - 3, trim)
    else for (let yy = t + 3; yy < t + WALL - 1; yy += 2) for (let xx = l + ((yy - t) % 4 ? 0 : 2); xx < r; xx += 4) R(g, xx, yy, 2, 1, dark)
    const pane = (xx, w) => {
      R(g, xx - 1, t + 2, w + 2, 7, trim)
      R(g, xx, t + 3, w, 5, PAL.glass)
      R(g, xx, t + 3, 1, 1, '#56648e')
      out.windows.push({ x: xx, y: t + 3, w, h: 5 })
    }
    const door = (xx) => {
      R(g, xx - 1, t + 2, 8, WALL - 2, trim)
      R(g, xx, t + 3, 6, WALL - 4, DOORS[look % DOORS.length])
      R(g, xx + 1, t + 4, 4, 2, PAL.glass)
      R(g, xx + 4, t + 7, 1, 1, PAL.warm)
      out.windows.push({ x: xx + 1, y: t + 4, w: 4, h: 2 })
    }
    const style = look % 5
    if (style === 0) {
      // A shop: one wide window under a striped awning.
      pane(x0 + 5, 12)
      for (let k = 0; k < 16; k++) R(g, x0 + 3 + k, t, 1, 4, (k >> 1) % 2 ? '#f0e4cc' : DOORS[(look >> 3) % DOORS.length])
      R(g, x0 + 3, t + 4, 16, 1, dark)
      door(x0 + 20)
    } else if (style < 3) {
      door(x0 + 4)
      pane(x0 + 15, 8)
    } else {
      pane(x0 + 4, 7)
      pane(x0 + 17, 7)
    }
  } else if (look % 5 < 3) {
    // No front to look at, so a skylight or two.
    const at = [[x0 + 5 + (look % 5), y0 + 5], [x0 + 16 + (look % 5), y0 + 19]].slice(0, 1 + (look % 2))
    for (const [sx, sy] of at) {
      R(g, sx - 1, sy - 1, 7, 6, lo)
      R(g, sx, sy, 5, 4, PAL.glass)
      R(g, sx, sy, 1, 1, '#56648e')
      out.windows.push({ x: sx, y: sy, w: 5, h: 4 })
    }
  }
  if (open(-1, 0)) {
    R(g, l, y0, 1, TILE, PAL.ink)
    R(g, l + 1, y0 + 1, 1, b - y0 - 1, shade(hi, 0.2))
  }
  if (open(1, 0)) R(g, r - 1, y0, 1, TILE, PAL.ink)
  if (look % 3 === 0) {
    const cx = x0 + 18 + (look % 5),
      cy = y0 + (front ? 1 : 9)
    R(g, cx - 1, cy - 1, 7, 9, PAL.ink)
    R(g, cx, cy, 5, 7, '#9a5a48')
    R(g, cx, cy, 5, 1, '#c98468')
    R(g, cx + 3, cy + 1, 2, 6, '#74402f')
    R(g, cx + 1, cy + 1, 3, 1, PAL.ink)
    out.chimneys.push({ x: cx + 2, y: cy - 1 })
  }
}

// ---------- the country round about ----------

function tree(g, x, y, r) {
  R(g, x - 1, y, 2, 4, PAL.trunk)
  for (let j = -r; j <= r; j++) {
    const w = Math.round(Math.sqrt(r * r - j * j))
    R(g, x - w - 1, y - r + j, w * 2 + 2, 1, PAL.ink)
  }
  for (let j = -r + 1; j < r; j++) {
    const w = Math.round(Math.sqrt((r - 1) ** 2 - j * j) || 0)
    for (let i = -w; i < w; i++) {
      const k = (i + j) / r + h3(x + i, y + j, 5) * 0.6
      R(g, x + i, y - r + j, 1, 1, k < -0.1 ? PAL.hedgeHi : k > 0.75 ? PAL.grassDark : PAL.hedge)
    }
  }
}
function fields(g, town) {
  R(g, 0, 0, AW, AH, PAL.grass)
  for (let y = 0; y < AH; y += 2)
    for (let x = 0; x < AW; x += 2) {
      const n = h3(x, y, 77)
      if (n > 0.93) R(g, x, y, 1, 2, PAL.grassHi)
      else if (n < 0.1) R(g, x, y, 2, 1, PAL.grassDark)
    }
  // A hedge behind every house at the edge of town. The gaps are the ways the
  // wind can come in, and the canal runs on across the fields.
  const top = OY - 1,
    left = OX - 1,
    right = OX + COLS * TILE,
    foot = OY + ROWS * TILE
  const hedge = (x, y, w, h) => {
    R(g, x, y, w, h, PAL.ink)
    for (let j = 0; j < h - 1; j++) for (let i = 0; i < w; i++) R(g, x + i, y + j, 1, 1, h3(x + i, y + j, 9) > 0.6 ? PAL.hedgeHi : PAL.hedge)
  }
  const wild = []
  for (let x = 0; x < COLS; x++) {
    if (isHouse(town, x, 0)) hedge(px(x), top - 4, TILE, 5), wild.push([px(x) + 6 + (town.looks[x] % 14), top - 6])
    if (isHouse(town, x, ROWS - 1)) hedge(px(x), foot, TILE, 4), wild.push([px(x) + 6 + (town.looks[x] % 14), foot + 15])
  }
  for (let y = 0; y < ROWS; y++) {
    if (isHouse(town, 0, y)) hedge(left - 3, py(y), 4, TILE), wild.push([9, py(y) + 14 + (town.looks[idx(0, y)] % 10)])
    if (isHouse(town, COLS - 1, y)) hedge(right, py(y), 4, TILE), wild.push([right + 13, py(y) + 14 + (town.looks[idx(COLS - 1, y)] % 10)])
    if (y !== town.canal) continue
    for (const [x, w, edge] of [[0, OX, 0], [right, AW - right, COLS - 1]])
      if (town.grid[idx(edge, y)] === WATER) {
        R(g, x, py(y), w, TILE, PAL.water)
        R(g, x, py(y), w, 3, PAL.grassDark)
        R(g, x, py(y) + TILE - 2, w, 2, PAL.hedge)
        for (let k = 0; k < 5; k++) R(g, x + Math.floor(h3(x, k) * (w - 5)), py(y) + 6 + k * 4, 4, 1, k % 2 ? PAL.waterHi : PAL.waterLo)
      }
  }
  return wild.concat([[9, 15], [AW - 10, 14], [8, AH - 8], [AW - 9, AH - 9]])
}

// Everything that never moves. Also where the windows and chimneys are, which
// the evening brings to life.
export function paintTown(town) {
  const base = makeCanvas(AW, AH)
  const g = ctx2d(base)
  const out = { base, windows: [], chimneys: [], boat: null }
  const wild = fields(g, town)
  R(g, OX - 1, OY - 1, COLS * TILE + 2, ROWS * TILE + 2, PAL.kerb)
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++) {
      const cell = town.grid[idx(x, y)]
      if (cell === HOUSE) continue
      const wet = (dx) => inside(x + dx, y) && town.grid[idx(x + dx, y)] === WATER
      if (cell === WATER) canal(g, town, x, y)
      else if (town.canal === y && (wet(-1) || wet(1))) bridge(g, x, y, wet(-1), wet(1))
      else cobbles(g, town, x, y)
    }
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (isHouse(town, x, y)) house(g, town, x, y, out)
  for (const [x, y] of wild) tree(g, x, y, 5 + Math.floor(h3(x, y) * 3))
  if (town.canal != null) {
    const y = town.canal
    for (let x = 0; x + 1 < COLS; x++)
      if (town.grid[idx(x, y)] === WATER && town.grid[idx(x + 1, y)] === WATER) {
        const at = [px(x) + 10, py(y) + 11]
        boat(g, ...at, DOORS[town.looks[idx(x, y)] % DOORS.length])
        for (const k of [9, 14]) out.windows.push({ x: at[0] + k, y: at[1] + 3, w: 3, h: 2 })
        break
      }
  }
  // Her doorstep, where she sets out.
  const [cx, cy] = tileCenter(...town.start)
  R(g, cx - 7, cy + 7, 14, 6, PAL.kerb)
  R(g, cx - 6, cy + 8, 12, 4, '#a85a44')
  for (let k = -5; k < 6; k += 2) R(g, cx + k, cy + 9, 1, 2, '#d3a566')
  return out
}

// ---------- lamp posts ----------

const LANTERN = ['....k....', '...kik...', '..kiiik..', '.kkkkkkk.', '.kgghggk.', '.kgghggk.', '.kgghggk.', '..kgggk..', '...kkk...']
// Where the light comes from, measured from the middle of the lamp's tile.
export const LAMP_UP = 9

// A post on its tile. `power` is 0 for dark to 1 for burning; `lean` is the way
// the wind is about to push the flame, or null.
export function lampPost(g, cx, cy, power, t, lean = null) {
  const top = cy - 14
  const lit = power > 0
  const weak = lean && Math.floor(t * 7 + cx) % 2 // guttering
  // The base and the post, with an edge that catches the moon or the flame.
  R(g, cx - 4, cy + 9, 8, 3, PAL.ink)
  R(g, cx - 3, cy + 9, 6, 1, lit ? '#b98a54' : '#7985ab')
  R(g, cx - 2, cy - 6, 4, 15, PAL.ink)
  R(g, cx - 1, cy - 6, 1, 15, '#39415f')
  R(g, cx, cy - 6, 1, 15, lit ? '#c4935a' : '#8a96bd')
  R(g, cx - 3, cy + 1, 6, 1, PAL.ink)
  const c = lit
    ? { k: PAL.ink, i: '#a87b4a', g: weak ? PAL.ember : '#ffcf6a', h: weak ? PAL.warm : PAL.flame }
    : { k: PAL.ink, i: '#5f6b92', g: '#4d5a86', h: '#93a5d6' }
  LANTERN.forEach((row, j) => {
    for (let i = 0; i < 9; i++) if (row[i] !== '.') R(g, cx - 4 + i, top + j, 1, 1, c[row[i]])
  })
  if (!lit) return
  const flick = Math.floor(t * 9 + cx * 3) % 4
  if (lean) {
    // The flame streams out of the lantern, away from the wind.
    for (let k = 1; k <= 4; k++) R(g, cx + lean[0] * k * 2 - 1, top + 5 + lean[1] * k * 2, 2, k < 3 ? 2 : 1, k < 3 ? PAL.warm : PAL.ember)
  } else R(g, cx - 1 + (flick === 1 ? 1 : 0), top + (flick === 2 ? 3 : 4), 1, 1, '#ffffff')
}

// ---------- the wind's signs ----------

const WAY = { w: [1, 0], e: [-1, 0], n: [0, 1], s: [0, -1] }
export const wayOf = (from) => WAY[from]

// A numbered sign in the margin, where a gust will come in, with arrows the way
// it blows. The number is how many turns off it is: 1 is after this step (bright,
// and its arrows run), 2 is after the next (hollow and still).
export function windSign(g, from, i, turns, t) {
  const [dx, dy] = WAY[from]
  const x = dx ? (dx > 0 ? 6 : AW - 7) : px(i) + TILE / 2,
    y = dy ? (dy > 0 ? 6 : AH - 7) : py(i) + TILE / 2
  signAt(g, x, y, [dx, dy], turns, t)
}
export function signAt(g, sx, sy, [dx, dy], turns, t) {
  const soon = turns === 1
  signBox(g, sx, sy, turns, soon)
  const bob = soon ? Math.floor(t * 5) % 2 : 0
  for (let k = 0; k < (soon ? 2 : 1); k++) {
    const colour = soon ? ((Math.floor(t * 5) + k) % 2 ? '#ffffff' : PAL.wind) : PAL.windLo
    for (const [c, fat] of [[PAL.ink, 1], [colour, 0]])
      for (let s = -4; s <= 4; s++) {
        const d = 12 + k * 6 + bob - Math.abs(s)
        const x = dx ? sx + dx * d : sx + s,
          y = dy ? sy + dy * d : sy + s
        if (fat) R(g, x - 1, y - 1, 3, 3, c)
        else R(g, x, y, 1, 1, c), R(g, x - dx, y - dy, 1, 1, c)
      }
  }
}
export function signBox(g, x, y, n, soon) {
  R(g, x - 5, y - 5, 11, 11, PAL.ink)
  R(g, x - 4, y - 4, 9, 9, soon ? PAL.wind : PAL.windLo)
  if (!soon) R(g, x - 3, y - 3, 7, 7, '#131a33')
  drawText(g, String(n), x, y - 2, soon ? PAL.ink : PAL.wind, { center: true })
}

// ---------- rain ----------

const PUFFS = [[2, 9, 9], [11, 5, 12], [24, 3, 13], [37, 6, 11], [47, 10, 8]]
// A cloud over the two by two tiles it will soak, its top-left tile at (x0, y0).
export function rainCloud(g, x0, y0, t) {
  const W = 2 * TILE
  for (let k = 0; k < 34; k++) {
    const rx = x0 + 2 + Math.floor(h3(k, 1, 5) * (W - 4)),
      fall = (h3(k, 2, 5) + t * (1.6 + h3(k, 3) * 0.5)) % 1,
      ry = y0 + 12 + Math.floor(fall * (W - 14))
    if (fall > 0.9) R(g, rx - 1, ry + 2, 3, 1, '#cfe3f6')
    else R(g, rx, ry, 1, 4, k % 3 ? '#8fb2da' : '#cfe3f6')
  }
  for (const [c, d] of [[PAL.ink, 1], ['#59627f', 0]]) for (const [i, j, w] of PUFFS) R(g, x0 + i - d, y0 - 4 + j - d, w + d * 2, 15 - j + d * 2, c), R(g, x0 + i + 1 - d, y0 - 5 + j - d, w - 2 + d * 2, 1, c)
  for (const [i, j, w] of PUFFS) R(g, x0 + i + 1, y0 - 4 + j, w - 3, 2, '#8d98b8'), R(g, x0 + i + 2, y0 - 5 + j, w - 5, 1, '#aab4d0')
  for (let k = 0; k < W - 4; k++) if (dither(k, 0) < 0.5) R(g, x0 + 2 + k, y0 + 9, 1, 2, '#454d68')
}
