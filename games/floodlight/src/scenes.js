// The places. Each scene is painted once into wide canvases (one per parallax
// layer) and then animated with a few overlays each frame: neon that flickers,
// warning lights, water that glints, rain, and the odd shark.
//
// Layout, in screen pixels: walls and sky above y 104, the back floor line
// around y 104-112 where far enemies stand, and the floor or water below.
import { makeCanvas, ctx2d, R, P, h3, shade, alpha, dither, drawText, textWidth, rgb, AW, AH } from './pixel.js'
import { rng } from './rng.js'
import { beam } from './light.js'

// ---------- painting helpers ----------

// A dithered vertical blend through a list of colours.
export function blend(g, x, y, w, h, stops) {
  x = Math.round(x)
  y = Math.round(y)
  const img = g.getImageData(x, y, w, h)
  const cols = stops.map(rgb)
  const d = img.data
  for (let j = 0; j < h; j++) {
    const t = (j / Math.max(1, h - 1)) * (cols.length - 1)
    const i = Math.min(cols.length - 2, Math.floor(t))
    const f = t - i
    for (let k = 0; k < w; k++) {
      const c = dither(x + k, y + j) < f ? cols[i + 1] : cols[i]
      const o = (j * w + k) * 4
      d[o] = c[0]
      d[o + 1] = c[1]
      d[o + 2] = c[2]
      d[o + 3] = 255
    }
  }
  g.putImageData(img, x, y)
}

// A soft rectangle of light, faded with dither.
export function glow(g, x, y, w, h, color, strength = 0.5) {
  const cx = x + w / 2,
    cy = y + h / 2
  g.fillStyle = color
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const dx = (x + i - cx) / (w / 2),
        dy = (y + j - cy) / (h / 2)
      const f = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy)) * strength
      if (dither(x + i, y + j) < f) g.fillRect(x + i, y + j, 1, 1)
    }
}

// Towers on the horizon, windows lit at random, blinking lights on the masts.
export function skyline(g, s, x0, x1, base, r, { body = '#120e26', edge = '#1c1638', win = ['#ffcf6a', '#7fe8ff', '#ff7fd0'], tall = 70, low = 20, lit = 0.25, neon = 0.15 } = {}) {
  let x = x0
  while (x < x1) {
    const w = 12 + Math.floor(r() * 26)
    const h = low + Math.floor(r() * (tall - low))
    const top = base - h
    R(g, x, top, w, h, body)
    R(g, x, top, 1, h, edge)
    if (r() < 0.3) R(g, x + 2, top - 3, w - 4, 3, body)
    // Windows.
    const wc = win[Math.floor(r() * win.length)]
    for (let wy = top + 3; wy < base - 2; wy += 4)
      for (let wx = x + 2; wx < x + w - 2; wx += 3) if (r() < lit) P(g, wx, wy, r() < 0.8 ? shade(wc, -0.35) : wc)
    // A mast with a warning light.
    if (r() < 0.35) {
      const mx = x + Math.floor(w / 2)
      R(g, mx, top - 8, 1, 8, edge)
      s.lights.push({ kind: 'blink', x: mx, y: top - 9, w: 1, h: 1, color: '#ff3b3b', seed: x, layer: s.cur })
    }
    // A tall vertical sign.
    if (r() < neon && w > 16) {
      const c = ['#ff3fa4', '#3ff0ff', '#ffb347', '#9dff5c'][Math.floor(r() * 4)]
      const sy = top + 4 + Math.floor(r() * 10)
      R(g, x + w - 4, sy, 2, 14, c)
      s.lights.push({ kind: 'flicker', x: x + w - 4, y: sy, w: 2, h: 14, color: c, seed: x * 7, layer: s.cur })
    }
    x += w + Math.floor(r() * 4)
  }
}

// A neon sign: a dark box, a coloured border and glowing letters.
export function sign(g, s, x, y, text, color, { box = true, pad = 3 } = {}) {
  const w = textWidth(text) + pad * 2,
    h = 5 + pad * 2
  glow(g, x - 6, y - 6, w + 12, h + 12, alpha(color, 1), 0.28)
  if (box) {
    R(g, x, y, w, h, '#0a0814')
    R(g, x, y, w, 1, color)
    R(g, x, y + h - 1, w, 1, color)
    R(g, x, y, 1, h, color)
    R(g, x + w - 1, y, 1, h, color)
  }
  drawText(g, text, x + pad, y + pad, shade(color, 0.35))
  s.lights.push({ kind: 'flicker', x, y, w, h, color, seed: x * 13 + y, layer: s.cur })
  return w
}

// Water: dark, with ripple lines and the colours of whatever is lit above it.
export function water(g, s, x, y, w, h, { deep = '#06101c', mid = '#0c2236', hi = '#2d5f7a', streaks = [] } = {}) {
  blend(g, x, y, w, h, [mid, deep])
  const r = rng('water' + x + y + w)
  for (let i = 0; i < w * h * 0.02; i++) {
    const rx = x + Math.floor(r() * w),
      ry = y + Math.floor(r() * h)
    R(g, rx, ry, 2 + Math.floor(r() * 6), 1, r() < 0.3 ? hi : shade(mid, 0.12))
  }
  // Reflections: broken vertical streaks.
  for (const [sx, color, len = h] of streaks)
    for (let j = 0; j < len; j += 2) if (r() < 0.75 - j / len / 1.5) R(g, sx + Math.round((r() - 0.5) * 3), y + j, 1 + Math.floor(r() * 3), 1, alpha(color, 0.7 - j / len / 2))
  s.water.push({ x, y, w, h, hi, layer: s.cur })
}

// Wet planks running into the distance.
function planks(g, x, y, w, h, base = '#2a1d1a') {
  blend(g, x, y, w, h, [shade(base, -0.2), base, shade(base, 0.1)])
  let row = y,
    step = 3
  const r = rng('planks' + x)
  while (row < y + h) {
    R(g, x, row, w, 1, shade(base, -0.45))
    const len = 18 + step * 6
    for (let k = x + Math.floor(r() * len); k < x + w; k += len) R(g, k, row, 1, step, shade(base, -0.45))
    row += step
    step = Math.min(10, step + 1)
  }
}

// Floor tiles, with joints that widen toward the viewer.
function tiles(g, x, y, w, h, a, b, { joint = null, reflect = 0 } = {}) {
  blend(g, x, y, w, h, [a, b])
  joint = joint || shade(a, -0.35)
  let row = y,
    step = 3
  while (row < y + h) {
    R(g, x, row, w, 1, joint)
    for (let k = x; k < x + w; k += step * 6) R(g, k + ((row / 3) % 2) * step * 3, row, 1, step, joint)
    row += step
    step = Math.min(12, step + 1)
  }
  if (reflect) for (let k = 0; k < w; k += 2) if (h3(k, y) < reflect) R(g, x + k, y + 2 + Math.floor(h3(k, 9) * (h - 4)), 1, 1, shade(b, 0.2))
}

