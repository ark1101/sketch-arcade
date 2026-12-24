// How to play, in four little moving pictures. They're corners of one made-up
// garden, painted the way the real ones are and drawn on with the same ants.
import { paintGround, puddle, foodSprite, PAL, FOOD_W, FOOD_H } from './paint.js'
import { drawAnt, drawBeetle, forecastRing, crumbOf } from './render.js'
import { R, clamp } from './pixel.js'

const pebble = (x, y, r) => ({ x, y, r, look: (x + y) % 3 })
const grass = (x, y, r) => ({ x, y, r })
// Three corners, a picture's size each: the way to the food, a gap, and the beat.
const CORNERS = [
  [0, 0],
  [110, 0],
  [0, 80],
]
let ground = null
const corner = (g, k) => {
  ground ??= paintGround({
    seed: 'how-to-play',
    name: 'Rose Bed',
    nest: { x: 16, y: 42 },
    food: { x: 78, y: 18, kind: 'strawberry' },
    grass: [grass(62, 50, 9), grass(200, 52, 8)],
    puddles: [],
    twigs: [],
    leaves: [],
    pebbles: [pebble(44, 6, 5), pebble(46, 15, 5), pebble(48, 57, 5), ...[[156, 3], [159, 12], [157, 20], [157, 40], [159, 49], [156, 58]].map(([x, y]) => pebble(x, y, 5))],
  })
  const [x, y] = CORNERS[k]
  g.drawImage(ground, x, y, 96, 60, 0, 0, 96, 60)
}

// ---------- trails ----------

const OUT = [[18, 38], [40, 28], [58, 24], [74, 21]]
const HOME = [[76, 27], [62, 36], [42, 42], [20, 43]]

const long = (p) => p.slice(1).reduce((n, [x, y], i) => n + Math.hypot(x - p[i][0], y - p[i][1]), 0)
// The point `d` pixels along a path, and which way it's heading there.
export function along(p, d) {
  let left = clamp(d, 0, long(p))
  for (let i = 1; i < p.length; i++) {
    const [ax, ay] = p[i - 1],
      [bx, by] = p[i]
    const n = Math.hypot(bx - ax, by - ay)
    if (left <= n || i === p.length - 1) return { x: ax + ((bx - ax) * left) / n, y: ay + ((by - ay) * left) / n, hx: (bx - ax) / n, hy: (by - ay) / n }
    left -= n
  }
}

function trail(g, p, to, color, bold) {
  for (let d = 0; d <= to; d += bold ? 0.5 : 3) {
    const { x, y } = along(p, d)
    if (bold) R(g, Math.round(x) - 1, Math.round(y) - 1, 3, 3, PAL.line)
    else R(g, Math.round(x), Math.round(y), 1, 1, color)
  }
  if (bold) for (let d = 0; d <= to; d += 0.5) R(g, Math.round(along(p, d).x), Math.round(along(p, d).y), 1, 1, color)
}
function finger(g, x, y) {
  ;[[0, 0, 1, 7], [1, 1, 1, 6], [2, 2, 1, 5], [3, 3, 1, 4], [4, 4, 1, 3]].forEach(([dx, dy, w, h]) => {
    R(g, x + dx - 1, y + dy, w + 2, h, PAL.line)
  })
  ;[[0, 1, 1, 5], [1, 2, 1, 4], [2, 3, 1, 3], [3, 4, 1, 2]].forEach(([dx, dy, w, h]) => R(g, x + dx, y + dy, w, h, '#ffffff'))
}
// A line of ants `gap` pixels apart, the first of them `d` along.
function march(g, p, d, gap, t, crumb, most = 9) {
  const end = long(p)
  for (let i = 0; i < most; i++) {
    const at = d - i * gap
    if (at < 0 || at > end) continue
    const o = along(p, at)
    drawAnt(g, { ...o, x: o.x + Math.sin(at / 5 + i) * 0.8, y: o.y + Math.cos(at / 6 + i) * 0.8, i }, t, crumb)
  }
}
const berry = (g) => g.drawImage(foodSprite('strawberry'), 78 - FOOD_W / 2, 18 - FOOD_H / 2)

