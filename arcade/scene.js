// Draws the arcade: a long room seen from the front, its back wall scrolling a
// little slower than the machines for depth. All art is drawn in code at low
// resolution and scaled up with square pixels.
import { INK, R, P, makeCanvas, ctx2d, h3, shade, alpha, dither, drawText, textImage, textWidth, clamp } from './pixel.js'
import { drawScreen, SW, SH } from './screens.js'
import { seasonOn, flagsFor, gapProp, drawGapProp, drawHangings, drawBulbString, snowCap, icicles, drawRoofTouch, drawStreet, dressDoor, drawPot, MONTH_NAMES } from './season.js'
import { onSale } from './prizes.js'
import { drawTopper, TOPPER, paintSideArt, drawWallNeon, pool, halo } from './decor.js'

// The blinking line along the bottom of a cabinet's screen.
export const SCREEN_LABELS = { start: 'START', demo: 'DEMO', credit: 'CREDIT 1' }

export const WALL_DEPTH = 0.85 // the back wall scrolls at this fraction of the floor
export const SCREEN = { x: 7, y: 26, w: SW, h: SH }
const BODY = '#1a1426'
const BODY_HI = '#2a2140'
const BODY_LO = '#100b1a'

// ---------- cached sprites ----------

const sprites = new Map()
function cached(key, w, h, paint) {
  let c = sprites.get(key)
  if (c) return c
  c = makeCanvas(w, h)
  paint(ctx2d(c))
  sprites.set(key, c)
  return c
}

// Cabinet finishes from the prize counter: the body, its light and dark edges,
// and what's laid over the lower body (wood grain, a chrome shine).
export const FINISHES = {
  classic: { body: BODY, hi: BODY_HI, lo: BODY_LO },
  woodgrain: { body: '#5a3822', hi: '#7c5232', lo: '#3a2414', grain: '#45291a', knot: '#2e1b10' },
  chrome: { body: '#7d879c', hi: '#b9c3d6', lo: '#4c5468', shine: '#e8eef8' },
}

// A cabinet without its moving parts, 4 px of overhang either side.
function cabinetBody(item, finish = 'classic') {
  const W = item.w,
    H = item.h,
    ox = 4
  const F = FINISHES[finish] || FINISHES.classic
  return cached('cab:' + finish + ':' + item.id, W + 8, H, (g) => {
    const col = item.color,
      dark = shade(col, -0.55)
    // Marquee box, lit from inside.
    R(g, ox - 3, 0, W + 6, 21, INK)
    R(g, ox - 2, 1, W + 4, 19, shade(col, -0.15))
    R(g, ox - 1, 2, W + 2, 17, col)
    // The tube behind the plastic: brighter in the middle, dimmer at the ends.
    const lit = shade(col, 0.22),
      dim = shade(col, -0.14)
    for (let y = 2; y < 19; y++)
      for (let x = ox - 1; x < ox + W + 1; x++) {
        const d = Math.hypot((x - ox - W / 2 + 0.5) / (W / 2 + 1), (y - 10) / 14)
        if (dither(x, y) < 0.75 - d * 1.3) P(g, x, y, lit)
        else if (dither(x, y) < d * 1.6 - 1.05) P(g, x, y, dim)
      }
    R(g, ox - 1, 2, W + 2, 1, shade(col, 0.45))
    const lines = item.marquee
    lines.forEach((text, i) => {
      const y = lines.length === 1 ? 7 : 3 + i * 8
      const img = textImage(text, INK, { size: 'big', outline: shade(col, 0.55) })
      g.drawImage(img, Math.round(ox + W / 2 - img.width / 2), y - 1)
    })
    // Head and screen bezel.
    R(g, ox, 21, W, 43, INK)
    R(g, ox + 1, 21, W - 2, 43, F.body)
    R(g, ox + 1, 21, W - 2, 3, F.lo)
    R(g, ox + 4, 24, W - 8, 37, '#0b0812')
    R(g, ox + 5, 25, W - 10, 35, '#1f1930')
    R(g, ox + 1, 22, 2, 40, dark)
    R(g, ox + W - 3, 22, 2, 40, dark)
    // Control panel ledge.
    R(g, ox - 4, 63, W + 8, 18, INK)
    R(g, ox - 3, 64, W + 6, 7, shade(item.side, 0.15))
    R(g, ox - 3, 64, W + 6, 1, shade(item.side, 0.45))
    R(g, ox - 3, 71, W + 6, 9, F.hi)
    R(g, ox - 3, 74, W + 6, 2, col)
    R(g, ox - 3, 79, W + 6, 1, F.lo)
    // The screen's light on the panel below it.
    for (let y = 64; y < 71; y++)
      for (let x = ox + 3; x < ox + W - 3; x++) if (dither(x, y) < 0.7 - (y - 64) * 0.1 - Math.abs(x - ox - W / 2) * 0.012) P(g, x, y, alpha(shade(col, 0.4), 0.3))
    // Joystick plate and button wells.
    R(g, ox + 10, 67, 9, 3, '#0b0812')
    for (const bx of [29, 35, 41]) R(g, ox + bx - 1, 66, 5, 4, '#0b0812')
    // Lower body with side stripes.
    R(g, ox, 81, W, H - 81, INK)
    R(g, ox + 1, 81, W - 2, H - 82, F.body)
    R(g, ox + 1, 81, 3, H - 82, item.side)
    R(g, ox + W - 4, 81, 3, H - 82, item.side)
    R(g, ox + 2, 81, 1, H - 82, col)
    R(g, ox + W - 3, 81, 1, H - 82, col)
    if (!F.grain && !F.shine) paintSideArt(g, item, ox + 5, 82, W - 10, H - 88)
    if (F.grain) {
      // Walnut veneer: wavy grain down the lower body, and a knot or two.
      for (let y = 82; y < H - 6; y++)
        for (let x = ox + 5; x < ox + W - 5; x++) {
          const wave = Math.round(Math.sin(y / 9 + x * 0.7) * 1.5)
          if ((x + wave + (item.id.length % 3)) % 4 === 0 && dither(x, y) < 0.8) P(g, x, y, F.grain)
        }
      for (const [kx, ky] of [[W * 0.3, 96], [W * 0.7, H - 20]]) {
        R(g, ox + Math.round(kx) - 1, ky, 3, 2, F.knot)
        P(g, ox + Math.round(kx), ky - 1, F.grain)
      }
      // The head panel gets a few streaks too.
      for (let y = 25; y < 60; y += 5) P(g, ox + 2, y, F.grain), P(g, ox + W - 3, y + 2, F.grain)
    }
    if (F.shine) {
      // Polished steel: two soft streaks catching the light.
      for (let y = 82; y < H - 6; y++) {
        const x = ox + 6 + Math.floor((y - 82) / 9)
        if (x < ox + W - 8) {
          P(g, x, y, F.shine)
          if (dither(x + 3, y) < 0.5) P(g, x + 3, y, F.hi)
        }
      }
      R(g, ox + 1, 21, W - 2, 1, F.shine)
      R(g, ox - 3, 71, W + 6, 1, F.shine)
    }
    // Coin door: two slots, each with its own little return flap.
    R(g, ox + 15, 84, 22, 20, INK)
    R(g, ox + 16, 85, 20, 18, '#4a4f63')
    R(g, ox + 16, 85, 20, 1, '#7d8496')
    R(g, ox + 16, 102, 20, 1, '#2e3242')
    R(g, ox + 26, 86, 1, 16, '#363a4c')
    for (const sx of [20, 29]) {
      R(g, ox + sx - 1, 87, 5, 8, '#2e3242')
      R(g, ox + sx, 88, 3, 6, INK)
      R(g, ox + sx - 1, 97, 5, 4, '#2e3242')
      R(g, ox + sx - 1, 97, 5, 1, '#6a7086')
    }
    // The lit strip that says it's free.
    R(g, ox + 6, 105, W - 12, 7, INK)
    // Kick plate.
    R(g, ox + 1, H - 6, W - 2, 5, F.lo)
    R(g, ox + 1, H - 6, W - 2, 1, '#2a2140')
  })
}

function clawBody(item) {
  const W = item.w,
    H = item.h
  return cached('claw', W, H, (g) => {
    const pink = '#ff6fae',
      teal = '#4fe3d0'
    R(g, 0, 0, W, 17, INK)
    R(g, 1, 1, W - 2, 15, '#7a2a5a')
    R(g, 2, 2, W - 4, 13, pink)
    R(g, 2, 2, W - 4, 1, '#ffc1de')
    const img = textImage('PRIZE CLAW', INK, { size: 'big', outline: '#ffd6ea' })
    g.drawImage(img, Math.round(W / 2 - img.width / 2), 4)
    // Glass box frame.
    R(g, 0, 17, W, 60, INK)
    R(g, 1, 17, 3, 59, teal)
    R(g, W - 4, 17, 3, 59, teal)
    R(g, 1, 17, 1, 59, '#b6fff3')
    R(g, 4, 18, W - 8, 58, '#140f22')
    R(g, 4, 18, W - 8, 2, '#2a2140')
    // Prize chute in the front corner.
    R(g, W - 17, 58, 13, 18, '#0b0812')
    R(g, W - 17, 58, 13, 1, teal)
    R(g, W - 17, 58, 1, 18, teal)
    // Lower cabinet.
    R(g, 0, 76, W, H - 76, INK)
    R(g, 1, 77, W - 2, H - 78, '#3a1d4a')
    R(g, 1, 77, W - 2, 8, '#5a2d6a')
    R(g, 1, 77, W - 2, 1, '#8a4a9a')
    R(g, 8, 80, 7, 3, '#0b0812')
    R(g, 40, 79, 7, 5, INK)
    // Prize flap and coin slot.
    R(g, 36, 92, 20, 16, INK)
    R(g, 37, 93, 18, 14, '#1d1028')
    R(g, 37, 93, 18, 1, '#5a2d6a')
    R(g, 10, 92, 14, 18, INK)
    R(g, 11, 93, 12, 16, '#4a4f63')
    R(g, 15, 95, 3, 6, INK)
    drawText(g, '1', 13, 103, '#ffd36b')
    R(g, 1, H - 6, W - 2, 5, BODY_LO)
  })
}

