// Pixel-art basics: canvases, colours, stable noise, easing and two bitmap
// fonts (3x5 for small labels, 5x7 for banners and the clock). The game is drawn
// 320 x 180 art pixels and scaled up with nearest-neighbour sampling.
import { INK, makeCanvas, h3, hashStr, rgb, shade, alpha, lerp, easeOut, easeIn, easeInOut, dither, FONTS } from '../../../arcade/lib/pixel.js'
export { INK, makeCanvas, h3, hashStr, rgb, shade, alpha, lerp, easeOut, easeIn, easeInOut, dither, FONTS }

export const AW = 320,
  AH = 180

export function ctx2d(c) {
  const g = c.getContext('2d')
  g.imageSmoothingEnabled = false
  return g
}
export function R(g, x, y, w, h, color) {
  g.fillStyle = color
  g.fillRect(Math.round(x), Math.round(y), w, h)
}
export const P = (g, x, y, color) => R(g, x, y, 1, 1, color)

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

// ---------- fonts ----------

const glyph = (font, ch) => font.glyphs[ch] || font.glyphs[ch.toUpperCase()] || font.glyphs['?']

export function textWidth(s, size = 'small') {
  const font = FONTS[size]
  let w = 0
  for (const ch of String(s)) w += glyph(font, ch)[0].length + 1
  return Math.max(0, w - 1)
}

const textCache = new Map()
// A canvas holding the text, with a one-pixel outline when asked.
export function textImage(s, color, { outline = null, size = 'small' } = {}) {
  const key = s + '|' + color + '|' + outline + '|' + size
  let c = textCache.get(key)
  if (c) return c
  const font = FONTS[size]
  const pad = outline ? 1 : 0
  c = makeCanvas(Math.max(1, textWidth(s, size) + pad * 2), font.h + pad * 2)
  const g = ctx2d(c)
  const plot = (fill, offsets) => {
    g.fillStyle = fill
    let x = pad
    for (const ch of String(s)) {
      const rows = glyph(font, ch)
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
  if (textCache.size > 400) textCache.clear()
  textCache.set(key, c)
  return c
}

export function drawText(g, s, x, y, color, { outline = null, center = false, size = 'small' } = {}) {
  const img = textImage(s, color, { outline, size })
  const pad = outline ? 1 : 0
  const left = center ? Math.round(x - textWidth(s, size) / 2) : Math.round(x)
  g.drawImage(img, left - pad, Math.round(y) - pad)
}
