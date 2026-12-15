// The museum as pixel art, painted once per wing: parquet, walls seen at a
// three-quarter angle (cap on top, papered face below), rugs, plinths with
// sculptures, doorways and signs. Paintings change during a run, so they are
// drawn each frame by render.js; their art is prepared here.
import { COLS, ROWS, FLOOR, WALL, PLINTH, DISPLAY, LOCK, WALL_ROWS, ROOM_TOPS, tileAt, roomAt } from './grid.js'
import { T, AW, AH, INK, makeCanvas, ctx2d, R, h3, hashStr, shade, textWidth, drawText } from './pixel.js'

const WOOD = ['#6e4629', '#764d2d', '#683f25', '#7d5331', '#72482a']
const SEAM = '#45291a'
const CAP = { hi: '#4b5476', top: '#2f3553', mid: '#2a2f4a', lip: '#141726', mortar: '#1f2338' }
const WALLPAPERS = [
  { base: '#5b1f2d', pat: '#71293a', dot: '#93405a' },
  { base: '#1f4536', pat: '#285843', dot: '#3c7a5d' },
  { base: '#22305e', pat: '#2c3d74', dot: '#45599a' },
  { base: '#46224f', pat: '#572c62', dot: '#7a4387' },
  { base: '#5c421f', pat: '#6f5328', dot: '#957239' },
  { base: '#1c4650', pat: '#245764', dot: '#367a8a' },
]
const RUGS = [
  { field: '#6e1f2c', border: '#23304f', pat: '#c39a45', edge: '#e6d6ae' },
  { field: '#22305c', border: '#6b2130', pat: '#c9a347', edge: '#ddd2b4' },
  { field: '#244a3a', border: '#3a2616', pat: '#c2973f', edge: '#e0d4b0' },
  { field: '#4a2a5a', border: '#1f2d4f', pat: '#d0a850', edge: '#e2d6b8' },
  { field: '#7a4a22', border: '#2a1f3f', pat: '#e0c070', edge: '#efe2c0' },
]
// Rug placement per gallery layout, in the gallery's own tiles: [x, y, w, h].
const RUG_SPOTS = {
  hall: [4, 1, 5, 3],
  divider: [3, 1, 7, 3],
  colonnade: [1, 2, 11, 1],
  vault: [5, 2, 3, 1],
  sentry: [5, 1, 3, 3],
  alcoves: [4, 1, 5, 3],
  crossing: [2, 1, 9, 3],
}

const floorish = (t) => t === FLOOR || t === LOCK
const hasFace = (grid, i, j) => j < ROWS - 1 && tileAt(grid, i, j + 1) === FLOOR

// ---------- floor ----------

function floorTile(g, i, j, salt) {
  const x0 = i * T,
    y0 = j * T
  const across = (i + j) % 2 === 0
  for (let p = 0; p < 4; p++) {
    const base = WOOD[Math.floor(h3(i, j, salt + p) * WOOD.length)]
    const hi = shade(base, 0.09),
      lo = shade(base, -0.16)
    for (let q = 0; q < 4; q++) {
      const color = q === 0 ? SEAM : q === 1 ? hi : base
      if (across) R(g, x0, y0 + p * 4 + q, T, 1, color)
      else R(g, x0 + p * 4 + q, y0, 1, T, color)
    }
    const streaks = 1 + Math.floor(h3(i, j, salt + 40 + p) * 2)
    for (let s = 0; s < streaks; s++) {
      const along = Math.floor(h3(i, j, salt + 90 + p * 7 + s) * 12)
      const len = 2 + Math.floor(h3(i, j, salt + 130 + p * 5 + s) * 4)
      const row = 2 + Math.floor(h3(i, j, salt + 170 + p * 3 + s) * 2)
      if (across) R(g, x0 + along, y0 + p * 4 + row, len, 1, lo)
      else R(g, x0 + p * 4 + row, y0 + along, 1, len, lo)
    }
    // Now and then a dark knot in the grain.
    if (h3(i, j, salt + 210 + p) < 0.12) {
      const along = 2 + Math.floor(h3(i, j, salt + 250 + p) * 11)
      if (across) R(g, x0 + along, y0 + p * 4 + 2, 1, 1, shade(base, -0.35))
      else R(g, x0 + p * 4 + 2, y0 + along, 1, 1, shade(base, -0.35))
    }
  }
}

