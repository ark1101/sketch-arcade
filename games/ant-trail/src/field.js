// The garden: a patch of soil 240 x 304 art pixels with the ants' nest at the
// bottom and something tasty at the top. Two rows of pebbles cross it with a few
// gaps, twigs lie about, grass slows the ants, a beetle patrols, and puddles
// appear when the rain comes. Built from the day's seed with + - * / only, so
// every browser builds the same garden.
import { rng, int, pick } from './rng.js'
import { specialOn } from '../../../arcade/specials.js'

export const AW = 240
export const AH = 304
export const ANTS = 40
export const NEST_R = 7
export const FOOD_R = 9

const PLACES = ['Back Porch', 'Rose Bed', 'Picnic Spot', 'Vegetable Patch', 'Under the Swing', 'Garden Path', 'Old Stump', 'Compost Corner', 'Herb Garden', 'Sandpit', 'Shed Corner', 'Strawberry Bed']
export const FOODS = {
  cookie: { name: 'a cookie', color: '#c98a4b' },
  strawberry: { name: 'a strawberry', color: '#e2414f' },
  sugar: { name: 'a sugar cube', color: '#f6f3ea' },
  apple: { name: 'an apple core', color: '#f2e2a6' },
  bread: { name: 'a crust of bread', color: '#d9a35c' },
  candy: { name: 'a dropped candy', color: '#ff7ab8' },
}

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

// Is a spot inside something an ant can't walk through? Rain puddles count once
// the rain has come.
export function blockedAt(f, x, y, rained, pad = 0) {
  if (x < 2 || x > AW - 2 || y < 2 || y > AH - 2) return true
  for (const o of f.pebbles) if (near(x, y, o.x, o.y, o.r + pad)) return true
  for (const o of f.puddles) if (near(x, y, o.x, o.y, o.r + pad)) return true
  if (rained) for (const o of f.rainPuddles) if (near(x, y, o.x, o.y, o.r + pad)) return true
  for (const t of f.twigs) if (segDist2(x, y, t.ax, t.ay, t.bx, t.by) < (1.5 + pad) * (1.5 + pad)) return true
  return false
}
export const inGrass = (f, x, y) => f.grass.some((o) => near(x, y, o.x, o.y, o.r))

// Where the beetle is at a tick: walking to and fro along its beat.
export function beetleAt(f, tick) {
  const b = f.beetle
  const dx = b.bx - b.ax,
    dy = b.by - b.ay
  const len = Math.sqrt(dx * dx + dy * dy)
  const span = len * 2
  let d = (tick * b.speed + b.phase) % span
  const back = d > len
  if (back) d = span - d
  return { x: b.ax + (dx * d) / len, y: b.ay + (dy * d) / len, hx: (back ? -dx : dx) / len, hy: (back ? -dy : dy) / len }
}

export function makeField(seed) {
  let f = null
  for (let attempt = 0; attempt < 30 && !f; attempt++) f = build(seed, attempt)
  f ??= build(seed, -1)
  if (specialOn('ant-trail', seed)) picnic(f, seed)
  return f
}

// Picnic Sunday: a dropped sandwich between the two rows of pebbles, off to
// one side of the way to the food. An ant on the trail out that passes it
// takes a sandwich crumb home instead, worth two, while they last. Its own
// random numbers, so the garden is otherwise the same.
export const PICNIC_R = 7
export const PICNIC_CRUMBS = 24
function picnic(f, seed) {
  const r = rng('ants:picnic:' + seed)
  const [r0, r1] = f.rows
  for (let k = 0; k < 80; k++) {
    const x = int(r, 24, AW - 24),
      y = int(r, r0 + 18, r1 - 18)
    // Off the straight way from the nest to the food, so it's a detour.
    if (segDist2(x, y, f.nest.x, f.nest.y, f.food.x, f.food.y) < 40 * 40) continue
    if (blockedAt(f, x, y, false, PICNIC_R + 4) || blockedAt(f, x, y, true, PICNIC_R + 4)) continue
    if (f.pebbles.some((o) => near(o.x, o.y, x, y, o.r + PICNIC_R + 6))) continue
    f.picnic = { x, y, r: PICNIC_R, crumbs: PICNIC_CRUMBS }
    return
  }
}