function grate(g, x, y, w, h, base = '#1d2228') {
  blend(g, x, y, w, h, [shade(base, -0.25), base])
  for (let k = x; k < x + w; k += 4) R(g, k, y, 1, h, shade(base, -0.5))
  for (let j = y; j < y + h; j += 4) R(g, x, j, w, 1, shade(base, -0.45))
}

function stripes(g, x, y, w, h, a = '#e8b52e', b = '#15131c') {
  for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) P(g, x + i, y + j, Math.floor((i + j) / 4) % 2 ? a : b)
}

function pillar(g, x, y, w, h, base = '#2b2a36') {
  R(g, x, y, w, h, base)
  R(g, x, y, 2, h, shade(base, 0.25))
  R(g, x + w - 2, y, 2, h, shade(base, -0.35))
  for (let j = y + 6; j < y + h; j += 9) if (h3(x, j) < 0.4) R(g, x + 3 + Math.floor(h3(j, x) * (w - 6)), j, 2, 1, shade(base, -0.25))
}

function railing(g, x, y, w, color = '#4a4f5c') {
  R(g, x, y, w, 2, color)
  R(g, x, y + 2, w, 1, shade(color, -0.5))
  for (let k = x; k < x + w; k += 6) R(g, k, y, 1, 10, shade(color, -0.15))
  R(g, x, y + 9, w, 1, shade(color, -0.2))
}

function stringLights(g, s, x0, x1, y, sag, colors) {
  const span = x1 - x0
  for (let x = x0; x < x1; x++) {
    const t = (x - x0) / span
    const yy = y + Math.round(Math.sin(t * Math.PI) * sag)
    P(g, x, yy, '#151020')
  }
  for (let x = x0 + 6, i = 0; x < x1 - 3; x += 11, i++) {
    const t = (x - x0) / span
    const yy = y + Math.round(Math.sin(t * Math.PI) * sag)
    const c = colors[i % colors.length]
    R(g, x, yy + 1, 1, 1, '#151020')
    R(g, x - 1, yy + 2, 3, 3, shade(c, -0.15))
    P(g, x, yy + 3, shade(c, 0.6))
    glow(g, x - 3, yy, 7, 8, c, 0.16)
    s.lights.push({ kind: 'glow', x: x - 1, y: yy + 2, w: 3, h: 3, color: c, seed: x, layer: s.cur })
  }
}

function lamp(g, s, x, y, color = '#fff2c2', len = 18) {
  R(g, x - 4, y, 9, 2, '#2a2a33')
  R(g, x - 3, y + 2, 7, 1, color)
  // A cone of light.
  const cone = beam(len, 4, 4 + Math.round(len * 0.6), color, 0.6)
  g.drawImage(cone, x - (cone.width >> 1), y + 3)
  s.lights.push({ kind: 'flicker', x: x - 3, y: y + 2, w: 7, h: 1, color, seed: x * 3 + y, layer: s.cur, rare: true })
}

// Light from a window or a lamp lying along the floor, broken up by the boards.
function spill(g, x, y, w, h, color, strength = 0.4) {
  g.fillStyle = color
  for (let j = 0; j < h; j++) {
    // It spreads and fades as it comes toward you.
    const out = Math.round(j * 0.35)
    for (let i = -out; i < w + out; i++) {
      const edge = Math.min(1, (Math.min(i + out, w + out - i) + 1) / 7)
      if (dither(x + i, y + j) < strength * edge * (1 - j / h)) g.fillRect(Math.round(x + i), y + j, 1, 1)
    }
  }
}

// Cuts a hole in a layer, so the ones behind show through and slide past.
const hole = (g, x, y, w, h) => g.clearRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))

// A far skyline that goes by slowly, with searchlights over it.
function city(s, r, base, { speed = 0.35, sky = ['#07061a', '#170f34', '#2a1844'], tall = 60, low = 18, lit = 0.2, lamps = [70, 330, 520] } = {}) {
  const far = layer(s, 640, speed, true)
  blend(far, 0, 0, 640, base, sky)
  for (let i = 0; i < 22; i++) glow(far, Math.floor(r() * 640) - 30, Math.floor(r() * base * 0.4), 60 + Math.floor(r() * 50), 12, shade(sky[1], 0.12), 0.5)
  s.search = lamps.map((x) => ({ x, y: base - low, layer: s.cur }))
  skyline(far, s, 0, 640, base, r, { tall, low: Math.round(low * 0.7), lit: lit * 0.6, body: '#17103a', edge: '#241a4c', neon: 0.05 })
  skyline(far, s, 0, 640, base, r, { tall: Math.round(tall * 0.65), low: Math.round(low * 0.4), lit, body: '#0c0920', edge: '#1c1638' })
  return far
}

// ---------- the scenes ----------