function stoneTile(g, i, j, base = '#5f5b57') {
  const x0 = i * T,
    y0 = j * T
  const line = shade(base, -0.2),
    hi = shade(base, 0.12)
  for (let y = 0; y < T; y++)
    for (let x = 0; x < T; x++) {
      const gx = x0 + x
      let c = base
      if (y % 8 === 0 || (gx % 16 === 0 && y > 0)) c = line
      else if (y % 8 === 1) c = hi
      else if (h3(gx, y0 + y, 7) < 0.08) c = shade(base, -0.08)
      R(g, gx, y0 + y, 1, 1, c)
    }
}

function rug(g, x, y, w, h, pal) {
  const fieldD = shade(pal.field, -0.18)
  // Fringe on the short ends.
  for (let k = 1; k < h; k += 2) {
    R(g, x - 2, y + k, 2, 1, pal.edge)
    R(g, x + w, y + k, 2, 1, pal.edge)
  }
  R(g, x, y, w, h, pal.border)
  R(g, x + 1, y + 1, w - 2, h - 2, pal.pat)
  R(g, x + 2, y + 2, w - 4, h - 4, pal.border)
  R(g, x + 3, y + 3, w - 6, h - 6, pal.field)
  // Border motif: small gold dashes.
  for (let k = 4; k < w - 4; k += 4) {
    R(g, x + k, y, 2, 1, pal.pat)
    R(g, x + k, y + h - 1, 2, 1, pal.pat)
  }
  // Field lattice with dots where the lines cross.
  for (let v = 0; v < h - 6; v++)
    for (let u = 0; u < w - 6; u++) {
      const a = (u + v) % 6 === 0,
        b = (u - v + 600) % 6 === 0
      if (a && b) R(g, x + 3 + u, y + 3 + v, 1, 1, pal.pat)
      else if (a || b) R(g, x + 3 + u, y + 3 + v, 1, 1, fieldD)
    }
  // A medallion in the middle of the larger rugs.
  if (h >= 24) {
    const cx = x + Math.floor(w / 2),
      cy = y + Math.floor(h / 2),
      r = Math.min(7, Math.floor(h / 2) - 5)
    for (let dy = -r; dy <= r; dy++) {
      const half = r - Math.abs(dy)
      R(g, cx - half, cy + dy, half * 2, 1, dy === -r || dy === r ? pal.pat : pal.border)
      R(g, cx - half - 1, cy + dy, 1, 1, pal.pat)
      R(g, cx + half, cy + dy, 1, 1, pal.pat)
    }
    R(g, cx - 1, cy - 1, 2, 2, pal.edge)
  }
}

// ---------- walls ----------

function capPixel(gx, gy) {
  const row = Math.floor(gy / 4),
    off = (row % 2) * 4
  if (gy % 4 === 3 || (gx + off) % 8 === 7) return CAP.mortar
  const n = h3(Math.floor((gx + off) / 8), row, 3)
  const base = n < 0.33 ? '#2b3150' : n < 0.66 ? '#2f3556' : '#282d48'
  return gy % 4 === 0 ? shade(base, 0.07) : base
}

