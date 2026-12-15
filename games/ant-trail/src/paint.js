// Pixel art for the garden, painted once per day: soil with grains and little
// stones, grass tufts, rows of pebbles, twigs, the old puddle, leaves, the nest
// mound and the food. Ants and the beetle are drawn each frame by the renderer.
import { makeCanvas, ctx2d, R, h3, hashStr, shade, dither } from './pixel.js'
import { AW, AH, FOODS } from './field.js'

export const PAL = {
  soil: '#8b6542',
  soilDark: '#74522f',
  soilDeep: '#5e4126',
  soilLight: '#a07a52',
  grain: '#b89066',
  grass: '#5f9a3e',
  grassDark: '#477a2c',
  grassLight: '#7fbe52',
  stone: '#a8a49a',
  stoneDark: '#7c786e',
  stoneLight: '#cfcbc0',
  twig: '#6b4426',
  twigLight: '#8f6038',
  twigDark: '#4a2e18',
  water: '#4f8fc0',
  waterDeep: '#3b74a3',
  waterLight: '#9fd2ee',
  mound: '#9a7148',
  hole: '#2a1a10',
  ant: '#2a1712',
  antLight: '#4a2c22',
  out: '#ffb3c7',
  home: '#ffe38a',
}

function sprite(w, h, fn) {
  const c = makeCanvas(w, h)
  fn(ctx2d(c))
  return c
}
const inside = (x, y, cx, cy, r) => (x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r

function pebble(g, o, seed) {
  const r = o.r
  for (let y = -r - 1; y <= r + 1; y++)
    for (let x = -r - 1; x <= r + 1; x++) {
      const rr = r + (h3(x + o.x, y + o.y, seed) < 0.3 ? -0.4 : 0.3)
      if (x * x + y * y > rr * rr) continue
      const lit = x + y < -r * 0.6
      const dark = x + y > r * 0.5
      g.fillStyle = lit ? PAL.stoneLight : dark ? PAL.stoneDark : PAL.stone
      if (!lit && !dark && h3(x, y, o.x * 7 + seed) < 0.12) g.fillStyle = shade(PAL.stone, -0.08)
      g.fillRect(o.x + x, o.y + y, 1, 1)
    }
  g.fillStyle = '#ffffff'
  g.fillRect(o.x - Math.round(r / 2), o.y - Math.round(r / 2), 1, 1)
}

export function paintGround(f) {
  const seed = hashStr(f.seed)
  const c = makeCanvas(AW, AH)
  const g = ctx2d(c)
  // Soil, with grains, clods and the odd tiny stone.
  for (let y = 0; y < AH; y++)
    for (let x = 0; x < AW; x++) {
      const n = h3(x >> 3, y >> 3, seed) * 0.5 + h3(x >> 1, y >> 1, seed + 1) * 0.5
      let col = n < 0.32 ? PAL.soilDark : PAL.soil
      const k = h3(x, y, seed + 2)
      if (k < 0.04) col = PAL.soilLight
      else if (k < 0.055) col = PAL.grain
      else if (k > 0.985) col = PAL.soilDeep
      g.fillStyle = col
      g.fillRect(x, y, 1, 1)
    }
  for (let k = 0; k < 70; k++) {
    const x = Math.floor(h3(k, 3, seed) * AW),
      y = Math.floor(h3(k, 4, seed) * AH)
    R(g, x, y, 2, 1, PAL.stoneDark)
    R(g, x, y, 1, 1, PAL.stoneLight)
  }
  // Grass tufts: a soft patch with blades.
  for (const o of f.grass) {
    for (let y = -o.r; y <= o.r; y++)
      for (let x = -o.r; x <= o.r; x++) {
        const wob = h3((o.x + x) >> 2, (o.y + y) >> 2, seed + 5) * 4
        if (!inside(x, y, 0, 0, o.r - 2 + wob)) continue
        g.fillStyle = dither(o.x + x, o.y + y) < 0.5 ? PAL.grass : PAL.grassDark
        g.fillRect(o.x + x, o.y + y, 1, 1)
      }
    for (let k = 0; k < o.r * 5; k++) {
      const x = o.x + Math.round((h3(k, o.x, seed) * 2 - 1) * o.r * 0.85),
        y = o.y + Math.round((h3(k, o.y, seed + 1) * 2 - 1) * o.r * 0.85)
      if (!inside(x, y, o.x, o.y, o.r - 1)) continue
      R(g, x, y - 2, 1, 3, PAL.grassLight)
      R(g, x, y, 1, 1, PAL.grassDark)
    }
  }
  // The old puddle.
  for (const o of f.puddles) puddle(g, o, 1)
  // Leaves, for looks.
  for (const l of f.leaves) {
    const col = ['#7fae4a', '#c9862f', '#a8492f', '#d9b54a'][l.look]
    for (let k = -3; k <= 3; k++) {
      const w = 2 - Math.abs(k) / 2
      for (let s = -w; s <= w; s++) {
        const [x, y] = l.turn % 2 ? [l.x + k, l.y + Math.round(s)] : [l.x + Math.round(s), l.y + k]
        R(g, x, y, 1, 1, s === 0 ? shade(col, -0.25) : col)
      }
    }
  }
  // Twigs.
  for (const t of f.twigs) {
    const n = Math.ceil(Math.max(Math.abs(t.bx - t.ax), Math.abs(t.by - t.ay)))
    for (let s = 0; s <= n; s++) {
      const x = Math.round(t.ax + ((t.bx - t.ax) * s) / n),
        y = Math.round(t.ay + ((t.by - t.ay) * s) / n)
      R(g, x, y + 2, 1, 1, 'rgba(30, 18, 10, 0.35)')
      R(g, x, y - 1, 1, 1, PAL.twigLight)
      R(g, x, y, 1, 2, PAL.twig)
      R(g, x, y + 1, 1, 1, PAL.twigDark)
      if (s % 9 === 4) R(g, x, y, 1, 1, PAL.twigDark)
    }
    const mx = Math.round((t.ax + t.bx) / 2),
      my = Math.round((t.ay + t.by) / 2)
    R(g, mx + 1, my - 3, 1, 2, PAL.twig)
    R(g, mx + 2, my - 4, 1, 1, '#7fae4a')
  }
  // Pebbles, with shadows.
  for (const o of f.pebbles) for (let x = -o.r; x <= o.r; x++) R(g, o.x + x + 1, o.y + o.r + 1, 1, 1, 'rgba(30, 18, 10, 0.3)')
  for (const o of f.pebbles) pebble(g, o, seed)
  // The nest: a mound of fine soil around a dark hole.
  const n = f.nest
  for (let y = -13; y <= 13; y++)
    for (let x = -15; x <= 15; x++) {
      const d = (x * x) / 225 + (y * y) / 169
      if (d > 1) continue
      g.fillStyle = d < 0.25 ? PAL.mound : h3(x, y, seed + 9) < 0.5 ? shade(PAL.mound, -0.1) : PAL.mound
      if (y > 6 && d > 0.6) g.fillStyle = shade(PAL.mound, -0.2)
      g.fillRect(n.x + x, n.y + y, 1, 1)
    }
  for (let k = 0; k < 18; k++) R(g, n.x + Math.round((h3(k, 1, seed) * 2 - 1) * 13), n.y + Math.round((h3(k, 2, seed) * 2 - 1) * 10), 1, 1, PAL.grain)
  for (let y = -3; y <= 3; y++) for (let x = -4; x <= 4; x++) if ((x * x) / 16 + (y * y) / 9 <= 1) R(g, n.x + x, n.y + y, 1, 1, y < 0 ? PAL.hole : '#1a100a')
  R(g, n.x - 4, n.y - 4, 9, 1, shade(PAL.mound, 0.15))
  return c
}

// A puddle: deep in the middle, light at the rim, a glint.
export function puddle(g, o, grow = 1) {
  const r = o.r * grow
  if (r < 1) return
  for (let y = -Math.ceil(r); y <= r; y++)
    for (let x = -Math.ceil(r); x <= r; x++) {
      const d = (x * x + y * y) / (r * r)
      if (d > 1) continue
      g.fillStyle = d > 0.75 ? PAL.water : d > 0.3 ? PAL.waterDeep : '#356a96'
      g.fillRect(Math.round(o.x + x), Math.round(o.y + y), 1, 1)
    }
  R(g, Math.round(o.x - r / 2), Math.round(o.y - r / 2), Math.max(1, Math.round(r / 3)), 1, PAL.waterLight)
}

// The food, about 20 pixels across.
export function food(kind) {
  return sprite(22, 22, (g) => {
    const cx = 11,
      cy = 11
    const disc = (r, col, sq = 1) => {
      for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + (y * y) / (sq * sq) <= r * r) R(g, cx + x, cy + y, 1, 1, col)
    }
    R(g, 3, 17, 17, 2, 'rgba(30, 18, 10, 0.3)')
    if (kind === 'cookie') {
      disc(9, '#c98a4b')
      disc(7, '#d99a5a')
      for (const [x, y] of [
        [-4, -3],
        [3, -4],
        [0, 1],
        [-3, 4],
        [5, 3],
      ])
        R(g, cx + x, cy + y, 2, 2, '#4a2a18')
      R(g, cx + 6, cy - 7, 3, 3, PAL.soil)
    } else if (kind === 'strawberry') {
      for (let y = -6; y <= 8; y++) {
        const w = Math.round(8 - Math.abs(y + 1) * 0.6 - (y > 3 ? (y - 3) * 0.9 : 0))
        R(g, cx - w, cy + y, w * 2 + 1, 1, y < -2 ? '#ff5a63' : '#e2414f')
      }
      for (let k = 0; k < 14; k++) R(g, cx - 5 + ((k * 7) % 11), cy - 4 + ((k * 5) % 11), 1, 1, '#ffe38a')
      R(g, cx - 5, cy - 9, 11, 3, '#4f9a3a')
      R(g, cx - 1, cy - 11, 2, 3, '#3b7a2a')
    } else if (kind === 'sugar') {
      R(g, cx - 8, cy - 6, 16, 14, '#f6f3ea')
      R(g, cx - 8, cy - 6, 16, 3, '#ffffff')
      R(g, cx + 4, cy - 3, 4, 11, '#d9d4c6')
      for (let k = 0; k < 10; k++) R(g, cx - 7 + ((k * 5) % 13), cy - 2 + ((k * 3) % 9), 1, 1, '#e4e0d4')
    } else if (kind === 'apple') {
      for (let y = -9; y <= 9; y++) {
        const w = Math.round(y < -6 || y > 6 ? 6 : 3 + Math.abs(y) * 0.2)
        R(g, cx - w, cy + y, w * 2 + 1, 1, y < -6 || y > 6 ? '#d94a3a' : '#f2e2a6')
      }
      R(g, cx - 1, cy - 3, 1, 2, '#4a2a18')
      R(g, cx + 1, cy + 1, 1, 2, '#4a2a18')
      R(g, cx, cy - 11, 1, 3, '#6b4426')
    } else if (kind === 'bread') {
      R(g, cx - 9, cy - 5, 18, 11, '#d9a35c')
      R(g, cx - 7, cy - 3, 14, 7, '#f2d9a0')
      R(g, cx - 9, cy - 5, 18, 2, '#b37a3a')
      for (let k = 0; k < 8; k++) R(g, cx - 6 + ((k * 5) % 12), cy - 2 + ((k * 3) % 6), 1, 1, '#e4c385')
    } else {
      disc(7, '#ff7ab8')
      disc(5, '#ffa6d0')
      R(g, cx - 3, cy - 3, 2, 2, '#ffffff')
      R(g, cx - 11, cy - 2, 4, 5, '#ff7ab8')
      R(g, cx + 7, cy - 2, 4, 5, '#ff7ab8')
    }
  })
}

