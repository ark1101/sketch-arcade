// Builds a day's reef from its seed: two coral ridges across the water, each
// with three gaps; rocks, kelp beds and the sand between; the minnow's shell at
// the bottom and its anemone at the top; the lost brothers and sisters hiding
// along the way; a barracuda's beat, moray eels in their holes and the loops
// the silver shoals swim.
//
// Only + - * / and sqrt, so the same seed builds the same reef everywhere.
import { rng, int, pick } from './rng.js'
import { specialOn } from '../../../arcade/specials.js'

export const AW = 240,
  AH = 304
export const FISH_R = 2 // how close a fish can swim to coral
export const RIDGES = 2
export const SIBLINGS = 5
export const MORAY_R = 18 // a moray reaches this far out of its hole
export const SENSE_R = 44 // a barracuda spots fish this far ahead of it
export const SHOAL_R = 17 // inside a shoal, a fish is hidden
export const HOME_R = 11

// From this day (and in every practice reef), a barracuda that patrols the
// water by the start keeps far enough off that it can't spot a minnow waiting
// there. Older days keep the reef they had, so their runs replay unchanged.
export const CLEAR_FROM = '2026-12-28'
export const CLEAR_R = SENSE_R + 8
export const clearStart = (seed) => !/^\d{4}-\d{2}-\d{2}$/.test(seed) || seed >= CLEAR_FROM

const NAMES = [
  'Coral Garden',
  'Turtle Shelf',
  'Blue Hole',
  'Parrotfish Patch',
  'Staghorn Alley',
  'Sea Fan Ridge',
  'Brain Coral Bank',
  'Wrasse Wall',
  'Sunlit Shallows',
  'Clam Flats',
  'Urchin Row',
  'Lagoon Reach',
]
const FISH = ['Pip', 'Dot', 'Flick', 'Minnie', 'Zip', 'Scoot', 'Tiddler', 'Squirt', 'Nib', 'Fin', 'Wisp', 'Speck']

const clampN = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)
const d2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by)

export function makeReef(seed, { strict = true } = {}) {
  let f = null
  for (let attempt = 0; attempt < 40 && !f; attempt++) {
    const g = build(seed + (attempt ? '#' + attempt : ''))
    if (!strict || g.ok) f = g
  }
  f ??= build(seed)
  if (specialOn('minnow', seed)) f.turtle = turtleFor(f, seed)
  return f
}

// Turtle Friday: a sea turtle cruises a slow loop from the start up to home
// and back down the other side. She swims over the coral, and a fish in her
// shadow is safe from barracudas and morays alike. Her own random numbers, so
// the reef is otherwise the same.
export const TURTLE_R = 15
function turtleFor(f, seed) {
  const r = rng('minnow:turtle:' + seed)
  const side = f.start.x < AW / 2 ? 1 : -1
  const up = [f.start.x, 270, 228, 186, 144, 102, 60].map((y, k) => (k ? [clampN(f.start.x + side * int(r, 10, 50) * (k % 2 ? 1 : -1), 24, AW - 24), y] : [f.start.x, 268]))
  up.push([clampN(f.home.x + int(r, -20, 20), 24, AW - 24), 44])
  const down = [80, 140, 200, 250].map((y) => [clampN(AW / 2 + side * int(r, 30, 90), 24, AW - 24), y])
  return { loop: up.concat(down), speed: 0.42, offset: 0 }
}

export const turtleAt = (f, tick) => (f.turtle ? shoalAt(f.turtle, tick) : null)
export const underTurtle = (f, m, tick) => {
  const c = turtleAt(f, tick)
  return !!c && d2(m.x, m.y, c.x, c.y) < TURTLE_R * TURTLE_R
}