// Each painter fills `s.layers` (a canvas per parallax layer) and may add an
// `anim(g, camX, t)` for anything that moves.
const SCENES = {
  canal(s, r) {
    const far = layer(s, 640, 0.3, true)
    blend(far, 0, 0, 640, 100, ['#060516', '#120b2c', '#2a1642'])
    skyline(far, s, 0, 640, 96, r, { tall: 80, low: 30, lit: 0.18 })
    skyline(far, s, 0, 640, 100, r, { body: '#0d0a1c', edge: '#191430', tall: 50, low: 16, lit: 0.12 })
    s.search = [120, 420].map((x) => ({ x, y: 60, layer: s.cur }))
    const near = layer(s, 640, 1, true)
    // Half-drowned shopfronts along the bank.
    for (let x = 0; x < 640; ) {
      const w = 60 + Math.floor(r() * 50)
      const col = ['#1b1530', '#22172e', '#16202e'][Math.floor(r() * 3)]
      R(near, x, 34, w, 66, col)
      R(near, x, 34, w, 2, shade(col, 0.2))
      for (let wy = 42; wy < 90; wy += 14)
        for (let wx = x + 6; wx < x + w - 10; wx += 14) {
          R(near, wx, wy, 8, 9, '#0a0814')
          if (r() < 0.35) R(near, wx + 1, wy + 1, 6, 7, shade(['#ffcf6a', '#7fe8ff', '#ff7fd0'][Math.floor(r() * 3)], -0.3))
        }
      if (r() < 0.6) sign(near, s, x + 8, 38 + Math.floor(r() * 8), ['NOODLES', 'FIX IT', 'BATTERY', 'OPEN', 'BAR', 'DIVE', 'TEA'][Math.floor(r() * 7)], ['#ff3fa4', '#3ff0ff', '#ffb347', '#9dff5c'][Math.floor(r() * 4)])
      R(near, x + w - 2, 30, 2, 70, '#0d0a18')
      // An alley of water between some of them, with the city down the end of it.
      x += w + (r() < 0.5 ? 14 : 2)
    }
    // Mooring posts and the waterline.
    water(near, s, 0, 96, 640, 84, { streaks: [[40, '#ff3fa4'], [180, '#3ff0ff'], [330, '#ffb347'], [470, '#9dff5c'], [600, '#ff3fa4']] })
    for (let x = 20; x < 640; x += 90) {
      R(near, x, 84, 4, 22, '#2b1e18')
      R(near, x, 84, 4, 1, '#4a3428')
    }
    s.rain = 70
    s.cover = 'hull'
  },

  market(s, r) {
    city(s, r, 104, { tall: 96, low: 60, lamps: [150, 470] })
    const g = layer(s, s.W, 1)
    const shops = []
    // Shopfronts.
    for (let x = 0; x < s.W; ) {
      const w = 70 + Math.floor(r() * 60)
      const col = ['#1e1630', '#2a1830', '#18202e', '#241a24'][Math.floor(r() * 4)]
      const top = 12 + Math.floor(r() * 3) * 4
      R(g, x, top, w, 104 - top, col)
      R(g, x, top, w, 2, shade(col, 0.25))
      R(g, x + w - 1, top, 1, 104 - top, '#0a0814')
      // Upper windows.
      for (let wx = x + 6; wx < x + w - 8; wx += 12) {
        R(g, wx, 26, 7, 10, '#0a0814')
        if (r() < 0.5) R(g, wx + 1, 27, 5, 8, shade(['#ffcf6a', '#ff7fd0', '#7fe8ff'][Math.floor(r() * 3)], -0.25))
      }
      // A lit shop with a shutter half up.
      const lit = ['#ffcf6a', '#ff9a5c', '#7fe8ff', '#ff7fd0'][Math.floor(r() * 4)]
      R(g, x + 6, 62, w - 12, 42, shade(lit, -0.7))
      blend(g, x + 7, 63, w - 14, 40, [shade(lit, -0.45), shade(lit, -0.75)])
      for (let j = 50; j < 62 + Math.floor(r() * 14); j += 2) R(g, x + 6, j, w - 12, 1, j % 4 ? '#3a3446' : '#2a2534')
      glow(g, x - 4, 74, w + 8, 44, lit, 0.1)
      sign(g, s, x + 8 + Math.floor(r() * 10), 41, ['NOODLES', 'FIX IT', 'BATTERY', 'TEA', 'RADIOS', 'MAGS', 'LANTERN', 'FISH', 'PARTS'][Math.floor(r() * 9)], ['#ff3fa4', '#3ff0ff', '#ffb347', '#9dff5c'][Math.floor(r() * 4)])
      shops.push([x + 6, w - 12, lit])
      x += w + (r() < 0.7 ? 12 : 0)
    }
    // Crates and awnings in the stalls along the back.
    for (let x = 20; x < s.W; x += 40 + Math.floor(r() * 50)) {
      const c = ['#7a2d3a', '#2d5a7a', '#6a5a2a', '#2d7a5a'][Math.floor(r() * 4)]
      for (let i = 0; i < 26; i++) R(g, x + i, 86 + (i % 6 < 3 ? 0 : 1), 1, 4, i % 6 < 3 ? c : shade(c, 0.3))
      R(g, x + 2, 90, 1, 14, '#3a2a22')
      R(g, x + 23, 90, 1, 14, '#3a2a22')
      R(g, x + 4, 96, 18, 8, '#3d2b22')
      R(g, x + 4, 96, 18, 1, '#5a4030')
    }
    planks(g, 0, 104, s.W, 76, '#2c1f1c')
    for (const [x, w, lit] of shops) spill(g, x, 105, w, 44, shade(lit, -0.55), 0.4)
    // Puddles holding the neon.
    for (let x = 30; x < s.W; x += 70 + Math.floor(r() * 80)) water(g, s, x, 120 + Math.floor(r() * 40), 30 + Math.floor(r() * 30), 4, { deep: '#140e1c', mid: '#20182c', hi: '#ff7fd0' })
    stringLights(g, s, 0, s.W, 6, 12, ['#ffcf6a', '#ff3fa4', '#3ff0ff', '#9dff5c'])
    s.rain = 40
    s.cover = 'stall'
  },

  deck(s, r) {
    // The city, through the gaps and over the open roof.
    city(s, r, 100, { tall: 78, low: 34, lit: 0.24 })
    const g = layer(s, s.W, 1)
    const open = 600 // the top level is open to the sky from here on
    blend(g, 0, 0, open, 104, ['#0b0a1a', '#151228'])
    R(g, open, 96, s.W - open, 8, '#2b2b33')
    R(g, open, 96, s.W - open, 1, '#4a4a56')
    for (let x = 40; x < open - 40; x += 150) {
      hole(g, x, 30, 90, 50)
      R(g, x - 2, 28, 94, 3, '#3a3a44')
      R(g, x - 2, 80, 94, 6, '#3a3a44')
      railing(g, x, 70, 90, '#55555f')
    }
    // Ceiling beams with tube lights.
    R(g, 0, 0, open, 16, '#2b2b33')
    for (let x = 0; x < open; x += 64) {
      R(g, x, 0, 8, 22, '#24242c')
      lamp(g, s, x + 36, 16, '#d8fff4', 30)
    }
    // Pillars with level markings.
    for (let x = 10; x < s.W; x += 150) {
      if (x > open) {
        R(g, x + 8, 30, 2, 74, '#3a3a44')
        lamp(g, s, x + 9, 30, '#ffe7a0', 40)
        continue
      }
      pillar(g, x, 16, 22, 88, '#3a3a44')
      drawText(g, 'P3', x + 5, 40, '#e8b52e')
      stripes(g, x, 92, 22, 6)
    }
    tiles(g, 0, 104, s.W, 76, '#2a2a32', '#33333c', { joint: '#24242a' })
    for (let x = 0; x < open; x += 64) spill(g, x + 22, 106, 28, 26, '#8fb8b0', 0.3)
    for (let x = 610; x < s.W; x += 150) spill(g, x - 4, 106, 26, 34, '#c8a860', 0.35)
    for (let x = 30; x < s.W; x += 70) R(g, x, 110, 2, 40, '#d8c24a')
    for (let x = open; x < s.W; x += 50 + Math.floor(r() * 40)) water(g, s, x, 130 + Math.floor(r() * 30), 26, 3, { deep: '#1a1a26', mid: '#2a2a3a', hi: '#7fe8ff' })
    s.rain = 30
    s.rainFrom = open
    s.cover = 'car'
  },

  platform(s, r) {
    const g = layer(s, s.W, 1)
    tiles(g, 0, 0, s.W, 100, '#7c8a86', '#55615e', { joint: '#3f4846' })
    blend(g, 0, 0, s.W, 100, ['#1b2324', '#1b2324']) // grime pass below
    // Re-tile lightly over the grime so it reads as old tiles.
    for (let y = 4; y < 100; y += 6) for (let x = (y / 6) % 2 ? 0 : 5; x < s.W; x += 10) if (h3(x, y) < 0.85) R(g, x, y, 9, 5, h3(y, x) < 0.2 ? '#46524f' : '#33403e')
    R(g, 0, 18, s.W, 6, '#7a2b2b')
    for (let x = 60; x < s.W; x += 260) {
      R(g, x, 32, 46, 20, '#0d1416')
      R(g, x + 1, 33, 44, 18, '#e9e2c8')
      drawText(g, 'PLATFORM', x + 4, 36, '#1a1a22')
      drawText(g, '9', x + 20, 44, '#7a2b2b', { size: 'big' })
    }
    for (let x = 140; x < s.W; x += 260) {
      R(g, x, 34, 60, 40, '#141012')
      blend(g, x + 2, 36, 56, 36, ['#4a2a4a', '#2a3a4a'])
      drawText(g, 'RIDE THE', x + 6, 42, '#ffcf6a')
      drawText(g, 'LINE', x + 6, 50, '#ffcf6a')
    }
    for (let x = 30; x < s.W; x += 120) lamp(g, s, x, 2, '#e8ffe0', 26)
    tiles(g, 0, 100, s.W, 50, '#4a4c50', '#5c5e62', { joint: '#3a3c40' })
    for (let x = 30; x < s.W; x += 120) spill(g, x - 16, 101, 32, 40, '#a8b8a0', 0.4)
    // Dark archways through to the other line, with their lights still on.
    for (let x = 220; x < s.W; x += 260) {
      R(g, x, 30, 44, 70, '#222a29')
      R(g, x + 3, 34, 38, 66, '#0a0f12')
      R(g, x + 6, 31, 32, 3, '#0a0f12')
      blend(g, x + 5, 60, 34, 40, ['#0a0f12', '#12201f'])
      R(g, x + 14, 44, 16, 2, '#cfe8c8')
      glow(g, x + 6, 38, 32, 24, '#6a9a88', 0.5)
      R(g, x + 3, 88, 38, 2, '#2e3a38')
    }
    stripes(g, 0, 146, s.W, 4, '#e8c02e', '#2a2830')
    water(g, s, 0, 150, s.W, 30, { deep: '#050c10', mid: '#0e2226', hi: '#3a7a70', streaks: [[90, '#e8ffe0', 30], [330, '#e8ffe0', 30], [570, '#e8ffe0', 30], [810, '#e8ffe0', 30]] })
    s.rain = 0
    s.drips = true
    s.cover = 'bench'
  },

  tunnel(s, r) {
    const far = layer(s, 640, 0.5, true)
    blend(far, 0, 0, 640, 180, ['#07090c', '#10161a', '#07090c'])
    for (let y = 20; y < 90; y += 7) R(far, 0, y, 640, 1, '#1a2226')
    for (let x = 0; x < 640; x += 6) R(far, x, 40 + Math.round(Math.sin(x / 30) * 3), 6, 2, '#2a1e18')
    for (let x = 60; x < 640; x += 160) {
      glow(far, x - 26, 22, 56, 46, '#8a5a24', 0.4)
      R(far, x, 40, 5, 3, '#ffb347')
    }
    const near = layer(s, 640, 1.6, true)
    for (let x = 0; x < 640; x += 160) {
      pillar(near, x, 0, 26, 124, '#2a2e34')
      stripes(near, x, 100, 26, 6, '#c8a02a', '#1a1a1e')
      R(near, x + 8, 30, 10, 6, '#111')
      R(near, x + 9, 31, 8, 4, '#ffb347')
      s.lights.push({ kind: 'flicker', x: x + 9, y: 31, w: 8, h: 4, color: '#ffb347', seed: x, layer: s.cur })
    }
    // Track bed and the water in it.
    blend(near, 0, 124, 640, 56, ['#14120f', '#211c17'])
    for (let x = 0; x < 640; x += 12) R(near, x, 128 + ((x / 12) % 2), 8, 50, '#2a231c')
    R(near, 0, 136, 640, 2, '#6a6a72')
    R(near, 0, 166, 640, 3, '#7a7a82')
    s.rain = 0
    s.drips = true
    s.cover = 'cart'
  },

  signal(s, r) {
    const g = layer(s, s.W, 1)
    blend(g, 0, 0, s.W, 104, ['#0a0c12', '#141a22'])
    // The big board: the transit map with its lines.
    for (let x = 30; x < s.W; x += 330) {
      R(g, x, 12, 260, 70, '#0b1016')
      R(g, x, 12, 260, 1, '#3a4a5a')
      R(g, x, 81, 260, 1, '#3a4a5a')
      const lines = ['#ff4a4a', '#3ff0ff', '#ffb347', '#9dff5c', '#ff7fd0']
      lines.forEach((c, i) => {
        let yy = 22 + i * 11
        for (let k = 0; k < 250; k += 1) {
          if (k % 40 === 0 && r() < 0.6) yy += r() < 0.5 ? -4 : 4
          yy = Math.max(16, Math.min(78, yy))
          P(g, x + 5 + k, yy, c)
          if (k % 30 === 12) {
            R(g, x + 4 + k, yy - 1, 3, 3, '#e8ecf0')
            if (r() < 0.4) s.lights.push({ kind: 'blink', x: x + 5 + k, y: yy, w: 1, h: 1, color: c, seed: k + i * 77, layer: s.cur })
          }
        }
      })
      drawText(g, 'DROWNED LINE · SIGNAL', x + 6, 14, '#7a8a9a')
    }
    // Cabinets.
    for (let x = 0; x < s.W; x += 330) {
      R(g, x, 30, 26, 74, '#1e242c')
      for (let j = 36; j < 100; j += 6) for (let i = 4; i < 22; i += 5) if (r() < 0.5) {
        P(g, x + i, j, '#3ff07a')
        if (r() < 0.3) s.lights.push({ kind: 'blink', x: x + i, y: j, w: 1, h: 1, color: '#3ff07a', seed: i * 31 + j, layer: s.cur })
      }
    }
    tiles(g, 0, 104, s.W, 76, '#1c2026', '#262b33', { joint: '#15181d' })
    for (let x = 60; x < s.W; x += 160) {
      lamp(g, s, x, 0, '#cfe6ff', 20)
      spill(g, x - 18, 106, 36, 34, '#4a6a8a', 0.4)
    }
    s.rain = 0
    s.cover = 'console'
  },

  jelly(s, r) {
    const g = layer(s, s.W, 1)
    blend(g, 0, 0, s.W, 104, ['#05060f', '#0a0f22'])
    s.tanks = []
    for (let x = 40; x < s.W; x += 170) {
      const c = ['#ff7fd0', '#7fe8ff', '#b98aff'][Math.floor(r() * 3)]
      glow(g, x - 20, 0, 100, 104, c, 0.22)
      blend(g, x, 6, 60, 92, [shade(c, -0.55), shade(c, -0.8)])
      R(g, x - 2, 2, 64, 5, '#2a2e3a')
      R(g, x - 2, 96, 64, 8, '#2a2e3a')
      R(g, x, 6, 2, 90, alpha('#ffffff', 0.25))
      s.tanks.push({ x, c })
    }
    drawText(g, 'JELLY HALL', 8, 4, '#5a6a8a')
    tiles(g, 0, 104, s.W, 76, '#121626', '#1a2034', { joint: '#0d1020' })
    for (const tk of s.tanks) spill(g, tk.x, 105, 60, 24, shade(tk.c, -0.35), 0.55)
    water(g, s, 0, 128, s.W, 52, { deep: '#060914', mid: '#0e1428', hi: '#4a5a9a', streaks: s.tanks.map((t) => [t.x + 30, t.c, 40]) })
    s.anim = (g2, camX, t) => {
      // Jellies drift up and down in their tanks.
      for (const tk of s.tanks) {
        const sx = tk.x - camX
        if (sx < -70 || sx > AW + 10) continue
        for (let i = 0; i < 3; i++) {
          const jx = sx + 12 + i * 16 + Math.round(Math.sin(t / 50 + i * 2 + tk.x) * 3)
          const jy = 20 + ((Math.round(t / 6 + i * 30 + tk.x) % 70) + 70) % 70
          R(g2, jx - 3, jy, 7, 3, shade(tk.c, 0.3))
          R(g2, jx - 2, jy - 1, 5, 1, shade(tk.c, 0.5))
          for (let k = -2; k <= 2; k += 2) R(g2, jx + k, jy + 3, 1, 3 + ((t / 8 + k) & 1), alpha(tk.c, 0.6))
        }
      }
    }
    s.rain = 0
    s.drips = true
    s.cover = 'tank'
  },

  shark(s, r) {
    // Light from above, and rocks along the bottom of the tank, further off than the glass.
    const tank = layer(s, 640, 0.6, true)
    blend(tank, 0, 0, 640, 104, ['#0b3a5a', '#072238', '#04121e'])
    for (let x = 0; x < 640; x += 40) for (let j = 0; j < 90; j++) for (let i = 0; i < 12; i++) if (dither(x + i, j) < 0.4 * (1 - j / 90)) P(tank, (x + i + Math.floor(j / 3)) % 640, j, '#1f6a8c')
    for (let x = 0; x < 640; x += 14) R(tank, x, 72 + Math.floor(h3(x, 4) * 16), 16, 34, '#0a2432')
    for (let x = 0; x < 640; x += 10) for (let j = 0; j < 14 + h3(x, 8) * 22; j++) P(tank, x + Math.round(Math.sin(j / 4 + x) * 2), 98 - j, j % 3 ? '#12463c' : '#1c6a50')
    const g = layer(s, s.W, 1)
    for (let x = 0; x < s.W; x += 14) R(g, x, 90 + Math.floor(h3(x, 1) * 8), 16, 16, shade('#0a1a22', h3(x, 2) * 0.2))
    // The tunnel's ribs.
    for (let x = 0; x < s.W; x += 90) {
      R(g, x, 0, 6, 104, '#1a2a34')
      R(g, x + 1, 0, 1, 104, '#4a6a7a')
    }
    R(g, 0, 0, s.W, 3, '#1a2a34')
    railing(g, 0, 96, s.W, '#5a6a72')
    grate(g, 0, 106, s.W, 74, '#1e262c')
    for (let x = 20; x < s.W; x += 90) spill(g, x, 107, 56, 30, '#2f7898', 0.3)
    drawText(g, 'SHARK TUNNEL', 20, 8, '#8ad8f8')
    s.anim = (g2, camX, t) => {
      for (let i = 0; i < 3; i++) {
        const span = s.W + 200
        const x = (((t * (0.35 + i * 0.12) + i * 400) % span) + span) % span - 100 - camX * 0.9
        const y = 24 + i * 22 + Math.round(Math.sin(t / 40 + i) * 3)
        const dir = i % 2 ? -1 : 1
        const sx = dir > 0 ? x : AW - x
        if (sx < -60 || sx > AW + 60) continue
        g2.fillStyle = 'rgba(3,10,16,0.75)'
        g2.fillRect(Math.round(sx - 18), y, 36, 6)
        g2.fillRect(Math.round(sx - 12), y - 2, 24, 2)
        g2.fillRect(Math.round(sx - 2), y - 6, 5, 4)
        g2.fillRect(Math.round(sx - dir * 22), y - 2, 4, 10)
      }
    }
    s.rain = 0
    s.cover = 'rail'
  },

  deeptank(s, r) {
    const g = layer(s, s.W, 1)
    blend(g, 0, 0, s.W, 104, ['#081420', '#0c1c2a'])
    // The great window into the tank.
    R(g, 10, 8, s.W - 20, 80, '#1a222a')
    blend(g, 14, 12, s.W - 28, 72, ['#0a3048', '#051824'])
    for (let x = 20; x < s.W - 20; x += 9 + Math.floor(r() * 12)) {
      const h = 20 + Math.floor(r() * 40)
      for (let j = 0; j < h; j++) P(g, x + Math.round(Math.sin(j / 5 + x) * 2), 84 - j, j % 3 ? '#14402a' : '#1c5a3a')
    }
    for (let x = 14; x < s.W; x += 120) R(g, x, 12, 3, 72, '#1a222a')
    drawText(g, 'FLOOD AUTHORITY · ARCHIVE B', 20, 90, '#4a7a9a')
    grate(g, 0, 100, s.W, 80, '#20282e')
    spill(g, 14, 104, s.W - 28, 36, '#1f5a74', 0.45)
    stripes(g, 0, 100, s.W, 3)
    s.anim = (g2, camX, t) => {
      for (let i = 0; i < 12; i++) {
        const x = ((i * 53 - camX) % AW + AW) % AW
        const y = 84 - ((t / 2 + i * 17) % 70)
        P(g2, x + Math.round(Math.sin(t / 20 + i) * 2), y, '#7ab8d8')
      }
    }
    s.rain = 0
    s.cover = 'console'
  },

  atrium(s, r) {
    // Floor-to-ceiling glass with the city a long way down behind it.
    city(s, r, 104, { speed: 0.3, sky: ['#0a0a22', '#1c1444', '#3a1c4a'], tall: 98, low: 40, lit: 0.34 })
    const g = layer(s, s.W, 1)
    // A sheen on the panes.
    for (let x = 0; x < s.W; x += 48) for (let j = 4; j < 100; j++) if (dither(x, j) < 0.35) P(g, x + 8 + ((100 - j) >> 2), j, 'rgba(200,210,255,0.28)')
    for (let x = 0; x < s.W; x += 48) R(g, x, 0, 3, 104, '#6a6e7c')
    R(g, 0, 0, s.W, 4, '#6a6e7c')
    // The balcony across the top floor.
    R(g, 0, 70, s.W, 6, '#8a8e9c')
    R(g, 0, 76, s.W, 2, '#4a4e5a')
    R(g, 0, 60, s.W, 1, '#7a8090')
    for (let x = 0; x < s.W; x += 12) R(g, x, 60, 1, 10, alpha('#7a8090', 0.6))
    for (let x = 200; x < s.W; x += 460) {
      R(g, x, 18, 120, 26, alpha('#0a0a22', 0.8))
      drawText(g, 'MERIDIAN', x + 12, 22, '#e8ecff', { size: 'big' })
      drawText(g, 'HOLDINGS', x + 40, 34, '#9aa0c0')
      s.lights.push({ kind: 'glow', x: x + 10, y: 20, w: 100, h: 12, color: '#e8ecff', seed: x, layer: s.cur })
    }
    tiles(g, 0, 104, s.W, 76, '#5a5664', '#46424e', { joint: '#36323e', reflect: 0.3 })
    // The city in the polished floor.
    for (let x = 0; x < s.W; x += 3) if (h3(x, 77) < 0.3) R(g, x, 106 + Math.floor(h3(x, 5) * 30), 1, 1 + Math.floor(h3(x, 6) * 3), alpha(['#ffcf6a', '#7fe8ff'][x % 2], 0.6))
    s.rain = 0
    s.cover = 'planter'
  },

  servers(s, r) {
    const g = layer(s, s.W, 1)
    blend(g, 0, 0, s.W, 104, ['#040812', '#0a1420'])
    for (let x = 0; x < s.W; x += 34) {
      R(g, x, 10, 30, 94, '#121a24')
      R(g, x, 10, 30, 1, '#2a3a4a')
      for (let j = 14; j < 100; j += 4) {
        R(g, x + 3, j, 24, 3, '#0a1018')
        for (let i = 5; i < 26; i += 4) if (r() < 0.45) {
          const c = r() < 0.8 ? '#3ff0ff' : '#ff4a4a'
          P(g, x + i, j + 1, shade(c, -0.4))
          if (r() < 0.25) s.lights.push({ kind: 'blink', x: x + i, y: j + 1, w: 1, h: 1, color: c, seed: x * 3 + j * 7 + i, layer: s.cur })
        }
      }
    }
    R(g, 0, 0, s.W, 8, '#1a2230')
    for (let x = 0; x < s.W; x += 6) R(g, x, 6, 3, 2, '#0c1018')
    tiles(g, 0, 104, s.W, 76, '#101824', '#1a2434', { joint: '#0a1018' })
    for (let x = 0; x < s.W; x += 90) {
      R(g, x, 104, 40, 1, '#3ff0ff')
      spill(g, x, 105, 40, 26, '#1f8a9a', 0.5)
    }
    s.rain = 0
    s.cover = 'rack'
  },

  helipad(s, r) {
    const far = layer(s, 640, 0.25, true)
    blend(far, 0, 0, 640, 110, ['#05040e', '#0f0a24', '#2a1640'])
    // Storm clouds lit from below.
    for (let i = 0; i < 34; i++) {
      const x = Math.floor(r() * 640) - 30,
        y = Math.floor(r() * 50)
      glow(far, x, y, 60 + Math.floor(r() * 60), 14, '#2a2448', 0.6)
    }
    s.search = [90, 300, 540].map((x) => ({ x, y: 92, layer: s.cur }))
    skyline(far, s, 0, 640, 110, r, { tall: 46, low: 10, lit: 0.3, body: '#151030', edge: '#221a44' })
    const mid = layer(s, 640, 0.5, true)
    skyline(mid, s, 0, 640, 110, r, { tall: 30, low: 6, lit: 0.35, body: '#0c0a1c' })
    const g = layer(s, s.W, 1)
    R(g, 0, 100, s.W, 6, '#24242e')
    for (let x = 40; x < s.W; x += 120) {
      R(g, x, 70, 2, 30, '#3a3a44')
      s.lights.push({ kind: 'blink', x: x - 1, y: 68, w: 4, h: 2, color: '#ff3b3b', seed: x, layer: s.cur })
    }
    tiles(g, 0, 106, s.W, 74, '#2a2c34', '#3a3c46', { joint: '#22242a' })
    // Pad markings.
    for (let x = 0; x < s.W; x += 4) {
      const y = 140 + Math.round(Math.sin(x / 60) * 0)
      if ((x / 4) % 3) R(g, x, y, 3, 2, '#d8c24a')
    }
    drawText(g, 'H', 300, 120, '#d8dce6', { size: 'big' })
    drawText(g, 'H', 630, 120, '#d8dce6', { size: 'big' })
    s.rain = 110
    s.lightning = true
    s.cover = 'barrier'
  },

  wallwalk(s, r) {
    const far = layer(s, 640, 0.15, true)
    blend(far, 0, 0, 640, 110, ['#04040c', '#0c0c1e', '#18142c'])
    for (let i = 0; i < 30; i++) glow(far, Math.floor(r() * 640), Math.floor(r() * 60), 80, 18, '#22203a', 0.6)
    const sea = layer(s, 640, 0.5, true)
    blend(sea, 0, 70, 640, 110, ['#0e1a2a', '#07101c'])
    for (let x = 0; x < 640; x++) {
      const y = 76 + Math.round(Math.sin(x / 22) * 3 + Math.sin(x / 7) * 1)
      R(sea, x, y, 1, 2, '#3a5a7a')
      if (h3(x, 3) < 0.2) P(sea, x, y - 1, '#8ab0c8')
    }
    const near = layer(s, 640, 1, true)
    // The wall's top: a rail for the tram and posts with lamps.
    blend(near, 0, 118, 640, 62, ['#2a2a30', '#1a1a20'])
    R(near, 0, 118, 640, 2, '#4a4a54')
    R(near, 0, 130, 640, 2, '#6a6a74')
    R(near, 0, 172, 640, 2, '#6a6a74')
    for (let x = 0; x < 640; x += 8) R(near, x, 132, 3, 40, '#24242a')
    for (let x = 60; x < 640; x += 200) {
      R(near, x, 60, 3, 58, '#3a3a44')
      lamp(near, s, x + 1, 60, '#ffe7a0', 50)
    }
    s.rain = 140
    s.lightning = true
    s.waves = true
    s.cover = 'tram'
  },

  pumps(s, r) {
    const g = layer(s, s.W, 1)
    blend(g, 0, 0, s.W, 104, ['#0c0a0a', '#1a1612'])
    // Big pipes, valves and gauges.
    for (const [y, h, c] of [[14, 12, '#4a3a2a'], [34, 18, '#3a4a4a'], [62, 10, '#5a3a2a']]) {
      R(g, 0, y, s.W, h, c)
      R(g, 0, y, s.W, 2, shade(c, 0.3))
      R(g, 0, y + h - 2, s.W, 2, shade(c, -0.4))
      for (let x = 30 + y; x < s.W; x += 110) R(g, x, y - 2, 6, h + 4, shade(c, -0.25))
    }
    for (let x = 60; x < s.W; x += 220) {
      R(g, x, 76, 70, 28, '#2a2a2e')
      R(g, x + 6, 80, 58, 3, '#4a4a52')
      for (let i = 0; i < 3; i++) {
        R(g, x + 8 + i * 20, 86, 12, 12, '#101014')
        R(g, x + 13 + i * 20, 88, 1, 5, '#e84a2a')
      }
      stripes(g, x, 100, 70, 4)
    }
    for (let x = 20; x < s.W; x += 180) {
      R(g, x, 46, 14, 14, '#8a2a1a')
      R(g, x + 2, 48, 10, 10, '#c83a2a')
      R(g, x + 6, 44, 2, 18, '#2a2a2a')
      R(g, x - 2, 52, 18, 2, '#2a2a2a')
      s.lights.push({ kind: 'blink', x: x + 16, y: 46, w: 2, h: 2, color: '#ff4a2a', seed: x, layer: s.cur })
    }
    grate(g, 0, 104, s.W, 76, '#2a2620')
    for (let x = 60; x < s.W; x += 220) spill(g, x, 105, 70, 26, '#8a4a2a', 0.35)
    s.steam = [90, 310, 520, 760, 950]
    s.anim = (g2, camX, t) => {
      for (const sx0 of s.steam) {
        const sx = sx0 - camX
        if (sx < -20 || sx > AW + 20) continue
        for (let i = 0; i < 6; i++) {
          const k = (t / 3 + i * 9) % 50
          const x = sx + Math.round(Math.sin(k / 6 + i) * 3)
          g2.fillStyle = `rgba(200,200,210,${0.22 * (1 - k / 50)})`
          g2.fillRect(Math.round(x - k / 8), Math.round(30 - k * 0.6), 3 + Math.round(k / 6), 3)
        }
      }
    }
    s.drips = true
    s.rain = 0
    s.cover = 'pipe'
  },

  crown(s, r) {
    const far = layer(s, 640, 0.15, true)
    blend(far, 0, 0, 640, 104, ['#03030a', '#0a0a1a', '#1c1832'])
    for (let i = 0; i < 26; i++) glow(far, Math.floor(r() * 640) - 40, Math.floor(r() * 50), 90, 20, '#262242', 0.6)
    // The sea beyond the wall, high and rough: a swell, and a nearer one.
    for (const [speed, y0, tint, crest] of [[0.35, 56, '#0e1a2c', '#2e4a68'], [0.6, 66, '#0a1322', '#4a6a8a']]) {
      const sea = layer(s, 640, speed, true)
      for (let x = 0; x < 640; x++) {
        // Whole waves to the strip, so it joins up with itself.
        const y = y0 + Math.round(Math.sin((x / 640) * Math.PI * 2 * (speed > 0.5 ? 6 : 4)) * 4 + Math.sin((x / 640) * Math.PI * 2 * 21) * 1.5)
        R(sea, x, y, 1, 104 - y, tint)
        R(sea, x, y, 1, 2, crest)
        if (h3(x, 8) < 0.25) P(sea, x, y - 1, '#c8e0f0')
      }
    }
    const g = layer(s, s.W, 1)
    // Gate machinery: big gear housings and the gantry legs.
    for (let x = 80; x < s.W; x += 300) {
      R(g, x, 40, 60, 64, '#2a2a30')
      R(g, x, 40, 60, 2, '#4a4a54')
      for (let a = 0; a < 12; a++) {
        const ang = (a / 12) * Math.PI * 2
        R(g, x + 30 + Math.round(Math.cos(ang) * 18), 70 + Math.round(Math.sin(ang) * 18), 4, 4, '#4a4a52')
      }
      R(g, x + 20, 60, 20, 20, '#3a3a42')
      stripes(g, x, 98, 60, 6)
    }
    R(g, 0, 0, s.W, 6, '#2a2a32')
    for (let x = 0; x < s.W; x += 140) R(g, x, 0, 6, 104, '#24242c')
    tiles(g, 0, 104, s.W, 76, '#34343c', '#2a2a32', { joint: '#22222a' })
    for (let x = 0; x < s.W; x += 24) R(g, x, 104, 12, 3, '#e8b52e')
    s.rain = 150
    s.lightning = true
    s.cover = 'barrier'
  },
}

