// The town's pixel art: cobbles, roofs, the canal and its bridges, the
// fields round the edge (all painted once into a ground layer), and the
// sprites that move: lamps, the lamplighter, puffs of smoke and the rain.
import { makeCanvas, ctx2d, R, h3, shade, dither } from './pixel.js'
import { COLS, ROWS, TILE, OX, OY, AW, AH, HOUSE, WATER, idx, inside } from './town.js'

export const PAL = {
  field: '#0f1a1c',
  fieldDark: '#0a1214',
  grass: '#1b2c26',
  cobble: '#4a5068',
  cobbleHi: '#5a617c',
  cobbleLo: '#353a4e',
  mortar: '#2a2e3e',
  water: '#1a3352',
  waterHi: '#2c5279',
  bank: '#5d5a62',
  plank: '#6b5038',
  plankLo: '#4b3826',
  rail: '#8a6a48',
  ink: '#07060d',
  glass: '#39415a',
  flame: '#fff2b8',
  warm: '#ffd36b',
  coat: '#2f5a4a',
  coatLo: '#20403a',
  skin: '#e8c49a',
  cap: '#2b2a3e',
  pole: '#9a7a52',
  wind: '#bfe6ff',
}

const ROOFS = [
  ['#8a4b3a', '#a65d46', '#6a3628'],
  ['#4a5470', '#5c6886', '#363e56'],
  ['#4f6a4a', '#62805a', '#3a5036'],
  ['#6a4a62', '#80597a', '#4e3448'],
  ['#7a6448', '#927a58', '#5c4a34'],
]

const px = (x) => OX + x * TILE
const py = (y) => OY + y * TILE
export const tileCenter = (x, y) => [px(x) + TILE / 2, py(y) + TILE / 2]

function cobbles(g, x0, y0, seed) {
  R(g, x0, y0, TILE, TILE, PAL.mortar)
  // Staggered setts, each a little different.
  for (let row = 0; row < TILE / 4; row++) {
    const off = row % 2 ? 2 : 0
    for (let col = -1; col < TILE / 4 + 1; col++) {
      const sx = x0 + col * 4 + off,
        sy = y0 + row * 4
      const n = h3(sx, sy, seed)
      const c = n < 0.25 ? PAL.cobbleLo : n > 0.8 ? PAL.cobbleHi : PAL.cobble
      const l = Math.max(x0, sx),
        r = Math.min(x0 + TILE, sx + 3)
      if (r > l) {
        R(g, l, sy, r - l, 3, c)
        if (n > 0.6 && sx + 1 >= x0 && sx + 1 < x0 + TILE) R(g, sx + 1, sy, 1, 1, shade(c, 0.15))
      }
    }
  }
}
function roof(g, x, y, town) {
  const x0 = px(x),
    y0 = py(y)
  const look = town.looks[idx(x, y)]
  // Neighbouring houses share a roof, so terraces read as one building.
  const house = (dx, dy) => inside(x + dx, y + dy) && town.grid[idx(x + dx, y + dy)] === HOUSE
  const runEW = house(-1, 0) || house(1, 0),
    runNS = house(0, -1) || house(0, 1)
  const across = runEW || !runNS
  // A terrace takes one colour: the colour of its first tile.
  let ax = x,
    ay = y
  if (across) while (house(ax - x - 1, 0)) ax--
  else while (house(0, ay - y - 1)) ay--
  const [base, hi, lo] = ROOFS[town.looks[idx(ax, ay)] % ROOFS.length]
  R(g, x0, y0, TILE, TILE, PAL.ink)
  const inset = (dx, dy) => (house(dx, dy) ? 0 : 1)
  const l = x0 + inset(-1, 0),
    r = x0 + TILE - inset(1, 0),
    t = y0 + inset(0, -1),
    b = y0 + TILE - inset(0, 1)
  R(g, l, t, r - l, b - t, base)
  if (across) {
    const mid = y0 + TILE / 2
    R(g, l, t, r - l, mid - t, hi)
    R(g, l, mid, r - l, b - mid, base)
    R(g, l, mid - 1, r - l, 2, shade(hi, 0.2))
    // Tile courses.
    for (let yy = t + 3; yy < b; yy += 3) if (Math.abs(yy - mid) > 1) for (let xx = l + ((yy / 3) % 2 ? 0 : 2); xx < r; xx += 4) R(g, xx, yy, 2, 1, yy < mid ? base : lo)
    R(g, l, b - 1, r - l, 1, lo)
  } else {
    const mid = x0 + TILE / 2
    R(g, l, t, mid - l, b - t, hi)
    R(g, mid, t, r - mid, b - t, base)
    R(g, mid - 1, t, 2, b - t, shade(hi, 0.2))
    for (let xx = l + 3; xx < r; xx += 3) if (Math.abs(xx - mid) > 1) for (let yy = t + ((xx / 3) % 2 ? 0 : 2); yy < b; yy += 4) R(g, xx, yy, 1, 2, xx < mid ? base : lo)
    R(g, r - 1, t, 1, b - t, lo)
  }
  // A chimney now and then.
  if (look % 3 === 0) {
    const cx = x0 + 5 + (look % 13),
      cy = y0 + 4 + ((look >> 3) % 6)
    R(g, cx, cy, 5, 6, '#5a3a32')
    R(g, cx, cy, 5, 1, '#7a5248')
    R(g, cx + 1, cy + 1, 3, 2, PAL.ink)
  }
  // A skylight.
  if (look % 7 === 2) {
    const sx = x0 + 6 + (look % 9),
      sy = y0 + 6 + (look % 8)
    R(g, sx, sy, 5, 4, '#2a2a3a')
    R(g, sx + 1, sy + 1, 3, 2, '#5a6a8a')
  }
}