function jukeboxBody(item) {
  const W = item.w,
    H = item.h
  return cached('juke', W, H, (g) => {
    const r = W / 2
    for (let y = 0; y < r; y++) {
      const half = Math.round(Math.sqrt(r * r - (r - y) * (r - y)))
      R(g, r - half, y, half * 2, 1, INK)
      if (half > 1) R(g, r - half + 1, y, half * 2 - 2, 1, '#5a2a1a')
    }
    R(g, 0, r, W, H - r, INK)
    R(g, 1, r, W - 2, H - r - 1, '#5a2a1a')
    // Record window.
    R(g, 9, 30, W - 18, 22, INK)
    R(g, 10, 31, W - 20, 20, '#140f22')
    // Grille.
    R(g, 7, 62, W - 14, 30, INK)
    R(g, 8, 63, W - 16, 28, '#3a1a10')
    for (let y = 64; y < 90; y += 3) R(g, 9, y, W - 18, 1, '#8a5a33')
    // Song buttons.
    for (let k = 0; k < 5; k++) R(g, 9 + k * 7, 55, 5, 4, '#d6cfbf')
    R(g, 1, H - 6, W - 2, 5, BODY_LO)
  })
}

function changeBody(item) {
  const W = item.w,
    H = item.h
  return cached('change', W, H, (g) => {
    R(g, 0, 0, W, H, INK)
    R(g, 1, 1, W - 2, H - 2, '#3b4a6b')
    R(g, 1, 1, W - 2, 1, '#6b7ea8')
    R(g, 1, 1, 1, H - 2, '#55678f')
    R(g, 3, 3, W - 6, 13, INK)
    R(g, 4, 4, W - 8, 11, '#3a0d16')
    R(g, 5, 26, W - 10, 18, '#2a3550')
    R(g, 8, 30, W - 16, 2, INK)
    drawText(g, 'BILLS', W / 2, 35, '#8f9abb', { center: true })
    R(g, 7, 50, W - 14, 6, '#2a3550')
    drawText(g, 'PUSH', W / 2, 51, '#c9cfe0', { center: true })
    // The coin cup.
    R(g, 5, 74, W - 10, 14, INK)
    R(g, 6, 75, W - 12, 12, '#1b2238')
    R(g, 6, 75, W - 12, 1, '#55678f')
    R(g, 1, H - 6, W - 2, 5, BODY_LO)
  })
}

// ---------- the back wall ----------

let wallTile = null,
  wallKey = ''
function paintWall(floorY) {
  const key = String(floorY)
  if (wallKey === key) return wallTile
  wallKey = key
  const W = 96
  wallTile = makeCanvas(W, floorY)
  const g = ctx2d(wallTile)
  R(g, 0, 0, W, floorY, '#1c1030')
  for (let y = 12; y < floorY; y++)
    for (let x = 0; x < W; x++) {
      const dx = ((x % 16) + 16) % 16,
        dy = ((y % 16) + 16) % 16
      if (Math.abs(dx - 8) + Math.abs(dy - 8) === 6) P(g, x, y, '#22133b')
    }
  for (const x of [0, 32, 64]) {
    R(g, x, 12, 1, floorY, '#140a25')
    R(g, x + 1, 12, 1, floorY, '#26173f')
  }
  // Ceiling with a track light per tile, each throwing a soft cone down the wall.
  R(g, 0, 0, W, 10, '#0c0716')
  R(g, 0, 10, W, 1, '#2a1a44')
  R(g, 0, 11, W, 1, '#120a20')
  R(g, 44, 9, 9, 3, '#3a3448')
  R(g, 46, 12, 5, 3, '#5a5468')
  R(g, 47, 15, 3, 1, '#fff1c9')
  for (let y = 16; y < Math.min(floorY, 90); y++) {
    const half = (y - 16) * 0.42 + 2,
      k = 1 - (y - 16) / 74
    for (let x = Math.floor(48 - half); x <= 48 + half; x++) if (dither(x, y) < k * 0.22) P(g, x, y, 'rgba(255,214,150,0.18)')
  }
  // Baseboard.
  R(g, 0, floorY - 4, W, 4, '#0c0716')
  R(g, 0, floorY - 4, W, 1, '#3a2456')
  return wallTile
}

// ---------- the carpet ----------

const carpetTiles = new Map()
// Three carpets: the confetti it came with, and two from the prize counter.
export function paintCarpet(style = 'confetti') {
  let tile = carpetTiles.get(style)
  if (tile) return tile
  const W = 64,
    H = 64
  tile = makeCanvas(W, H)
  carpetTiles.set(style, tile)
  const g = ctx2d(tile)
  if (style === 'stars') {
    R(g, 0, 0, W, H, '#0c0a22')
    for (let k = 0; k < 40; k++) P(g, h3(k, 5) * W, h3(k, 6) * H, k % 3 ? '#3a3470' : '#8f88d8')
    for (let k = 0; k < 5; k++) {
      const x = Math.floor(h3(k, 7) * W),
        y = Math.floor(h3(k, 8) * H),
        c = k % 2 ? '#ffd36b' : '#f6f3ea'
      P(g, x, y, c)
      P(g, (x + 1) % W, y, c)
      P(g, (x + W - 1) % W, y, c)
      P(g, x, (y + 1) % H, c)
      P(g, x, (y + H - 1) % H, c)
    }
    // Two little ringed planets.
    for (const [px, py, c] of [
      [14, 20, '#ff6fae'],
      [46, 48, '#3fe0ff'],
    ]) {
      R(g, px - 1, py - 2, 3, 5, c)
      R(g, px - 2, py - 1, 5, 3, c)
      R(g, px - 4, py, 9, 1, '#ffd36b')
      P(g, px - 1, py - 1, '#ffffff')
    }
    return tile
  }
  if (style === 'checker') {
    for (let y = 0; y < H; y += 8) for (let x = 0; x < W; x += 8) R(g, x, y, 8, 8, ((x + y) / 8) % 2 ? '#1a1030' : '#2a1a4a')
    const cols = ['#ff4fa3', '#3fe0ff', '#7cf5c4']
    for (let k = 0; k < 18; k++) P(g, h3(k, 9) * W, h3(k, 10) * H, cols[k % 3])
    return tile
  }
  R(g, 0, 0, W, H, '#140d2a')
  const cols = ['#ff4fa3', '#3fe0ff', '#ffd36b', '#7c5cff']
  for (let k = 0; k < 26; k++) {
    const x = Math.floor(h3(k, 1) * W),
      y = Math.floor(h3(k, 2) * H),
      c = cols[k % 4],
      kind = k % 3
    if (kind === 0) for (let i = 0; i < 4; i++) P(g, (x + i) % W, (y + (i % 2)) % H, c)
    else if (kind === 1) {
      P(g, x, y, c)
      P(g, (x + 1) % W, y, c)
      P(g, x, (y + 1) % H, c)
    } else {
      P(g, x, y, c)
      P(g, (x + 2) % W, y, c)
      P(g, (x + 1) % W, (y + 1) % H, c)
    }
  }
  for (let k = 0; k < 60; k++) P(g, h3(k, 3) * W, h3(k, 4) * H, '#1d1438')
  return tile
}

// The big sign's two colours, as the prize counter can re-gas them.
export const NEON = { classic: ['#ff4fa3', '#3fe0ff'], mint: ['#7cf5c4', '#ffd36b'], sunset: ['#ff8a3c', '#ff5d8f'] }

// ---------- neon ----------

function neonText(g, text, x, y, color, scale, flicker = () => true) {
  let cx = x
  for (const ch of text) {
    const on = flicker(ch, cx)
    const img = textImage(ch, on ? color : '#3a2340', { size: 'big' })
    const w = img.width * scale,
      h = img.height * scale
    if (on) {
      g.globalAlpha = 0.22
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-2, 0], [2, 0], [0, -2], [0, 2]])
        g.drawImage(textImage(ch, color, { size: 'big' }), cx + dx, y + dy, w, h)
      g.globalAlpha = 1
    }
    g.drawImage(img, cx, y, w, h)
    if (on) {
      // The hot core of the tube.
      g.globalAlpha = 0.55
      g.drawImage(textImage(ch, '#ffffff', { size: 'big' }), cx, y, w, h / 2)
      g.globalAlpha = 1
    }
    cx += w + scale
  }
  return cx - x - scale
}

// ---------- plushies ----------

const PLUSH = {
  bear: { c: '#b07a4a', d: '#7a4f2a', map: ['.#...#.', '#######', '##.#.##', '#######', '.#####.', '#######', '.##.##.'] },
  duck: { c: '#ffd36b', d: '#ff9a3c', map: ['..###..', '.#####.', '.##.#dd', '.#####.', '#######', '#######', '.#####.'] },
  star: { c: '#ffe06b', d: '#c9a12a', map: ['...#...', '..###..', '#######', '.#.#.#.', '.#####.', '.##.##.', '.#...#.'] },
  cat: { c: '#9aa6bf', d: '#5f6a80', map: ['#.....#', '##...##', '#######', '#.#.#.#', '###d###', '.#####.', '.##.##.'] },
  frog: { c: '#6fd36b', d: '#2f8f3a', map: ['##...##', '#.#.#.#', '#######', '#ddddd#', '.#####.', '#######', '#.#.#.#'] },
  cloud: { c: '#f6f3ea', d: '#c9c3b4', map: ['..###..', '.#####.', '#######', '##.#.##', '#######', '#d###d#', '.#####.'] },
}
export const PLUSH_KINDS = Object.keys(PLUSH)
export function drawPlush(g, kind, x, y) {
  const p = PLUSH[kind] || PLUSH.bear
  p.map.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const ch = row[i]
      if (ch === '#') P(g, x + i, y + j, p.c)
      else if (ch === 'd') P(g, x + i, y + j, p.d)
      else if (ch === '.' && j > 0 && j < 6 && row[i - 1] === '#' && row[i + 1] === '#') P(g, x + i, y + j, INK)
    }
  })
}

// ---------- the cat ----------

export const COATS = {
  ginger: { c: '#e08a3c', d: '#a85a1f', eye: '#7cf5c4' },
  tuxedo: { c: '#2a2638', d: '#f6f3ea', eye: '#ffd36b' },
  calico: { c: '#f6f3ea', d: '#e08a3c', p: '#2a2638', eye: '#7cf5c4' },
  grey: { c: '#9aa6bf', d: '#5f6a80', eye: '#ffd36b' },
  // The weekend visitor: long white fur and blue eyes.
  snowball: { c: '#f6f3ea', d: '#c9c3b4', eye: '#6fb8ff', fluff: true },
}

// What the cat can wear on top of any coat, from the seasonal hooks.
export const OUTFITS = ['woolly', 'pumpkin']
const WOOL = '#e0485c',
  WOOL_LO = '#a83048',
  CREAM = '#f6f3ea'