function layer(s, w, speed, loop = false) {
  const c = makeCanvas(w, AH)
  // Painting reads pixels back a lot (the dithered blends).
  const g = c.getContext('2d', { willReadFrequently: true })
  g.imageSmoothingEnabled = false
  s.layers.push({ c, speed, loop, w })
  s.cur = s.layers.length - 1
  return g
}

// Paints a scene for an area: the layers, plus what moves.
export function paintScene(area) {
  const lastCam = Math.max(0, ...area.beats.map((b) => b.cam ?? 0))
  const s = { key: area.scene, W: lastCam + AW + 40, layers: [], lights: [], water: [], rain: 0, anim: null, cur: 0, cover: 'crate' }
  SCENES[area.scene](s, rng('scene:' + area.scene))
  s.loop = !!area.scroll
  s.fore = s.loop ? null : { c: paintFore(FORE[area.scene] || 'pillar'), at: forePlaces(area.beats.map((b) => b.cam ?? 0)) }
  return s
}
export const SCENE_KEYS = Object.keys(SCENES)

// One of TIDEWATCH's searchlights, a long way off.
export function searchlight(g, x, y, lean) {
  g.fillStyle = 'rgba(255,120,120,0.10)'
  for (let j = 0; j < 62; j++) {
    const half = 1 + j * 0.09
    g.fillRect(Math.round(x + (lean * j) / 62 - half), y - j, Math.round(half * 2), 1)
  }
}