function water(g, x, y, t) {
  const x0 = px(x),
    y0 = py(y)
  R(g, x0, y0, TILE, TILE, PAL.water)
  for (let k = 0; k < 6; k++) {
    const wx = x0 + Math.floor(h3(x, y, k) * (TILE - 6)),
      wy = y0 + 4 + Math.floor(h3(y, x, k + 9) * (TILE - 8))
    R(g, wx, wy, 4, 1, PAL.waterHi)
  }
  // Stone banks where the canal meets the houses.
  const solid = (dx, dy) => inside(x + dx, y + dy) && t.grid[idx(x + dx, y + dy)] !== WATER
  if (solid(0, -1)) R(g, x0, y0, TILE, 2, PAL.bank)
  if (solid(0, 1)) R(g, x0, y0 + TILE - 2, TILE, 2, shade(PAL.bank, -0.3))
}

// A footbridge over the canal, with a rail on each side that has water.
function bridge(g, x, y, railW, railE) {
  const x0 = px(x),
    y0 = py(y)
  R(g, x0, y0, TILE, TILE, PAL.water)
  R(g, x0 + 2, y0, TILE - 4, TILE, PAL.plank)
  for (let yy = y0 + 3; yy < y0 + TILE; yy += 4) R(g, x0 + 2, yy, TILE - 4, 1, PAL.plankLo)
  if (railW) {
    R(g, x0 + 2, y0, 2, TILE, PAL.rail)
    R(g, x0 + 1, y0 + 1, 1, TILE - 2, PAL.plankLo)
  } else R(g, x0, y0, 2, TILE, PAL.plank)
  if (railE) {
    R(g, x0 + TILE - 4, y0, 2, TILE, PAL.rail)
    R(g, x0 + TILE - 2, y0 + 1, 1, TILE - 2, PAL.plankLo)
  } else R(g, x0 + TILE - 2, y0, 2, TILE, PAL.plank)
}

