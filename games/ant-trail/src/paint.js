// Pixel art for the garden, painted once per day: lit soil with a look of its own
// for every corner of the garden, grass, rows of pebbles, twigs, the old puddle,
// the nest's mound and the food. What an ant can't walk through casts a shadow;
// what's only for looks lies flat. Ants and the beetle are sprites, painted once
// each way they can face. The renderer puts them together every frame.
import { makeCanvas, ctx2d, R, h3, hashStr, rgb, shade, dither, clamp } from './pixel.js'
import { AW, AH, FOODS } from './field.js'

export const PAL = {
  grass: ['#3d6b2a', '#4f8434', '#68a240', '#8cc257', '#b6dd78'],
  twig: ['#3b2415', '#5a3a20', '#7c5430', '#a57a48'],
  water: ['#2b5574', '#3f7ea6', '#5697bd', '#8cc4dc', '#dcf3fa'],
  hole: '#1c0f09',
  line: '#2a1712', // the dark line round anything that matters
  ant: '#26100c',
  antLight: '#6b3526',
  leg: '#4f2a20',
  out: '#ffb3c7',
  home: '#ffe38a',
}

// ---------- the soil ----------

// Five tones each, dark to light. None is so dark that an ant gets lost on it.
const SOILS = {
  loam: ['#6f4d30', '#825b39', '#956c45', '#a77c52', '#ba9064'],
  clay: ['#7a4a32', '#8d593d', '#a06a4a', '#b27b59', '#c4906d'],
  sand: ['#a37f51', '#b48f5e', '#c49f6d', '#d2b080', '#e0c398'],
  peat: ['#60452f', '#725338', '#846244', '#957252', '#a78463'],
  dust: ['#7b6a55', '#8d7b64', '#9f8d75', '#af9d85', '#c0af98'],
}
// Every place has its soil, how it lies, and a few flat bits scattered about.
const LOOKS = {
  'Back Porch': { soil: 'dust', bits: ['petal', 'straw'], tint: '#f2e3ea' },
  'Rose Bed': { soil: 'loam', bits: ['petal', 'petal', 'clover'], tint: '#ee8ca0' },
  'Picnic Spot': { soil: 'clay', bits: ['clover', 'daisy', 'petal'], tint: '#fff2cf' },
  'Vegetable Patch': { soil: 'loam', lie: 'furrows', bits: ['sprout', 'straw'] },
  'Under the Swing': { soil: 'dust', bits: ['clover', 'daisy'] },
  'Garden Path': { soil: 'dust', bits: ['grit', 'grit', 'clover'] },
  'Old Stump': { soil: 'peat', bits: ['moss', 'clover', 'straw'] },
  'Compost Corner': { soil: 'peat', bits: ['shell', 'straw', 'petal'], tint: '#e0a24a' },
  'Herb Garden': { soil: 'loam', bits: ['clover', 'sprout', 'daisy'] },
  Sandpit: { soil: 'sand', lie: 'ripples', bits: ['shell', 'grit'] },
  'Shed Corner': { soil: 'clay', bits: ['grit', 'straw', 'moss'] },
  'Strawberry Bed': { soil: 'loam', bits: ['straw', 'straw', 'straw', 'clover'] },
}

// Smooth noise over the whole garden, a lattice of `s` pixels at a time.
function noise(s, seed) {
  const w = Math.ceil(AW / s) + 2,
    h = Math.ceil(AH / s) + 2
  const at = new Float32Array(w * h)
  for (let i = 0; i < at.length; i++) at[i] = h3(i % w, (i / w) | 0, seed)
  const ease = (t) => t * t * (3 - 2 * t)
  return (x, y) => {
    const i = Math.floor(x / s),
      j = Math.floor(y / s)
    const u = ease(x / s - i),
      v = ease(y / s - j)
    const k = j * w + i
    return (at[k] * (1 - u) + at[k + 1] * u) * (1 - v) + (at[k + w] * (1 - u) + at[k + w + 1] * u) * v
  }
}

