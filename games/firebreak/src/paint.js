// Painting the valley: the ground once per valley, green and burnt, and the
// sprites everything else is drawn with (trees, cabins, flames, dug earth,
// smoke, the crew, the plane). It's evening: DUSK is multiplied into the
// ground and what stands on it as they're painted, so only fire is bright.
import { COLS, ROWS, GRASS, BRUSH, FOREST, CABIN, ROCK, WATER, ROAD, idx, inside } from './land.js'
import { T, AW, AH, INK, makeCanvas, ctx2d, R, h3, rgb, shade, dither } from './pixel.js'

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
  pine3: ['#20401f', '#35602c', '#578840', '#86ad54'],
  trunk: ['#3d2716', '#5a3a24'],
  dirt: ['#6e4a2c', '#4b311c', '#8f6a44', '#a88a62'],
  ash: ['#241d1d', '#2e2626', '#3a3130', '#4b403d', '#665a55'],
  snag: ['#0e0a0b', '#241a18', '#4d3b34'],
  fire: ['#8e1a18', '#d8391a', '#ff7120', '#ffac34', '#ffe070', '#fff8d0'],
  logs: ['#5e3820', '#8a5634', '#a86a3e'],
  roof: ['#7d2e26', '#b54a3a', '#d4644c'],
}

export const DUSK = '#cfc6ea'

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
  g.globalCompositeOperation = 'multiply'
  R(g, 0, 0, AW, AH, DUSK)
  return c
}

// The same ground after a fire: ash and char wherever something could burn,
// the rock, water and tracks as they were. The renderer reveals it a cell at a
// time, so the scar is one piece however the fire crept over it.
export function paintBurnt(valley, ground) {
  const { land } = valley
  const c = makeCanvas(AW, AH)
  const g = ctx2d(c)
  g.drawImage(ground, 0, 0)
  const img = g.getImageData(0, 0, AW, AH)
  const [char, dark, mid, pale, white] = PAL.ash
  for (let py = 0; py < AH; py++)
    for (let px = 0; px < AW; px++) {
      const kind = land[idx(px >> 3, py >> 3)]
      if (kind === ROCK || kind === WATER || kind === ROAD) continue
      // Drifts of paler ash lie across the slope; pine floors burn blackest.
      const drift = h3((px + py) >> 3, (py * 2 - px) >> 4, 330) * 0.6 + h3(px >> 2, py >> 1, 331) * 0.4
      const n = drift - (kind === FOREST ? 0.12 : 0),
        m = h3(px, py, 332)
      put(img.data, (py * AW + px) * 4, m < 0.012 ? white : m < 0.05 ? pale : n > 0.68 ? mid : n > 0.4 ? dark : m > 0.93 ? dark : char)
    }
  g.putImageData(img, 0, 0)
  return c
}

// The shape one burnt cell reveals: 12 x 12 with a frayed rim, so neighbours
// merge into one scar.
export const burnMask = (v) =>
  sprite('mask' + v, 12, 12, (g) => {
    for (let y = 0; y < 12; y++)
      for (let x = 0; x < 12; x++) {
        const rim = x < 2 || y < 2 || x > 9 || y > 9
        if (!rim || h3(x, y, 300 + v) >= 0.55) R(g, x, y, 1, 1, '#000')
      }
  })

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
function sprite(key, w, h, draw, dusk = false) {
  let c = cache.get(key)
  if (!c) {
    c = makeCanvas(w, h)
    const g = ctx2d(c)
    draw(g, w, h)
    if (dusk) inDusk(g, c)
    cache.set(key, c)
  }
  return c
}
function inDusk(g, c) {
  const shape = makeCanvas(c.width, c.height)
  ctx2d(shape).drawImage(c, 0, 0)
  g.globalCompositeOperation = 'multiply'
  R(g, 0, 0, c.width, c.height, DUSK)
  g.globalCompositeOperation = 'destination-in'
  g.drawImage(shape, 0, 0)
  g.globalCompositeOperation = 'source-over'
}

// A sprite from rows of letters, each a colour in `pal`; anything else is clear.
export function bitmap(key, rows, pal) {
  return sprite(key, rows[0].length, rows.length, (g) => {
    rows.forEach((row, y) => [...row].forEach((ch, x) => pal[ch] && R(g, x, y, 1, 1, pal[ch])))
  })
}

// A one-pixel ink line round whatever's been drawn, so it reads on any ground.
function outline(g, w, h, color = INK) {
  const d = g.getImageData(0, 0, w, h).data
  const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 0
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) if (!on(x, y) && (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1))) R(g, x, y, 1, 1, color)
}