function capOnly(g, grid, i, j) {
  const x0 = i * T,
    y0 = j * T
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) R(g, x0 + x, y0 + y, 1, 1, capPixel(x0 + x, y0 + y))
  if (floorish(tileAt(grid, i + 1, j))) {
    R(g, x0 + 15, y0, 1, T, CAP.hi)
    R(g, x0 + 14, y0, 1, T, '#3a4262')
  }
  if (floorish(tileAt(grid, i - 1, j))) {
    R(g, x0, y0, 1, T, CAP.hi)
    R(g, x0 + 1, y0, 1, T, '#3a4262')
  }
  if (floorish(tileAt(grid, i, j - 1))) R(g, x0, y0, T, 1, CAP.hi)
}

function capRows(g, x0, y0) {
  R(g, x0, y0, T, 1, CAP.hi)
  for (let x = 0; x < T; x++) {
    R(g, x0 + x, y0 + 1, 1, 1, h3(x0 + x, y0, 11) < 0.15 ? '#353c5d' : CAP.top)
    R(g, x0 + x, y0 + 2, 1, 1, (x0 + x) % 8 === 7 ? CAP.mortar : CAP.mid)
  }
  R(g, x0, y0 + 3, T, 1, CAP.lip)
}

function faceTile(g, i, j, wp) {
  const x0 = i * T,
    y0 = j * T
  capRows(g, x0, y0)
  for (let x = 0; x < T; x++) R(g, x0 + x, y0 + 4, 1, 1, (x0 + x) % 4 === 0 ? '#a8873f' : '#7a6233')
  for (let y = 5; y <= 11; y++)
    for (let x = 0; x < T; x++) {
      const gx = x0 + x
      const a = (gx + y) % 6 === 0,
        b = (gx - y + 600) % 6 === 0
      R(g, gx, y0 + y, 1, 1, a && b ? wp.dot : a || b ? wp.pat : wp.base)
    }
  R(g, x0, y0 + 5, T, 1, 'rgba(0,0,0,0.28)')
  R(g, x0, y0 + 11, T, 1, 'rgba(0,0,0,0.18)')
  R(g, x0, y0 + 12, T, 1, '#b8913f')
  for (let x = 0; x < T; x += 4) R(g, x0 + x, y0 + 12, 1, 1, '#e0bd62')
  R(g, x0, y0 + 13, T, 1, '#5e3d27')
  R(g, x0, y0 + 14, T, 1, '#4a2f1d')
  for (let x = 0; x < T; x++) if ((x0 + x) % 8 === 0) R(g, x0 + x, y0 + 13, 1, 2, '#2e1c10')
  R(g, x0, y0 + 15, T, 1, '#1d130b')
}

function facadeTile(g, i, j) {
  const x0 = i * T,
    y0 = j * T
  capRows(g, x0, y0)
  for (let y = 4; y <= 14; y++)
    for (let x = 0; x < T; x++) {
      const gx = x0 + x,
        row = Math.floor((y - 4) / 3),
        off = (row % 2) * 4
      let c
      if ((y - 4) % 3 === 2 || (gx + off) % 8 === 7) c = '#2f3243'
      else {
        const n = h3(Math.floor((gx + off) / 8), row, 21)
        c = n < 0.33 ? '#4b4f66' : n < 0.66 ? '#53586f' : '#464a60'
        if ((y - 4) % 3 === 0) c = shade(c, 0.1)
      }
      R(g, gx, y0 + y, 1, 1, c)
    }
  R(g, x0, y0 + 15, T, 1, '#171926')
}