function soil(g, look, seed) {
  const big = noise(46, seed),
    mid = noise(13, seed + 1),
    small = noise(4, seed + 2)
  // Height, and the light from the top left on it: that's what makes it a surface.
  const W = AW + 2
  const high = new Float32Array(W * (AH + 2))
  for (let y = 0; y < AH + 2; y++)
    for (let x = 0; x < W; x++) {
      let h = mid(x, y) * 5 + small(x, y) * 1.7
      if (look.lie === 'furrows') h += Math.abs((((x + big(x, y) * 14) / 15) % 1) - 0.5) * 7
      else if (look.lie === 'ripples') h += Math.abs((((y + x * 0.25 + big(x, y) * 34) / 11) % 1) - 0.5) * 2.4
      high[y * W + x] = h
    }
  const ramp = SOILS[look.soil].map(rgb)
  const img = g.createImageData(AW, AH)
  for (let y = 0; y < AH; y++)
    for (let x = 0; x < AW; x++) {
      const lit = high[y * W + x] - high[(y + 1) * W + x + 1]
      let v = 0.5 - lit * 0.42 + (big(x, y) - 0.5) * 0.34
      const k = h3(x, y, seed + 3)
      if (k < 0.022) v += 0.3
      else if (k > 0.976) v -= 0.3
      const [r, gr, b] = ramp[clamp(Math.floor(v * 5 + (dither(x, y) - 0.5) * 0.9), 0, 4)]
      const i = (y * AW + x) * 4
      img.data[i] = r
      img.data[i + 1] = gr
      img.data[i + 2] = b
      img.data[i + 3] = 255
    }
  g.putImageData(img, 0, 0)
}

// Flat scraps, for looks. Small, pale or leafy, and no shadow to speak of, so
// nobody takes one for something to walk round.
function scrap(g, kind, x, y, k, look, tones) {
  const P = (dx, dy, w, h, c) => R(g, x + (k & 1 ? -dx - w + 1 : dx), y + dy, w, h, c)
  if (kind === 'petal') {
    const c = look.tint || '#f2b8c6'
    P(0, 0, 3, 1, c)
    P(1, -1, 2, 1, shade(c, 0.35))
    P(0, 1, 2, 1, shade(c, -0.25))
  } else if (kind === 'clover') {
    P(0, 0, 1, 1, PAL.grass[3])
    P(1, 1, 1, 1, PAL.grass[1])
    P(2, 0, 1, 1, PAL.grass[3])
    P(1, -1, 1, 1, PAL.grass[2])
    P(1, 2, 1, 1, PAL.grass[0])
  } else if (kind === 'daisy') {
    P(1, 0, 1, 3, '#f4f0e2')
    P(0, 1, 3, 1, '#ffffff')
    P(1, 1, 1, 1, '#f0b93a')
  } else if (kind === 'straw') {
    for (let i = 0; i < 6; i++) P(i, (i * (k & 2 ? 1 : 2)) >> 2, 1, 1, i % 3 ? '#e3c982' : '#c9a95f')
  } else if (kind === 'sprout') {
    P(0, 0, 2, 1, PAL.grass[3])
    P(3, 0, 2, 1, PAL.grass[4])
    P(2, 1, 1, 2, PAL.grass[1])
  } else if (kind === 'shell') {
    P(0, 0, 3, 1, '#f3e6d2')
    P(1, 1, 2, 1, '#cdb99c')
  } else if (kind === 'moss') {
    for (let i = 0; i < 9; i++) P(((i * 5) % 7) - 1, (i * 3) % 4, 1, 1, PAL.grass[1 + (i % 3)])
  } else {
    P(0, 0, 2, 1, tones[4])
    P(0, 1, 2, 1, tones[0])
  }
}

// ---------- what's in the way ----------

const DARK = 'rgba(38, 20, 12, 0.34)'