// A pine, 9 x 13: tiers of needles over a short trunk. `tone` picks a palette,
// `shape` how ragged it is.
export function pine(tone, shape, singed = 0) {
  return sprite(
    'pine' + tone + shape + singed,
    9,
    13,
    (g) => {
      const pal = singed ? ['#2a1e18', '#3e2c22', '#5a3a26', '#7a4a2c'] : tone === 2 ? PAL.pine3 : tone ? PAL.pine2 : PAL.pine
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
    },
    true,
  )
}

// What's left of a pine after the fire, 9 x 11: a spike, a broken spike, a
// stump, or a trunk lying where it fell. Pale down the lit side, to show on ash.
export const SNAGS = 6
export function snag(v) {
  return sprite('snag' + v, 9, 11, (g) => {
    const [d, m, l] = PAL.snag
    const trunk = (x, top) => {
      R(g, x, top, 1, 11 - top, l)
      R(g, x + 1, top + 1, 1, 10 - top, d)
      R(g, x - 1, 10, 4, 1, d)
    }
    if (v === 0) {
      trunk(4, 1)
      R(g, 2, 4, 2, 1, m)
      R(g, 5, 6, 2, 1, m)
    } else if (v === 1) {
      trunk(3, 3)
      R(g, 4, 4, 2, 1, m)
      R(g, 6, 3, 1, 1, m)
    } else if (v === 2) {
      trunk(4, 7)
      R(g, 4, 7, 2, 1, '#7a6258')
    } else if (v === 3) {
      R(g, 1, 8, 6, 1, l)
      R(g, 1, 9, 7, 1, d)
      R(g, 7, 7, 1, 2, m)
    } else if (v === 4) {
      trunk(5, 5)
      R(g, 2, 8, 1, 3, m)
    } else {
      R(g, 3, 9, 2, 1, l)
      R(g, 3, 10, 3, 1, d)
    }
  })
}

// A log cabin, 14 x 14, its window lit; or what the fire leaves of one: the
// stone chimney over a heap of black timber.
export const CABIN_W = 14
export function cabin(lost) {
  return sprite(
    'cabin' + (lost ? 1 : 0),
    CABIN_W,
    14,
    (g) => {
      if (lost) {
        const [d, m, l] = PAL.snag
        R(g, 9, 3, 3, 9, '#6d6a74')
        R(g, 9, 3, 1, 9, '#8e8a96')
        R(g, 11, 4, 1, 8, '#45434c')
        R(g, 9, 5, 2, 1, '#45434c')
        R(g, 1, 11, 12, 2, d)
        R(g, 1, 8, 1, 4, m)
        R(g, 2, 10, 7, 1, l)
        R(g, 3, 9, 1, 3, d)
        R(g, 5, 8, 1, 4, m)
        R(g, 5, 11, 4, 1, l)
        return outline(g, 14, 14)
      }
      const [ld, lm, ll] = PAL.logs
      const [rd, rm, rl] = PAL.roof
      // Chimney, roof, then walls of stacked logs.
      R(g, 9, 1, 2, 4, '#8a8a94')
      R(g, 9, 1, 2, 1, '#b4b4c0')
      for (let dy = 0; dy < 6; dy++) {
        const half = 1 + dy
        for (let dx = -half; dx < half; dx++) R(g, 7 + dx, 1 + dy, 1, 1, dy === 5 ? rd : dx < 0 ? rl : rm)
      }
      for (let dy = 0; dy < 6; dy++) R(g, 2, 7 + dy, 10, 1, dy % 2 ? lm : ll)
      R(g, 2, 7, 10, 1, ld)
      R(g, 11, 7, 1, 6, ld)
      R(g, 8, 9, 2, 4, '#2c1a10')
      outline(g, 14, 14)
      R(g, 3, 9, 3, 2, '#ffd36b')
    },
    !lost,
  )
}
// The window goes on after dusk: it's a light.
export const WINDOW = [3, 9, 3, 2]