// Free-standing display walls: a pale cap and a cloth-covered face.
function displayTile(g, grid, i, j) {
  const x0 = i * T,
    y0 = j * T
  R(g, x0, y0, T, 1, '#b4bed8')
  R(g, x0, y0 + 1, T, 2, '#8590ae')
  R(g, x0, y0 + 3, T, 1, '#2c3248')
  R(g, x0, y0 + 4, T, 1, '#7d8ab0')
  for (let y = 5; y <= 12; y++)
    for (let x = 0; x < T; x++) R(g, x0 + x, y0 + y, 1, 1, (x + y) % 2 ? '#56648a' : '#505d82')
  R(g, x0, y0 + 5, T, 1, 'rgba(0,0,0,0.2)')
  R(g, x0, y0 + 13, T, 1, '#c9a347')
  R(g, x0, y0 + 14, T, 1, '#2c3450')
  R(g, x0, y0 + 15, T, 1, '#161a28')
  if (tileAt(grid, i - 1, j) !== DISPLAY) {
    R(g, x0, y0, 1, T, '#262c40')
    R(g, x0 + 1, y0 + 4, 1, 10, '#8b97bb')
  }
  if (tileAt(grid, i + 1, j) !== DISPLAY) {
    R(g, x0 + 15, y0, 1, T, '#262c40')
    R(g, x0 + 14, y0 + 4, 1, 10, '#3c4766')
  }
}

function pilaster(g, x, y0, side) {
  // Marble door frame: light edge toward the opening.
  const cols = side < 0 ? ['#a69f90', '#d6cfbf', '#efe9db'] : ['#efe9db', '#d6cfbf', '#a69f90']
  cols.forEach((c, k) => R(g, x + k, y0, 1, T, c))
  R(g, x, y0, 3, 1, '#faf7ef')
  R(g, x, y0 + 4, 3, 1, '#c9c1b0')
  R(g, x, y0 + 15, 3, 1, '#7d7668')
}

function plaque(g, x, y, text) {
  const w = textWidth(text) + 6
  R(g, x - 1, y - 1, w + 2, 9, INK)
  R(g, x, y, w, 7, '#b8913f')
  R(g, x, y, w, 1, '#e8c874')
  R(g, x, y + 6, w, 1, '#7a5a22')
  R(g, x + 1, y + 1, 1, 1, '#6b4f1d')
  R(g, x + w - 2, y + 1, 1, 1, '#6b4f1d')
  drawText(g, text, x + 3, y + 1, '#2a1c08')
  return w
}

// ---------- plinths and sculptures ----------