// Stones come in a few colours, none of them quite round; the odd one's mossy.
const STONES = [
  ['#55504a', '#736e64', '#918c80', '#aeaa9c', '#cac6b8'],
  ['#54565c', '#6e7178', '#8b8f95', '#a8adb1', '#c6cacb'],
  ['#675547', '#84705f', '#a18b79', '#bca794', '#d6c4b2'],
]
function pebble(g, o, seed) {
  const ramp = STONES[Math.floor(h3(o.x, o.y, seed) * 7) % 3]
  const mossy = h3(o.y, o.x, seed) < 0.14
  // A little longer one way than the other, and cut flat somewhere.
  const lean = h3(o.x, seed, 1) * Math.PI,
    cut = h3(seed, o.y, 2) * 6.28
  const cx = Math.cos(lean),
    cy = Math.sin(lean)
  const r = o.r + 0.5
  for (let y = -o.r - 1; y <= o.r + 1; y++)
    for (let x = -o.r - 1; x <= o.r + 1; x++) {
      const along = x * cx + y * cy,
        off = y * cx - x * cy
      const flat = Math.max(0, x * Math.cos(cut) + y * Math.sin(cut) - r * 0.72) * 2.2
      const d = (along * along) / ((r + 0.4) * (r + 0.4)) + (off * off) / ((r - 0.35) * (r - 0.35)) + flat / r
      if (d > 1) continue
      // Lit from the top left, matt, with a little light thrown back up from the soil.
      const up = Math.sqrt(1 - d)
      let v = 0.14 + 0.72 * clamp((-x * 0.4 - y * 0.6) / r + up * 0.55 + 0.05, 0, 1) + (d > 0.8 && x + y > r ? 0.1 : 0)
      const k = h3(o.x + x, o.y + y, seed + 8)
      if (k < 0.13) v -= 0.17
      else if (k > 0.93) v += 0.12
      const at = clamp(Math.floor(v * 5 + (dither(o.x + x, o.y + y) - 0.5) * 0.8), 0, 4)
      R(g, o.x + x, o.y + y, 1, 1, mossy && y < -x * 0.4 - r * 0.15 && h3(x, y, o.x) < 0.75 ? PAL.grass[clamp(at, 1, 3)] : ramp[at])
    }
}
function shadow(g, cx, cy, rx, ry) {
  for (let y = -Math.ceil(ry); y <= ry; y++) {
    const w = Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry))) * rx
    R(g, Math.round(cx - w), Math.round(cy + y), Math.max(1, Math.round(w * 2)), 1, DARK)
  }
}

// Grass: a thick patch of blades, back row first, so the front ones overlap.
function grass(g, o, seed) {
  const on = (x, y) => {
    const wob = h3((o.x + x + 500) >> 2, (o.y + y + 500) >> 2, seed + 5) * 4
    return x * x + y * y <= (o.r - 2 + wob) * (o.r - 2 + wob)
  }
  for (let y = -o.r - 3; y <= o.r + 3; y++)
    for (let x = -o.r - 3; x <= o.r + 3; x++) if (on(x, y)) R(g, o.x + x, o.y + y, 1, 1, dither(o.x + x, o.y + y) < 0.55 ? PAL.grass[1] : PAL.grass[0])
  for (let y = -o.r; y <= o.r + 1; y += 2)
    for (let x = -o.r - 1; x <= o.r + 1; x++) {
      const k = h3(o.x + x, o.y + y, seed + 6)
      if (k > 0.42 || !on(x, y)) continue
      const tall = 3 + Math.floor(k * 10) // 3 to 7
      const lean = k < 0.14 ? -1 : k > 0.28 ? 1 : 0
      const X = o.x + x,
        Y = o.y + y
      const top = PAL.grass[k * 100 - Math.floor(k * 100) < 0.4 ? 4 : 3]
      R(g, X, Y - 1, 1, 2, PAL.grass[1])
      R(g, X, Y - tall + 2, 1, tall - 2, PAL.grass[2])
      R(g, X + lean, Y - tall + 1, 1, 2, top)
    }
  // A daisy or two.
  for (let k = 0; k < 2; k++) {
    const x = o.x + Math.round((h3(k, o.x, seed + 7) * 2 - 1) * o.r * 0.6),
      y = o.y + Math.round((h3(k, o.y, seed + 7) * 2 - 1) * o.r * 0.6)
    if (h3(x, y, seed) < 0.6) scrap(g, 'daisy', x, y, 0, {}, [])
  }
}

function twig(g, t, seed) {
  const n = Math.ceil(Math.max(Math.abs(t.bx - t.ax), Math.abs(t.by - t.ay)))
  const flat = Math.abs(t.bx - t.ax) >= Math.abs(t.by - t.ay)
  const at = (s) => [Math.round(t.ax + ((t.bx - t.ax) * s) / n), Math.round(t.ay + ((t.by - t.ay) * s) / n)]
  const across = (x, y, d, w, c) => (flat ? R(g, x, y + d, 1, w, c) : R(g, x + d, y, w, 1, c))
  for (let s = 0; s <= n; s++) {
    const [x, y] = at(s)
    R(g, x + 1, y + 2, 2, 2, DARK)
  }
  // A side shoot with a leaf on it, clear of the ground, before the twig itself.
  const [mx, my] = at(Math.round(n * (0.35 + h3(t.ax, t.by, seed) * 0.3)))
  R(g, mx, my - 4, 1, 3, PAL.twig[1])
  R(g, mx + 1, my - 5, 1, 1, PAL.twig[2])
  R(g, mx + 1, my - 7, 3, 2, PAL.grass[3])
  R(g, mx + 2, my - 6, 2, 1, PAL.grass[1])
  for (let s = 0; s <= n; s++) {
    const [x, y] = at(s)
    const end = s < 2 || s > n - 2
    across(x, y, -2, 1, end ? PAL.twig[0] : PAL.twig[3])
    across(x, y, -1, 1, s % 7 === 3 ? PAL.twig[1] : PAL.twig[2])
    across(x, y, 0, 1, s % 11 === 5 ? PAL.twig[0] : PAL.twig[1])
    across(x, y, 1, 1, PAL.twig[0])
  }
  for (const [x, y] of [at(0), at(n)]) R(g, x, y - 1, 1, 2, '#d3ae78')
}

