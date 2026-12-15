// Painting the valley: the ground once per valley, and the sprites everything
// else is drawn with (trees, cabins, flames, scorch, dug earth, smoke).
import { COLS, ROWS, GRASS, BRUSH, FOREST, CABIN, ROCK, WATER, ROAD, idx, inside } from './land.js'
import { T, AW, AH, makeCanvas, ctx2d, R, h3, rgb, shade, dither } from './pixel.js'

export const PAL = {
  grass: ['#5f9c48', '#6aa84f', '#78b65a', '#558f40'],
  tuft: '#477c36',
  flowers: ['#f2e27a', '#ee95bd', '#f6f3ea', '#b9a3f0'],
  brush: ['#7f9b4c', '#89a655', '#748f45', '#93ae5c'],
  bush: ['#2f4f26', '#3f6a32', '#557f3c', '#74a14d'],
  floor: ['#3b6836', '#44753d', '#335c30', '#5a6b3a'],
  gravel: ['#8d8b7f', '#9d9a8c', '#7d7b70'],
  boulder: ['#34343e', '#62626f', '#8a8a97', '#b4b4c2'],
  water: ['#2b5c96', '#356cab', '#4381c0', '#6aa6dc'],
  foam: '#d6ecff',
  sand: '#c9b27a',
  road: ['#b8935c', '#c6a16a', '#a8844f'],
  rut: '#93703f',
  yard: ['#8fae5e', '#9cba68', '#86a356'],
  pine: ['#1d4429', '#2c6538', '#438c47', '#6db35f'],
  pine2: ['#1c3f2e', '#285c40', '#3c7f4e', '#62a66a'],
  trunk: ['#3d2716', '#5a3a24'],
  dirt: ['#6e4a2c', '#4b311c', '#8f6a44', '#a88a62'],
  scorch: ['#231d1c', '#2f2725', '#3d3432', '#5a514d', '#7a716c'],
  snag: ['#120e0d', '#2a201c'],
  fire: ['#a8221a', '#e0441c', '#ff7a22', '#ffb43a', '#ffe27a', '#fff8d0'],
  logs: ['#5e3820', '#8a5634', '#a86a3e'],
  roof: ['#7d2e26', '#b54a3a', '#d4644c'],
}

const put = (d, i, hex) => {
  const [r, g, b] = rgb(hex)
  d[i] = r
  d[i + 1] = g
  d[i + 2] = b
  d[i + 3] = 255
}

// The land under a pixel, with the cell edges nudged a pixel or two so the
// map reads as terrain, not a chessboard.
function landAt(land, px, py) {
  const jx = Math.max(0, Math.min(AW - 1, px + Math.round((h3(px, py, 11) - 0.5) * 4))),
    jy = Math.max(0, Math.min(AH - 1, py + Math.round((h3(px, py, 12) - 0.5) * 4)))
  return land[idx(jx >> 3, jy >> 3)]
}

function groundColor(kind, px, py, cellTone) {
  const n = h3(px >> 1, py >> 1, 3),
    m = h3(px, py, 4)
  switch (kind) {
    case GRASS:
      return n < 0.18 ? PAL.grass[3] : n > 0.86 ? PAL.grass[2] : cellTone > 0.6 ? PAL.grass[1] : PAL.grass[0]
    case BRUSH:
      return n < 0.2 ? PAL.brush[2] : n > 0.85 ? PAL.brush[3] : cellTone > 0.5 ? PAL.brush[1] : PAL.brush[0]
    case FOREST:
      return m < 0.06 ? PAL.floor[3] : n < 0.3 ? PAL.floor[2] : n > 0.8 ? PAL.floor[1] : PAL.floor[0]
    case CABIN:
      return n < 0.25 ? PAL.yard[2] : n > 0.8 ? PAL.yard[1] : PAL.yard[0]
    case ROCK:
      return n < 0.3 ? PAL.gravel[2] : n > 0.75 ? PAL.gravel[1] : PAL.gravel[0]
    case WATER:
      return m < 0.04 ? PAL.water[2] : n < 0.35 ? PAL.water[0] : PAL.water[1]
    case ROAD:
      return m < 0.12 ? PAL.road[2] : n > 0.7 ? PAL.road[1] : PAL.road[0]
  }
  return '#ff00ff'
}

