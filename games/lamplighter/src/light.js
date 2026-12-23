// Light. The town is painted in daylight; the hour tints all of it, and every
// burning lamp paints its own warm patch back over the dark. A lamp's light runs
// down the streets it can see and stops at the walls, in three bands with a
// dithered edge between them.
import { makeCanvas, ctx2d, dither } from './pixel.js'
import { TILE, OX, OY, AW, AH, HOUSE, idx, inside } from './town.js'
import { surfaceAt, tileCenter, ROOF, FRONT, CANAL } from './paint.js'

// How far a lamp's light carries, in art pixels.
export const REACH = 54
export const SPAN = REACH * 2

// Daylight colours times these are what each band looks like.
const BANDS = [null, [0.6, 0.47, 0.48], [1.02, 0.74, 0.48], [1.42, 1.16, 0.74]]

// Can the lamp on tile (lx, ly) see this pixel? Light stops at houses. A front
// wall is seen from the street before it, a roof only from close by.
export function sees(town, [lx, ly], x, y, surface) {
  if (surface === ROOF) return true
  const [cx, cy] = tileCenter(lx, ly)
  const ey = surface === FRONT ? OY + (Math.floor((y - OY) / TILE) + 1) * TILE + 1 : y
  const n = Math.ceil(Math.hypot(x - cx, ey - cy) / 3)
  for (let k = 1; k < n; k++) {
    const tx = Math.floor((cx + ((x - cx) * k) / n - OX) / TILE),
      ty = Math.floor((cy + ((ey - cy) * k) / n - OY) / TILE)
    if (inside(tx, ty) && town.grid[idx(tx, ty)] === HOUSE) return false
  }
  return true
}

// How bright a lamp makes everything near it, from 0 to 3, before the dither.
export function brightness(town, lamp) {
  const [cx, cy] = tileCenter(...lamp)
  const out = new Float32Array(SPAN * SPAN)
  for (let j = 0; j < SPAN; j++)
    for (let i = 0; i < SPAN; i++) {
      const x = cx - REACH + i,
        y = cy - REACH + j
      if (x < 0 || y < 0 || x >= AW || y >= AH) continue
      const d = Math.hypot(x + 0.5 - cx, (y + 0.5 - cy) * 1.08) / REACH
      if (d >= 1) continue
      const surface = surfaceAt(town, x, y)
      if (!sees(town, lamp, x, y, surface)) continue
      const k = 1 - d
      out[j * SPAN + i] = 3.7 * k * (surface === ROOF ? 0.42 : surface === FRONT ? 1.2 : surface === CANAL ? 0.8 : 1)
    }
  return out
}
// The band a brightness falls in: flat in the middle of each, dithered between.
export function band(v, x, y) {
  const whole = Math.floor(v),
    part = v - whole
  return Math.min(3, whole + (part > 0.5 && dither(x, y) < (part - 0.5) * 2 ? 1 : 0))
}

// A lamp's patch at four sizes: catching, growing, and two it flickers between.
export const SIZES = [0.4, 0.72, 0.95, 1]
export function lampPatches(town, base, lamp) {
  const [cx, cy] = tileCenter(...lamp)
  const bright = brightness(town, lamp)
  const x0 = cx - REACH,
    y0 = cy - REACH
  const day = ctx2d(base).getImageData(x0, y0, SPAN, SPAN).data
  return SIZES.map((size) => {
    const c = makeCanvas(SPAN, SPAN)
    const g = ctx2d(c)
    const img = g.createImageData(SPAN, SPAN)
    for (let k = 0; k < bright.length; k++) {
      if (!bright[k]) continue
      const x = k % SPAN,
        y = (k / SPAN) | 0
      const d = Math.hypot(x + 0.5 - REACH, y + 0.5 - REACH) / REACH
      if (d >= size) continue
      const b = BANDS[band(bright[k] * Math.min(1, (size - d) / (1 - d)), x0 + x, y0 + y)]
      if (!b) continue
      for (let q = 0; q < 3; q++) img.data[k * 4 + q] = Math.min(255, day[k * 4 + q] * b[q])
      img.data[k * 4 + 3] = 255
    }
    g.putImageData(img, 0, 0)
    return c
  })
}

// The whole town as if by lamplight, for the small light she carries.
export function byLamplight(base) {
  const c = makeCanvas(AW, AH)
  const g = ctx2d(c)
  g.drawImage(base, 0, 0)
  g.globalCompositeOperation = 'multiply'
  g.fillStyle = 'rgb(255,200,132)'
  g.fillRect(0, 0, AW, AH)
  return c
}

// The hour, as a colour the daylight is multiplied by. Turn 0 is dusk and 36 is
// first light; before that comes the sunset she sets out in, and after it the sun.
const SKY = [
  [-6, [255, 214, 176]],
  [-3, [232, 158, 142]],
  [0, [142, 112, 160]],
  [5, [84, 84, 142]],
  [12, [66, 74, 132]],
  [29, [64, 72, 130]],
  [34, [98, 88, 142]],
  [36, [150, 118, 156]],
  [40, [255, 208, 184]],
]
export function skyAt(t) {
  const k = SKY.findIndex(([at]) => t <= at)
  if (k === 0) return SKY[0][1]
  if (k < 0) return SKY[SKY.length - 1][1]
  const [t0, a] = SKY[k - 1],
    [t1, b] = SKY[k]
  return a.map((v, i) => Math.round(v + ((b[i] - v) * (t - t0)) / (t1 - t0)))
}