// A bobble hat and scarf; hx is the head's left edge, hy its top row.
function drawWoollies(g, hx, hy, w) {
  R(g, hx, hy - 1, w, 1, CREAM)
  R(g, hx, hy - 3, w, 2, WOOL)
  if (w > 3) R(g, hx + 1, hy - 4, w - 2, 1, WOOL)
  P(g, hx + w - 1, hy - 2, WOOL_LO)
  P(g, hx + (w >> 1), hy - (w > 3 ? 5 : 4), CREAM)
}
const pumpkinBed = () =>
  cached('pumpkin-bed', 15, 9, (g) => {
    const rows = [[2, 11], [1, 13], [0, 15], [0, 15], [0, 15], [0, 15], [0, 15], [1, 13], [2, 11]]
    rows.forEach(([x, w], y) => R(g, x, y, w, 1, y < 1 ? '#7a3a14' : y > 6 ? '#c05a1c' : '#f08030'))
    for (const x of [3, 7, 11]) R(g, x, 1, 1, 7, '#c86420')
    for (const [x, y, w] of [[3, 3, 2], [4, 2, 1], [10, 3, 2], [10, 2, 1], [3, 5, 9], [4, 6, 2], [7, 6, 1], [9, 6, 2]]) R(g, x, y, w, 1, '#ffd36b')
    P(g, 6, 5, '#f08030')
    P(g, 9, 5, '#f08030')
  })

function drawCat(g, x, y, cat, t, coat = COATS.ginger, outfit = null) {
  const { c, d } = coat
  if (outfit === 'pumpkin' && cat.mode !== 'jump') {
    // Snug inside, paws over the rim, fast asleep or just looking out.
    const up = cat.mode !== 'sleep' ? 1 : 0
    const hy = y - 12 - up
    R(g, x - 2, hy, 5, 5, c)
    P(g, x - 2, hy - 1, c)
    P(g, x + 2, hy - 1, c)
    if (coat.p) R(g, x + 1, hy - 1, 2, 2, coat.p)
    if (coat.fluff) R(g, x - 3, hy + 2, 7, 1, c)
    for (const ex of [-1, 1]) P(g, x + ex, hy + 1 + (up ? 0 : 1), up ? coat.eye : shade(d, -0.3))
    g.drawImage(pumpkinBed(), x - 7, y - 9)
    P(g, x, hy + 3, d)
    R(g, x - 4, y - 9, 2, 1, d)
    R(g, x + 3, y - 9, 2, 1, d)
    return
  }
  if (cat.mode === 'sleep') {
    R(g, x - 4, y - 4, 9, 4, c)
    R(g, x - 3, y - 5, 7, 1, c)
    R(g, x + 3, y - 7, 3, 3, c)
    P(g, x + 3, y - 8, c)
    P(g, x + 5, y - 8, c)
    P(g, x + 4, y - 6, d)
    R(g, x - 6, y - 2, 3, 1, d)
    R(g, x - 3, y - 4, 1, 3, d)
    R(g, x, y - 4, 1, 3, d)
    if (coat.p) {
      R(g, x - 1, y - 4, 2, 2, coat.p)
      P(g, x + 4, y - 7, coat.p)
    }
    const breathe = Math.sin(t * 2) > 0 ? 1 : 0
    if (breathe) R(g, x - 3, y - 5, 6, 1, shade(c, 0.15))
    if (coat.fluff) {
      // A fluffy ruff and a big brush of a tail.
      R(g, x - 5, y - 3, 1, 3, c)
      R(g, x - 8, y - 3, 3, 2, c)
      P(g, x - 8, y - 4, c)
      P(g, x + 2, y - 6, d)
      P(g, x - 2, y - 5, shade(c, 0.15))
    }
    if (outfit === 'woolly') {
      drawWoollies(g, x + 3, y - 7, 3)
      R(g, x + 1, y - 5, 3, 1, WOOL)
      R(g, x + 1, y - 4, 1, 3, WOOL_LO)
    }
  } else {
    // Sitting up, or mid-leap.
    const air = cat.mode === 'jump'
    R(g, x - 2, y - 6, 5, 6, c)
    R(g, x - 3, y - 2, 7, 2, c)
    R(g, x - 2, y - 9, 5, 3, c)
    P(g, x - 2, y - 10, c)
    P(g, x + 2, y - 10, c)
    if (coat.p) {
      R(g, x + 1, y - 10, 2, 2, coat.p)
      R(g, x - 2, y - 5, 2, 2, coat.p)
    }
    if (coat.fluff) {
      R(g, x - 3, y - 7, 1, 4, c)
      R(g, x + 3, y - 7, 1, 4, c)
      R(g, x - 4, y - 1, 9, 1, c)
    }
    P(g, x - 1, y - 8, coat.eye)
    P(g, x + 1, y - 8, coat.eye)
    R(g, x - 1, y - 4, 3, 1, d)
    if (air) R(g, x - 6, y - 4, 4, 1, c)
    else R(g, x + 3, y - 1 - (Math.floor(t * 3) % 2), 3, 1, c)
    if (outfit === 'woolly') {
      drawWoollies(g, x - 2, y - 9, 5)
      R(g, x - 2, y - 6, 5, 1, WOOL)
      R(g, x + 1, y - 5, 1, 3, WOOL_LO)
    } else if (outfit === 'pumpkin') {
      // The lid comes along for the jump.
      R(g, x - 2, y - 11, 5, 2, '#f08030')
      R(g, x - 1, y - 12, 3, 1, '#f08030')
      P(g, x, y - 13, '#4f8a3c')
    }
  }
}

// ---------- one frame ----------

// Milliseconds to leave between frames. Things on the move (the camera, a coin,
// the claw) get every frame the display has; the rest of the room is happy with
// thirty a second, and a little under that when someone's asked for less motion.
export const frameGap = (moving, calm) => (moving ? 0 : calm ? 44 : 30)

// The least height, in screen pixels, the room leaves for the card: as much as
// most games' cards need. Shorter cards show more carpet, so the zoom and the
// floor hold still as you walk along instead of jumping with every card.
export const cardRoom = (width) => (width < 700 ? 376 : 393)

// With height to spare the machines stand a little back from the card, so
// there's carpet to see their light on.
export const floorStrip = (floorY) => clamp(floorY - 212, 0, 12)

export function hitBox(item, floorY) {
  return { x: item.x - 4, y: floorY - item.h - 2, w: item.w + 8, h: item.h + 6 }
}

// Where a cabinet's screen sits in world pixels.
export function screenRect(item, floorY) {
  return { x: item.x + SCREEN.x, y: floorY - item.h + SCREEN.y, w: SCREEN.w, h: SCREEN.h }
}

const screens = new Map()
function screenCanvas(id) {
  let c = screens.get(id)
  if (!c) {
    c = makeCanvas(SW, SH)
    screens.set(id, { c, g: ctx2d(c) })
    c = screens.get(id)
  }
  return c
}

// Everything that holds still while the camera does: the wall, the carpet and
// the light the machines throw on both. Painted once and kept until something
// in it changes.
let still = null,
  stillKey = ''
function backdrop(s) {
  const { AW, AH, floorY, camX, items } = s
  const look = s.look || {}
  // Machines warming up light the room in ten steps.
  const warm = items.map((it) => Math.round(clamp(s.power?.[it.id] ?? 1, 0, 1) * 10))
  const key = [AW, AH, floorY, camX, look.carpet, warm.join('')].join('|')
  if (key === stillKey) return still
  stillKey = key
  if (still?.width !== AW || still?.height !== AH) still = makeCanvas(AW, AH)
  const g = ctx2d(still)
  const wall = paintWall(floorY)
  const off = (((camX * WALL_DEPTH) % 96) + 96) % 96
  for (let x = -off; x < AW; x += 96) g.drawImage(wall, Math.round(x), 0)
  const carpet = paintCarpet(look.carpet)
  const coff = ((camX % 64) + 64) % 64
  for (let y = floorY; y < AH; y += 64) for (let x = -coff; x < AW; x += 64) g.drawImage(carpet, Math.round(x), y)
  R(g, 0, floorY, AW, 1, '#05030a')
  const edge = cached('edge', 64, 10, (eg) => {
    for (let y = 1; y < 10; y++) for (let x = 0; x < 64; x++) if (dither(x, y) < 0.5 - y * 0.05) P(eg, x, y, 'rgba(5,3,10,0.7)')
  })
  for (let x = -coff; x < AW; x += 64) g.drawImage(edge, Math.round(x), floorY)
  items.forEach((it, i) => {
    const sx = Math.round(it.x - camX)
    if (sx > AW + 40 || sx + it.w < -40 || !warm[i]) return
    const col = it.color || GLOW[it.kind]
    g.globalAlpha = warm[i] / 10
    g.drawImage(halo(col, it.w + 44, 84), sx - 22, floorY - it.h - 24)
    g.drawImage(pool(col, it.w + 26, 30), sx - 13, floorY + 1)
    g.globalAlpha = 1
  })
  return still
}
// The light from the machines that aren't cabinets.
const GLOW = { claw: '#ff6fae', jukebox: '#ffb35c', counter: '#ffd36b', tokens: '#ff5d6c' }

// Browsing something for a cat at the prize counter, the cat in question hops
// up on the counter to model it, wherever it was napping.
function modelling(s) {
  if (s.items[s.sel]?.kind !== 'counter') return null
  const group = s.shop?.items[s.shop.browse]?.group
  return group === 'cat' || group === 'outfit' ? 'cat' : group === 'visitor' ? 'visitor' : null
}

