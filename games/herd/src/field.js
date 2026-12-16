// The field: a pasture 240 x 304 art pixels, crossed by two fences with one
// gate each, a pen at the top, and rocks, trees and a pond in the way. Built
// from the day's seed.
import { rng, int, pick } from './rng.js'
import { specialOn } from '../../../arcade/specials.js'

export const AW = 240
export const AH = 304
export const SHEEP = 12
export const GATE = 30 // gate width

const FARMS = ['Hillside Farm', 'Brook Meadow', 'Windy Fell', 'Clover Hollow', 'Stony Brae', 'Heather Rise', 'Larkfield', 'Mossbank', 'Ewe Tree Farm', 'Bramble Down', 'Ferncombe', 'High Pasture']
const NAMES = ['Dolly', 'Shaun', 'Wooly', 'Clover', 'Bramble', 'Nutmeg', 'Pip', 'Daisy', 'Barley', 'Fern', 'Moss', 'Tansy', 'Bluebell', 'Sorrel', 'Hazel', 'Rowan']
export const DOGS = ['Bess', 'Moss', 'Gyp', 'Nell', 'Cap', 'Fly', 'Jess', 'Roy']

// A fence runs from the left edge to the right edge with a straight tilt,
// broken by one gate.
export const fenceY = (f, x) => f.y0 + ((f.y1 - f.y0) * x) / AW

export function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax,
    dy = by - ay
  const len2 = dx * dx + dy * dy
  let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0
  t = t < 0 ? 0 : t > 1 ? 1 : t
  const cx = ax + dx * t,
    cy = ay + dy * t
  return [Math.sqrt((px - cx) * (px - cx) + (py - cy) * (py - cy)), cx, cy]
}

// Squared distances only, so every browser builds the same field.
const near = (ax, ay, bx, by, d) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by) < d * d

export function makeField(seed) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const f = build(seed, attempt)
    if (f) return f
  }
  return build(seed, -1)
}

function build(seed, attempt) {
  const r = rng('herd:' + seed + (attempt > 0 ? ':' + attempt : ''))
  // The pen, open at the bottom.
  const pen = { w: 60, h: 40, x: int(r, 18, AW - 18 - 60), y: 14 }
  pen.gx0 = pen.x + 18
  pen.gx1 = pen.x + pen.w - 18
  // Two fences, gates on opposite sides so the flock has to zigzag.
  const fences = []
  const g1 = int(r, 34, 206)
  const g2 = g1 < 120 ? int(r, Math.min(206, g1 + 70), 206) : int(r, 34, Math.max(34, g1 - 70))
  for (const [base, gx] of [
    [int(r, 196, 210), g1],
    [int(r, 112, 126), g2],
  ]) {
    const tilt = int(r, -12, 12)
    fences.push({ y0: base - tilt, y1: base + tilt, gx })
  }
  // Walls the sheep can't cross: fence runs either side of each gate, and the pen.
  const walls = []
  for (const f of fences) {
    const a = f.gx - GATE / 2,
      b = f.gx + GATE / 2
    walls.push([0, f.y0, a, fenceY(f, a)])
    walls.push([b, fenceY(f, b), AW, f.y1])
  }
  const { x, y, w, h, gx0, gx1 } = pen
  walls.push([x, y, x + w, y], [x, y, x, y + h], [x + w, y, x + w, y + h], [x, y + h, gx0, y + h], [gx1, y + h, x + w, y + h])

  // The flock starts grazing at the bottom; the dog waits off to one side.
  const sx = int(r, 56, AW - 56),
    sy = 268
  const start = []
  for (let k = 0; k < SHEEP; k++) {
    const ring = k < 4 ? 0 : k < 9 ? 1 : 2
    const a = ((k * 7) % SHEEP) / SHEEP
    // Fixed offsets, no trig: points on a rough hexagon.
    const H = [
      [1, 0],
      [0.5, 0.87],
      [-0.5, 0.87],
      [-1, 0],
      [-0.5, -0.87],
      [0.5, -0.87],
    ][Math.floor(a * 6)]
    const rad = 5 + ring * 7
    start.push([sx + H[0] * rad + (k % 3) - 1, sy + H[1] * rad * 0.7])
  }
  const dog = [sx < AW / 2 ? sx + 76 : sx - 76, 292]

  // Things in the way: a pond, trees, rocks and bushes.
  const obstacles = []
  const clear = (ox, oy, rad) => {
    if (ox - rad < 4 || ox + rad > AW - 4 || oy - rad < 4 || oy + rad > AH - 4) return false
    if (ox + rad > x - 10 && ox - rad < x + w + 10 && oy - rad < y + h + 22) return false
    if (near(ox, oy, sx, sy, rad + 34)) return false
    if (near(ox, oy, dog[0], dog[1], rad + 8)) return false
    for (const f of fences) {
      const fy = fenceY(f, ox)
      if (Math.abs(oy - fy) < rad + 10) return false
      if (near(ox, oy, f.gx, fenceY(f, f.gx), rad + 30)) return false
    }
    if (Math.abs(ox - (gx0 + gx1) / 2) < rad + 20 && oy < y + h + 40) return false
    for (const o of obstacles) if (near(ox, oy, o.x, o.y, rad + o.r + 6)) return false
    return true
  }
  const place = (kind, lo, hi, tries = 60) => {
    for (let k = 0; k < tries; k++) {
      const rad = int(r, lo, hi),
        ox = int(r, 8, AW - 8),
        oy = int(r, 70, AH - 10)
      if (clear(ox, oy, rad)) {
        obstacles.push({ kind, x: ox, y: oy, r: rad, look: int(r, 0, 255) })
        return true
      }
    }
    return false
  }
  if (r() < 0.8) place('pond', 13, 19)
  for (let k = int(r, 3, 6); k > 0; k--) place('tree', 6, 8)
  for (let k = int(r, 2, 4); k > 0; k--) place('rock', 3, 5)
  for (let k = int(r, 1, 3); k > 0; k--) place('bush', 4, 6)
  if (attempt >= 0 && obstacles.length < 6) return null

  const names = []
  const pool = NAMES.slice()
  for (let k = 0; k < SHEEP; k++) names.push(pool.splice(int(r, 0, pool.length - 1), 1)[0])
  return {
    seed: String(seed),
    name: pick(r, FARMS),
    dogName: pick(r, DOGS),
    pen,
    fences,
    walls,
    start,
    dog,
    obstacles,
    names,
    black: int(r, 0, SHEEP - 1),
    ...(specialOn('herd', seed) ? { stubborn: true } : {}),
  }
}

export const inPen = (pen, x, y) => x > pen.x + 3 && x < pen.x + pen.w - 3 && y > pen.y + 3 && y < pen.y + pen.h - 3
