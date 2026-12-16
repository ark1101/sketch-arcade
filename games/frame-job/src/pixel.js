// Shared helpers for the pixel-art renderer: the art grid, colours, hashing and
// a tiny 3x5 bitmap font. Everything is drawn at 16 art pixels per tile and
// scaled up with nearest-neighbour sampling, so every pixel stays square.
import { COLS, ROWS } from './grid.js'
import { INK, makeCanvas, ctx2d, R, h3, hashStr, rgb, shade, ellipsePoints, textCache } from '../../../arcade/lib/pixel.js'
export { INK, makeCanvas, ctx2d, R, h3, hashStr, rgb, shade, ellipsePoints }

export const T = 16
export const AW = COLS * T
export const AH = ROWS * T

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