// The nest: a little volcano of carried-out soil, lit like everything else.
function nest(g, n, tones, seed) {
  const rx = 16,
    ry = 14
  shadow(g, n.x + 2, n.y + 3, rx, ry)
  for (let y = -ry; y <= ry; y++)
    for (let x = -rx; x <= rx; x++) {
      const d = Math.sqrt((x * x) / (rx * rx) + (y * y) / (ry * ry))
      if (d > 1 + (h3(x >> 1, y >> 1, seed) - 0.5) * 0.12) continue
      const out = d > 0.42 ? 1 : -1 // the slope outside faces out, the one inside faces in
      const v = 0.62 + (out * (-x * 0.5 - y * 0.62)) / (d * 24 + 4) + (h3(n.x + x, n.y + y, seed + 9) - 0.5) * 0.34
      R(g, n.x + x, n.y + y, 1, 1, shade(tones[clamp(Math.floor(v * 5), 0, 4)], 0.1))
    }
  for (let y = -4; y <= 4; y++) for (let x = -5; x <= 5; x++) if ((x * x) / 28 + (y * y) / 15 <= 1) R(g, n.x + x, n.y + y, 1, 1, y < -1 ? '#0f0704' : y > 2 ? '#3a2114' : PAL.hole)
}

export function paintGround(f) {
  const seed = hashStr(f.seed)
  const look = LOOKS[f.name] || LOOKS['Rose Bed']
  const tones = SOILS[look.soil]
  const c = makeCanvas(AW, AH)
  const g = ctx2d(c, { willReadFrequently: true })
  soil(g, look, seed)
  // Clods and grit: a light top and a dark foot, so the soil has a grain.
  for (let k = 0; k < 90; k++) {
    const x = Math.floor(h3(k, 3, seed) * AW),
      y = Math.floor(h3(k, 4, seed) * AH),
      w = 1 + Math.floor(h3(k, 5, seed) * 3)
    R(g, x, y, w, 1, tones[4])
    R(g, x, y + 1, w, 1, tones[0])
  }
  for (let k = 0; k < 34; k++) {
    const x = 6 + Math.floor(h3(k, 6, seed) * (AW - 14)),
      y = 6 + Math.floor(h3(k, 7, seed) * (AH - 14))
    scrap(g, look.bits[k % look.bits.length], x, y, Math.floor(h3(k, 8, seed) * 4), look, tones)
  }
  for (const o of f.grass) grass(g, o, seed)
  for (const o of f.puddles) puddle(g, o, 1)
  for (const l of f.leaves) leaf(g, l)
  for (const t of f.twigs) twig(g, t, seed)
  for (const o of f.pebbles) shadow(g, o.x + 2, o.y + 2, o.r + 0.5, o.r)
  for (const o of f.pebbles) pebble(g, o, seed)
  nest(g, f.nest, tones, seed)
  return c
}

function leaf(g, l) {
  const col = ['#7fae4a', '#d08a34', '#b5543a', '#dcb851'][l.look]
  const turned = l.turn % 2
  for (let k = -4; k <= 4; k++) {
    const w = Math.round(2.4 - (k * k) / 8)
    for (let s = -w; s <= w; s++) {
      const [x, y] = turned ? [l.x + k, l.y + s] : [l.x + s, l.y + k]
      R(g, x, y, 1, 1, s === 0 ? shade(col, -0.3) : s < 0 ? shade(col, 0.16) : col)
    }
  }
  if (turned) R(g, l.x + 5, l.y, 1, 1, shade(col, -0.4))
  else R(g, l.x, l.y + 5, 1, 1, shade(col, -0.4))
}

// The garden once it's been rained on: darker, cooler, and shining in the dips.
export function wetGround(dry, f) {
  const seed = hashStr(f.seed) + 77
  const c = makeCanvas(AW, AH)
  const g = ctx2d(c)
  g.drawImage(dry, 0, 0)
  g.globalCompositeOperation = 'multiply'
  R(g, 0, 0, AW, AH, '#c3b6ba')
  g.globalCompositeOperation = 'source-over'
  const pool = noise(9, seed)
  for (let y = 0; y < AH; y += 1)
    for (let x = 0; x < AW; x++) {
      const v = pool(x, y)
      if (v > 0.8 && dither(x, y) < (v - 0.8) * 3) R(g, x, y, 1, 1, 'rgba(190, 220, 240, 0.28)')
    }
  return c
}