// Everything that never moves, painted once per town.
export function paintGround(town) {
  const c = makeCanvas(AW, AH)
  const g = ctx2d(c)
  // The fields and hedges round the town.
  R(g, 0, 0, AW, AH, PAL.field)
  for (let y = 0; y < AH; y++)
    for (let x = 0; x < AW; x++) {
      const n = h3(x >> 1, y >> 1, 77)
      if (n > 0.86) R(g, x, y, 1, 1, PAL.grass)
      else if (n < 0.08) R(g, x, y, 1, 1, PAL.fieldDark)
    }
  R(g, OX - 2, OY - 2, COLS * TILE + 4, ROWS * TILE + 4, '#1d2430')
  R(g, OX - 1, OY - 1, COLS * TILE + 2, ROWS * TILE + 2, PAL.ink)
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++) {
      const cell = town.grid[idx(x, y)]
      if (cell === HOUSE) roof(g, x, y, town)
      else if (cell === WATER) water(g, x, y, town)
      else if (town.canal === y) {
        const wet = (dx) => inside(x + dx, y) && town.grid[idx(x + dx, y)] === WATER
        if (wet(-1) || wet(1)) bridge(g, x, y, wet(-1), wet(1))
        else cobbles(g, px(x), py(y), 3)
      } else cobbles(g, px(x), py(y), 3)
    }
  // Her lodge: a door and a step at the start.
  const [sx, sy] = town.start
  const [cx, cy] = tileCenter(sx, sy)
  R(g, cx - 5, cy + 8, 10, 4, '#3a3040')
  R(g, cx - 3, cy + 9, 6, 2, '#5a4a52')
  return c
}

// A pool of light, dithered into hard pixels: full in the middle, then two
// softer rings. Drawn with destination-out to cut through the dark.
const pools = new Map()
export function lightPool(r) {
  if (pools.has(r)) return pools.get(r)
  const c = makeCanvas(r * 2, r * 2)
  const g = ctx2d(c)
  for (let y = 0; y < r * 2; y++)
    for (let x = 0; x < r * 2; x++) {
      const d = Math.hypot(x + 0.5 - r, y + 0.5 - r) / r
      if (d >= 1) continue
      const k = 1 - d
      const a = k > 0.55 ? 1 : k > 0.25 ? (dither(x, y) < 0.7 ? 0.85 : 0.5) : dither(x, y) < k * 2.2 ? 0.55 : 0.2
      g.fillStyle = `rgba(0,0,0,${a})`
      g.fillRect(x, y, 1, 1)
    }
  pools.set(r, c)
  return c
}

// A lamp post standing on its tile, seen from a little above. The lantern
// sits at (cx, top).
export function lampPost(g, cx, cy, lit, t) {
  const base = cy + 7
  R(g, cx - 3, base, 6, 2, '#1c1f2c')
  R(g, cx - 2, base - 1, 4, 1, '#2f3446')
  R(g, cx - 1, base - 14, 2, 14, '#2a2e40')
  R(g, cx, base - 14, 1, 14, '#3e4560')
  // The lantern.
  const top = base - 20
  R(g, cx - 3, top - 1, 6, 1, '#1c1f2c')
  R(g, cx - 2, top - 2, 4, 1, '#2a2e40')
  R(g, cx - 3, top, 6, 6, PAL.ink)
  if (lit) {
    const flick = Math.floor(t * 9 + cx) % 3
    R(g, cx - 2, top + 1, 4, 4, '#ffcf6a')
    R(g, cx - 1, top + 1, 2, 3, PAL.flame)
    if (flick === 0) R(g, cx - 1, top + 1, 1, 1, '#ffffff')
  } else {
    R(g, cx - 2, top + 1, 4, 4, PAL.glass)
    R(g, cx - 2, top + 1, 1, 1, '#5a6480')
  }
  R(g, cx - 3, top + 6, 6, 1, '#1c1f2c')
}