function build(seed) {
  const r = rng('minnow:' + seed)
  const coral = [] // [x, y, r, kind]
  const ridges = []

  // Two ridges of coral, each a wavy band across the reef with three gaps:
  // narrow, middling and wide, in a shuffled order.
  for (let k = 0; k < RIDGES; k++) {
    const y = k === 0 ? int(r, 196, 206) : int(r, 100, 110)
    const tilt = (r() - 0.5) * 0.12
    const widths = [int(r, 11, 13), int(r, 15, 18), int(r, 21, 25)]
    for (let i = widths.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1))
      ;[widths[i], widths[j]] = [widths[j], widths[i]]
    }
    // Gap centres spread across the width.
    const slots = [int(r, 30, 62), int(r, 100, 140), int(r, 178, 210)]
    const gaps = slots.map((x, i) => ({ x, y: Math.round(y + (x - 120) * tilt), w: widths[i], ridge: k }))
    const wob = int(r, 0, 1000)
    for (let x = -4; x <= AW + 4; x += 6) {
      const cy = y + (x - 120) * tilt + ((((x + wob) * 7) % 13) / 13 - 0.5) * 6
      const rad = 7 + r() * 3
      if (gaps.some((g) => Math.abs(x - g.x) < g.w / 2 + rad + FISH_R - 1)) continue
      coral.push([x, Math.round(cy), rad, int(r, 0, 3)])
      // A second, smaller head behind, to thicken the ridge.
      if (r() < 0.6) coral.push([x + int(r, -3, 3), Math.round(cy + (r() < 0.5 ? -6 : 6)), 4 + r() * 2, int(r, 0, 3)])
    }
    // Trim anything that crept into a gap.
    for (let i = coral.length - 1; i >= 0; i--) {
      const [cx, cy, cr] = coral[i]
      if (gaps.some((g) => Math.abs(cy - g.y) < 20 && Math.abs(cx - g.x) < g.w / 2 + cr + FISH_R)) coral.splice(i, 1)
    }
    ridges.push({ y, tilt, gaps })
  }

  // Start and home.
  const start = { x: int(r, 40, 200), y: 286 }
  let hx = int(r, 30, 210)
  if (Math.abs(hx - start.x) < 60) hx = start.x < 120 ? Math.min(210, start.x + int(r, 60, 110)) : Math.max(30, start.x - int(r, 60, 110))
  const home = { x: hx, y: 24 }

  const sections = [
    [ridges[0].y + 16, 270], // between the start and the first ridge
    [ridges[1].y + 16, ridges[0].y - 16],
    [40, ridges[1].y - 16],
  ]
  const free = (x, y, pad) =>
    !coral.some(([cx, cy, cr]) => d2(x, y, cx, cy) < (cr + pad) * (cr + pad)) && x > 8 && x < AW - 8

  // Rocks, a few per section.
  const rocks = []
  for (let s = 0; s < 3; s++)
    for (let k = 0, n = int(r, 1, 3); k < 40 && n > 0; k++) {
      const x = int(r, 16, AW - 16),
        y = int(r, sections[s][0], sections[s][1])
      const rad = 5 + r() * 4
      if (!free(x, y, rad + 10) || d2(x, y, start.x, start.y) < 40 * 40 || d2(x, y, home.x, home.y) < 36 * 36) continue
      if (rocks.some(([ax, ay, ar]) => d2(x, y, ax, ay) < (ar + rad + 16) * (ar + rad + 16))) continue
      rocks.push([x, y, rad])
      coral.push([x, y, rad, 9]) // rocks block like coral
      n--
    }

  // Moray eels: one by a gap in each ridge, maybe one more in a rock.
  const morays = []
  for (const rg of ridges) {
    const g = pick(r, rg.gaps)
    const side = r() < 0.5 ? -1 : 1
    morays.push({ x: g.x + side * (g.w / 2 + 3), y: g.y + int(r, -2, 2), face: -side })
  }
  if (rocks.length && r() < 0.5) {
    const [x, y, rad] = pick(r, rocks)
    const side = r() < 0.5 ? -1 : 1
    morays.push({ x: Math.round(x + side * (rad - 1)), y, face: side })
  }

  // Kelp beds, which hide a fish and slow it down.
  const kelp = []
  for (let k = 0; k < 60 && kelp.length < 5; k++) {
    const s = k % 3
    const x = int(r, 18, AW - 18),
      y = int(r, sections[s][0] + 4, sections[s][1] - 4)
    const rad = int(r, 10, 15)
    if (!free(x, y, rad + 6)) continue
    if (kelp.some((o) => d2(x, y, o.x, o.y) < (o.r + rad + 12) * (o.r + rad + 12))) continue
    if (d2(x, y, start.x, start.y) < 30 * 30 || d2(x, y, home.x, home.y) < 30 * 30) continue
    if (morays.some((m) => d2(x, y, m.x, m.y) < (MORAY_R + rad + 6) * (MORAY_R + rad + 6))) continue
    kelp.push({ x, y, r: rad })
  }

  // The barracuda patrols across the middle; some days a second one in the
  // shallows or by the start.
  const beat = (s) => {
    const y = int(r, sections[s][0] + 10, sections[s][1] - 10)
    const a = int(r, 20, 60),
      b = int(r, 180, 220)
    return { ax: a, ay: y + int(r, -8, 8), bx: b, by: y + int(r, -8, 8) }
  }
  const barracudas = [beat(1)]
  if (r() < 0.6) {
    const s = r() < 0.5 ? 0 : 2
    const b = beat(s)
    // The start sits below this whole band, so with both ends this high the
    // beat never comes within CLEAR_R of it. Same random numbers either way.
    if (s === 0 && clearStart(seed.split('#')[0])) {
      b.ay = Math.min(b.ay, start.y - CLEAR_R)
      b.by = Math.min(b.by, start.y - CLEAR_R)
    }
    barracudas.push(b)
  }

  // Shoals of silver fish loop round a section; inside one you're hidden.
  const shoals = []
  for (const s of [1, r() < 0.5 ? 0 : 2]) {
    const cx = int(r, 60, 180),
      cy = (sections[s][0] + sections[s][1]) / 2
    const w = int(r, 30, 50),
      h = Math.min(int(r, 14, 22), (sections[s][1] - sections[s][0]) / 2 - 6)
    const loop = [
      [cx - w, cy - h / 2],
      [cx, cy - h],
      [cx + w, cy - h / 2],
      [cx + w, cy + h / 2],
      [cx, cy + h],
      [cx - w, cy + h / 2],
    ].map(([x, y]) => [Math.round(x), Math.round(y)])
    shoals.push({ loop, speed: 0.45 + r() * 0.15, offset: int(r, 0, 400) })
  }

  // Lost brothers and sisters: two by the start, two in the middle, one near home.
  const siblings = []
  const per = [2, 2, 1]
  for (let s = 0; s < 3; s++) {
    let n = per[s]
    for (let k = 0; k < 120 && n > 0; k++) {
      const x = int(r, 16, AW - 16),
        y = int(r, sections[s][0] + 2, sections[s][1] - 2)
      if (!free(x, y, 10)) continue
      if (d2(x, y, start.x, start.y) < 36 * 36 || d2(x, y, home.x, home.y) < 30 * 30) continue
      if (morays.some((m) => d2(x, y, m.x, m.y) < (MORAY_R + 10) * (MORAY_R + 10))) continue
      if (siblings.some((o) => d2(x, y, o.x, o.y) < 40 * 40)) continue
      siblings.push({ x, y })
      n--
    }
  }

  const f = {
    seed,
    name: pick(r, NAMES),
    hero: pick(r, FISH),
    coral,
    rocks,
    ridges,
    start,
    home,
    morays,
    kelp,
    barracudas,
    shoals,
    siblings,
    bubbles: Array.from({ length: 10 }, () => [int(r, 6, AW - 6), int(r, 0, AH), int(r, 0, 99)]),
    sand: Array.from({ length: 14 }, () => [int(r, 10, AW - 10), int(r, 20, AH - 10), int(r, 10, 24)]),
    ok: true,
  }
  f.ok = siblings.length === SIBLINGS && !blocked(f, start.x, start.y) && !blocked(f, home.x, home.y)
  return f
}

