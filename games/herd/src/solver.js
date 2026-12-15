// A plain sheepdog for the tests: circle round behind the flock, then walk it
// toward the next gate, and repeat. It checks that every field can be herded.
import { AW, AH, fenceY } from './field.js'
import { newHerd, cloneHerd, runPath, scoreOf, beyond } from './flock.js'
import { rng } from './rng.js'

const clampX = (x) => Math.max(6, Math.min(AW - 6, Math.round(x)))
const clampY = (y) => Math.max(6, Math.min(AH - 6, Math.round(y)))

export function planStep(field, h, r = () => 0.5) {
  let tx, ty, group
  if (h.gate < field.fences.length) {
    const f = field.fences[h.gate]
    tx = f.gx
    ty = fenceY(f, f.gx) - 16
    group = h.sheep.filter((s) => !s.penned && !beyond(f, s))
  } else {
    tx = (field.pen.gx0 + field.pen.gx1) / 2
    ty = field.pen.y + field.pen.h - 12
    group = h.sheep.filter((s) => !s.penned)
  }
  if (!group.length) group = h.sheep.filter((s) => !s.penned)
  let cx = 0,
    cy = 0
  for (const s of group) {
    cx += s.x
    cy += s.y
  }
  cx /= group.length
  cy /= group.length
  let spread = 0
  for (const s of group) spread = Math.max(spread, Math.sqrt((s.x - cx) ** 2 + (s.y - cy) ** 2))
  let ux = tx - cx,
    uy = ty - cy
  const dist = Math.sqrt(ux * ux + uy * uy) || 1
  ux /= dist
  uy /= dist
  const back = spread + 20 + r() * 10
  const bx = cx - ux * back,
    by = cy - uy * back
  const pts = []
  // Circle round if the dog is on the wrong side.
  const dgx = h.dog.x - cx,
    dgy = h.dog.y - cy
  if (dgx * ux + dgy * uy > -spread * 0.5) {
    const px = -uy,
      py = ux
    const side = dgx * px + dgy * py >= 0 ? 1 : -1
    const wide = spread + 44
    pts.push([clampX(cx + px * side * wide), clampY(cy + py * side * wide)])
    pts.push([clampX(cx + px * side * wide - ux * wide * 0.8), clampY(cy + py * side * wide - uy * wide * 0.8)])
  }
  pts.push([clampX(bx), clampY(by)])
  // Then walk the flock on.
  const walk = Math.max(0, dist - spread * 0.4 + 6)
  for (let k = 10; k < walk; k += 10) pts.push([clampX(bx + ux * k), clampY(by + uy * k)])
  return pts
}

export function solve(field, { tries = 6, seed = 'bot' } = {}) {
  const r = rng(seed + ':' + field.seed)
  let best = null
  for (let t = 0; t < tries; t++) {
    const h = newHerd(field)
    const paths = []
    let why = null
    for (let k = 0; k < 40 && why !== 'done' && why !== 'time'; k++) {
      const p = planStep(field, h, r)
      paths.push(p)
      why = runPath(field, h, p)
    }
    const res = { ...scoreOf(h), paths, herd: h }
    if (!best || res.score > best.score) best = res
  }
  return best
}