function build(seed, attempt) {
  const r = rng('ants:' + seed + (attempt > 0 ? ':' + attempt : ''))
  const f = { seed: String(seed) }
  f.nest = { x: int(r, 40, 200), y: int(r, 266, 282), r: NEST_R }
  let fx = int(r, 30, 210)
  if (Math.abs(fx - f.nest.x) < 60) fx = f.nest.x < 120 ? Math.min(210, f.nest.x + int(r, 60, 120)) : Math.max(30, f.nest.x - int(r, 60, 120))
  f.food = { x: fx, y: int(r, 24, 40), r: FOOD_R, kind: pick(r, Object.keys(FOODS)) }

  // Two rows of pebbles right across the garden, each with three gaps: one
  // tight, one middling and one roomy.
  f.pebbles = []
  f.gaps = []
  const rows = [int(r, 100, 120), int(r, 180, 200)]
  for (const ry of rows) {
    const tilt = int(r, -10, 10)
    const yAt = (x) => ry + (tilt * (x - 120)) / 120
    const widths = [int(r, 5, 7), int(r, 9, 12), int(r, 15, 19)]
    // Gap centres spread across the row, in a shuffled order of widths.
    const slots = [int(r, 30, 70), int(r, 100, 140), int(r, 170, 210)]
    for (let i = slots.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1))
      ;[widths[i], widths[j]] = [widths[j], widths[i]]
    }
    const gaps = slots.map((x, i) => ({ x, y: Math.round(yAt(x)), w: widths[i] }))
    f.gaps.push(...gaps)
    let x = -4
    while (x < AW + 6) {
      const rad = int(r, 5, 9)
      const cx = x + rad
      const gap = gaps.find((g) => cx + rad > g.x - g.w / 2 && cx - rad < g.x + g.w / 2)
      if (gap) {
        // Butt the pebble up against the gap's edge, then jump across it.
        const right = gap.x - gap.w / 2
        const rr = Math.max(3, Math.min(rad, Math.floor((right - x) / 2)))
        if (right - x > 4) f.pebbles.push({ x: Math.round(right - rr), y: Math.round(yAt(right - rr)) + int(r, -1, 1), r: rr })
        x = gap.x + gap.w / 2
        const rad2 = int(r, 5, 9)
        f.pebbles.push({ x: Math.round(x + rad2), y: Math.round(yAt(x + rad2)) + int(r, -1, 1), r: rad2 })
        x += rad2 * 2 - 2
        continue
      }
      f.pebbles.push({ x: Math.round(cx), y: Math.round(yAt(cx)) + int(r, -2, 2), r: rad })
      x += rad * 2 - int(r, 2, 4)
    }
  }
  f.rows = rows

  const clear = (x, y, d) => !near(x, y, f.nest.x, f.nest.y, d + NEST_R + 6) && !near(x, y, f.food.x, f.food.y, d + FOOD_R + 6)
  const offRows = (x, y, d) => rows.every((ry) => Math.abs(y - ry) > d + 12)
  const offGaps = (x, y, d) => f.gaps.every((g) => !near(x, y, g.x, g.y, d + g.w / 2 + 10))

  // Loose pebbles and twigs in the open.
  for (let k = 0, tries = 0; k < int(r, 4, 7) && tries < 60; tries++) {
    const p = { x: int(r, 12, 228), y: int(r, 50, 260), r: int(r, 4, 8) }
    if (!clear(p.x, p.y, p.r) || !offRows(p.x, p.y, p.r) || f.pebbles.some((o) => near(o.x, o.y, p.x, p.y, o.r + p.r + 8))) continue
    f.pebbles.push(p)
    k++
  }
  f.twigs = []
  for (let k = 0, tries = 0; k < int(r, 2, 4) && tries < 60; tries++) {
    const x = int(r, 20, 220),
      y = int(r, 50, 255),
      len = int(r, 24, 50)
    const dx = int(r, -10, 10),
      dy = int(r, -4, 4)
    const L = Math.sqrt(dx * dx + dy * dy) || 1
    const t = { ax: Math.round(x - (dx * len) / L / 2), ay: Math.round(y - (dy * len) / L / 2), bx: Math.round(x + (dx * len) / L / 2), by: Math.round(y + (dy * len) / L / 2) }
    if (t.ax < 4 || t.bx < 4 || t.ax > AW - 4 || t.bx > AW - 4) continue
    if (!clear(x, y, len / 2) || !offRows(x, y, 6) || f.twigs.some((o) => near(o.ax, o.ay, x, y, 40))) continue
    if (f.pebbles.some((o) => segDist2(o.x, o.y, t.ax, t.ay, t.bx, t.by) < (o.r + 4) * (o.r + 4))) continue
    t.look = int(r, 0, 2)
    f.twigs.push(t)
    k++
  }
  // Grass: slow going.
  f.grass = []
  for (let k = 0, tries = 0; k < int(r, 3, 5) && tries < 60; tries++) {
    const g = { x: int(r, 10, 230), y: int(r, 40, 270), r: int(r, 14, 24) }
    if (!clear(g.x, g.y, g.r - 6) || f.grass.some((o) => near(o.x, o.y, g.x, g.y, o.r + g.r))) continue
    f.grass.push(g)
    k++
  }
  // A puddle already there, and the ones the rain will make near the gaps.
  f.puddles = []
  for (let tries = 0; f.puddles.length < 1 && tries < 40; tries++) {
    const p = { x: int(r, 20, 220), y: int(r, 60, 250), r: int(r, 8, 13) }
    if (!clear(p.x, p.y, p.r) || !offRows(p.x, p.y, p.r) || f.pebbles.some((o) => near(o.x, o.y, p.x, p.y, o.r + p.r + 6))) continue
    if (f.twigs.some((t) => segDist2(p.x, p.y, t.ax, t.ay, t.bx, t.by) < (p.r + 6) * (p.r + 6))) continue
    f.puddles.push(p)
  }
  f.rainPuddles = []
  const narrow = f.gaps.slice().sort((a, b) => a.w - b.w)
  for (let k = 0, tries = 0; k < 2 && tries < 60; tries++) {
    const g = tries < 30 ? narrow[k % narrow.length] : pick(r, f.gaps)
    const below = r() < 0.5 ? -1 : 1
    const p = { x: g.x + int(r, -6, 6), y: g.y + below * int(r, 20, 30), r: int(r, 9, 13) }
    if (!clear(p.x, p.y, p.r) || !offRows(p.x, p.y, p.r - 6)) continue
    if (f.rainPuddles.some((o) => near(o.x, o.y, p.x, p.y, o.r + p.r + 20)) || f.puddles.some((o) => near(o.x, o.y, p.x, p.y, o.r + p.r + 6))) continue
    f.rainPuddles.push(p)
    k++
  }
  if (attempt >= 0 && f.rainPuddles.length < 2) return null
  f.rain = int(r, 60, 85) * 30 // tick the shower starts

  // The beetle's beat: a stretch of open ground between the rows.
  for (let tries = 0; tries < 60 && !f.beetle; tries++) {
    const y = int(r, rows[0] + 22, rows[1] - 22)
    const len = int(r, 50, 90)
    const ax = int(r, 16, AW - 16 - len)
    const b = { ax, ay: y + int(r, -8, 8), bx: ax + len, by: y + int(r, -8, 8), speed: 0.35 + r() * 0.2, phase: int(r, 0, 100) }
    let ok = true
    for (let s = 0; s <= 8 && ok; s++) {
      const x = b.ax + ((b.bx - b.ax) * s) / 8,
        yy = b.ay + ((b.by - b.ay) * s) / 8
      if (blockedAt(f, x, yy, true, 6)) ok = false
    }
    if (ok) f.beetle = b
  }
  if (!f.beetle) {
    if (attempt >= 0) return null
    f.beetle = { ax: 40, ay: 150, bx: 100, by: 150, speed: 0.4, phase: 0 }
  }
  // Leaves, for looks only.
  f.leaves = []
  for (let k = 0; k < int(r, 4, 7); k++) f.leaves.push({ x: int(r, 6, 234), y: int(r, 6, 298), look: int(r, 0, 3), turn: int(r, 0, 3) })

  f.name = pick(r, PLACES)
  return f
}