export function drawRoom(g, s) {
  const { AW, AH, floorY, camX, t, items, sel, hover, calm } = s
  const look = s.look || {}
  const wallX = camX * WALL_DEPTH
  const season = seasonOn(s.day)
  g.drawImage(backdrop(s), 0, 0)

  // The neon strip along the wall behind the machines.
  const ny = floorY - 58
  const pulse = calm ? 0.55 : 0.55 + 0.25 * Math.sin(t * 1.6)
  const tubes = NEON[look.neon] || NEON.classic
  R(g, 0, ny - 1, AW, 3, alpha(tubes[0], 0.12 * pulse))
  R(g, 0, ny, AW, 1, alpha(shade(tubes[0], 0.25), 0.6 + 0.3 * pulse))

  // What hangs above the ticker, if there's wall enough.
  const above = floorY - 156
  drawWallNeon(g, tubes, wallX, AW, above, t, s.flicker || 0, calm)
  drawHangings(g, season, wallX, AW, above, t, calm)
  if (season === 'winter' && floorY > 170) drawBulbString(g, wallX, AW, t, calm, signPlace(floorY))
  drawBunting(g, s, wallX, season)
  drawWallDecor(g, s, wallX)

  // The spotlight follows the selection.
  if (s.spot != null) drawSpot(g, s.spot - camX, floorY, t, calm)
  if (look.ceiling === 'disco') drawDisco(g, s)

  drawEnds(g, s)
  items.forEach((item, i) => {
    const sx = Math.round(item.x - camX)
    // Something small in one gap in three, for the time of year.
    const prop = i < items.length - 1 && gapProp(s.day, i)
    const mid = (item.x + item.w + items[Math.min(i + 1, items.length - 1)].x) / 2 - camX
    if (prop && mid > -10 && mid < AW + 10) drawGapProp(g, prop, mid, floorY, t, calm)
    if (sx > AW + 12 || sx + item.w < -12) return
    const view = { ...s, i, sx, y0: floorY - item.h, selected: i === sel, hovered: i === hover }
    // A little perspective: the side nearest the middle of the view shows.
    const lean = clamp(Math.round(((item.cx - camX - AW / 2) / AW) * -12), -5, 5)
    shadow(g, sx, floorY, item.w)
    if (lean) side(g, item, sx, view.y0, lean)
    if (item.kind === 'cabinet') drawCabinet(g, item, view)
    else if (item.kind === 'claw') drawClaw(g, item, view)
    else if (item.kind === 'jukebox') drawJukebox(g, item, view)
    else if (item.kind === 'counter') drawCounter(g, item, view)
    else drawChange(g, item, view)
    dressRoof(g, item, view, season)
    if (view.selected) {
      const bob = calm ? 0 : Math.round(Math.sin(t * 5) * 1.5)
      const ax = sx + item.w / 2
      const ay = view.y0 - (item.kind === 'cabinet' ? 12 : 9) + bob
      R(g, ax - 3, ay, 7, 1, INK)
      R(g, ax - 2, ay + 1, 5, 1, '#7cf5c4')
      R(g, ax - 1, ay + 2, 3, 1, '#7cf5c4')
      P(g, ax, ay + 3, '#7cf5c4')
      R(g, ax - 3, ay - 1, 7, 1, INK)
      R(g, ax - 2, ay, 5, 1, '#7cf5c4')
    }
  })

  // Things on the carpet: dropped tokens and their glints.
  for (const tok of s.floorTokens || []) {
    const x = Math.round(tok.x - camX),
      y = floorY + 4
    if (x < -6 || x > AW + 6) continue
    R(g, x - 2, y + 3, 5, 1, 'rgba(0,0,0,0.5)')
    R(g, x - 2, y - 1, 5, 4, INK)
    R(g, x - 1, y - 2, 3, 6, INK)
    R(g, x - 1, y - 1, 3, 4, '#f2c14e')
    P(g, x - 1, y - 1, '#fff2b0')
    P(g, x, y, '#b8913f')
    const k = (t * 1.4 + tok.x * 0.01) % 2
    if (k < 0.35) {
      const arm = Math.round(Math.sin((k / 0.35) * Math.PI) * 3)
      R(g, x + 2 - arm, y - 3, arm * 2 + 1, 1, '#fff6cf')
      R(g, x + 2, y - 3 - arm, 1, arm * 2 + 1, '#fff6cf')
    }
  }

  // The cats, asleep on a machine or leaping between them: the arcade's own,
  // and the weekend visitor if one's dropped in.
  const posing = modelling(s)
  for (const [c, coat, phase, who] of [
    [s.cat, COATS[look.cat] || COATS.ginger, 0, 'cat'],
    [s.visitor, COATS.snowball, 0.5, 'visitor'],
  ]) {
    if (!c || who === posing) continue
    const outfit = who === 'cat' ? look.outfit : null
    drawCat(g, Math.round(c.x - camX), Math.round(c.y), c, t, coat, outfit)
    if (c.mode === 'sleep')
      for (let k = 0; k < 3; k++) {
        const u = ((calm ? 0.1 : t * 0.5) + k / 3 + phase) % 1
        g.globalAlpha = 1 - u
        drawText(g, 'Z', c.x - camX + 6 + u * 6 + Math.sin(u * 6) * 1.5, c.y - (outfit === 'pumpkin' ? 16 : 12) - u * 12, '#c9cfe0')
        g.globalAlpha = 1
      }
  }

  for (const p of s.particles || []) {
    const x = Math.round(p.x - camX * (p.wall ? WALL_DEPTH : 1)),
      y = Math.round(p.y)
    g.globalAlpha = clamp(p.life / (p.max || 1), 0, 1)
    if (p.text) drawText(g, p.text, x, y, p.color, { center: true, outline: INK })
    else if (p.note) {
      R(g, x, y - 3, 1, 4, p.color)
      R(g, x - 2, y, 2, 2, p.color)
      R(g, x + 1, y - 3, 2, 1, p.color)
    } else R(g, x, y, p.size || 1, p.size || 1, p.color)
    g.globalAlpha = 1
  }
  vignette(g, AW, AH)
}

function shadow(g, sx, floorY, w) {
  const c = cached('shadow:' + w, w + 12, 3, (sg) => {
    R(sg, 3, 0, w + 6, 2, 'rgba(0,0,0,0.55)')
    for (let x = 0; x < w + 12; x++) if (dither(x, 2) < 0.45) P(sg, x, 2, 'rgba(0,0,0,0.4)')
  })
  g.drawImage(c, sx - 6, floorY)
}

function side(g, item, sx, y0, lean) {
  const n = Math.abs(lean)
  const c = cached('side:' + item.id + ':' + lean, n, item.h, (sg) => {
    const base = item.side || { claw: '#3a1d4a', jukebox: '#3a1a10', counter: '#3a2416' }[item.kind] || '#2a3550'
    for (let k = 0; k < n; k++) {
      const x = lean > 0 ? k : n - 1 - k
      R(sg, x, 3 + k, 1, item.h - 3 - k, k === n - 1 ? INK : shade(base, -0.1 - k * 0.06))
      if (k < n - 1 && item.color) R(sg, x, 80, 1, 2, shade(item.color, -0.3))
    }
  })
  g.drawImage(c, lean > 0 ? sx + item.w : sx - n, y0)
}

// The roof: a figure for each cabinet, and the season's snow, web or sprig.
// The names on the marquees and the screens stay clear.
function dressRoof(g, item, v, season) {
  const { sx, y0, t, i, calm } = v
  const wide = item.kind === 'cabinet' ? 3 : 0
  const w = item.w + wide * 2
  if (season === 'winter') {
    if (item.kind === 'jukebox') g.drawImage(snowDome(item.w), sx, y0 - 3)
    else {
      const inset = item.kind === 'counter' ? 4 : 0
      g.drawImage(snowCap(w - inset * 2, (i % 5) + 1), sx - wide + inset, y0 - 4)
    }
    if (item.kind === 'cabinet') g.drawImage(icicles(w, 7, i % 4), sx - wide, y0 + 21)
  } else if (item.kind === 'cabinet') drawRoofTouch(g, season, i, sx - wide, y0, w)
  if (item.kind === 'cabinet') drawTopper(g, item.id, sx + Math.round((item.w - TOPPER.w) / 2), y0 - TOPPER.h, t + i, calm)
}
// Snow settles on the jukebox's round top.
const snowDome = (w) =>
  cached('dome:' + w, w, 14, (g) => {
    const r = w / 2
    for (let x = 6; x < w - 6; x++) {
      const y = 3 + Math.round(r - Math.sqrt(r * r - (x - r + 0.5) * (x - r + 0.5)))
      const deep = Math.round(3 - Math.abs(x - r) * 0.1 + Math.sin(x * 0.5) * 0.7)
      if (deep > 0) R(g, x, y - deep, 1, deep + 1, '#eef5ff'), P(g, x, y, '#b4c8e8')
    }
  })

// Something at each end of the room: a plant by the way in, another at the far
// end, and the cleaner's bucket beside the staff door.
function drawEnds(g, s) {
  const { camX, AW, floorY, t, calm, worldWidth } = s
  for (const x of [71, worldWidth - 75]) {
    const px = Math.round(x - camX)
    if (px > -24 && px < AW) drawPot(g, s.day, px, floorY, t, calm)
  }
  const bx = Math.round(worldWidth - 17 - camX)
  if (bx < AW) {
    const mop = cached('mop', 16, 44, (g) => {
      for (let y = 0; y < 30; y++) P(g, 13 - Math.floor(y / 5), y, y % 9 === 4 ? '#8a5a33' : '#b07a4a')
      R(g, 1, 29, 13, 1, '#c9d2e4')
      R(g, 1, 30, 13, 13, INK)
      R(g, 2, 30, 11, 12, '#ffc83c')
      R(g, 2, 30, 2, 12, '#ffe08a')
      R(g, 11, 30, 2, 12, '#c9922a')
      drawText(g, '!', 7, 33, INK)
      R(g, 3, 27, 6, 3, '#d6d0c4')
      R(g, 2, 28, 1, 2, '#d6d0c4')
      P(g, 3, 43, INK)
      P(g, 11, 43, INK)
    })
    R(g, bx, floorY + 2, 15, 2, 'rgba(0,0,0,0.5)')
    g.drawImage(mop, bx, floorY - 41)
  }
}

function drawSpot(g, x, floorY, t, calm) {
  const half = Math.ceil(3 + (floorY - 6) * 0.3)
  const cone = cached('spot:' + floorY, half * 2 + 2, floorY + 10, (sg) => {
    const cx = half + 1
    for (let y = 14; y < floorY + 8; y++) {
      const hw = 3 + (y - 14) * 0.3
      for (let px = Math.floor(cx - hw); px <= cx + hw; px++) if (dither(px, y) < 0.16) P(sg, px, y, 'rgba(255,236,190,0.35)')
    }
    for (let y = floorY + 1; y < floorY + 9; y++) {
      const hw = 28 - (y - floorY) * 2.5
      for (let px = Math.floor(cx - hw); px <= cx + hw; px++) if (dither(px, y) < 0.35) P(sg, px, y, 'rgba(255,236,190,0.22)')
    }
  })
  g.globalAlpha = calm ? 0.9 : 0.8 + 0.2 * Math.sin(t * 2)
  g.drawImage(cone, Math.round(x) - half - 1, 0)
  g.globalAlpha = 1
}

// A row of bulbs, chasing on the chosen machine and winking on the rest.
function bulbs(g, x0, x1, y, t, selected, color, calm) {
  const w = x1 - x0 + 1
  const step = calm ? 0 : selected ? Math.floor(t * 12) % 3 : Math.floor(t * 1.5) % 5
  const n = selected ? 3 : 5
  const c = cached('bulbs:' + w + color + n + step, w, 1, (bg) => {
    for (let x = 0, i = 0; x < w; x += 4, i++) P(bg, x, 0, (i + step) % n === 0 ? '#fff6cf' : shade(color, -0.35))
  })
  g.drawImage(c, x0, y)
}

