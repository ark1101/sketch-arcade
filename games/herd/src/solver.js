// A plain sheepdog for the tests: circle round behind the flock, then walk it
// toward the next gate, and repeat. It checks that every field can be herded.
import { AW, AH, fenceY } from './field.js'
import { newHerd, step, progress, recorder, scoreOf, beyond } from './flock.js'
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
  // A stubborn sheep is fetched last, on her own.
  if (group.some((s) => !s.stubborn)) group = group.filter((s) => !s.stubborn)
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

// A live dog for the tests: every half second it looks again at the flock and
// runs the plan's points one after another, as a player would with the pointer.
export function makeBot(field, { seed = 'bot', every = 15 } = {}) {
  const r = rng(seed + ':' + field.seed)
  let plan = [],
    k = 0,
    gate = -1,
    done = -999,
    at = -999
  return (h) => {
    // Done with a plan: lie down a moment and let the flock settle, then look
    // again. Also look again when a gate's passed.
    if (k >= plan.length && h.gate === gate && h.tick - done < 40) return { to: null, bark: false }
    if (k >= plan.length || h.gate !== gate) {
      plan = planStep(field, h, r)
      k = 0
      gate = h.gate
      at = h.tick
    }
    while (k < plan.length && Math.abs(plan[k][0] - h.dog.x) + Math.abs(plan[k][1] - h.dog.y) < 3) k++
    if (k >= plan.length) done = h.tick
    const bark = h.dog.cool === 0 && h.sheep.some((s) => !s.penned && (s.x - h.dog.x) ** 2 + (s.y - h.dog.y) ** 2 < 30 * 30) && r() < 0.02
    return { to: plan[k] || null, bark }
  }
}

// Plays a whole field with the bot, through the recorder, as the page would.
export function solve(field, { seed = 'bot', tries = 6 } = {}) {
  let best = null
  for (let t = 0; t < tries && !(best && best.all); t++) {
    const res = solveOnce(field, seed + ':' + t)
    if (!best || res.score > best.score) best = res
  }
  return best
}

function solveOnce(field, seed) {
  const h = newHerd(field)
  const bot = makeBot(field, { seed })
  const rec = recorder()
  for (;;) {
    const want = bot(h)
    const cmd = rec.note(h.tick + 1, want.to, want.bark)
    step(field, h, cmd)
    const why = progress(field, h)
    if (why === 'done' || why === 'time') break
  }
  return { ...scoreOf(h), log: rec.log, herd: h }
}
