// The picture behind the title: the Moth over the drowned city, its floodlight
// on the water, and Wick in the light with the night's haul.
import { makeCanvas, ctx2d, R, P, h3, alpha, shade, AW, AH } from './pixel.js'
import { rng } from './rng.js'
import { blend, glow, skyline, sign, water, animateLayer } from './scenes.js'
import { beam, pool } from './light.js'

const LAMP = '#ffe9b0'
const SEA = 116 // where the water starts
let art = null

export function titleArt(reduced = false) {
  return (art ||= paint(reduced))
}

function paint(reduced) {
  const s = { layers: [], lights: [], water: [], cur: 0 }
  const c = makeCanvas(AW, AH)
  const g = c.getContext('2d', { willReadFrequently: true })
  g.imageSmoothingEnabled = false
  const r = rng('title')
  blend(g, 0, 0, AW, SEA, ['#05040f', '#0e0926', '#22123f', '#43204d'])
  for (let i = 0; i < 26; i++) glow(g, Math.floor(r() * 360) - 40, Math.floor(r() * 46), 60 + Math.floor(r() * 60), 12, '#241c46', 0.55)
  // The sea wall, all along the horizon, that let the water in.
  R(g, 0, 82, AW, 34, '#150f2c')
  R(g, 0, 82, AW, 1, '#3a2c5c')
  for (let x = 6; x < AW; x += 38) {
    R(g, x, 76, 9, 40, '#120c26')
    R(g, x, 76, 9, 1, '#3a2c5c')
    s.lights.push({ kind: 'blink', x: x + 4, y: 74, w: 1, h: 1, color: '#ff3b3b', seed: x, layer: 0 })
  }
  skyline(g, s, 0, AW, SEA, r, { body: '#0e0a20', edge: '#1d1638', tall: 40, low: 10, lit: 0.16, neon: 0.1 })
  // Drowned streets either side, with a gap down the middle for the light.
  street(g, s, r, 0, 104)
  street(g, s, r, 214, AW)
  water(g, s, 0, SEA, AW, AH - SEA, { deep: '#050a18', mid: '#0d2036', hi: '#3d7f9c', streaks: [[34, '#ff3fa4', 34], [70, '#ffb347', 26], [250, '#3ff0ff', 34], [292, '#9dff5c', 26]] })
  s.layers.push({ c, speed: 0, loop: false, w: AW })
  const rain = Array.from({ length: 90 }, (_, i) => ({ x: h3(i, 1) * AW, y: h3(i, 2) * AH, v: 3 + h3(i, 3) * 2, len: 4 + Math.floor(h3(i, 4) * 5) }))
  return { title: true, s, t: 0, rain, reduced }
}

// A run of half-sunk shopfronts from x0 to x1.
function street(g, s, r, x0, x1) {
  const names = ['NOODLES', 'DIVE', 'BATTERY', 'FIX IT', 'TEA', 'RADIOS']
  let k = x0 ? 3 : 0
  for (let x = x0; x < x1; ) {
    const w = Math.min(x1 - x, 38 + Math.floor(r() * 22))
    const top = 56 + Math.floor(r() * 16)
    const col = ['#1d1634', '#261832', '#182234'][k % 3]
    R(g, x, top, w, SEA - top, col)
    R(g, x, top, w, 2, shade(col, 0.25))
    R(g, x + w - 1, top, 1, SEA - top, '#0c0818')
    for (let wy = top + 16; wy < SEA - 8; wy += 12)
      for (let wx = x + 5; wx < x + w - 8; wx += 11) {
        R(g, wx, wy, 6, 7, '#0a0814')
        if (r() < 0.45) R(g, wx + 1, wy + 1, 4, 5, shade(['#ffcf6a', '#7fe8ff', '#ff7fd0'][Math.floor(r() * 3)], -0.25))
      }
    if (w > 34) sign(g, s, x + 3, top + 4, names[k % names.length], ['#ff3fa4', '#ffb347', '#3ff0ff', '#9dff5c'][k % 4])
    x += w
    k++
  }
}

export function tickTitle(a) {
  a.t++
  for (const d of a.rain) {
    d.y += d.v
    d.x -= d.v * 0.25
    if (d.y > AH) {
      d.y = -d.len
      d.x = h3(a.t, d.len) * (AW + 40)
    }
  }
}