// The glass over a cabinet's screen: scanlines, rounded corners and a glint.
const SCREEN_RATE = 15
const glass = () =>
  cached('glass', SW, SH, (g) => {
    for (let k = 1; k < SH; k += 2) R(g, 0, k, SW, 1, 'rgba(0,0,0,0.18)')
    for (const [x, y] of [[0, 0], [SW - 1, 0], [0, SH - 1], [SW - 1, SH - 1]]) P(g, x, y, '#1f1930')
    R(g, 2, 1, 6, 1, 'rgba(255,255,255,0.18)')
    R(g, 1, 2, 1, 4, 'rgba(255,255,255,0.12)')
  })
// The joystick, leaning, and the three buttons, one of them lit.
const controls = (lean, lit) =>
  cached('controls:' + lean + ':' + lit, 36, 8, (g) => {
    R(g, 2, 3, 1, 4, '#c9c1b0')
    R(g, 1 + lean, 0, 3, 3, INK)
    R(g, 1 + lean, 0, 3, 2, '#ff5d6c')
    P(g, 1 + lean, 0, '#ffc1c8')
    ;['#ff5d6c', '#7cf5c4', '#ffd36b'].forEach((c, k) => {
      R(g, 17 + k * 6, 4, 3, 2, lit === k ? shade(c, 0.5) : c)
      R(g, 17 + k * 6, 6, 3, 1, shade(c, -0.4))
    })
  })

function drawCabinet(g, item, v) {
  const { sx, y0, t, selected, hovered } = v
  g.drawImage(cabinetBody(item, v.look?.cabinet), sx - 4, y0)
  bulbs(g, sx - 2, sx + item.w + 1, y0, t, selected, item.color, v.calm)
  bulbs(g, sx - 2, sx + item.w + 1, y0 + 20, t + 0.2, selected, item.color, v.calm)
  if (hovered && !selected) R(g, sx - 2, y0 + 1, item.w + 4, 19, 'rgba(255,255,255,0.12)')
  // A gold star on top once today's puzzle is done.
  if (v.scores?.[item.id]?.today != null) {
    const x = sx + 3,
      y = y0 - 6
    R(g, x + 2, y, 1, 7, INK)
    R(g, x, y + 2, 5, 3, INK)
    R(g, x - 1, y + 2, 7, 1, INK)
    R(g, x + 1, y + 1, 3, 5, INK)
    R(g, x + 2, y + 1, 1, 5, '#ffd36b')
    R(g, x + 1, y + 3, 3, 1, '#ffd36b')
    R(g, x, y + 2, 5, 1, '#ffd36b')
    P(g, x + 1, y + 5, '#ffd36b')
    P(g, x + 3, y + 5, '#ffd36b')
    P(g, x + 2, y + 2, '#fff6cf')
    const k = (t * 0.9 + v.i * 0.37) % 3
    if (k < 0.3) {
      const arm = Math.round(Math.sin((k / 0.3) * Math.PI) * 2)
      R(g, x + 5 - arm, y, arm * 2 + 1, 1, '#fff6cf')
      R(g, x + 5, y - arm, 1, arm * 2 + 1, '#fff6cf')
    }
  }
  // A gold crown beside it when you hold today's top spot (the right end of
  // the roof is where the cat naps).
  if (v.scores?.[item.id]?.top?.mine) {
    const x = sx + 13,
      y = y0 - 6
    R(g, x - 1, y, 9, 7, INK)
    R(g, x, y + 3, 7, 3, '#ffd36b')
    P(g, x, y + 1, '#ffd36b')
    P(g, x, y + 2, '#ffd36b')
    P(g, x + 3, y + 1, '#ffd36b')
    P(g, x + 3, y + 2, '#ffd36b')
    P(g, x + 6, y + 1, '#ffd36b')
    P(g, x + 6, y + 2, '#ffd36b')
    R(g, x, y + 5, 7, 1, '#c98a2b')
    P(g, x + 3, y + 4, '#ff5d6c')
    if ((t * 0.7 + v.i * 0.29) % 2 < 0.2) P(g, x + 1, y + 3, '#fff6cf')
  }
  // The screen: attract mode behind its glass, redrawn as often as its big
  // pixels need. Off-screen machines don't get this far.
  const sc = screenCanvas(item.id)
  const on = v.power?.[item.id] ?? 1
  const coming = v.insert?.id === item.id
  const label = coming ? SCREEN_LABELS.credit : item.status !== 'play' ? SCREEN_LABELS.demo : selected ? SCREEN_LABELS.start : null
  const beat = Math.floor(t * SCREEN_RATE + v.i * 0.37) + '|' + label
  if (sc.beat !== beat) {
    sc.beat = beat
    drawScreen(sc.g, item.id, t + v.i * 1.7, {
      label,
      title: item.status === 'play' ? item.marquee : null,
      score: coming ? null : v.scores?.[item.id],
      color: item.color,
      special: v.specials?.[item.id] ?? null,
    })
    sc.g.drawImage(glass(), 0, 0)
  }
  const x = sx + SCREEN.x,
    y = y0 + SCREEN.y
  g.drawImage(sc.c, x, y)
  if (on < 1) {
    // Warming up: a bright line that opens into the picture.
    const open = Math.max(0, (on - 0.35) / 0.65)
    const hh = Math.round((SH / 2) * open)
    R(g, x, y, SW, SH / 2 - hh, '#05040a')
    R(g, x, y + SH / 2 + hh, SW, SH / 2 - hh, '#05040a')
    if (on > 0.05) {
      const ww = Math.round(SW * Math.min(1, on / 0.35))
      R(g, x + (SW - ww) / 2, y + SH / 2 - 1 - hh, ww, 1, '#f6f3ea')
    }
  }
  R(g, x - 1, y - 1, SW + 2, 1, alpha(item.color, 0.25))
  R(g, x - 1, y + SH, SW + 2, 1, alpha(item.color, 0.25))
  // Joystick and buttons.
  const live = selected || hovered
  const lean = live && !v.calm ? Math.round(Math.sin(t * 7) * 1.4) : 0
  const lit = selected ? Math.floor(t * 4) % 3 : -1
  g.drawImage(controls(lean, lit), sx + 12, y0 + 62)
  // Coin slots glow; FREE PLAY or a COMING SOON sign below.
  const glow = 0.6 + 0.4 * Math.sin(t * 3 + v.i)
  for (const cx of [20, 29]) R(g, sx + cx + 1, y0 + 89, 1, 4, alpha('#ff7a3c', glow))
  if (item.status === 'play') {
    const blink = Math.floor(t * 1.5) % 4 !== 0
    drawText(g, 'FREE PLAY', sx + item.w / 2, y0 + 106, blink ? '#7cf5c4' : '#2f6b5a', { center: true })
  } else {
    const sway = Math.round(Math.sin(t * 1.3 + v.i) * 1.2)
    const px = sx + 10 + sway,
      py = y0 + 88
    R(g, sx + 14, y0 + 81, 1, py - y0 - 81, '#c9c1b0')
    R(g, sx + 37, y0 + 81, 1, py - y0 - 81, '#c9c1b0')
    R(g, px - 1, py - 1, 34, 17, INK)
    R(g, px, py, 32, 15, '#f6f3ea')
    R(g, px, py + 14, 32, 1, '#c9c3b4')
    drawText(g, 'COMING', px + 16, py + 2, '#c22a3a', { center: true })
    drawText(g, 'SOON', px + 16, py + 8, INK, { center: true })
    R(g, px - 1, py - 1, 4, 2, 'rgba(255,236,150,0.8)')
    R(g, px + 29, py - 1, 4, 2, 'rgba(255,236,150,0.8)')
  }
  // The coin going in.
  if (v.insert?.id === item.id && v.insert.coin) {
    const c = v.insert.coin
    const cx = Math.round(c.x - v.camX),
      cy = Math.round(c.y)
    const wd = Math.max(1, Math.round(Math.abs(Math.cos(c.spin)) * 4))
    R(g, cx - Math.floor(wd / 2) - 1, cy - 3, wd + 2, 7, INK)
    R(g, cx - Math.floor(wd / 2), cy - 2, wd, 5, '#f2c14e')
    if (wd > 2) P(g, cx - 1, cy - 1, '#fff2b0')
  }
}

function drawClaw(g, item, v) {
  const { sx, y0, t, selected } = v
  g.drawImage(clawBody(item), sx, y0)
  bulbs(g, sx + 1, sx + item.w - 2, y0, t, selected, '#ff6fae', v.calm)
  const claw = v.claw
  // Prizes in the pile.
  for (const p of claw.pile) if (!p.gone && p !== claw.held) drawPlush(g, p.kind, sx + p.x, y0 + p.y)
  // Rail, carriage, cable and claw.
  R(g, sx + 4, y0 + 21, item.w - 8, 1, '#5a5468')
  const cx = sx + Math.round(claw.x),
    cy = y0 + 22 + Math.round(claw.drop)
  R(g, cx - 3, y0 + 20, 7, 3, '#8a8496')
  R(g, cx, y0 + 23, 1, cy - y0 - 23, '#c9c1b0')
  const open = claw.open
  R(g, cx - 2, cy, 5, 2, '#c9c1b0')
  R(g, cx - 2 - open, cy + 2, 1, 3, '#e6e1d6')
  R(g, cx + 2 + open, cy + 2, 1, 3, '#e6e1d6')
  P(g, cx - 1 - open, cy + 5, '#e6e1d6')
  P(g, cx + 1 + open, cy + 5, '#e6e1d6')
  if (claw.held) drawPlush(g, claw.held.kind, cx - 3, cy + 4)
  // A won prize waits behind the flap for a moment.
  if (claw.won) drawPlush(g, claw.won.kind, sx + 43, y0 + 98)
  // Glass reflections over everything inside.
  for (let k = 0; k < 2; k++) {
    const gx = sx + 10 + k * 22
    for (let y = 0; y < 50; y++) if ((y + k) % 2 === 0) P(g, gx + Math.floor(y / 4), y0 + 20 + y, 'rgba(255,255,255,0.08)')
  }
  // Joystick and the big red button.
  const jx = sx + 11 + (claw.phase === 'aim' ? Math.round(Math.sin(t * 9)) : 0)
  R(g, sx + 11, y0 + 75, 1, 5, '#c9c1b0')
  R(g, jx - 1, y0 + 73, 3, 3, '#ff5d6c')
  const pressed = claw.phase === 'drop'
  R(g, sx + 41, y0 + 79 + (pressed ? 1 : 0), 5, 3, pressed ? '#ff8a96' : '#ff3c50')
  // Token slot glow, and the light along the top when someone is playing.
  R(g, sx + 16, y0 + 96, 1, 4, alpha('#ffd36b', 0.5 + 0.5 * Math.sin(t * 3)))
  if (claw.phase !== 'idle') for (let x = 6; x < item.w - 6; x += 3) P(g, sx + x, y0 + 18, (x + Math.floor(t * 20)) % 6 < 3 ? '#ffd6ea' : '#7a2a5a')
}