// A puddle lies flat: a damp edge that wanders a little, the bank's shade along
// the top, and the sky in long streaks across it.
export function puddle(g, o, grow = 1) {
  const r = o.r * grow
  if (r < 1) return
  const n = Math.ceil(r) + 3
  const cx = Math.round(o.x),
    cy = Math.round(o.y)
  for (let y = -n; y <= n; y++)
    for (let x = -n; x <= n; x++) {
      const wander = (h3((x + 40) >> 2, (y + 40) >> 2, cx) - 0.5) * 1.6
      const d = Math.sqrt(x * x + y * y) + wander
      if (d > r + 0.4) {
        if (d < r + 2.2 && dither(cx + x, cy + y) < 0.7) R(g, cx + x, cy + y, 1, 1, 'rgba(48, 28, 18, 0.38)')
        continue
      }
      const bank = Math.sqrt(x * x + (y + 2.4) * (y + 2.4)) + wander > r + 0.4
      const sky = h3((cx + x) >> 3, cy + y, 5) + (y / r) * 0.12
      R(g, cx + x, cy + y, 1, 1, bank ? PAL.water[0] : sky > 0.84 ? PAL.water[3] : sky > 0.6 ? PAL.water[2] : PAL.water[1])
    }
  if (r > 5) R(g, cx - Math.round(r * 0.45), cy - Math.round(r * 0.3), Math.round(r * 0.5), 1, PAL.water[4])
}

// ---------- the food ----------

function sprite(w, h, fn) {
  const c = makeCanvas(w, h)
  fn(ctx2d(c))
  return c
}
// A sprite from a rule that gives a colour (or nothing) for every pixel, with a
// dark line round whatever it fills.
function form(w, h, ask, line = PAL.line) {
  const at = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => ask(x, y) || null))
  return sprite(w, h, (g) => {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (at[y][x]) R(g, x, y, 1, 1, at[y][x])
        else if (at[y][x - 1] || at[y][x + 1] || at[y - 1]?.[x] || at[y + 1]?.[x]) R(g, x, y, 1, 1, line)
      }
  })
}
const tone = (ramp, v, x, y, soft = 0.8) => ramp[clamp(Math.floor(v * ramp.length + (dither(x, y) - 0.5) * soft), 0, ramp.length - 1)]

export const FOOD_W = 30
export const FOOD_H = 28
const FX = 14.5,
  FY = 14