export function paintGround(valley) {
  const { land } = valley
  const c = makeCanvas(AW, AH)
  const g = ctx2d(c)
  const img = g.createImageData(AW, AH)
  const d = img.data
  const kinds = new Uint8Array(AW * AH)
  for (let py = 0; py < AH; py++)
    for (let px = 0; px < AW; px++) {
      // Water and tracks keep their exact cells, so the rules stay readable.
      const own = land[idx(px >> 3, py >> 3)]
      const kind = own === WATER || own === ROAD ? own : landAt(land, px, py)
      const k = kind === WATER || kind === ROAD ? own : kind
      kinds[py * AW + px] = k
      put(d, (py * AW + px) * 4, groundColor(k, px, py, h3(px >> 3, py >> 3, 5)))
    }
  // Shorelines: sand and foam where water meets land.
  for (let py = 0; py < AH; py++)
    for (let px = 0; px < AW; px++) {
      if (kinds[py * AW + px] !== WATER) continue
      let shore = false
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const x = px + dx,
          y = py + dy
        if (x >= 0 && y >= 0 && x < AW && y < AH && kinds[y * AW + x] !== WATER && kinds[y * AW + x] !== ROAD) shore = true
      }
      if (shore) put(d, (py * AW + px) * 4, h3(px, py, 6) < 0.5 ? PAL.foam : PAL.water[3])
    }
  g.putImageData(img, 0, 0)

  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++) {
      const i = idx(x, y),
        X = x * T,
        Y = y * T,
        k = land[i]
      if (k === GRASS) {
        const tufts = 1 + Math.floor(h3(x, y, 20) * 3)
        for (let t = 0; t < tufts; t++) {
          const tx = X + 1 + Math.floor(h3(x, y, 21 + t) * 6),
            ty = Y + 2 + Math.floor(h3(x, y, 31 + t) * 5)
          R(g, tx, ty, 1, 1, PAL.tuft)
          R(g, tx - 1, ty + 1, 1, 1, PAL.tuft)
          R(g, tx + 1, ty + 1, 1, 1, PAL.tuft)
        }
        if (h3(x, y, 40) < 0.22) {
          const fx = X + 1 + Math.floor(h3(x, y, 41) * 6),
            fy = Y + 1 + Math.floor(h3(x, y, 42) * 6)
          R(g, fx, fy, 1, 1, PAL.flowers[Math.floor(h3(x, y, 43) * 4)])
        }
      } else if (k === BRUSH) {
        const n = 1 + (h3(x, y, 50) < 0.55 ? 1 : 0)
        for (let b = 0; b < n; b++) {
          const bx = X + 1 + Math.floor(h3(x, y, 51 + b) * 4),
            by = Y + 1 + Math.floor(h3(x, y, 61 + b) * 3)
          bush(g, bx, by, h3(x, y, 71 + b) < 0.5 ? 2 : 3)
          if (h3(x, y, 81 + b) < 0.15) R(g, bx + 2, by + 2, 1, 1, '#c25a4a')
        }
      } else if (k === ROCK) {
        boulder(g, X + Math.floor(h3(x, y, 90) * 2), Y + 1 + Math.floor(h3(x, y, 91) * 2), h3(x, y, 92) < 0.5)
      } else if (k === ROAD) {
        const lr = (inside(x - 1, y) && land[idx(x - 1, y)] === ROAD) || (inside(x + 1, y) && land[idx(x + 1, y)] === ROAD)
        const ud = (inside(x, y - 1) && land[idx(x, y - 1)] === ROAD) || (inside(x, y + 1) && land[idx(x, y + 1)] === ROAD)
        if (lr || !ud) {
          for (let p = 0; p < T; p++) if (h3(X + p, Y, 93) < 0.8) R(g, X + p, Y + 2, 1, 1, PAL.rut)
          for (let p = 0; p < T; p++) if (h3(X + p, Y, 94) < 0.8) R(g, X + p, Y + 5, 1, 1, PAL.rut)
        }
        if (ud) {
          for (let p = 0; p < T; p++) if (h3(X, Y + p, 95) < 0.8) R(g, X + 2, Y + p, 1, 1, PAL.rut)
          for (let p = 0; p < T; p++) if (h3(X, Y + p, 96) < 0.8) R(g, X + 5, Y + p, 1, 1, PAL.rut)
        }
      } else if (k === WATER) {
        if (h3(x, y, 97) < 0.4) R(g, X + 1 + Math.floor(h3(x, y, 98) * 4), Y + 2 + Math.floor(h3(x, y, 99) * 4), 3, 1, PAL.water[2])
      }
    }
  return c
}