// Flames, by what's burning (meadow, scrub, pine, cabin) and how far along it
// is: catching, blazing, dying down. Each is a few tongues that sway as they
// climb and lean with the wind, eight frames round.
const FLAMES = [
  { w: 9, h: 8, tongues: 2 },
  { w: 9, h: 12, tongues: 2 },
  { w: 11, h: 18, tongues: 3 },
  { w: 17, h: 23, tongues: 3 },
]
const STAGE = [0.62, 1, 0.6]
export function flame(kind, stage, frame, lean) {
  const { w, h: full, tongues } = FLAMES[kind]
  const h = Math.round(full * STAGE[stage]),
    W = w + 10 // room to lean into
  return sprite('flame' + [kind, stage, frame, lean], W, h, (g) => {
    const F = PAL.fire
    const turn = (frame / 8) * Math.PI * 2
    for (let y = 0; y < h; y++)
      for (let x = 0; x < W; x++) {
        let heat = 0
        for (let k = 0; k < tongues; k++) {
          const p = k * 2.4 + kind
          const tall = (h - 0.5) * (tongues === 3 && k === 1 ? 1 : 0.72) * (0.84 + 0.16 * Math.sin(turn + p * 1.7))
          const v = (y + 0.5) / tall
          if (v >= 1) continue
          const cx = 5 + (w * (k + 0.5)) / tongues + lean * v * v * 3 + Math.sin(turn + p + v * 3.4) * v * 1.4
          const half = (w / tongues) * 0.86 * (1 - v) ** 0.62 * (v < 0.2 ? 0.8 + v : 1)
          const q = Math.abs(x + 0.5 - cx) / Math.max(0.6, half)
          if (q < 1) heat = Math.max(heat, (1 - q * q * 0.75) * (1 - v * 0.78))
        }
        if (heat <= 0.03) continue
        const cool = stage === 2 ? 0.16 : 0
        const c = heat - cool
        R(g, x, h - 1 - y, 1, 1, c > 0.8 ? F[5] : c > 0.62 ? F[4] : c > 0.42 ? F[3] : c > 0.2 ? F[2] : c > 0.08 ? F[1] : F[0])
      }
  })
}

// Embers glowing in fresh ash, 8 x 8.
export const coals = (v, frame, hot) =>
  sprite('coals' + [v, frame, hot], T, T, (g) => {
    for (let k = 0; k < (hot ? 6 : 2); k++) {
      const lit = h3(k, frame, 520 + v)
      if (lit < 0.3) continue
      R(g, Math.floor(h3(k, v, 521) * 8), Math.floor(h3(k, v, 522) * 8), 1, 1, PAL.fire[hot ? (lit > 0.8 ? 3 : 2) : 1])
    }
  })

// Ground soaked by a water drop, 8 x 8: darker, with puddles that catch the light.
export const wetTile = (v) =>
  sprite('wet' + v, T, T, (g) => {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) if ((x + y) % 2) R(g, x, y, 1, 1, 'rgba(24, 58, 110, 0.6)')
    for (let k = 0; k < 3; k++) {
      const x = Math.floor(h3(v, k, 570) * 6),
        y = 1 + Math.floor(h3(v, k, 571) * 6)
      R(g, x, y, 3, 1, PAL.water[3])
      R(g, x, y, 1, 1, PAL.foam)
    }
  })

// A dug cell: dark trench with a lighter lip of thrown-up earth.
export function dugTile(v, edges) {
  return sprite(
    'dug' + v + ':' + edges,
    T,
    T,
    (g) => {
      const [base, dark, lip, pebble] = PAL.dirt
      for (let y = 0; y < T; y++)
        for (let x = 0; x < T; x++) {
          const n = h3(x, y, 400 + v)
          R(g, x, y, 1, 1, n < 0.08 ? pebble : n < 0.35 ? dark : base)
        }
      // The sides that face undug ground (bit 0 N, 1 E, 2 S, 3 W): the far wall
      // in shadow, the near one catching the light.
      if (edges & 1) {
        R(g, 0, 0, T, 1, lip)
        R(g, 0, 1, T, 1, '#38230f')
      }
      if (edges & 2) R(g, T - 1, 0, 1, T, lip)
      if (edges & 4) R(g, 0, T - 1, T, 1, pebble)
      if (edges & 8) R(g, 0, 0, 1, T, lip)
    },
    true,
  )
}

// A smoke puff, dithered so it thins at the edge. Tones: 0 black off a cabin,
// 1 pine, 2 scrub and meadow, 3 steam.
const SMOKE = ['#2a2328', '#746a78', '#a097a4', '#e4ecf6']
export function puff(r, tone) {
  return sprite('puff' + r + ':' + tone, r * 2 + 1, r * 2 + 1, (g) => {
    for (let y = 0; y <= r * 2; y++)
      for (let x = 0; x <= r * 2; x++) {
        const q = Math.hypot(x - r, y - r) / (r + 0.5)
        if (q > 1 || (q > 0.55 && dither(x + r, y) < (q - 0.55) * 2)) continue
        R(g, x, y, 1, 1, shade(SMOKE[tone], y + x < r * 1.4 ? 0.14 : y > r * 1.3 ? -0.18 : 0))
      }
  })
}

// ---------- the crew, the plane, and signs ----------