function drawJukebox(g, item, v) {
  const { sx, y0, t, selected } = v
  const playing = v.music?.playing
  g.drawImage(jukeboxBody(item), sx, y0)
  const r = item.w / 2
  const bands = ['#ff4fa3', '#ffd36b', '#3fe0ff', '#7cf5c4']
  for (let b = 0; b < 3; b++) {
    const rr = r - 3 - b * 4
    const col = bands[(b + (playing ? Math.floor(t * 4) : 0)) % 4]
    for (let a = 0; a <= 40; a++) {
      const ang = Math.PI + (a / 40) * Math.PI
      P(g, sx + r + Math.round(Math.cos(ang) * rr), y0 + r + Math.round(Math.sin(ang) * rr), playing || selected ? col : shade(col, -0.5))
    }
  }
  // The spinning record.
  const cx = sx + r,
    cy = y0 + 41
  for (let y = -8; y <= 8; y++)
    for (let x = -8; x <= 8; x++) {
      const d = Math.hypot(x, y)
      if (d > 8.5) continue
      let c = '#0b0812'
      if (d < 2.5) c = '#ff4fa3'
      else if (Math.round(d) % 3 === 0) c = '#1f1930'
      const ang = Math.atan2(y, x) - (playing ? t * 6 : 0)
      if (d > 3 && Math.abs(((ang % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) - 0.8) < 0.22) c = '#5a5468'
      P(g, cx + x, cy + y, c)
    }
  if (playing && v.music.song < 5) R(g, sx + 9 + v.music.song * 7, y0 + 55, 5, 4, '#ffd36b')
  // Bass cones thump in time.
  if (playing) {
    const thump = Math.floor(t * 4) % 2
    R(g, sx + 10 - thump, y0 + 70, 2, 14, 'rgba(255,214,150,0.15)')
    R(g, sx + item.w - 12 + thump, y0 + 70, 2, 14, 'rgba(255,214,150,0.15)')
  }
}

function drawChange(g, item, v) {
  const { sx, y0, t, selected } = v
  g.drawImage(changeBody(item), sx, y0)
  const on = Math.floor(t * 2) % 6 !== 0 || selected
  drawText(g, 'TOKENS', sx + item.w / 2, y0 + 7, on ? '#ff5d6c' : '#6a1a26', { center: true })
  if (on) R(g, sx + 4, y0 + 4, item.w - 8, 11, 'rgba(255,93,108,0.08)')
  // Coins waiting in the cup when today's tokens are unclaimed.
  if (v.daily)
    for (let k = 0; k < 3; k++) {
      const x = sx + 9 + k * 6,
        y = y0 + 82
      R(g, x, y, 4, 3, '#f2c14e')
      P(g, x, y, '#fff2b0')
      if (Math.floor(t * 2 + k) % 4 === 0) P(g, x + 1, y - 2, '#fff6cf')
    }
  R(g, sx + 6, y0 + 60, item.w - 12, 3, alpha('#7cf5c4', v.daily ? 0.5 + 0.4 * Math.sin(t * 4) : 0.15))
}

// ---------- the prize counter ----------

// Where each prize hangs on the pegboard, in the counter's own pixels.
export const PEG = { x: 3, y: 15, w: 13, h: 18, cols: 6, rows: 3 }
export const pegSlot = (i) => ({ x: PEG.x + (i % PEG.cols) * PEG.w, y: PEG.y + Math.floor(i / PEG.cols) * PEG.h })

function counterBody(item) {
  const W = item.w,
    H = item.h,
    top = H - 40 // the counter top
  return cached('counter', W, H, (g) => {
    // The sign.
    R(g, 4, 0, W - 8, 13, INK)
    R(g, 5, 1, W - 10, 11, '#3a1250')
    R(g, 5, 1, W - 10, 1, '#6a2a8a')
    // Pegboard behind the counter.
    R(g, 2, 13, W - 4, top - 12, INK)
    R(g, 3, 13, W - 6, top - 13, '#a7814f')
    for (let y = 15; y < top; y += 3) for (let x = 5; x < W - 4; x += 3) P(g, x, y, '#86643b')
    R(g, 3, 13, W - 6, 1, '#c9a46c')
    // A chalkboard beside the seasonal hooks.
    R(g, 32, 53, 47, 15, INK)
    R(g, 33, 54, 45, 13, '#8a5a33')
    R(g, 34, 55, 43, 11, '#22352e')
    drawText(g, 'SEASONAL', 56, 55, '#e6f0e2', { center: true })
    drawText(g, 'SPECIALS', 56, 61, '#ffd36b', { center: true })
    // The counter top.
    R(g, 0, top, W, 5, INK)
    R(g, 1, top + 1, W - 2, 3, '#8a5a33')
    R(g, 1, top + 1, W - 2, 1, '#c08850')
    // The glass case: sweets on the top shelf, ticket rolls below.
    R(g, 0, top + 5, W, H - top - 5, INK)
    R(g, 2, top + 6, W - 4, H - top - 11, '#16233a')
    R(g, 2, top + 21, W - 4, 1, '#3a4a68')
    const sweets = ['#ff6fae', '#ffd36b', '#7cf5c4', '#5fd4ff', '#b48cff']
    for (let k = 0; k < Math.floor((W - 8) / 7); k++) {
      const x = 4 + k * 7
      R(g, x, top + 16, 5, 5, INK)
      R(g, x + 1, top + 17, 3, 3, sweets[k % 5])
      P(g, x + 1, top + 17, '#ffffff')
      if (k % 3 === 1) R(g, x - 1, top + 18, 7, 1, sweets[(k + 2) % 5])
    }
    for (let k = 0; k < Math.floor((W - 8) / 16); k++) {
      const x = 5 + k * 16
      R(g, x, top + 25, 10, 8, '#ff8fb8')
      R(g, x, top + 25, 10, 1, '#ffd0e2')
      R(g, x + 3, top + 27, 4, 4, '#16233a')
      R(g, x + 10, top + 30, 4, 3, '#ff8fb8')
    }
    for (let k = 0; k < Math.floor((W - 4) / 22); k++)
      for (let y = top + 7; y < H - 6; y++) {
        const x = Math.round(8 + k * 22 + (y - top - 7) / 2)
        if (dither(x, y) < 0.5) P(g, x, y, 'rgba(255,255,255,0.14)')
      }
    R(g, 1, H - 5, W - 2, 4, BODY_LO)
  })
}

function drawPrizeIcon(g, p, x, y, look) {
  if (p.group === 'cat' || p.group === 'visitor') {
    const coat = COATS[p.id]
    R(g, x + 2, y + 2, 7, 6, INK)
    R(g, x + 3, y + 3, 5, 4, coat.c)
    P(g, x + 2, y + 1, INK)
    P(g, x + 8, y + 1, INK)
    P(g, x + 3, y + 2, coat.c)
    P(g, x + 7, y + 2, coat.c)
    if (coat.p) R(g, x + 6, y + 3, 2, 2, coat.p)
    P(g, x + 4, y + 4, coat.eye)
    P(g, x + 6, y + 4, coat.eye)
    P(g, x + 5, y + 6, coat.d)
    if (coat.fluff) {
      P(g, x + 1, y + 5, coat.c)
      P(g, x + 9, y + 5, coat.c)
    }
  } else if (p.group === 'cabinet') {
    // A little machine in its new finish.
    const F = FINISHES[p.id]
    R(g, x + 2, y, 7, 10, INK)
    R(g, x + 3, y + 1, 5, 8, F.body)
    R(g, x + 3, y + 1, 5, 2, '#ff4fa3')
    R(g, x + 4, y + 3, 3, 2, '#3fe0ff')
    R(g, x + 3, y + 6, 5, 1, F.hi)
    if (F.grain) P(g, x + 4, y + 8, F.grain), P(g, x + 6, y + 7, F.grain)
    if (F.shine) P(g, x + 3, y + 7, F.shine), P(g, x + 4, y + 8, F.shine)
  } else if (p.group === 'neon') {
    const [a, b] = NEON[p.id]
    R(g, x, y + 1, 11, 8, '#1a1030')
    R(g, x + 1, y + 2, 9, 2, a)
    R(g, x + 1, y + 6, 9, 2, b)
    P(g, x + 2, y + 2, '#ffffff')
    P(g, x + 3, y + 6, '#ffffff')
  } else if (p.group === 'carpet') {
    R(g, x, y + 1, 11, 8, INK)
    if (p.id === 'stars') {
      R(g, x + 1, y + 2, 9, 6, '#1c1850')
      P(g, x + 2, y + 3, '#f6f3ea')
      P(g, x + 8, y + 6, '#ffd36b')
      P(g, x + 7, y + 3, '#8f88d8')
      R(g, x + 4, y + 4, 2, 2, '#ff6fae')
      R(g, x + 3, y + 5, 4, 1, '#ffd36b')
    } else {
      for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) R(g, x + 1 + i * 3, y + 2 + j * 3, 3, 3, (i + j) % 2 ? '#2a1a4a' : '#6a4aa8')
      P(g, x + 3, y + 3, '#3fe0ff')
      P(g, x + 7, y + 6, '#ff4fa3')
    }
  } else if (p.group === 'ceiling') {
    // A little mirror ball on its string.
    R(g, x + 5, y, 1, 2, '#8a7a9a')
    R(g, x + 3, y + 2, 5, 7, INK)
    R(g, x + 2, y + 3, 7, 5, INK)
    R(g, x + 3, y + 3, 5, 5, '#7f8ca8')
    P(g, x + 3, y + 3, '#e8f4ff')
    P(g, x + 5, y + 3, '#e8f4ff')
    P(g, x + 4, y + 5, '#e8f4ff')
    P(g, x + 6, y + 5, '#e8f4ff')
    P(g, x + 5, y + 7, '#e8f4ff')
    P(g, x + 1, y + 1, '#ff4fa3')
    P(g, x + 9, y + 2, '#3fe0ff')
  } else if (p.id === 'woolly') {
    // A bobble hat.
    P(g, x + 5, y, CREAM)
    R(g, x + 4, y + 1, 3, 1, WOOL)
    R(g, x + 3, y + 2, 5, 2, WOOL)
    R(g, x + 2, y + 4, 7, 2, WOOL)
    R(g, x + 8, y + 3, 1, 3, WOOL_LO)
    R(g, x + 1, y + 6, 9, 2, CREAM)
    for (let k = 2; k < 9; k += 2) R(g, x + k, y + 6, 1, 2, '#d6cfbf')
  } else if (p.id === 'pumpkin') {
    R(g, x + 5, y, 2, 2, '#4f8a3c')
    R(g, x + 1, y + 2, 9, 6, '#f08030')
    R(g, x + 2, y + 1, 7, 8, '#f08030')
    R(g, x + 2, y + 8, 7, 1, '#c05a1c')
    P(g, x + 3, y + 4, INK)
    P(g, x + 7, y + 4, INK)
    R(g, x + 3, y + 6, 5, 1, INK)
    P(g, x + 5, y + 7, INK)
  } else {
    // A record with a note.
    R(g, x + 1, y + 2, 7, 7, INK)
    R(g, x + 2, y + 3, 5, 5, '#1f1930')
    P(g, x + 4, y + 5, '#ffd36b')
    R(g, x + 9, y, 1, 6, '#ffd36b')
    R(g, x + 7, y + 5, 2, 2, '#ffd36b')
    P(g, x + 10, y + 1, '#ffd36b')
  }
}