// Something close by that sweeps past as you move up: a dark shape with a lit
// edge, half as fast again as the floor. Each one is placed so it's out of the
// picture whenever there's anyone to shoot.
const FORE = { market: 'post', platform: 'post', helipad: 'mast', wallwalk: 'mast', pumps: 'pipe', deeptank: 'pipe', shark: 'pipe', servers: 'rack', signal: 'rack', jelly: 'rack' }
export const FORE_SPEED = 1.6
export function forePlaces(cams) {
  const out = []
  for (let i = 1; i < cams.length; i++) if (cams[i] - cams[i - 1] > 280) out.push(Math.round(AW / 2 + (FORE_SPEED * (cams[i] + cams[i - 1])) / 2))
  return out
}
function paintFore(style) {
  const c = makeCanvas(70, AH)
  const g = ctx2d(c)
  const ink = '#0a0814'
  if (style === 'post' || style === 'mast') {
    R(g, 30, 0, 10, AH, ink)
    R(g, 30, 0, 1, AH, '#3a3350')
    R(g, 26, 150, 18, 30, ink)
    if (style === 'post') {
      R(g, 6, 20, 58, 4, ink)
      for (const [x, col] of [[10, '#ff9a3a'], [54, '#ff3fa4']]) {
        R(g, x + 2, 24, 1, 8, ink)
        R(g, x - 3, 32, 11, 13, shade(col, -0.45))
        R(g, x - 2, 33, 9, 11, shade(col, -0.2))
        R(g, x, 34, 5, 9, shade(col, 0.35))
        R(g, x - 3, 38, 11, 1, shade(col, -0.5))
      }
    } else for (let y = 6; y < AH; y += 16) for (let i = 0; i < 10; i++) R(g, 30 + i, y + i, 1, 2, '#2a2540')
  } else if (style === 'pipe') {
    R(g, 14, 0, 40, AH, ink)
    R(g, 14, 0, 2, AH, '#4a4258')
    R(g, 20, 0, 4, AH, '#1c1828')
    for (const y of [24, 120]) {
      R(g, 8, y, 52, 12, ink)
      R(g, 8, y, 52, 1, '#4a4258')
      for (let i = 0; i < 4; i++) R(g, 13 + i * 12, y + 5, 3, 3, '#3a3448')
    }
  } else {
    // A cabinet or a column, edge on.
    R(g, 8, 0, 54, AH, ink)
    R(g, 8, 0, 2, AH, '#4a4a60')
    for (let y = 8; y < AH; y += 12) R(g, 14, y, 42, 1, '#1a1828')
    if (style === 'rack') for (let y = 12; y < AH; y += 12) for (let i = 0; i < 6; i++) if (h3(i, y) < 0.4) R(g, 18 + i * 6, y, 2, 2, h3(y, i) < 0.8 ? '#2aa0b0' : '#b83a3a')
    if (style === 'pillar') stripes(g, 10, 96, 52, 8, '#9a7a20', '#0a0814')
  }
  return c
}