const RAMPS = {
  berry: ['#8f1730', '#c02438', '#e23c48', '#f7636a', '#ff9a94'],
  dough: ['#8a5426', '#b0733a', '#cd924f', '#e2b06c', '#f3cd90'],
  sugar: ['#a9b3c6', '#c9d0dd', '#e4e8ef', '#f7f8fb', '#ffffff'],
  cream: ['#c3a45e', '#e0c885', '#f3e4ae', '#fdf6d2'],
  crust: ['#7d4a1f', '#a5682f', '#c88a45', '#e2ab63'],
  pink: ['#a82f6c', '#d94c91', '#f978b4', '#ffa8d2', '#ffd6ea'],
}
const PAINT = {
  cookie(x, y) {
    const u = x - FX,
      v = y - FY
    const d = Math.sqrt(u * u + v * v)
    if (d > 11.6) return
    // Somebody's had a bite.
    for (const [bx, by, br] of [[10, -8, 4.6], [5, -11, 3.6]]) if ((u - bx) ** 2 + (v - by) ** 2 < br * br) return
    for (const [cx, cy, w] of [[-6, -4, 1.9], [1, -5, 1.6], [6, 1, 2], [-1, 1.5, 2], [-7, 4, 1.5], [3, 7, 1.8], [-3, 8, 1.2]]) {
      const e = (u - cx) ** 2 + (v - cy) ** 2
      if (e < w * w) return u - cx + v - cy < -w * 0.7 ? '#8a5636' : '#4a2616'
      if (e < (w + 0.9) ** 2 && u - cx + v - cy > 0) return RAMPS.dough[4]
    }
    return tone(RAMPS.dough, 0.62 - (u + v) * 0.022 - (d > 10 ? 0.22 : 0) + (h3(x, y, 4) - 0.5) * 0.2, x, y)
  },
  strawberry(x, y) {
    const u = x - FX,
      t = (y - 6) / 20
    // The leaves, over the shoulders.
    if (y >= 1 && y <= 9) {
      if (Math.abs(u) < 1 && y < 5) return y < 2 ? '#a5d46a' : PAL.grass[2]
      for (const [lx, ly] of [[-9, 8], [-5, 9.5], [0, 10], [5, 9.5], [9, 8]]) {
        const L = Math.hypot(lx, ly - 4)
        const along = (u * lx + (y - 4) * (ly - 4)) / L,
          off = Math.abs(u * (ly - 4) - (y - 4) * lx) / L
        if (along > -0.5 && along < L && off < 1.9 * (1 - along / L) + 0.5) return off < 0.6 ? PAL.grass[4] : u > 2 ? PAL.grass[1] : PAL.grass[3]
      }
    }
    if (t < 0 || t > 1) return
    const w = 11 * (t < 0.3 ? Math.sqrt(1 - ((0.3 - t) / 0.45) ** 2) : Math.pow(1 - ((t - 0.3) / 0.72) ** 2, 0.72))
    if (Math.abs(u) > w) return
    const row = Math.floor((y - 8) / 4),
      sx = (((x - 4 + (row & 1) * 3) % 6) + 6) % 6
    const lit = 0.72 - (u / 11) * 0.3 - t * 0.36
    if (y > 9 && (y - 8) % 4 === 2 && sx === 2 && Math.abs(u) < w - 1.5) return '#ffe9a0'
    if (y > 9 && (y - 8) % 4 === 3 && sx === 2 && Math.abs(u) < w - 1.5) return RAMPS.berry[1]
    if ((x === 8 && y > 10 && y < 14) || (x === 9 && y === 10)) return '#ffffff'
    return tone(RAMPS.berry, lit, x, y)
  },
  sugar(x, y) {
    // Two faces and a lid.
    const front = x >= 4 && x <= 19 && y >= 10 && y <= 24,
      lid = y >= 5 && y < 10 && x >= 4 + (10 - y) && x <= 19 + (10 - y),
      side = x > 19 && x <= 24 && y >= 10 - (x - 19) && y <= 24 - (x - 19)
    if ((x === 4 && (y === 10 || y === 24)) || (x === 24 && y === 5)) return
    const k = h3(x, y, 21)
    if (lid) return k < 0.12 ? RAMPS.sugar[2] : RAMPS.sugar[4]
    if (front) return k < 0.1 ? '#ffffff' : tone(RAMPS.sugar, 0.68 - (y - 10) * 0.012 - (k > 0.9 ? 0.2 : 0), x, y)
    if (side) return k < 0.12 ? RAMPS.sugar[2] : tone(RAMPS.sugar, 0.3 - (y - 10) * 0.012, x, y)
    // A chip that's come off.
    if (x >= 25 && x <= 28 && y >= 21 && y <= 24) return y < 23 ? RAMPS.sugar[4] : RAMPS.sugar[1]
  },
  apple(x, y) {
    const u = x - FX,
      v = y - 15
    if (Math.abs(u - (v < -10 ? 0.5 : 0)) < 1 && v < -8 && v > -14) return v < -12 ? '#a5743f' : '#6b4426'
    if (v >= -13 && v <= -9 && u > 0.5 && u < 7 && Math.abs(v + 11 + (u - 4) * 0.3) < 2 - Math.abs(u - 4) * 0.4) return u + v < -8 ? PAL.grass[4] : PAL.grass[2]
    const a = Math.abs(v)
    if (a > 11) return
    // Waisted where it's been eaten, with tooth marks.
    const w = a > 7 ? 9.5 - (a - 7) * 1.1 : 3.6 + a * 0.62 + (Math.round(v) % 3 === 0 ? 0.8 : 0)
    if (Math.abs(u) > w) return
    if (a > 7 || (a > 5.6 && Math.abs(u) > w - 1)) return tone(RAMPS.berry, 0.66 - u * 0.04 - (v > 0 ? 0.22 : 0), x, y)
    for (const [px, py] of [[1, -2.5], [-1, 1.5]]) if (Math.abs(u - px) < 0.8 && Math.abs(v - py) < 1.3) return v < py ? '#8a5636' : '#4a2616'
    return tone(RAMPS.cream, 0.78 - u * 0.07 - a * 0.02, x, y)
  },
  bread(x, y) {
    const slice = (u, v) => {
      if (v < -9 || v > 10) return 0
      const w = v < -1 ? 11 - Math.max(0, -v - 4) ** 2 * 0.16 : v < 1 ? 9.2 : 9.8
      return Math.abs(u) > w ? 0 : Math.min(w - Math.abs(u), v + 9.9 - Math.max(0, Math.abs(u) - 6) * 0.9, 10.9 - v)
    }
    const u = x - 13,
      v = y - 14
    const d = slice(u, v)
    if (d > 0) {
      if (d < 2.1) return tone(RAMPS.crust, 0.62 - (u + v) * 0.018, x, y)
      if (h3(x >> 1, y >> 1, 31) < 0.13) return '#dcb878'
      return tone(['#e6c88c', '#f3dfae', '#fcf0cd'], 0.62 - (u + v) * 0.018, x, y)
    }
    // The thickness of it, down the right side.
    if (slice(u - 3, v - 1) > 0 || slice(u - 2, v - 1) > 0) return tone(RAMPS.crust, 0.2, x, y)
  },
  candy(x, y) {
    const u = x - FX,
      v = y - FY
    const d = Math.sqrt(u * u + v * v)
    if (d <= 8.2) {
      const stripe = (((u + v * 0.7 + Math.sin(v * 0.4) * 1.5) % 6) + 6) % 6 < 2.6
      if (Math.abs(u + 3) < 1.6 && Math.abs(v + 4) < 0.8) return '#ffffff'
      return stripe ? tone(['#e3c8d6', '#fff2f8', '#ffffff'], 0.62 - (u + v) * 0.03, x, y) : tone(RAMPS.pink, 0.62 - (u + v) * 0.035, x, y)
    }
    // The twists of the wrapper.
    const a = Math.abs(u) - 7.5
    if (a > 0 && a < 6.6 && Math.abs(v) < 1.6 + a * 0.95) return (Math.round(Math.abs(v) + a * 0.3) & 1) ^ (v < 0 ? 1 : 0) ? RAMPS.pink[3] : a > 4 ? RAMPS.pink[2] : RAMPS.pink[1]
  },
}
export const foodSprite = (kind) => form(FOOD_W, FOOD_H, PAINT[kind] || PAINT.cookie)

