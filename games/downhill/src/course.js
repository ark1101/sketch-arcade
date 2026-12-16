// The mountain: one ski run 240 x 304 art pixels, from the start hut at the top
// to the finish arch at the bottom. Seven gates, two timing splits, steep pitches
// and flats, ice, deep powder, trees and rocks. Built from the day's seed, with
// nothing but + - * / so every browser builds the same run.
import { rng, int, pick } from './rng.js'
import { specialOn } from '../../../arcade/specials.js'

export const AW = 240
export const AH = 304
export const GW = 24 // gate width, pole to pole
export const GATES = 7
export const FINISH = 284

const FIRST = ['Eagle', 'Lynx', 'Raven', 'Marmot', 'Bluebird', 'Ptarmigan', 'Pika', 'Ermine', 'Elk', 'Fox', 'Owl', 'Wolverine', 'Chamois', 'Ibex']
const SECOND = ['Chute', 'Bowl', 'Ridge', 'Glade', 'Run', 'Couloir', 'Face', 'Trail', 'Drop', 'Line', 'Gully', 'Schuss']
export const RACERS = ['Kit', 'Juno', 'Ola', 'Bea', 'Remy', 'Tove', 'Nils', 'Ada', 'Lumi', 'Sasha']

// The piste's edges, as control points every 38 pixels down the hill.
const ROW = 38
function edgeAt(points, y) {
  const i = Math.max(0, Math.min(points.length - 2, Math.floor(y / ROW)))
  const t = Math.max(0, Math.min(1, (y - i * ROW) / ROW))
  return points[i] + (points[i + 1] - points[i]) * t
}
export const leftAt = (c, y) => edgeAt(c.left, y)
export const rightAt = (c, y) => edgeAt(c.right, y)

// How steep the hill is at a height: 1 is an ordinary slope, about 1.7 a steep
// pitch, under 0.6 a flat where you have to carry your speed.
export const slopeAt = (c, y) => c.slope[y < 0 ? 0 : y >= AH ? AH - 1 : Math.floor(y)]

const inEllipse = (e, x, y) => {
  const dx = (x - e.x) / e.rx,
    dy = (y - e.y) / e.ry
  return dx * dx + dy * dy < 1
}
export function surfaceAt(c, x, y) {
  for (const e of c.ice) if (inEllipse(e, x, y)) return 'ice'
  for (const e of c.powder) if (inEllipse(e, x, y)) return 'powder'
  return 'snow'
}

// Smooth bump, 1 in the middle and 0 at |u| >= 1.
const bump = (u) => (u <= -1 || u >= 1 ? 0 : (1 - u * u) * (1 - u * u))
const near = (ax, ay, bx, by, d) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by) < d * d

export function segDist2(px, py, ax, ay, bx, by) {
  const dx = bx - ax,
    dy = by - ay
  const len2 = dx * dx + dy * dy
  let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0
  t = t < 0 ? 0 : t > 1 ? 1 : t
  const cx = ax + dx * t - px,
    cy = ay + dy * t - py
  return cx * cx + cy * cy
}

export function makeCourse(seed) {
  let c = null
  for (let attempt = 0; attempt < 30 && !c; attempt++) c = build(seed, attempt)
  c ??= build(seed, -1)
  if (specialOn('downhill', seed)) c.moguls = mogulsFor(c, seed)
  return c
}

// Mogul Wednesday: two fields of bumps right across the piste, between gates.
// They come from their own random numbers, so the run is otherwise the same.
export const MOGUL_R = 4
function mogulsFor(c, seed) {
  const r = rng('downhill:moguls:' + seed)
  const out = []
  // Two of the gaps between gates, not next to each other.
  const a = int(r, 1, 2),
    b = int(r, 4, 5)
  for (const k of [a, b]) {
    const y0 = c.gates[k - 1].y + 9,
      y1 = c.gates[k].y - 9
    let row = 0
    for (let y = y0; y <= y1; y += 9, row++)
      for (let x = Math.ceil(leftAt(c, y)) + 8 + (row % 2) * 6; x < rightAt(c, y) - 8; x += 12) {
        const mx = x + int(r, -1, 1),
          my = y + int(r, -1, 1)
        if (c.trees.some((t) => near(t.x, t.y, mx, my, 8)) || c.rocks.some((t) => near(t.x, t.y, mx, my, 8))) continue
        if (c.gates.some((g) => near(mx, my, g.x1, g.y, 7) || near(mx, my, g.x2, g.y, 7))) continue
        out.push({ x: mx, y: my, r: MOGUL_R })
      }
  }
  return out
}