// Can a fish be here?
export function blocked(f, x, y, pad = FISH_R) {
  if (x < 2 || y < 2 || x > AW - 2 || y > AH - 2) return true
  for (const [cx, cy, cr] of f.coral) {
    const dx = x - cx,
      dy = y - cy,
      rr = cr + pad
    if (dx * dx + dy * dy < rr * rr) return true
  }
  return false
}

// The first point where a path runs into coral, or null if it's clear.
export function crash(f, path) {
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1],
      [bx, by] = path[i]
    const dx = bx - ax,
      dy = by - ay
    const n = Math.max(1, Math.ceil(Math.sqrt(dx * dx + dy * dy)))
    for (let s = 0; s <= n; s++) {
      const x = ax + (dx * s) / n,
        y = ay + (dy * s) / n
      if (blocked(f, x, y)) return [Math.round(x), Math.round(y)]
    }
  }
  return null
}

export const inKelp = (f, x, y) => f.kelp.some((k) => d2(x, y, k.x, k.y) < k.r * k.r)

// Where a shoal is at a tick: round its loop at a steady speed.
export function shoalAt(s, tick) {
  const L = s.loop
  let total = 0
  for (let i = 0; i < L.length; i++) {
    const [ax, ay] = L[i],
      [bx, by] = L[(i + 1) % L.length]
    total += Math.sqrt(d2(ax, ay, bx, by))
  }
  let d = (s.offset + tick * s.speed) % total
  for (let i = 0; i < L.length; i++) {
    const [ax, ay] = L[i],
      [bx, by] = L[(i + 1) % L.length]
    const len = Math.sqrt(d2(ax, ay, bx, by))
    if (d <= len) return { x: ax + ((bx - ax) * d) / len, y: ay + ((by - ay) * d) / len, dx: (bx - ax) / len, dy: (by - ay) / len }
    d -= len
  }
  return { x: L[0][0], y: L[0][1], dx: 1, dy: 0 }
}

export const ridgeY = (f, k, x) => f.ridges[k].y + (x - 120) * f.ridges[k].tilt
export { clampN }