// Picnic Sunday's half a sandwich, eaten away from the right as the crumbs go.
export const SANDWICH_STEPS = 8
export const sandwichSprite = (step) =>
  form(26, 22, (x, y) => {
    const u = x - 12
    if (step === 0) return y > 16 && y < 19 && h3(x, y, 5) < 0.16 ? '#f2e2b8' : null
    // Bites, not a clean cut.
    const edge = -11 + (step / SANDWICH_STEPS) * 23
    if (step < SANDWICH_STEPS && u > edge - Math.abs(((y + 1) % 5) - 2)) return
    const top = 2 + Math.abs(u) * 1.02
    if (y > top && y <= 12.5) return y < top + 1.6 ? tone(RAMPS.crust, 0.7, x, y) : tone(['#ecd5a0', '#f7e7bf', '#fff7dd'], 0.75 - (y - 2) * 0.03 - u * 0.02, x, y)
    if (Math.abs(u) > 10.6 || y <= 12.5 || y > 19) return
    if (y === 13) return RAMPS.crust[2]
    if (y === 14) return (x + 1) % 4 ? '#8ed05c' : '#b9ea82'
    if (y === 15) return (x + 1) % 4 === 1 ? '#5f9a3e' : '#e8505a'
    if (y === 16) return '#ffd24a'
    return y === 17 ? '#fff0c9' : y === 18 ? '#ecd09a' : RAMPS.crust[1]
  })

// ---------- the ants and the beetle ----------