// The beetle, facing left or right, legs in two steps.
const beetleCache = new Map()
export function beetle(right, step) {
  const key = right + '|' + step
  if (beetleCache.has(key)) return beetleCache.get(key)
  const c = sprite(15, 13, (g) => {
    const P = (x, y, w, h, col) => R(g, right ? x : 15 - x - w, y, w, h, col)
    // Legs.
    for (const [lx, ly] of [
      [3, 1],
      [6, 1],
      [9, 1],
      [3, 11],
      [6, 11],
      [9, 11],
    ])
      P(lx + ((lx + step) % 2 ? 1 : 0), ly, 1, 1, '#1a1410')
    // Shell, split down the middle, shiny.
    for (let y = 2; y <= 10; y++) {
      const w = y === 2 || y === 10 ? 6 : y === 3 || y === 9 ? 8 : 9
      P(1, y, w, 1, y < 6 ? '#2f7f6a' : '#24614f')
    }
    P(1, 6, 9, 1, '#123a30')
    P(3, 3, 3, 1, '#8fe0c0')
    P(2, 4, 1, 1, '#5fbf9a')
    // Head and feelers.
    P(10, 4, 3, 5, '#1a1410')
    P(13, 3, 1, 1, '#1a1410')
    P(13, 9, 1, 1, '#1a1410')
    P(14, 2, 1, 1, '#1a1410')
    P(14, 10, 1, 1, '#1a1410')
  })
  beetleCache.set(key, c)
  return c
}

export { FOODS }
