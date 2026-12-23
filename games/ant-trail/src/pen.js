// The scent trail while it's being drawn, by mouse, finger or keys: whether it
// joins the nest to the food, how the keyboard's pen moves, and words for what's
// under it, for anyone who can't see the garden. No DOM.
import { AW, AH, FOODS, blockedAt, inGrass, segDist2 } from './field.js'
import { BEETLE_R } from './colony.js'
import { clamp } from './pixel.js'

export const NAMES = ['Trail out', 'Trail home']
export const REACH = 22 // a trail has to start and end this close to the nest or the food

export const foodName = (f) => 'the ' + FOODS[f.food.kind].name.replace(/^an? /, '')
export const near = (p, o) => (p[0] - o.x) ** 2 + (p[1] - o.y) ** 2 <= REACH * REACH
// Where a trail starts and where it's going: 0 is the trail out, 1 the trail home.
export const ends = (f, w) => (w === 0 ? [f.nest, f.food] : [f.food, f.nest])

// A trail out runs nest to food, a trail home food to nest. Drawn the wrong way
// round, it's turned round.
export function checkTrail(f, w, p) {
  const [from, to] = ends(f, w)
  if (p.length < 2) return { error: 'Draw the ' + NAMES[w].toLowerCase() + ' first.' }
  if (!near(p[0], from) && near(p[0], to) && near(p[p.length - 1], from)) p = p.slice().reverse()
  const places = w === 0 ? ['nest', 'food'] : ['food', 'nest']
  if (!near(p[0], from)) return { error: NAMES[w] + ' has to start at the ' + places[0] + '.' }
  if (!near(p[p.length - 1], to)) return { error: NAMES[w] + ' has to reach the ' + places[1] + '.' }
  return { path: p }
}

// ---------- the pen on the keyboard ----------

const WAYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
export const isArrow = (key) => key in WAYS
// Four pixels a press, further once the key's been held a while, one with Shift.
export function nudge(pen, key, { fine = false, held = 0 } = {}) {
  const [dx, dy] = WAYS[key]
  const by = fine ? 1 : held > 8 ? 7 : 4
  return { x: clamp(pen.x + dx * by, 0, AW), y: clamp(pen.y + dy * by, 0, AH) }
}

const SIDES = ['left', 'middle', 'right']
// The gaps come row by row, the top one first, and left to right within it.
export function gapName(f, g) {
  const i = f.gaps.indexOf(g)
  return `the ${SIDES[i % 3]} gap in the ${i < 3 ? 'top' : 'bottom'} row`
}
export const gapAt = (f, x, y) => f.gaps.find((g) => Math.abs(x - g.x) <= g.w / 2 + 1 && Math.abs(y - g.y) <= 9)

export function under(f, x, y, rained) {
  if (near([x, y], f.nest)) return 'the nest'
  if (near([x, y], f.food)) return foodName(f)
  const gap = gapAt(f, x, y)
  if (gap) return gapName(f, gap) + (gap.w < 8 ? ', a tight one' : gap.w > 13 ? ', a wide one' : '')
  if (blockedAt(f, x, y, rained)) {
    const wet = [...f.puddles, ...(rained ? f.rainPuddles : [])].some((o) => (x - o.x) ** 2 + (y - o.y) ** 2 < o.r * o.r)
    return wet ? 'a puddle, no way through' : 'in the way: a stone or a twig'
  }
  const b = f.beetle
  if (segDist2(x, y, b.ax, b.ay, b.bx, b.by) < BEETLE_R * BEETLE_R) return 'the beetle’s beat'
  if (!rained && blockedAt(f, x, y, true)) return 'where a puddle will be after the rain'
  return inGrass(f, x, y) ? 'long grass' : 'open ground'
}

// Which way, and how far, in garden pixels.
export function bearing(x, y, to) {
  const dx = to.x - x,
    dy = to.y - y
  const far = Math.round(Math.sqrt(dx * dx + dy * dy))
  const up = Math.abs(dy) > far * 0.35 ? (dy < 0 ? 'up' : 'down') : ''
  const side = Math.abs(dx) > far * 0.35 ? (dx < 0 ? 'left' : 'right') : ''
  return far + (up && side ? `, ${up} and to the ${side}` : up ? `, straight ${up}` : `, to the ${side}`)
}