export function drawTitle(g, a) {
  const { s, t } = a
  const cx = 160 + Math.round(Math.sin(t / 95) * 4),
    top = 12 + Math.round(Math.sin(t / 60) * 1.5)
  g.drawImage(s.layers[0].c, 0, 0)
  animateLayer(g, s, 0, 0, s.layers[0], t)
  // TIDEWATCH's searchlights, a long way off.
  far(g, 52, 78, Math.sin(t / 170) * 26)
  far(g, 276, 78, Math.sin(t / 210 + 2) * 30)
  // The floodlight, and where it lands.
  const cone = beam(120, 5, 52, LAMP, 0.95)
  g.drawImage(cone, cx - (cone.width >> 1), top + 17)
  const light = pool(56, 13, LAMP, 1)
  g.drawImage(light, cx - 56, 136)
  // Rings pushed out by the rotors.
  for (let i = 0; i < 3; i++) {
    const u = ((t / 90 + i / 3) % 1 + 1) % 1
    ring(g, cx, 149, 20 + u * 70, 4 + u * 15, `rgba(255,240,200,${(0.45 * (1 - u)).toFixed(2)})`)
  }
  for (let i = 0; i < 16; i++) if ((t + i * 11) % 50 < 26) R(g, cx - 46 + Math.floor(h3(i, 5) * 92), 139 + Math.floor(h3(i, 6) * 20), 2 + (i % 3), 1, '#fff6d8')
  skiff(g, 160, 148 + (Math.sin(t / 40) > 0 ? 1 : 0))
  moth(g, cx, top, t)
  // Rain, bright where it falls through the beam.
  for (const d of a.rain) {
    const lit = d.y > top + 18 && Math.abs(d.x - cx) < 5 + ((d.y - top - 17) / 120) * 47
    g.fillStyle = lit ? 'rgba(255,244,214,0.75)' : 'rgba(170,190,230,0.32)'
    g.fillRect(Math.round(d.x), Math.round(d.y), 1, d.len)
  }
}

function far(g, x, y, lean) {
  g.fillStyle = 'rgba(255,120,120,0.10)'
  for (let j = 0; j < 62; j++) {
    const half = 1 + j * 0.09
    g.fillRect(Math.round(x + (lean * j) / 62 - half), y - j, Math.round(half * 2), 1)
  }
}

export function ring(g, cx, cy, rx, ry, color) {
  g.fillStyle = color
  const n = Math.ceil(rx * 2.2)
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    g.fillRect(Math.round(cx + Math.cos(a) * rx), Math.round(cy + Math.sin(a) * ry), 2, 1)
  }
}

// The Moth, head on: two ducted rotors, a lit cockpit and the lamp in its belly.
export function moth(g, cx, y, t) {
  const spin = (t >> 1) & 1
  for (const d of [-1, 1]) {
    const x = cx + d * 34
    R(g, x - 15, y + 1, 30, 7, '#1b2130')
    R(g, x - 15, y + 1, 30, 1, '#59657e')
    R(g, x - 13, y + 7, 26, 1, '#0c0f18')
    R(g, x - 12 + spin * 4, y + 3, 16, 1, alpha('#c8d4e6', 0.75))
    R(g, x - 2, y, 4, 9, '#2c3548')
    R(g, x + d * 14 - 1, y + 3, 2, 2, d < 0 ? '#ff4a4a' : '#5aff8a')
    R(g, cx + d * 14 - (d < 0 ? 6 : 0), y + 4, 7, 3, '#39435a')
  }
  R(g, cx - 15, y + 2, 30, 13, '#2c3548')
  R(g, cx - 12, y, 24, 2, '#46536c')
  R(g, cx - 15, y + 2, 30, 1, '#7282a0')
  R(g, cx - 13, y + 15, 26, 2, '#171c29')
  R(g, cx - 9, y + 4, 18, 5, '#ffb347')
  R(g, cx - 9, y + 4, 18, 1, '#ffe0a0')
  R(g, cx - 1, y + 4, 2, 5, '#2c3548')
  R(g, cx + 3, y + 5, 3, 4, '#6a3a1a')
  R(g, cx - 15, y + 10, 30, 1, '#ffb02e')
  R(g, cx - 5, y + 15, 10, 3, '#fffbe8')
  P(g, cx - 6, y + 16, LAMP)
  P(g, cx + 5, y + 16, LAMP)
}

// Wick on the skiff, one arm up against the glare, with a crate and a lamp.
function skiff(g, x, y) {
  R(g, x - 21, y + 4, 42, 2, '#5a4030')
  R(g, x - 18, y + 6, 36, 3, '#33231c')
  R(g, x - 23, y + 9, 46, 1, 'rgba(255,250,230,0.7)')
  R(g, x + 6, y - 3, 11, 7, '#7a5a3a')
  R(g, x + 6, y - 3, 11, 1, '#c89a5a')
  R(g, x + 6, y, 11, 1, '#4a3220')
  // Coat, hood, arm.
  R(g, x - 8, y - 9, 8, 10, '#1f4a52')
  R(g, x - 8, y - 9, 8, 1, '#7fd0c8')
  R(g, x - 2, y - 8, 2, 9, '#143438')
  R(g, x - 7, y - 15, 6, 6, '#26586a')
  R(g, x - 7, y - 15, 6, 1, '#a6f0e8')
  R(g, x - 5, y - 13, 3, 3, '#c48a63')
  R(g, x - 1, y - 14, 2, 6, '#1f4a52')
  R(g, x - 3, y - 16, 3, 2, '#c48a63')
  R(g, x - 7, y + 1, 3, 4, '#15121a')
  R(g, x - 3, y + 1, 3, 4, '#15121a')
}