function bush(g, x, y, r) {
  const [o, d, m, l] = PAL.bush
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) {
      const q = (dx * dx + dy * dy) / (r * r)
      if (q > 1.05) continue
      const edge = q > 0.6
      const lit = dx + dy < -r * 0.6
      R(g, x + dx, y + dy, 1, 1, edge && dx + dy > 0 ? o : lit ? l : dx + dy > r * 0.4 ? d : m)
    }
}

function boulder(g, x, y, big) {
  const [o, d, m, l] = PAL.boulder
  const w = big ? 7 : 5,
    h = big ? 5 : 4
  for (let dy = 0; dy < h; dy++)
    for (let dx = 0; dx < w; dx++) {
      const cx = (dx + 0.5 - w / 2) / (w / 2),
        cy = (dy + 0.5 - h / 2) / (h / 2)
      const q = cx * cx + cy * cy
      if (q > 1.1) continue
      R(g, x + dx, y + dy, 1, 1, q > 0.7 ? o : cy < -0.2 && cx < 0.3 ? l : cy > 0.3 ? d : m)
    }
  if (big) R(g, x + 1, y + h - 1, 2, 1, '#6f8f4a')
}

// ---------- sprites ----------

const cache = new Map()
function sprite(key, w, h, draw) {
  let c = cache.get(key)
  if (!c) {
    c = makeCanvas(w, h)
    draw(ctx2d(c), w, h)
    cache.set(key, c)
  }
  return c
}

// A pine, 9 x 13: tiers of needles over a short trunk. `tone` picks a palette,
// `shape` how ragged it is.
export function pine(tone, shape, burnt = 0) {
  return sprite('pine' + tone + shape + burnt, 9, 13, (g) => {
    const pal = burnt ? ['#2a1e18', '#3e2c22', '#5a3a26', '#7a4a2c'] : tone ? PAL.pine2 : PAL.pine
    const [o, d, m, l] = pal
    R(g, 4, 10, 1, 3, PAL.trunk[0])
    const tiers = [
      [1, 0, 3],
      [3, 1, 3],
      [6, 2, 4],
    ]
    for (const [top, inset, h] of tiers)
      for (let dy = 0; dy < h; dy++) {
        const half = Math.min(4 - inset + dy, 4)
        for (let dx = -half; dx <= half; dx++) {
          const ragged = shape && Math.abs(dx) === half && h3(dx, dy + top, shape) < 0.4
          if (ragged) continue
          const edge = Math.abs(dx) === half || dy === h - 1
          R(g, 4 + dx, top + dy, 1, 1, edge ? o : dx < 0 && dy < h - 1 ? (dx < -1 || dy === 0 ? l : m) : d)
        }
      }
    R(g, 4, 0, 1, 1, o)
  })
}

// What's left of a pine after the fire: a black spike.
export function snag(v) {
  return sprite('snag' + v, 7, 11, (g) => {
    const [d, m] = PAL.snag
    R(g, 3, 1, 1, 10, d)
    R(g, 4, 3, 1, 7, m)
    if (v & 1) R(g, 1, 4, 2, 1, d)
    else R(g, 4, 5, 2, 1, d)
    if (v & 2) R(g, 4, 2, 2, 1, d)
    R(g, 2, 10, 3, 1, '#1a1412')
  })
}

// A log cabin, 12 x 11, with a lit window. `state`: 0 fine, 1 burnt.
export function cabin(state) {
  return sprite('cabin' + state, 12, 11, (g) => {
    const burnt = state === 1
    const [ld, lm, ll] = burnt ? ['#120e0d', '#231b18', '#2e2420'] : PAL.logs
    const [rd, rm, rl] = burnt ? ['#120e0d', '#1d1715', '#2e2420'] : PAL.roof
    // Chimney.
    R(g, 8, 0, 2, 3, burnt ? '#3b3a40' : '#7a7a84')
    R(g, 8, 0, 2, 1, burnt ? '#26252a' : '#9a9aa6')
    // Roof.
    for (let dy = 0; dy < 5; dy++) {
      const half = 2 + dy
      for (let dx = -half; dx < half; dx++) {
        if (burnt && h3(dx, dy, 7) < 0.35) continue
        R(g, 6 + dx, 1 + dy, 1, 1, dx === -half || dx === half - 1 ? rd : dx < 0 ? rl : rm)
      }
    }
    // Walls of stacked logs.
    for (let dy = 0; dy < 5; dy++) R(g, 1, 6 + dy, 10, 1, dy % 2 ? lm : ll)
    R(g, 1, 6, 1, 5, ld)
    R(g, 10, 6, 1, 5, ld)
    if (!burnt) {
      R(g, 3, 7, 2, 2, '#ffd36b')
      R(g, 3, 7, 1, 1, '#fff2b0')
      R(g, 7, 7, 2, 4, '#3a2416')
    } else {
      R(g, 3, 7, 2, 2, '#07060d')
      R(g, 7, 7, 2, 4, '#07060d')
    }
    R(g, 0, 10, 12, 1, ld)
  })
}