// Facing right and facing down to the right, with the legs in two steps: the
// other six ways are these, turned. G the tail end, g its shine, T the waist,
// H the head, l a leg or a feeler.
const ANT = {
  right: [
    ['..l..l..', 'gG.l.H.l', 'GGGTTHH.', 'GG.l.H.l', '..l..l..'],
    ['...ll...', 'gG.llH.l', 'GGGTTHH.', 'GG.llH.l', '.l...l..'],
  ],
  slant: [
    ['gG..l..', 'GGGl...', '.GTT.l.', '.lTT...', 'l...HHl', '..l.HH.', '....l..'],
    ['gG.l...', 'GGGl.l.', '.GTTl..', 'llTT...', '..l.HHl', '.l..HH.', '....l..'],
  ],
}
const INKS = { G: PAL.ant, g: PAL.antLight, T: '#3a1a13', H: PAL.ant, l: PAL.leg }
const ants = new Map()
// `way` is one of eight, clockwise from the right.
export function ant(way, step) {
  const key = way * 2 + step
  if (ants.has(key)) return ants.get(key)
  const rows = ANT[way & 1 ? 'slant' : 'right'][step]
  const w = rows[0].length,
    h = rows.length
  // Quarter turns: right → down → left → up.
  let at = (x, y) => rows[y]?.[x],
    W = w,
    H = h
  for (let k = 0; k < way >> 1; k++) {
    const was = at,
      tall = H
    at = (x, y) => was(y, tall - 1 - x)
    ;[W, H] = [H, W]
  }
  const c = sprite(W, H + 1, (g) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if ('GgTH'.includes(at(x, y) || ' ')) R(g, x, y + 1, 1, 1, 'rgba(38, 20, 12, 0.3)')
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const ch = at(x, y)
        if (!INKS[ch]) continue
        g.clearRect(x, y, 1, 1)
        R(g, x, y, 1, 1, INKS[ch])
      }
  })
  ants.set(key, c)
  return c
}
export const wayOf = (hx, hy) => (Math.round((Math.atan2(hy, hx) / Math.PI) * 4) + 8) % 8

// Bowled over: on its back, legs going.
const tumbled = []
export function tumble(step) {
  return (tumbled[step] ??= sprite(8, 7, (g) => {
    const rows = step ? ['.l.l.l..', '..lll...', '.GgTTHH.', 'GGgTTHH.', '.GG.....'] : ['l..l..l.', '.l.l.l..', '.GgTTHH.', 'GGgTTHH.', '.GG.....']
    R(g, 1, 5, 6, 1, 'rgba(38, 20, 12, 0.3)')
    rows.forEach((row, y) => [...row].forEach((ch, x) => INKS[ch] && R(g, x, y, 1, 1, ch === 'T' ? PAL.antLight : INKS[ch])))
  }))
}

// The beetle, facing left or right: a shell that shines, legs in two steps.
const SHELL = ['#0d332f', '#1a5b4e', '#2c8a6e', '#58c096', '#b4f0cf']
const beetleCache = new Map()
export const BEETLE_W = 23
export const BEETLE_H = 19
export function beetle(right, step) {
  const key = right + '|' + step
  if (beetleCache.has(key)) return beetleCache.get(key)
  const body = form(BEETLE_W, BEETLE_H, (px, py) => {
    const x = right ? px : BEETLE_W - 1 - px,
      y = py
    const u = x - 9,
      v = y - 9
    const d = (u * u) / 64 + (v * v) / 43
    if (d <= 1) {
      if (y === 9 && x > 1) return SHELL[0] // where the wing cases meet
      if (x === 14 || x === 15) return y === 9 ? SHELL[0] : '#143f39'
      // Lit from above, a violet sheen along the low side, and fine ridges.
      const lit = 0.62 - v * 0.06 - (right ? u : -u) * 0.022 - (d > 0.8 ? 0.12 : 0) - (Math.abs(v) % 3 === 0 ? 0.08 : 0)
      if (d > 0.62 && v > 2) return '#4b4a94'
      return tone(SHELL, lit, x, y)
    }
    if (x >= 16 && x <= 19 && Math.abs(v) <= 3.4 - (x - 16) * 0.5) return v < 0 ? '#3a2b26' : '#1d1310'
    if (x === 20 && Math.abs(v) === 2) return '#1d1310'
    if (x === 21 && Math.abs(v) === 1) return '#1d1310'
  })
  const c = sprite(BEETLE_W, BEETLE_H, (g) => {
    const P = (x, y, c) => R(g, right ? x : BEETLE_W - 1 - x, y, 1, 1, c)
    ;[4, 9, 14].forEach((x, i) => {
      const s = (i + step) & 1 ? 1 : -1
      for (const side of [-1, 1]) {
        P(x, 9 + side * 7, '#1d1310')
        P(x + s, 9 + side * 8, '#1d1310')
        P(x + s * 2, 9 + side * 9, '#1d1310')
      }
    })
    g.drawImage(body, 0, 0)
    // The shine, and feelers.
    for (const [x, y, w] of [[5, 5, 4], [4, 6, 2]]) for (let i = 0; i < w; i++) P(x + i, y, i ? '#d9ffe9' : SHELL[4])
    P(20, 5 + step, '#1d1310')
    P(21, 4 + step, '#1d1310')
    P(20, 13 - step, '#1d1310')
    P(21, 14 - step, '#1d1310')
  })
  beetleCache.set(key, c)
  return c
}

export { FOODS }