function sculpture(R, kind, oy) {
  switch (kind) {
    case 0: {
      // Bronze bust.
      const B = '#8a5a2e',
        BL = '#b98146',
        BD = '#5a391b'
      R(6, oy + 1, 4, 3, '#3a2a1e')
      R(6, oy + 1, 4, 1, '#4e3a2a')
      R(4, oy - 4, 8, 1, B)
      R(3, oy - 3, 10, 4, B)
      R(4, oy - 3, 3, 1, BL)
      R(11, oy - 3, 2, 4, BD)
      R(7, oy - 6, 2, 2, BD)
      R(6, oy - 13, 4, 1, B)
      R(5, oy - 12, 6, 6, B)
      R(5, oy - 12, 2, 2, BL)
      R(10, oy - 11, 1, 5, BD)
      R(6, oy - 9, 1, 1, BD)
      R(9, oy - 9, 1, 1, BD)
      R(4, oy - 2, 1, 1, '#5f8f72')
      R(9, oy - 1, 1, 1, '#5f8f72')
      R(8, oy - 12, 1, 1, '#5f8f72')
      return
    }
    case 1: {
      // Blue and white porcelain vase.
      const W = '#e9edf5',
        WS = '#c3cadb',
        B = '#3b62b8',
        BD = '#26448a'
      R(6, oy + 1, 4, 2, WS)
      R(5, oy - 5, 6, 7, W)
      R(4, oy - 4, 8, 5, W)
      R(10, oy - 4, 2, 5, WS)
      R(4, oy - 2, 8, 1, B)
      R(6, oy - 4, 1, 1, B)
      R(9, oy - 4, 1, 1, B)
      R(5, oy, 1, 1, BD)
      R(8, oy, 1, 1, BD)
      R(6, oy - 8, 4, 3, W)
      R(9, oy - 8, 1, 3, WS)
      R(5, oy - 9, 6, 1, B)
      return
    }
    case 2: {
      // Small marble figure with a raised arm.
      const M = '#eeeae0',
        MS = '#c7c0ae'
      R(5, oy + 1, 6, 2, MS)
      R(5, oy + 1, 6, 1, M)
      R(6, oy - 4, 2, 5, M)
      R(8, oy - 4, 2, 5, MS)
      R(5, oy - 9, 6, 5, M)
      R(10, oy - 9, 1, 5, MS)
      R(5, oy - 5, 6, 1, MS)
      R(6, oy - 13, 4, 4, M)
      R(9, oy - 13, 1, 4, MS)
      R(11, oy - 13, 1, 5, M)
      R(4, oy - 8, 1, 4, MS)
      return
    }
    case 3: {
      // Red sphere on a rod.
      const C = '#d9583b',
        HI = '#f39a72',
        SH = '#9c3a24'
      R(7, oy - 3, 2, 6, '#2b2b33')
      R(7, oy - 3, 1, 6, '#45454f')
      R(6, oy - 12, 4, 1, C)
      R(5, oy - 11, 6, 1, C)
      R(4, oy - 10, 8, 4, C)
      R(5, oy - 6, 6, 1, C)
      R(6, oy - 5, 4, 1, SH)
      R(6, oy - 11, 2, 1, HI)
      R(5, oy - 10, 1, 2, HI)
      R(10, oy - 9, 1, 3, SH)
      R(9, oy - 6, 2, 1, SH)
      return
    }
    case 4: {
      // Terracotta urn with a black-figure band.
      const C = '#b8643a',
        L = '#d6834f',
        D = '#8a4626',
        K = '#2a1a12'
      R(6, oy + 1, 4, 2, D)
      R(5, oy - 5, 6, 6, C)
      R(4, oy - 4, 8, 4, C)
      R(4, oy - 4, 1, 3, L)
      R(11, oy - 4, 1, 4, D)
      R(4, oy - 3, 8, 2, K)
      R(5, oy - 3, 1, 1, C)
      R(7, oy - 2, 1, 1, C)
      R(9, oy - 3, 1, 1, C)
      R(6, oy - 8, 4, 3, C)
      R(5, oy - 9, 6, 1, D)
      R(3, oy - 7, 1, 4, D)
      R(12, oy - 7, 1, 4, D)
      R(4, oy - 8, 1, 1, D)
      R(11, oy - 8, 1, 1, D)
      return
    }
    default: {
      // Jewelled egg on a cushion.
      const C = '#e9b949',
        L = '#fff0a8',
        D = '#a77a1c'
      R(3, oy, 10, 3, '#8a2034')
      R(3, oy, 10, 1, '#b03048')
      R(3, oy + 3, 1, 1, C)
      R(12, oy + 3, 1, 1, C)
      R(6, oy - 9, 4, 1, C)
      R(5, oy - 8, 6, 7, C)
      R(6, oy - 1, 4, 1, D)
      R(6, oy - 8, 1, 3, L)
      R(10, oy - 7, 1, 5, D)
      R(5, oy - 4, 6, 1, D)
      R(7, oy - 6, 1, 1, '#ff5d6c')
      R(9, oy - 6, 1, 1, '#7cf5c4')
      R(8, oy - 3, 1, 1, '#6fa8ff')
    }
  }
}

