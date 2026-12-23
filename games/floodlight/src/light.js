// Beams of light, in pixels: a few flat steps of brightness with dither between
// them, so they sit with the rest of the art. Painted once and kept.
import { makeCanvas, ctx2d, dither, rgb } from './pixel.js'

const STEPS = [0, 0.1, 0.19, 0.3, 0.42]
const kept = new Map()

function paint(key, w, h, color, bright) {
  let c = kept.get(key)
  if (c) return c
  c = makeCanvas(w, h)
  const g = ctx2d(c)
  const img = g.createImageData(w, h)
  const [r, gr, b] = rgb(color)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = Math.max(0, Math.min(1, bright(x, y))) * (STEPS.length - 1)
      const i = Math.floor(v)
      const a = STEPS[Math.min(STEPS.length - 1, i + (dither(x, y) < v - i ? 1 : 0))]
      const o = (y * w + x) * 4
      img.data[o] = r
      img.data[o + 1] = gr
      img.data[o + 2] = b
      img.data[o + 3] = Math.round(a * 255)
    }
  g.putImageData(img, 0, 0)
  kept.set(key, c)
  return c
}

// A cone falling from a lamp: `top` and `bottom` are half-widths, and `lean` is how
// far the foot of it sits to one side. The lamp is at x = centre of the canvas.
export function beam(h, top, bottom, color = '#ffe9b0', strength = 1, lean = 0) {
  const half = Math.ceil(bottom + Math.abs(lean)) + 1
  return paint(['beam', h, top, bottom, color, strength, lean].join(), half * 2 + 1, h, color, (x, y) => {
    const u = y / h
    const reach = top + (bottom - top) * u
    const d = Math.abs(x - half - lean * u) / reach
    if (d >= 1) return 0
    // Bright near the lamp and along the middle, with a crisp edge.
    return strength * (0.95 - u * 0.55) * (d < 0.45 ? 1 : 1.35 - d * 0.85)
  })
}

// The pool a beam makes where it lands.
export function pool(rx, ry, color = '#ffe9b0', strength = 1) {
  return paint(['pool', rx, ry, color, strength].join(), rx * 2 + 1, ry * 2 + 1, color, (x, y) => {
    const d = Math.hypot((x - rx) / rx, (y - ry) / ry)
    return d >= 1 ? 0 : strength * (1.1 - d)
  })
}