function build(seed, attempt) {
  const r = rng('downhill:' + seed + (attempt > 0 ? ':' + attempt : ''))
  const strict = attempt >= 0
  // The piste, never narrower than 150.
  const left = [],
    right = []
  for (let i = 0; i <= Math.ceil(AH / ROW); i++) {
    let l = int(r, 8, 40),
      rt = int(r, 200, 232)
    if (rt - l < 150) rt = l + 150
    left.push(l)
    right.push(rt)
  }
  const c = { seed: String(seed), left, right }

  // The hill: an ordinary slope with steep pitches and a flat, easing off at
  // the top and in the finish area.
  const features = []
  const pitches = int(r, 1, 2)
  for (let i = 0; i < pitches; i++) features.push({ y: int(r, 60, 250), h: int(r, 16, 28), k: 0.5 + r() * 0.35 })
  features.push({ y: int(r, 70, 240), h: int(r, 12, 20), k: -0.55 })
  c.slope = []
  for (let y = 0; y < AH; y++) {
    let s = 1
    for (const f of features) s += f.k * bump((y - f.y) / f.h)
    if (y < 36) s = s * (0.7 + (0.3 * y) / 36)
    if (y > FINISH - 6) s = s * 0.5
    c.slope.push(s < 0.35 ? 0.35 : s)
  }
  c.pitches = features

  // The start hut and the skier's spot just below it.
  const mid0 = (leftAt(c, 24) + rightAt(c, 24)) / 2
  c.start = [Math.round(mid0 + int(r, -30, 30)), 24]
  c.splits = [int(r, 100, 110), int(r, 188, 198)]
  c.finish = FINISH

  // Gates, mostly swapping sides, never on a split line.
  c.gates = []
  let side = r() < 0.5 ? -1 : 1
  for (let i = 0; i < GATES; i++) {
    let y = Math.round(54 + (i * (262 - 54)) / (GATES - 1)) + int(r, -5, 5)
    for (const s of c.splits) if (Math.abs(y - s) < 10) y = y < s ? s - 10 : s + 10
    if (strict && i && y < c.gates[i - 1].y + 24) return null
    const l = leftAt(c, y),
      rt = rightAt(c, y)
    const mid = (l + rt) / 2
    let x = Math.round(mid + side * int(r, 10, 30))
    x = Math.max(Math.ceil(l) + 22, Math.min(Math.floor(rt) - 22, x))
    c.gates.push({ x1: x - GW / 2, x2: x + GW / 2, x, y, color: i % 2 ? 'blue' : 'red' })
    if (r() < 0.82) side = -side
  }

  // The fair line: start, every gate's middle, then straight to the finish.
  const line = [c.start, ...c.gates.map((g) => [g.x, g.y]), [c.gates[GATES - 1].x, FINISH + 6]]
  const offLine = (x, y, d) => {
    for (let i = 0; i + 1 < line.length; i++) if (segDist2(x, y, line[i][0], line[i][1], line[i + 1][0], line[i + 1][1]) < d * d) return false
    return true
  }
  const clearOfGates = (x, y, d) => c.gates.every((g) => !near(x, y, g.x1, g.y, d) && !near(x, y, g.x2, g.y, d) && !near(x, y, g.x, g.y, d + 6))
  const inPiste = (x, y, m) => x > leftAt(c, y) + m && x < rightAt(c, y) - m

  // Ice: shiny patches near a gate, where you need to turn.
  c.ice = []
  const iceCount = int(r, 2, 3)
  for (let k = 0, tries = 0; k < iceCount && tries < 40; tries++) {
    const g = c.gates[int(r, 1, GATES - 1)]
    const e = { x: g.x + int(r, -18, 18), y: g.y + int(r, -16, 4), rx: int(r, 12, 18), ry: int(r, 5, 8) }
    if (!inPiste(e.x, e.y, e.rx * 0.6)) continue
    if (c.ice.some((o) => near(o.x, o.y, e.x, e.y, 30))) continue
    c.ice.push(e)
    k++
  }
  // Deep powder by the edges: a soft landing that slows you right down.
  c.powder = []
  const powderCount = int(r, 1, 3)
  for (let k = 0, tries = 0; k < powderCount && tries < 40; tries++) {
    const y = int(r, 50, 262)
    const onLeft = r() < 0.5
    const e = { x: 0, y, rx: int(r, 14, 22), ry: int(r, 9, 14) }
    e.x = Math.round(onLeft ? leftAt(c, y) + e.rx * 0.6 : rightAt(c, y) - e.rx * 0.6)
    if (!offLine(e.x, e.y, e.rx * 0.7)) continue
    if (c.ice.some((o) => near(o.x, o.y, e.x, e.y, 34)) || c.powder.some((o) => near(o.x, o.y, e.x, e.y, 40))) continue
    c.powder.push(e)
    k++
  }

  // Trees in small stands, and a few rocks, kept off the fair line.
  c.trees = []
  c.rocks = []
  const stands = int(r, 4, 7)
  for (let k = 0, tries = 0; k < stands && tries < 80; tries++) {
    const y = int(r, 44, 270)
    const x = int(r, Math.ceil(leftAt(c, y)) + 6, Math.floor(rightAt(c, y)) - 6)
    if (!offLine(x, y, 18) || !clearOfGates(x, y, 14) || !inPiste(x, y, 5)) continue
    if (c.trees.some((t) => near(t.x, t.y, x, y, 14))) continue
    const n = int(r, 1, 3)
    for (let j = 0; j < n; j++) {
      const tx = x + (j ? int(r, -7, 7) : 0),
        ty = y + (j ? int(r, -6, 6) : 0)
      if (j && (!offLine(tx, ty, 14) || !clearOfGates(tx, ty, 14) || !inPiste(tx, ty, 4) || c.trees.some((t) => near(t.x, t.y, tx, ty, 6)))) continue
      c.trees.push({ x: tx, y: ty, r: 3, look: int(r, 0, 2) })
    }
    k++
  }
  const rocks = int(r, 1, 3)
  for (let k = 0, tries = 0; k < rocks && tries < 60; tries++) {
    const y = int(r, 44, 270)
    const x = int(r, Math.ceil(leftAt(c, y)) + 6, Math.floor(rightAt(c, y)) - 6)
    if (!offLine(x, y, 14) || !clearOfGates(x, y, 12) || !inPiste(x, y, 6)) continue
    if (c.trees.some((t) => near(t.x, t.y, x, y, 12)) || c.rocks.some((t) => near(t.x, t.y, x, y, 16))) continue
    c.rocks.push({ x, y, r: int(r, 2, 3) })
    k++
  }
  if (strict && c.trees.length < 4) return null

  c.name = pick(r, FIRST) + ' ' + pick(r, SECOND)
  c.racer = pick(r, RACERS)
  c.jacket = pick(r, ['#ff5d6c', '#ffb02e', '#3d6bff', '#b25dff', '#22c38e'])
  return c
}