// Flames: each size has eight frames of flicker. Grass flames are low and
// wide, pine flames tall.
export const FLAME_SIZES = { 0: [7, 7], 1: [7, 9], 2: [8, 14], 3: [11, 15] }
export function flame(kind, frame) {
  const [w, h] = FLAME_SIZES[kind]
  return sprite('flame' + kind + ':' + frame, w, h, (g) => {
    const F = PAL.fire
    for (let x = 0; x < w; x++) {
      const across = 1 - Math.abs((x + 0.5 - w / 2) / (w / 2)) ** 1.6
      const lick = 0.55 + 0.45 * h3(x, frame, kind * 7 + 1)
      const col = Math.max(1, Math.round(h * across * lick))
      for (let y = 0; y < col; y++) {
        const up = y / col
        const core = across > 0.6 && up < 0.45
        const c = up > 0.82 ? F[1] : up > 0.6 ? F[2] : core ? (up < 0.2 ? F[5] : F[4]) : F[3]
        R(g, x, h - 1 - y, 1, 1, c)
      }
      // A spark above some tongues.
      if (h3(x, frame, kind + 40) < 0.12) R(g, x, h - col - 2 - Math.floor(h3(x, frame, 41) * 2), 1, 1, F[3])
    }
  })
}

// Scorched ground: a 12 x 12 patch whose middle covers the cell and whose rim
// frays, so neighbouring patches merge into one burn scar.
export function scorch(v) {
  return sprite('scorch' + v, 12, 12, (g) => {
    for (let y = 0; y < 12; y++)
      for (let x = 0; x < 12; x++) {
        const rim = x < 2 || y < 2 || x > 9 || y > 9
        if (rim && h3(x, y, 300 + v) < 0.55) continue
        const n = h3(x >> 1, y >> 1, 310 + v),
          m = h3(x, y, 320 + v)
        R(g, x, y, 1, 1, m < 0.05 ? PAL.scorch[4] : m < 0.14 ? PAL.scorch[3] : n < 0.4 ? PAL.scorch[0] : n < 0.8 ? PAL.scorch[1] : PAL.scorch[2])
      }
  })
}

// A dug cell: dark trench with a lighter lip of thrown-up earth.
export function dugTile(v, edges) {
  return sprite('dug' + v + ':' + edges, T, T, (g) => {
    const [base, dark, lip, pebble] = PAL.dirt
    for (let y = 0; y < T; y++)
      for (let x = 0; x < T; x++) {
        const n = h3(x, y, 400 + v)
        R(g, x, y, 1, 1, n < 0.1 ? pebble : n < 0.4 ? dark : base)
      }
    // Lips on the sides that face undug ground (bit 0 N, 1 E, 2 S, 3 W).
    if (edges & 1) R(g, 0, 0, T, 1, lip)
    if (edges & 2) R(g, T - 1, 0, 1, T, lip)
    if (edges & 4) R(g, 0, T - 1, T, 1, dark)
    if (edges & 8) R(g, 0, 0, 1, T, lip)
  })
}

// Soft fire light for additive drawing. It isn't dithered: overlapping
// dither patterns from neighbouring fires turn into noise.
export function glow(r) {
  return sprite('glow' + r, r * 2, r * 2, (g) => {
    const grad = g.createRadialGradient(r, r, 0, r, r, r)
    grad.addColorStop(0, 'rgba(255, 140, 40, 0.30)')
    grad.addColorStop(0.45, 'rgba(255, 100, 30, 0.12)')
    grad.addColorStop(1, 'rgba(255, 80, 20, 0)')
    g.fillStyle = grad
    g.fillRect(0, 0, r * 2, r * 2)
  })
}

// A smoke puff, dithered so it thins at the edge.
export function puff(r, tone) {
  return sprite('puff' + r + tone, r * 2 + 1, r * 2 + 1, (g) => {
    for (let y = 0; y <= r * 2; y++)
      for (let x = 0; x <= r * 2; x++) {
        const q = Math.hypot(x - r, y - r) / (r + 0.5)
        if (q > 1 || (q > 0.6 && dither(x + r, y) < q - 0.4)) continue
        R(g, x, y, 1, 1, shade(tone ? '#6d6874' : '#4c4852', y < r ? 0.08 : -0.05))
      }
  })
}