// A plinth sprite is 18x32 with a one-pixel outline; its tile starts at (1, 15).
function plinthSprite(kind, salt) {
  const c = makeCanvas(18, 32)
  const g = ctx2d(c)
  const P = (x, y, w, h, color) => R(g, x + 1, y, w, h, color)
  const oy = 15
  P(1, oy + 13, 14, 2, '#a59d8c')
  P(1, oy + 13, 14, 1, '#c8c0ae')
  P(2, oy + 6, 12, 7, '#d6cfbf')
  P(2, oy + 6, 12, 1, '#b4ac9b')
  P(2, oy + 7, 1, 6, '#e6e0d2')
  P(13, oy + 7, 1, 6, '#aaa291')
  P(1, oy + 2, 14, 4, '#efe9dc')
  P(1, oy + 2, 14, 1, '#faf7ef')
  P(1, oy + 5, 14, 1, '#c9c1b0')
  // Marble veins.
  let vx = 4 + Math.floor(h3(salt, 1) * 6)
  for (let y = oy + 8; y < oy + 12; y++) {
    P(vx, y, 1, 1, '#b8b09f')
    vx += h3(salt, y) < 0.5 ? 1 : -1
  }
  sculpture(P, kind, oy + 3)
  // Outline.
  const img = g.getImageData(0, 0, 18, 32)
  const a = (x, y) => (x >= 0 && y >= 0 && x < 18 && y < 32 ? img.data[(y * 18 + x) * 4 + 3] : 0)
  g.fillStyle = INK
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 18; x++)
      if (!a(x, y) && (a(x - 1, y) || a(x + 1, y) || a(x, y - 1) || a(x, y + 1))) g.fillRect(x, y, 1, 1)
  return c
}

// ---------- paintings ----------

function artImage(p) {
  const c = makeCanvas(12, 8)
  const g = ctx2d(c)
  R(g, 0, 0, 12, 8, p.art.bg)
  for (const s of p.art.shapes) {
    const sx = s.x * 12,
      sy = s.y * 8
    if (s.kind === 'circle') {
      const r = Math.max(1.2, (s.w * 8) / 1.6)
      for (let y = 0; y < 8; y++)
        for (let x = 0; x < 12; x++) if ((x + 0.5 - sx) ** 2 + (y + 0.5 - sy) ** 2 <= r * r) R(g, x, y, 1, 1, s.color)
    } else if (s.kind === 'band') {
      const h = Math.max(1, Math.round(s.h * 4))
      R(g, 0, Math.round(sy - h / 2), 12, h, s.color)
    } else {
      const w = Math.max(1, Math.round(s.w * 12)),
        h = Math.max(1, Math.round(s.h * 8))
      R(g, Math.round(sx - w / 2), Math.round(sy - h / 2), w, h, s.color)
    }
  }
  // A little varnish shine in one corner.
  R(g, 0, 0, 2, 1, 'rgba(255,255,255,0.25)')
  return c
}

// ---------- the whole wing ----------

