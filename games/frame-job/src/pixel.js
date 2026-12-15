// Shared helpers for the pixel-art renderer: the art grid, colours, hashing and
// a tiny 3x5 bitmap font. Everything is drawn at 16 art pixels per tile and
// scaled up with nearest-neighbour sampling, so every pixel stays square.
import { COLS, ROWS } from './grid.js'

export const T = 16
export const AW = COLS * T
export const AH = ROWS * T
export const INK = '#07060d'

export function makeCanvas(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}
export function ctx2d(c, opts) {
  const g = c.getContext('2d', opts)
  g.imageSmoothingEnabled = false
  return g
}
export function R(g, x, y, w, h, color) {
  g.fillStyle = color
  g.fillRect(x, y, w, h)
}

// Stable noise in [0, 1) from up to three integers.
export function h3(a, b = 0, c = 0) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1442695041)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}
export function hashStr(s) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

export function rgb(hex) {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
// k > 0 mixes toward white, k < 0 toward black.
export function shade(hex, k) {
  const [r, g, b] = rgb(hex)
  const f = (v) => Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k))
  return '#' + [f(r), f(g), f(b)].map((v) => v.toString(16).padStart(2, '0')).join('')
}

// Points on a pixel ellipse outline, without repeats.
export function ellipsePoints(rx, ry) {
  const seen = new Set(),
    out = []
  const n = Math.max(16, Math.ceil((rx + ry) * 4))
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2
    const x = Math.round(Math.cos(a) * rx),
      y = Math.round(Math.sin(a) * ry)
    const key = x + ',' + y
    if (!seen.has(key)) {
      seen.add(key)
      out.push([x, y])
    }
  }
  return out
}

// ---------- 3x5 font ----------

const GLYPHS = {
  A: ['.#.', '#.#', '###', '#.#', '#.#'],
  B: ['##.', '#.#', '##.', '#.#', '##.'],
  C: ['.##', '#..', '#..', '#..', '.##'],
  D: ['##.', '#.#', '#.#', '#.#', '##.'],
  E: ['###', '#..', '##.', '#..', '###'],
  F: ['###', '#..', '##.', '#..', '#..'],
  G: ['.##', '#..', '#.#', '#.#', '.##'],
  H: ['#.#', '#.#', '###', '#.#', '#.#'],
  I: ['###', '.#.', '.#.', '.#.', '###'],
  J: ['..#', '..#', '..#', '#.#', '.#.'],
  K: ['#.#', '#.#', '##.', '#.#', '#.#'],
  L: ['#..', '#..', '#..', '#..', '###'],
  M: ['#.#', '###', '###', '#.#', '#.#'],
  N: ['##.', '#.#', '#.#', '#.#', '#.#'],
  O: ['.#.', '#.#', '#.#', '#.#', '.#.'],
  P: ['##.', '#.#', '##.', '#..', '#..'],
  Q: ['.#.', '#.#', '#.#', '##.', '.##'],
  R: ['##.', '#.#', '##.', '#.#', '#.#'],
  S: ['.##', '#..', '.#.', '..#', '##.'],
  T: ['###', '.#.', '.#.', '.#.', '.#.'],
  U: ['#.#', '#.#', '#.#', '#.#', '###'],
  V: ['#.#', '#.#', '#.#', '#.#', '.#.'],
  W: ['#.#', '#.#', '###', '###', '#.#'],
  X: ['#.#', '#.#', '.#.', '#.#', '#.#'],
  Y: ['#.#', '#.#', '.#.', '.#.', '.#.'],
  Z: ['###', '..#', '.#.', '#..', '###'],
  0: ['###', '#.#', '#.#', '#.#', '###'],
  1: ['.#.', '##.', '.#.', '.#.', '###'],
  2: ['##.', '..#', '.#.', '#..', '###'],
  3: ['##.', '..#', '.#.', '..#', '##.'],
  4: ['#.#', '#.#', '###', '..#', '..#'],
  5: ['###', '#..', '##.', '..#', '##.'],
  6: ['.##', '#..', '###', '#.#', '###'],
  7: ['###', '..#', '.#.', '.#.', '.#.'],
  8: ['###', '#.#', '###', '#.#', '###'],
  9: ['###', '#.#', '###', '..#', '##.'],
  '+': ['...', '.#.', '###', '.#.', '...'],
  '-': ['...', '...', '###', '...', '...'],
  '.': ['.', '.', '.', '.', '#'],
  ':': ['.', '#', '.', '#', '.'],
  '!': ['#', '#', '#', '.', '#'],
  '?': ['##.', '..#', '.#.', '...', '.#.'],
  '/': ['..#', '..#', '.#.', '#..', '#..'],
  "'": ['#', '#', '.', '.', '.'],
  ' ': ['..', '..', '..', '..', '..'],
}
const glyph = (ch) => GLYPHS[ch] || GLYPHS[ch.toUpperCase()] || GLYPHS['?']

export function textWidth(s) {
  let w = 0
  for (const ch of String(s)) w += glyph(ch)[0].length + 1
  return Math.max(0, w - 1)
}

const textCache = new Map()
// A canvas holding the text, with a one-pixel outline when asked.
export function textImage(s, color, outline = null) {
  const key = s + '|' + color + '|' + outline
  let c = textCache.get(key)
  if (c) return c
  const pad = outline ? 1 : 0
  c = makeCanvas(textWidth(s) + pad * 2, 5 + pad * 2)
  const g = ctx2d(c)
  const plot = (fill, offsets) => {
    g.fillStyle = fill
    let x = pad
    for (const ch of String(s)) {
      const rows = glyph(ch)
      rows.forEach((row, y) => {
        for (let i = 0; i < row.length; i++)
          if (row[i] === '#') for (const [dx, dy] of offsets) g.fillRect(x + i + dx, pad + y + dy, 1, 1)
      })
      x += rows[0].length + 1
    }
  }
  if (outline)
    plot(outline, [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
  plot(color, [[0, 0]])
  if (textCache.size > 300) textCache.clear()
  textCache.set(key, c)
  return c
}

// Draw text with its top-left at (x, y), or centred on x.
export function drawText(g, s, x, y, color, { outline = null, center = false } = {}) {
  const img = textImage(s, color, outline)
  const pad = outline ? 1 : 0
  const left = center ? Math.round(x - textWidth(s) / 2) : Math.round(x)
  g.drawImage(img, left - pad, Math.round(y) - pad)
}