// The lamplighter: cap, coat, and the long pole with its little flame. `face`
// is 1 for right and -1 for left; `step` swings her legs.
export function lamplighter(g, x, y, face, step, t, shielding = false) {
  x = Math.round(x)
  y = Math.round(y)
  R(g, x - 4, y + 6, 8, 2, 'rgba(7,6,13,0.45)')
  // Legs.
  const a = step ? 1 : 0
  R(g, x - 2 - a, y + 3, 2, 4, '#1e1d2a')
  R(g, x + 1 + a, y + 3, 2, 4, '#1e1d2a')
  // Coat.
  R(g, x - 3, y - 5, 7, 9, PAL.coat)
  R(g, x - 3, y + 2, 7, 2, PAL.coatLo)
  R(g, x + (face > 0 ? -3 : 3), y - 5, 1, 9, PAL.coatLo)
  R(g, x, y - 4, 1, 6, '#c9a84a')
  // Head and cap.
  R(g, x - 2, y - 9, 5, 4, PAL.skin)
  R(g, x - 3, y - 11, 7, 3, PAL.cap)
  R(g, x + (face > 0 ? 1 : -4), y - 9, 4, 1, PAL.cap)
  R(g, x + (face > 0 ? 1 : -1), y - 8, 1, 1, PAL.ink)
  // Arms: braced against the wind, or holding the pole.
  if (shielding) {
    R(g, x - 5, y - 4, 2, 4, PAL.coat)
    R(g, x + 4, y - 4, 2, 4, PAL.coat)
  }
  // The pole, held out in front and up, and the flame at its tip.
  const tipX = x + face * 9,
    tipY = y - 16
  for (let k = 0; k <= 9; k++) R(g, Math.round(x + face * (1 + k * 0.85)), Math.round(y - 2 - k * 1.5), 1, 1, PAL.pole)
  const f = Math.floor(t * 10) % 2
  R(g, tipX - (face > 0 ? 0 : 1), tipY - 1 - f, 2, 2, '#ffcf6a')
  R(g, tipX - (face > 0 ? 0 : 1) + (face > 0 ? 0 : 1), tipY - 2 - f, 1, 1, PAL.flame)
  return [tipX, tipY]
}

// A grey cloud with rain under it, w x h tiles, its top-left at (x0, y0).
export function rainCloud(g, x0, y0, w, h, t, ghost = false) {
  const W = w * TILE,
    H = h * TILE
  g.globalAlpha = ghost ? 0.3 : 0.85
  for (let k = 0; k < 7; k++) {
    const cx = x0 + 6 + ((k * 7) % (W - 12)),
      cy = y0 + 4 + ((k * 5) % 10)
    R(g, cx - 6, cy - 3, 12, 7, k % 2 ? '#5a6278' : '#6a7290')
  }
  if (!ghost)
    for (let k = 0; k < 18; k++) {
      const rx = x0 + Math.floor(h3(k, 1, 5) * W),
        ry = y0 + 12 + Math.floor((h3(k, 2, 5) * (H - 12) + t * 60) % (H - 12))
      R(g, rx, ry, 1, 3, '#9fb6d8')
    }
  g.globalAlpha = 1
}

// Wind: three chevrons pointing in from the edge, at a gust's line.
export function chevrons(g, from, i, t, strong) {
  const col = strong ? PAL.wind : 'rgba(191,230,255,0.35)'
  const phase = Math.floor(t * 6) % 3
  for (let k = 0; k < 3; k++) {
    const a = strong && k === phase ? '#ffffff' : col
    if (from === 'w' || from === 'e') {
      const cy = py(i) + TILE / 2
      const dir = from === 'w' ? 1 : -1
      const x0 = from === 'w' ? 3 + k * 5 : AW - 4 - k * 5
      for (let s = 0; s < 4; s++) {
        R(g, x0 + dir * s, cy - 3 + s, 1, 1, a)
        R(g, x0 + dir * s, cy + 3 - s, 1, 1, a)
      }
    } else {
      const cx = px(i) + TILE / 2
      const dir = from === 'n' ? 1 : -1
      const y0 = from === 'n' ? 3 + k * 5 : AH - 4 - k * 5
      for (let s = 0; s < 4; s++) {
        R(g, cx - 3 + s, y0 + dir * s, 1, 1, a)
        R(g, cx + 3 - s, y0 + dir * s, 1, 1, a)
      }
    }
  }
}

export { px, py }