export function paintBuilding(wing) {
  const { grid } = wing
  const c = makeCanvas(AW, AH)
  const g = ctx2d(c)
  R(g, 0, 0, AW, AH, INK)
  const salt = hashStr(wing.seed + ':' + wing.index) % 100000
  const doorCols = new Map(WALL_ROWS.map((row, k) => [row, wing.doors[k]]))
  const isDoor = (i, j) => doorCols.has(j) && (i === doorCols.get(j) || i === doorCols.get(j) + 1)

  // Each gallery gets its own wallpaper and rug colours.
  const papers = [],
    rugs = []
  wing.rooms.forEach((room, k) => {
    let p = hashStr(salt + ':paper:' + room.name) % WALLPAPERS.length
    while (k && p === papers[k - 1]) p = (p + 1) % WALLPAPERS.length
    papers.push(p)
    rugs.push(hashStr(salt + ':rug:' + room.name) % RUGS.length)
  })

  // Floors, with stone in the doorways.
  for (let j = 0; j < ROWS; j++)
    for (let i = 0; i < COLS; i++) {
      const t = tileAt(grid, i, j)
      if (t === LOCK) {
        // The locked door's threshold. The door itself is drawn each frame.
        stoneTile(g, i, j)
        R(g, i * T, j * T, T, 2, 'rgba(0,0,0,0.3)')
        continue
      }
      if (t !== FLOOR && t !== PLINTH) continue
      if (isDoor(i, j)) {
        if (j === 0) {
          // The exit opens onto the lawn.
          for (let y = 0; y < T; y++)
            for (let x = 0; x < T; x++) R(g, i * T + x, y, 1, 1, h3(i * T + x, y, 5) < 0.2 ? '#1a4a33' : y < 6 ? '#123a28' : '#164330')
        } else stoneTile(g, i, j)
        const left = i === doorCols.get(j)
        R(g, i * T + (left ? 0 : 15), j * T, 1, T, 'rgba(0,0,0,0.35)')
        R(g, i * T, j * T, T, 2, 'rgba(0,0,0,0.3)')
      } else floorTile(g, i, j, salt)
    }

  // Rugs under the furniture.
  wing.rooms.forEach((room, k) => {
    const spot = RUG_SPOTS[room.key]
    if (!spot) return
    const [x, y, w, h] = spot
    const x0 = room.flip ? 13 - x - w : x
    rug(g, (1 + x0) * T + 3, (ROOM_TOPS[k] + y) * T + 3, w * T - 6, h * T - 6, RUGS[rugs[k]])
  })

  // Soft shadows where the floor meets walls and furniture.
  for (let j = 0; j < ROWS; j++)
    for (let i = 0; i < COLS; i++) {
      if (tileAt(grid, i, j) !== FLOOR) continue
      const x0 = i * T,
        y0 = j * T
      const up = tileAt(grid, i, j - 1)
      if (j > 0 && up !== FLOOR && !(up === PLINTH)) {
        R(g, x0, y0, T, 1, 'rgba(0,0,0,0.45)')
        R(g, x0, y0 + 1, T, 1, 'rgba(0,0,0,0.28)')
        R(g, x0, y0 + 2, T, 1, 'rgba(0,0,0,0.14)')
      }
      if (up === PLINTH) {
        R(g, x0 + 1, y0, 14, 1, 'rgba(0,0,0,0.3)')
        R(g, x0 + 2, y0 + 1, 12, 1, 'rgba(0,0,0,0.15)')
      }
      if (tileAt(grid, i - 1, j) === WALL) {
        R(g, x0, y0, 1, T, 'rgba(0,0,0,0.35)')
        R(g, x0 + 1, y0, 1, T, 'rgba(0,0,0,0.16)')
      }
      if (tileAt(grid, i + 1, j) === WALL) {
        R(g, x0 + 15, y0, 1, T, 'rgba(0,0,0,0.35)')
        R(g, x0 + 14, y0, 1, T, 'rgba(0,0,0,0.16)')
      }
      if (tileAt(grid, i - 1, j) === PLINTH) R(g, x0, y0 + 6, 1, 10, 'rgba(0,0,0,0.25)')
    }

  // Walls.
  for (let j = 0; j < ROWS; j++)
    for (let i = 0; i < COLS; i++) {
      const t = tileAt(grid, i, j)
      if (t === DISPLAY) displayTile(g, grid, i, j)
      else if (t === WALL) {
        if (j === ROWS - 1) facadeTile(g, i, j)
        else if (hasFace(grid, i, j) && i > 0 && i < COLS - 1) faceTile(g, i, j, WALLPAPERS[papers[roomAt(j + 1)]])
        else capOnly(g, grid, i, j)
      }
    }

  // Door frames.
  for (const [row, d] of doorCols) {
    pilaster(g, d * T - 3, row * T, -1)
    pilaster(g, (d + 2) * T, row * T, 1)
  }
  if (wing.lock) {
    pilaster(g, wing.lock.x * T - 3, wing.lock.row * T, -1)
    pilaster(g, (wing.lock.x + 2) * T, wing.lock.row * T, 1)
  }

  // Gallery name plaques, on a clear stretch of each gallery's back wall.
  const plaques = []
  wing.rooms.forEach((room, k) => {
    const row = ROOM_TOPS[k] - 1
    const busy = new Set(wing.paintings.filter((p) => p.j === row && p.face === 'down').map((p) => p.i))
    // Keep the plaque clear of a camera on the same wall.
    for (const c of wing.guards)
      if (c.kind === 'camera' && c.room === k) for (let d = -1; d <= 1; d++) busy.add(Math.floor(c.patrol.points[0].x) + d)
    // And of the locked door's frame.
    if (wing.lock?.row === row) for (let d = -1; d <= 2; d++) busy.add(wing.lock.x + d)
    const d = doorCols.get(row)
    let best = null,
      run = []
    for (let i = 1; i <= COLS - 1; i++) {
      const free = i < COLS - 1 && tileAt(grid, i, row) === WALL && !busy.has(i) && i !== d - 1 && i !== d + 2 && !isDoor(i, row)
      if (free) run.push(i)
      else {
        if (run.length && (!best || run.length > best.length)) best = run
        run = []
      }
    }
    const text = room.name.toUpperCase()
    const w = textWidth(text) + 6
    if (best && best.length * T - 4 >= w) {
      const x = Math.round(((best[0] + best.at(-1) + 1) * T) / 2 - w / 2)
      plaque(g, x, row * T + 5, text)
      plaques.push({ x: x + w / 2, y: row * T + 8 })
    }
  })

  // The exit sign over the way out, and lanterns and a mat at the way in.
  const ex = wing.doors[3] * T + T
  const sign = 'EXIT'
  const sw = textWidth(sign) + 6
  R(g, ex - sw / 2 - 1, 0, sw + 2, 9, INK)
  R(g, ex - sw / 2, 1, sw, 7, '#0d2a1d')
  R(g, ex - sw / 2, 1, sw, 1, '#1f5a3d')
  drawText(g, sign, ex - textWidth(sign) / 2, 2, '#62f5a8')
  const inX = wing.doors[0] * T,
    inY = (ROWS - 1) * T
  R(g, inX + 4, inY + 3, 24, 11, '#241c18')
  R(g, inX + 5, inY + 4, 22, 9, '#3a2f2a')
  for (let y = 0; y < 9; y += 2) for (let x = (y / 2) % 2; x < 22; x += 2) R(g, inX + 5 + x, inY + 4 + y, 1, 1, '#4a3d34')
  R(g, inX + 7, inY + 6, 18, 5, '#6b2130')
  R(g, inX + 8, inY + 7, 16, 3, '#7e2a3a')
  const lanterns = []
  for (const lx of [wing.doors[0] - 1, wing.doors[0] + 2]) {
    const x0 = lx * T + (lx < wing.doors[0] ? 9 : 3)
    R(g, x0 - 1, inY + 4, 6, 1, INK)
    R(g, x0, inY + 5, 4, 1, '#3a3a44')
    R(g, x0 - 1, inY + 6, 6, 6, INK)
    R(g, x0, inY + 6, 4, 6, '#2a2a30')
    R(g, x0 + 1, inY + 7, 2, 4, '#ffd98a')
    R(g, x0 + 1, inY + 7, 1, 1, '#fff6d8')
    lanterns.push({ x: x0 + 2, y: inY + 9 })
  }

  // Plinths last: their sculptures rise over the floor behind them.
  const props = []
  let n = 0
  for (let j = 0; j < ROWS; j++)
    for (let i = 0; i < COLS; i++) {
      if (tileAt(grid, i, j) !== PLINTH) continue
      const kind = Math.floor(h3(salt, i, j) * 6)
      const img = plinthSprite((kind + n++) % 6, salt + i * 31 + j)
      R(g, i * T + 1, j * T + 15, 14, 1, 'rgba(0,0,0,0.35)')
      g.drawImage(img, i * T - 1, j * T - 15)
      props.push({ img, x: i * T - 1, y: j * T - 15, base: j + 1 })
    }

  return {
    image: c,
    props,
    art: wing.paintings.map(artImage),
    plaques,
    lanterns,
    exit: { x: ex, y: 4 },
  }
}