function drawCounter(g, item, v) {
  const { sx, y0, t, selected } = v
  const shop = v.shop || { owned: [], browse: 0, tickets: 0, items: [] }
  const W = item.w
  g.drawImage(counterBody(item), sx, y0)
  bulbs(g, sx + 6, sx + W - 7, y0 + 1, t, selected, '#ffd36b', v.calm)
  bulbs(g, sx + 6, sx + W - 7, y0 + 11, t + 0.3, selected, '#ffd36b', v.calm)
  drawText(g, 'PRIZES', sx + W / 2, y0 + 4, '#ffd36b', { center: true })
  // The prizes on their hooks.
  shop.items.forEach((p, i) => {
    const s = pegSlot(i),
      x = sx + s.x,
      y = y0 + s.y
    R(g, x + 6, y, 3, 1, '#3a2818')
    R(g, x + 7, y + 1, 1, 1, '#3a2818')
    drawPrizeIcon(g, p, x + 2, y + 1, v.look)
    // The tag: a price, a tick once it's yours, ON while it's in use.
    const own = shop.owned.includes(p.id)
    const on = own && v.saved?.[p.group] === p.id
    const month = !own && !onSale(p, v.day) && MONTH_NAMES[p.month - 1].slice(0, 3).toUpperCase()
    const tag = month ? '#a8a2b8' : on ? '#ffd36b' : own ? '#7cf5c4' : '#f6f3ea'
    const wide = month ? 1 : 0
    R(g, x + 3 - wide, y + 11, 9 + wide * 2, 6 + wide, tag)
    R(g, x + 3 - wide, y + 17, 9 + wide * 2, 1, shade(tag, -0.45))
    // Out of its month, a seasonal prize says when it's back instead.
    if (month) {
      R(g, x + 2, y + 1, 11, 9, 'rgba(120,92,56,0.5)')
      drawText(g, month, x + 7.5, y + 12, INK, { center: true })
    } else if (own) {
      P(g, x + 5, y + 13, INK)
      P(g, x + 6, y + 14, INK)
      P(g, x + 7, y + 13, INK)
      P(g, x + 8, y + 12, INK)
      if (on && Math.floor(t * 2 + i) % 4 === 0) P(g, x + 12, y + 10, '#ffffff')
    } else drawText(g, String(p.price), x + 7.5, y + 12, p.price > shop.tickets ? '#b0283a' : INK, { center: true })
    if (selected && i === shop.browse && Math.floor(t * 3) % 3 !== 0) {
      R(g, x + 1, y - 1, 13, 1, '#ffe45c')
      R(g, x + 1, y + 18, 13, 1, '#ffe45c')
      R(g, x + 1, y - 1, 1, 20, '#ffe45c')
      R(g, x + 13, y - 1, 1, 20, '#ffe45c')
    }
  })
  // The bell, which wobbles when it's rung.
  const ring = t - (shop.bellAt ?? -9)
  const wob = ring < 0.6 ? Math.round(Math.sin(ring * 40) * (1 - ring / 0.6)) : 0
  const bx = sx + 7 + wob,
    by = y0 + item.h - 46
  R(g, bx, by + 5, 9, 2, INK)
  R(g, bx + 1, by + 2, 7, 4, INK)
  R(g, bx + 2, by + 1, 5, 1, INK)
  R(g, bx + 2, by + 2, 5, 3, '#f2c14e')
  P(g, bx + 3, by + 2, '#fff2b0')
  R(g, bx + 1, by + 5, 7, 1, '#b8913f')
  R(g, bx + 4, by - 1, 1, 2, INK)
  if (ring < 0.4)
    for (const [dx, dy] of [
      [-3, 0],
      [11, 0],
      [-2, -3],
      [10, -3],
    ])
      P(g, bx + dx, by + dy, '#fff6cf')
  // The ticket dispenser with its count.
  const dx = sx + W - 22,
    dy = y0 + item.h - 54
  R(g, dx, dy, 19, 15, INK)
  R(g, dx + 1, dy + 1, 17, 13, '#a3243a')
  R(g, dx + 1, dy + 1, 17, 1, '#d84a5e')
  R(g, dx + 2, dy + 3, 15, 7, '#1a0508')
  const pr = shop.print
  const u = pr ? clamp((t - pr.at) / 1.6, 0, 1) : 1
  const shown = pr ? Math.round(pr.from + (shop.tickets - pr.from) * u) : shop.tickets
  drawText(g, String(Math.min(999, shown)).padStart(3, '0'), dx + 9.5, dy + 4, '#ff4f5e', { center: true })
  R(g, dx + 4, dy + 12, 11, 1, INK)
  // A strip of tickets spills out as they print.
  if (pr && t - pr.at < 3.2) {
    const n = Math.min(10, Math.max(1, Math.ceil((shop.tickets - pr.from) / 5)))
    const len = Math.round(n * 4 * clamp((t - pr.at) / 1.6, 0, 1))
    g.globalAlpha = clamp((3.2 - (t - pr.at)) / 0.6, 0, 1)
    for (let k = 0; k < len; k++) {
      const y = dy + 13 + k,
        sway = Math.round(Math.sin(k * 0.5 + t * 3) * (k / 16))
      R(g, dx + 6 + sway, y, 7, 1, k % 4 === 3 ? '#c2577a' : '#ff8fb8')
    }
    g.globalAlpha = 1
  }
  const posing = modelling(v)
  if (posing) {
    const cat = posing === 'cat'
    // It curls up only to show off the bed.
    const mode = cat && v.look.outfit === 'pumpkin' && Math.floor(t / 3) % 2 ? 'sleep' : 'awake'
    drawCat(g, sx + 38, y0 + item.h - 40, { mode }, t, cat ? COATS[v.look.cat] || COATS.ginger : COATS.snowball, cat ? v.look.outfit : null)
  }
}

// ---------- the wall's own furniture ----------

// The neon sign goes big when the wall is tall enough, small when it isn't.
export function signPlace(floorY) {
  const big = floorY >= 200
  return big ? { x: 74, y: Math.max(27, floorY - 196), k: 2, w: 140, h: 34 } : { x: 74, y: Math.max(28, floorY - 160), k: 1, w: 90, h: 17 }
}

// Things that can hang from the ceiling (prizes).
export const CEILINGS = ['disco']

// A prize: a mirror ball turning over the floor, throwing specks of light
// across the wall and the carpet.
function drawDisco(g, s) {
  const { AW, floorY } = s
  const t = s.calm ? 2 : s.t
  const bx = Math.round(AW / 2) + 26,
    by = 20
  const cols = ['#fff6cf', '#3fe0ff', '#ff4fa3', '#ffd36b', '#7cf5c4']
  // Specks first, so the ball hangs in front of them.
  for (let k = 0; k < 30; k++) {
    const a = t * 0.45 + k * 2.39996
    const reach = 0.35 + ((k * 37) % 11) / 16
    const x = Math.round(bx + Math.cos(a) * AW * reach)
    const y = Math.round(28 + (((k * 53) % 17) / 17) * (floorY - 4) + Math.sin(a * 1.7) * 6)
    if (x < 0 || x >= AW) continue
    const front = Math.sin(a) > 0 ? 0.85 : 0.4
    R(g, x, y, 2, 2, alpha(cols[k % cols.length], front))
    if (k % 3 === 0) R(g, x - 1, y, 4, 1, alpha(cols[k % cols.length], front * 0.5))
  }
  R(g, bx, 0, 1, by - 6, '#8a7a9a')
  // The ball: a ring of ink, then facets that slide round as it turns.
  const r = 7
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++) {
      const d = x * x + y * y
      if (d > r * r + r) continue
      if (d > (r - 1) * (r - 1) + r - 1) {
        P(g, bx + x, by + y, INK)
        continue
      }
      const fx = Math.floor((x + t * 6) / 2) + 99,
        fy = Math.floor((y + r) / 2)
      const lit = (fx + fy) % 2 === 0
      const shadeY = y < -2 ? 0.95 : y > 2 ? 0.55 : 0.75
      P(g, bx + x, by + y, lit ? alpha('#e8f4ff', shadeY) : alpha('#7f8ca8', shadeY + 0.05))
    }
  // A glint that wanders over the top.
  const gx = bx - 3 + Math.round(((t * 2) % 6) - 3) + 3
  P(g, gx, by - 3, '#ffffff')
  if ((t * 1.3) % 1 < 0.25) {
    R(g, gx - 1, by - 3, 3, 1, '#ffffff')
    R(g, gx, by - 4, 1, 3, '#ffffff')
  }
}

function drawBunting(g, s, wallX, season) {
  const { AW, t, calm } = s
  const cols = flagsFor(season)
  // One stretch of flags, in as many positions as the breeze needs.
  const breeze = calm ? 0 : Math.floor((t * 1.5 * 8) / (Math.PI * 2)) % 8
  const tile = cached('bunting:' + season + breeze, 120, 12, (bg) => {
    for (let x = 0; x < 120; x += 12) {
      const sag = Math.round(Math.sin((x / 120) * Math.PI * 2) * 3 + 3)
      const sway = calm ? 0 : Math.round(Math.sin(((breeze + 0.5) / 8 + x / 120) * Math.PI * 2) * 0.8)
      R(bg, x, sag, 12, 1, '#4a3a5a')
      for (let k = 0; k < 4; k++) R(bg, x + 2 + k + sway * (k > 1 ? 1 : 0), sag + 1 + k, 8 - k * 2, 1, cols[(x / 12) % cols.length])
    }
  })
  for (let x = -(((wallX % 120) + 120) % 120); x < AW; x += 120) g.drawImage(tile, Math.round(x), 13)
}