// ---------- the pictures ----------

// The trail's drawn, then the ants come out along it.
function wayOut(g, t) {
  const s = t % 5
  corner(g, 0)
  const drawn = long(OUT) * clamp((s - 0.3) / 1.5, 0, 1)
  trail(g, OUT, drawn, PAL.out, true)
  berry(g)
  if (s > 2) march(g, OUT, (s - 2) * 26, 9, t)
  else finger(g, Math.round(along(OUT, drawn).x) + 1, Math.round(along(OUT, drawn).y) + 1)
}

// The other way with a crumb each.
function wayHome(g, t) {
  const s = t % 5,
    crumb = crumbOf('strawberry')
  corner(g, 0)
  trail(g, OUT, long(OUT), PAL.out)
  const drawn = long(HOME) * clamp((s - 0.3) / 1.5, 0, 1)
  trail(g, HOME, drawn, PAL.home, true)
  berry(g)
  march(g, OUT, long(OUT) - 8 + Math.max(0, s - 2) * 20, 9, t, null, 12)
  if (s > 2) march(g, HOME, (s - 2) * 26, 9, t, crumb)
  else finger(g, Math.round(along(HOME, drawn).x) + 1, Math.round(along(HOME, drawn).y) + 1)
}

// One gap, two ways through it, and nobody getting anywhere.
function jam(g, t) {
  corner(g, 1)
  const right = [[-4, 22], [34, 27], [62, 27], [100, 22]],
    left = [[100, 39], [62, 34], [34, 34], [-4, 39]]
  trail(g, right, long(right), PAL.out)
  trail(g, left, long(left), PAL.home)
  const shove = (t * 1.6) % 7
  march(g, right, 45 + shove, 7, t * 0.5)
  march(g, left, 47 + shove, 7, t * 0.5, crumbOf('strawberry'))
  // Those that have squeezed through.
  march(g, right, 62 + ((t * 11) % 45), 45, t, null, 1)
  march(g, left, 64 + ((t * 11 + 20) % 45), 45, t, crumbOf('strawberry'), 1)
}

// The beetle on its beat, and a ring that turns into a puddle.
function trouble(g, t) {
  const s = t % 6
  corner(g, 2)
  const wet = clamp((s - 3) / 0.8, 0, 1)
  const o = { x: 72, y: 30, r: 13 }
  if (wet) puddle(g, o, Math.sqrt(wet))
  else forecastRing(g, o, true)
  const path = [[26, 64], [26, 40], [30, 18], [34, -4]]
  trail(g, path, long(path), PAL.home)
  const x = 24 + Math.sin((s / 6) * Math.PI * 2 - Math.PI / 2) * 13
  const right = s < 3
  for (let i = 0; i < 6; i++) {
    const a = along(path, (i * 13 + t * 9) % long(path))
    if (Math.abs(a.y - 32) < 9 && Math.abs(a.x - x) < 11) drawAnt(g, { ...a, x: a.x + (right ? 13 : -13), stun: 1, i }, t)
    else drawAnt(g, { ...a, i }, t, crumbOf('strawberry'))
  }
  drawBeetle(g, x, 32, right, Math.floor(t * 6) % 2)
  if (s > 2.6)
    for (let k = 0; k < 16; k++) {
      const y = (k * 23 + t * 110) % 66
      R(g, (k * 37 + 5) % 96, Math.round(y) - 4, 1, 4, 'rgba(200, 228, 250, 0.65)')
    }
}

export const STEPS = [
  { text: 'Drag a trail from the nest to the food. The ants follow it.', draw: wayOut, still: 4 },
  { text: 'When one gets there, drag the way home. Every crumb is a point.', draw: wayHome, still: 4 },
  { text: 'Narrow gaps make queues, and ants meeting head on jam. Keep the trails apart.', draw: jam, still: 1 },
  { text: 'Steer clear of the beetle, and of the dotted rings: they’re puddles once it rains.', draw: trouble, still: 3.6 },
]