// Overlays a layer's lights and water.
export function animateLayer(g, sc, i, off, L, t) {
  const wrap = (x) => {
    if (!L.loop) return [x - off]
    const base = x - (((off % L.w) + L.w) % L.w)
    return [base, base + L.w]
  }
  for (const b of sc.search || []) if (b.layer === i) for (const x of wrap(b.x)) if (x > -60 && x < AW + 60) searchlight(g, x, b.y, Math.sin(t / 190 + b.x) * 30)
  for (const l of sc.lights) {
    if (l.layer !== i) continue
    for (const x of wrap(l.x)) {
      if (x + l.w < -4 || x > AW + 4) continue
      if (l.kind === 'blink') {
        if ((t + l.seed * 7) % 80 < 40) {
          R(g, x, l.y, l.w, l.h, l.color)
          g.fillStyle = alpha(l.color, 0.25)
          g.fillRect(Math.round(x) - 1, l.y - 1, l.w + 2, l.h + 2)
        }
      } else if (l.kind === 'flicker') {
        const off2 = h3(l.seed, t >> 2) < (l.rare ? 0.01 : 0.025) || (h3(l.seed, t >> 5) < 0.04 && (t >> 1) % 2)
        if (off2) {
          g.fillStyle = 'rgba(5,4,12,0.75)'
          g.fillRect(Math.round(x), l.y, l.w, l.h)
        }
      } else if (l.kind === 'glow') {
        const a = 0.15 + 0.15 * Math.sin(t / 20 + l.seed)
        g.fillStyle = alpha(l.color, a)
        g.fillRect(Math.round(x), l.y, l.w, l.h)
      }
    }
  }
  for (const w of sc.water) {
    if (w.layer !== i) continue
    for (const x0 of wrap(w.x)) {
      if (x0 + w.w < 0 || x0 > AW) continue
      const n = Math.max(1, Math.floor((w.w * w.h) / 500))
      for (let k = 0; k < n; k++) {
        const lx = x0 + ((h3(k, w.y) * w.w + t * (0.2 + h3(k, 3) * 0.3)) % w.w)
        const ly = w.y + Math.floor(h3(k, w.x) * w.h)
        if (lx < x0 || lx > x0 + w.w - 3 || lx < -4 || lx > AW) continue
        g.fillStyle = alpha(w.hi, 0.5 + 0.4 * Math.sin(t / 9 + k))
        g.fillRect(Math.round(lx), ly, 2 + (k % 3), 1)
      }
    }
  }
}