function drawWallDecor(g, s, wallX) {
  const { floorY, t, AW, calm } = s
  const ox = -Math.round(wallX)
  // The way in: glass doors onto the street, and whatever weather it's having.
  const dx = ox + 8,
    dw = 56,
    dh = 78,
    dy = floorY - dh
  if (dx + dw > 0) {
    R(g, dx - 2, dy - 2, dw + 4, dh + 2, '#3a3448')
    drawStreet(g, dx, dy, dw, dh, seasonOn(s.day), t, calm)
    R(g, dx + dw / 2 - 1, dy, 2, dh, '#3a3448')
    R(g, dx + dw / 2 - 5, dy + 40, 2, 8, '#c9c1b0')
    R(g, dx + dw / 2 + 3, dy + 40, 2, 8, '#c9c1b0')
    R(g, dx, dy, dw, 1, '#5a5468')
    dressDoor(g, s.day, dx, dy, dw, dh)
    const lit = calm || Math.floor(t * 0.8) % 5 !== 4
    R(g, dx + 5, dy + 7, 18, 9, 'rgba(7,6,13,0.6)')
    drawText(g, 'OPEN', dx + 14, dy + 9, lit ? '#ff6fae' : '#4a2240', { center: true })
    if (lit) R(g, dx + 5, dy + 7, 18, 9, 'rgba(255,111,174,0.12)')
    // Welcome mat.
    R(g, dx + 6, floorY, dw - 12, 3, '#5a3a24')
    R(g, dx + 8, floorY + 1, dw - 16, 1, '#7a5234')
  }
  // The big sign, with a neon pencil that keeps sketching.
  const sign = signPlace(floorY)
  const signX = ox + sign.x,
    signY = sign.y,
    k = sign.k
  if (signX < AW && signX + 160 > 0) {
    const flick = s.flicker || 0
    const dropout = !calm && h3(Math.floor(t * 3), 9) < 0.05
    const off = (ch, x) => {
      const n = Math.floor(t * 8)
      if (flick > 0 && h3(x, n) < 0.5) return false
      return !(x - signX > 20 * k && x - signX < 27 * k && dropout)
    }
    const [n1, n2] = NEON[s.look?.neon] || NEON.classic
    // Steady most of the time, so it's painted once; letter by letter only
    // while it's flickering.
    if (flick <= 0 && !dropout) {
      const steady = cached('sign:' + n1 + n2 + k, 100 * k, 24 * k, (sg) => {
        neonText(sg, 'SKETCH', 4, 4, n1, k)
        neonText(sg, 'ARCADE', 4 + 6 * k, 4 + 9 * k, n2, k)
      })
      g.drawImage(steady, signX - 4, signY - 4)
    } else {
      neonText(g, 'SKETCH', signX, signY, n1, k, off)
      neonText(g, 'ARCADE', signX + 6 * k, signY + 9 * k, n2, k, (ch, x) => !(flick > 0 && h3(x, Math.floor(t * 9) + 3) < 0.4))
    }
    // The pencil draws a squiggle, then it fades and starts again.
    const px0 = signX + 43 * k,
      py0 = signY + 2 * k - (k === 1 ? 8 : 0)
    const u = calm ? 1 : (t % 4) / 3
    const pts = []
    for (let k = 0; k <= 40; k++) pts.push([px0 + k * 0.8, py0 + 20 + Math.round(Math.sin(k * 0.45) * 4)])
    const n = Math.floor(clamp(u, 0, 1) * pts.length)
    g.globalAlpha = u > 1 ? Math.max(0, 1 - (u - 1) * 3) : 1
    for (let k = 0; k < n; k++) P(g, pts[k][0], pts[k][1], '#ffd36b')
    g.globalAlpha = 1
    const [tx, ty] = pts[Math.min(n, pts.length - 1)]
    R(g, tx, ty - 9, 2, 7, '#ffd36b')
    R(g, tx + 2, ty - 11, 2, 7, '#ffd36b')
    P(g, tx, ty - 1, '#ff4fa3')
    P(g, tx + 1, ty - 2, '#ff4fa3')
  }
  // Prize shelf above the change machine.
  const shelfX = ox + 84,
    shelfY = floorY - 132
  if (shelfX < AW && shelfX + 50 > 0 && s.prizes && shelfY - 8 > signY + 17 * k) {
    R(g, shelfX, shelfY, 48, 2, '#8a5a33')
    R(g, shelfX, shelfY + 2, 48, 1, '#4e2f19')
    R(g, shelfX + 4, shelfY + 3, 1, 3, '#4e2f19')
    R(g, shelfX + 43, shelfY + 3, 1, 3, '#4e2f19')
    if (!s.prizes.length) drawText(g, 'PRIZES', shelfX + 24, shelfY - 7, '#4a3a5a', { center: true })
    s.prizes.slice(-6).forEach((kind, k) => drawPlush(g, kind, shelfX + 1 + k * 8, shelfY - 7))
  }
  // The LED ticker over the machines.
  const tickY = floorY - 148,
    tickX = ox + 196,
    tickW = Math.max(120, s.worldWidth * WALL_DEPTH - 230)
  if (tickX < AW && tickX + tickW > 0 && tickY > 40) drawTicker(g, tickX, tickY, tickW, s.ticker || '', t, seasonOn(s.day) === 'winter', calm ? AW : 0)
  // A staff door at the far end.
  const endX = ox + Math.round(s.worldWidth * WALL_DEPTH + (AW * (1 - WALL_DEPTH)) - 50)
  if (endX < AW && endX + 30 > 0) {
    g.drawImage(staffDoor(), endX - 12, floorY - 90)
  }
}

// The staff door: a porthole with someone's light on inside, a kick plate, and
// the green of the exit sign on the wall round it.
const staffDoor = () =>
  cached('staff', 50, 90, (g) => {
    g.drawImage(halo('#62f5a8', 50, 44), 0, 0)
    const x = 12
    R(g, x - 2, 26, 30, 64, '#4a4460')
    R(g, x - 2, 26, 30, 1, '#6a6484')
    R(g, x, 28, 26, 62, '#35456b')
    R(g, x, 28, 26, 1, '#4d6090')
    R(g, x, 28, 1, 62, '#4d6090')
    R(g, x + 8, 33, 10, 10, INK)
    R(g, x + 7, 34, 12, 8, INK)
    R(g, x + 8, 34, 10, 8, '#ffcf7a')
    R(g, x + 8, 34, 10, 3, '#ffe6b0')
    R(g, x + 12, 34, 1, 8, INK)
    R(g, x + 2, 46, 22, 9, INK)
    R(g, x + 3, 47, 20, 7, '#f6f3ea')
    drawText(g, 'STAFF', x + 13, 48, '#c22a3a', { center: true })
    R(g, x + 20, 60, 3, 2, '#e6e1d6')
    R(g, x + 20, 62, 1, 2, '#9a94a8')
    R(g, x + 2, 78, 22, 9, '#8a94ac')
    R(g, x + 2, 78, 22, 1, '#c3ccdf')
    R(g, x + 4, 13, 18, 9, INK)
    R(g, x + 5, 14, 16, 7, '#0d3a26')
    drawText(g, 'EXIT', x + 13, 15, '#7cffc0', { center: true })
  })

// Where each page of the ticker starts and ends along its text, for a strip
// with room for `width`. Pages break between words, never inside one.
export function tickerPages(text, width) {
  const pages = []
  for (const m of text.matchAll(/\S+/g)) {
    if (!/\w/.test(m[0])) continue // the stars between headlines
    const from = textWidth(text.slice(0, m.index)) + (m.index ? 1 : 0),
      to = from + textWidth(m[0]),
      last = pages.at(-1)
    if (last && to - last[0] <= width) last[1] = to
    else pages.push([from, to])
  }
  return pages
}

let paged = { key: null, pages: [] }

// It scrolls, or in a calm room `AW` wide, turns a page at a time and holds still.
function drawTicker(g, x, y, w, text, t, snowy, AW) {
  const W = Math.round(w),
    H = 14
  R(g, x - 2, y - 2, W + 4, H + 4, '#3a3448')
  R(g, x - 1, y - 1, W + 2, H + 2, INK)
  R(g, x, y, W, H, '#140a0a')
  const img = textImage(text, '#ffb347')
  const span = img.width * 2 + 40
  const shift = Math.floor((t * 24) % span)
  g.save()
  g.beginPath()
  g.rect(x, y, W, H)
  g.clip()
  if (AW) {
    const left = Math.max(x, 0) + 6,
      room = Math.floor((Math.min(x + W, AW) - 6 - left) / 2),
      key = room + '|' + text
    if (paged.key !== key) paged = { key, pages: tickerPages(text, room) }
    const [from, to] = paged.pages[Math.floor(t / 4) % paged.pages.length] || [0, 0]
    if (to > from) g.drawImage(img, from, 0, to - from, img.height, left, y + 2, (to - from) * 2, img.height * 2)
  } else for (let k = 0; k < 2 + Math.ceil(W / span); k++) g.drawImage(img, x + W - shift + k * span - span, y + 2, img.width * 2, img.height * 2)
  g.restore()
  // LED grid.
  const grid = cached('leds:' + W, W, H, (lg) => {
    for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) if (xx % 2 === 1 || yy % 2 === 1) P(lg, xx, yy, 'rgba(10,4,4,0.55)')
  })
  g.drawImage(grid, x, y)
  if (snowy) {
    g.drawImage(snowCap(W + 4, 3), x - 2, y - 6)
    g.drawImage(icicles(W + 4, W, 2), x - 2, y + H + 2)
  }
}

// The room falls into shade at its edges. One size is kept at a time, so
// dragging a window about doesn't pile them up.
let shadeEdge = null
function vignette(g, AW, AH) {
  if (shadeEdge?.width !== AW || shadeEdge?.height !== AH) {
    shadeEdge = makeCanvas(AW, AH)
    const vg = ctx2d(shadeEdge)
    for (let y = 0; y < AH; y++) {
      const k = Math.max(0, (Math.abs(y - AH / 2) / (AH / 2) - 0.75) * 0.9)
      if (k > 0) R(vg, 0, y, AW, 1, `rgba(5,3,10,${k.toFixed(3)})`)
    }
    for (let x = 0; x < 6; x++) {
      const a = ((6 - x) / 6) * 0.35
      R(vg, x, 0, 1, AH, `rgba(5,3,10,${a})`)
      R(vg, AW - 1 - x, 0, 1, AH, `rgba(5,3,10,${a})`)
    }
  }
  g.drawImage(shadeEdge, 0, 0)
}

export { textWidth }