const CREW = { w: '#f6f3ea', g: '#c9cfe0', f: '#e8b48a', y: '#ffd36b', o: '#ff8a2a', b: '#2f4a6b', k: '#1b2436', s: '#8a6a48', m: '#dfe4f2' }
// Two in step: walking (0, 1), shovel up (2), driven in (3), and the throw (4).
const CREW_ROWS = [
  ['.........', '..www....', '..fff....', '.yyyyy...', '.yoooy...', '..bbb....', '..b.b....', '..k..k...'],
  ['..www....', '..fff....', '.yyyyy...', '.yoooy...', '..bbb....', '..bbb....', '...kk....', '.........'],
  ['......mm.', '..www.mm.', '..fff.s..', '.yyyyys..', '.yooos...', '..bbb....', '..b.b....', '..k.k....'],
  ['.........', '..www....', '..fff....', '.yyyyyy..', '.yooo.s..', '..bbb..s.', '..b.b..mm', '..k.k..mm'],
  ['.........', '..www..m.', '..fff.mm.', '.yyyyys..', '.yooos...', '..bbb....', '..b.b....', '..k.k....'],
]
export const crewMan = (pose) =>
  sprite('crew' + pose, 11, 10, (g) => {
    g.drawImage(bitmap('crewrows' + pose, CREW_ROWS[pose], CREW), 1, 1)
    outline(g, 11, 10)
  })

// The water bomber from above, 26 x 21, nose to the right. `spin` flicks the
// propellers; `shadow` is its shape on the ground.
export const plane = (spin, shadow = false) =>
  sprite('plane' + spin + shadow, 26, 21, (g) => {
    const c = (hex) => (shadow ? '#07060d' : hex)
    // Tailplane, wings with red tips, then the hull over them.
    R(g, 2, 6, 3, 9, c('#e0a02a'))
    R(g, 2, 6, 3, 2, c('#d4442e'))
    R(g, 2, 13, 3, 2, c('#d4442e'))
    R(g, 11, 1, 5, 19, c('#ffc23a'))
    R(g, 11, 1, 1, 19, c('#d68a1e'))
    R(g, 15, 1, 1, 19, c('#ffe27a'))
    R(g, 11, 1, 5, 3, c('#d4442e'))
    R(g, 11, 17, 5, 3, c('#d4442e'))
    R(g, 1, 9, 22, 3, c('#ffc23a'))
    R(g, 1, 9, 22, 1, c('#ffe27a'))
    R(g, 1, 11, 22, 1, c('#d68a1e'))
    R(g, 23, 10, 1, 1, c('#ffc23a'))
    R(g, 1, 10, 7, 1, c('#d4442e'))
    R(g, 19, 9, 2, 3, c('#7fd4ff'))
    R(g, 14, 5, 4, 2, c('#5a5a68'))
    R(g, 14, 14, 4, 2, c('#5a5a68'))
    if (!shadow) {
      outline(g, 26, 21)
      const [a, b] = spin ? [3, 6] : [4, 4]
      R(g, 18, a, 1, b, '#c9cfe0')
      R(g, 18, a + 9, 1, b, '#c9cfe0')
    }
  })

// Signs over the cabins: a warning, a tick for one that made it, a cross for
// one that didn't. Told apart by shape as well as colour.
const SIGN = {
  warn: ['.kkkkkkk.', 'kyyyyyyyk', 'kyykkkyyk', 'kyykkkyyk', 'kyykkkyyk', 'kyyykyyyk', 'kyyyyyyyk', 'kyyykyyyk', 'kyyyyyyyk', '.kkkykkk.', '...kyk...', '....k....'],
  safe: ['.kkkkkkk.', 'kmmmmmmmk', 'kmmmmmkmk', 'kmmmmkkmk', 'kmkmkkmmk', 'kmkkkmmmk', 'kmmkmmmmk', 'kmmmmmmmk', '.kkkkkkk.'],
  lost: ['.kkkkkkk.', 'krrrrrrrk', 'krwrrrwrk', 'krrwrwrrk', 'krrrwrrrk', 'krrwrwrrk', 'krwrrrwrk', 'krrrrrrrk', '.kkkkkkk.'],
}
export const sign = (kind, alt = 0) => bitmap('sign' + kind + alt, SIGN[kind], { k: INK, y: alt ? '#ff8a5c' : '#ffd36b', m: '#7cf5c4', r: '#c43a4a', w: '#f6f3ea' })

// Arrows for the eight ways the wind can blow, 9 x 9: two drawn, the rest turned.
const turned = (rows) => rows.map((_, y) => rows.map((row) => row[y]).reverse().join(''))
export const WIND_ROWS = [
  ['....#....', '...###...', '..#####..', '.#######.', '...###...', '...###...', '...###...', '...###...', '...###...'],
  ['...######', '....#####', '.....####', '....#####', '...###.##', '..###...#', '.###.....', '###......', '.#.......'],
]
for (let k = 2; k < 8; k++) WIND_ROWS.push(turned(WIND_ROWS[k - 2]))
export const windArrow = (dir, color) => bitmap('wind' + dir + color, WIND_ROWS[dir], { '#': color })
