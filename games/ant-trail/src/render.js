// Draws one frame of the garden: the soil, the scent trails with specks drifting
// the way the ants walk, the food, the nest and what's been stored there, forty
// ants with their legs going, the beetle on its beat. Then the weather: a cloud's
// shadow coming over, the first drops, the shower and the wet ground it leaves,
// and the light going gold towards sunset. While you plan, the notes go on top.
import { R, drawText, textWidth, makeCanvas, ctx2d, h3, dither, clamp } from './pixel.js'
import { PAL, puddle, wetGround, foodSprite, sandwichSprite, SANDWICH_STEPS, FOOD_W, FOOD_H, ant, wayOf, tumble, beetle as beetleSprite, BEETLE_W, BEETLE_H } from './paint.js'
import { AW, AH, beetleAt } from './field.js'
import { LIMIT, TPS, BEETLE_R } from './colony.js'
import { clock } from './insight.js'

export const SHADE = 14 * TPS // the cloud comes over this long before the rain
export const FIRST_DROPS = 6 * TPS
const SHOWER = 20 * TPS
const DUSK = 40 * TPS

// A crumb of each food: lit, plain and in shade.
const CRUMBS = {
  cookie: ['#f3cd90', '#d29a55', '#4a2616'],
  strawberry: ['#ffa39c', '#ee4a55', '#a81f35'],
  sugar: ['#ffffff', '#f3f5fa', '#b3bccd'],
  apple: ['#fffae0', '#f3e4ae', '#d9474a'],
  bread: ['#fff3cf', '#ecca8a', '#a5682f'],
  candy: ['#ffe0ef', '#ff8cc4', '#c03a80'],
}
const SANDWICH = ['#fff6d8', '#ffd24a', '#6fb544']
export const crumbOf = (kind, carry = 1) => (carry === 2 ? SANDWICH : CRUMBS[kind] || CRUMBS.cookie)

let floats = [],
  bits = [], // dust, crumbs and sparkles in the air
  splashes = [],
  spots = [], // the first few drops, dark on dry soil
  drops = null,
  flash = 0,
  pool = 0 // how far the rain's puddles have spread

export function resetEffects() {
  floats = []
  bits = []
  splashes = []
  spots = []
  flash = 0
}
// Is anything still moving that isn't the ants? (If not, a still garden needn't be
// drawn again. The shower that falls while you plan gets by on a slower beat.)
export const settled = (view) => !floats.length && !bits.length && (!splashes.length || view.planning) && flash <= 0 && (!view.colony.rained || pool >= 1)

// Text that floats up. Several of the same kind close together add up into one,
// so a stream of ants doesn't write a heap of +1s over itself.
export function floatText(x, y, text, color = '#ffffff', kind = null) {
  const near = kind && floats.find((f) => f.kind === kind && f.age < 0.7 && Math.abs(f.x - x) < 24 && Math.abs(f.y - y) < 24)
  if (near) {
    near.n++
    near.life = 1.2
    return
  }
  floats.push({ x: clamp(x, 14, AW - 14), y: Math.max(y, 8), text, color, kind, n: 1, age: 0, life: 1.2 })
}
const said = (f) => (f.kind === 'crumb' ? '+' + f.n * Number(f.text) : f.n > 1 ? f.text + ' ' + f.n : f.text)

export function burst(x, y, colors, n = 8, speed = 34, reduced = false) {
  if (reduced) return
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.6,
      v = speed * (0.5 + Math.random() * 0.7)
    bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.7, life: 0.45 + Math.random() * 0.3, color: colors[i % colors.length], size: i % 3 ? 1 : 2 })
  }
  if (bits.length > 160) bits.splice(0, bits.length - 160)
}
export const lightning = () => (flash = 0.22)

const raining = (view) => view.colony.rained && view.colony.tick - view.field.rain < SHOWER
const untilRain = (view) => view.field.rain - view.colony.tick

export function updateEffects(dt, view) {
  drops ??= Array.from({ length: 80 }, (_, i) => ({ x: (i * 53) % AW, y: (i * 97) % AH, v: 190 + (i % 5) * 24 }))
  if (!view.reduced && raining(view)) {
    for (const d of drops) {
      d.y += d.v * dt
      d.x -= d.v * dt * 0.2
      if (d.y > AH) {
        if (Math.random() < 0.6) splash()
        d.y -= AH + 10
        d.x = Math.random() * (AW + 40)
      }
    }
  } else if (!view.reduced && view.moving && !view.colony.rained && untilRain(view) < FIRST_DROPS && Math.random() < dt * 26 * (1.2 - untilRain(view) / FIRST_DROPS)) {
    // Here and there, then more and more.
    const s = splash()
    spots.push({ x: s.x, y: s.y, big: Math.random() < 0.4 })
    if (spots.length > 160) spots.shift()
  }
  for (const s of splashes) s.age += dt
  splashes = splashes.filter((s) => s.age < 0.3).slice(-70)
  for (const f of floats) {
    f.life -= dt
    f.age += dt
    f.y = Math.max(8, f.y - dt * 9)
  }
  floats = floats.filter((f) => f.life > 0)
  for (const b of bits) {
    b.life -= dt
    b.x += b.vx * dt
    b.y += b.vy * dt
    b.vy += 120 * dt
  }
  bits = bits.filter((b) => b.life > 0)
  flash = Math.max(0, flash - dt)
  // Puddles fill as you watch, pause or no pause, so you plan round their full size.
  pool = !view.colony.rained ? 0 : view.reduced ? 1 : Math.min(1, pool + dt / 1.4)
}
function splash() {
  const s = { x: Math.floor(Math.random() * AW), y: Math.floor(Math.random() * AH), age: 0 }
  splashes.push(s)
  return s
}

// ---------- the scent ----------

// Every pixel along a path, once.
function walk(path, fn) {
  let k = 0
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1],
      [bx, by] = path[i]
    const n = Math.max(1, Math.round(Math.max(Math.abs(bx - ax), Math.abs(by - ay))))
    for (let s = 0; s < n; s++) fn(Math.round(ax + ((bx - ax) * s) / n), Math.round(ay + ((by - ay) * s) / n), k++)
  }
}

// The band of scent on the soil under a trail: pale, so the ants stand out on it.
const bands = new WeakMap()
const BAND = [
  ['#f0b2ba', '#d98693'],
  ['#f6dc94', '#d9ab4c'],
]
function band(path, w) {
  if (bands.has(path)) return bands.get(path)
  const c = makeCanvas(AW, AH)
  const g = ctx2d(c)
  const [pale, edge] = BAND[w]
  walk(path, (x, y) => {
    for (let v = -3; v <= 3; v++)
      for (let u = -3; u <= 3; u++) {
        const d = u * u + v * v
        if (d <= 9 && (d <= 5 || (x + u + y + v) & 1)) R(g, x + u, y + v, 1, 1, edge)
      }
  })
  walk(path, (x, y) => R(g, x - 1, y - 1, 3, 3, pale))
  bands.set(path, c)
  return c
}
// Specks drifting along it, the way the ants walk.
function scent(g, path, w, now, alpha) {
  g.globalAlpha = 0.5 * alpha
  g.drawImage(band(path, w), 0, 0)
  g.globalAlpha = alpha
  const shift = Math.floor(now * 14)
  walk(path, (x, y, k) => {
    const at = (((k - shift) % 9) + 9) % 9
    if (at === 0) R(g, x, y, 1, 1, w ? '#fff7d2' : '#ffffff')
    else if (at === 8 || at === 7) R(g, x, y, 1, 1, w ? '#ffdf6e' : '#ff8fa8')
  })
  g.globalAlpha = 1
}

// A trail on the drawing board: solid, with a dark edge, marching the right way.
const DRAFT = [
  ['#ff5f8c', '#ffd9e3'],
  ['#ffc21f', '#fff6cf'],
]
function draft(g, path, w, now, bad) {
  const [core, light] = DRAFT[w]
  walk(path, (x, y) => R(g, x - 2, y - 2, 5, 5, 'rgba(38, 14, 10, 0.55)'))
  walk(path, (x, y) => R(g, x - 1, y - 1, 3, 3, core))
  const shift = Math.floor(now * 14)
  walk(path, (x, y, k) => (((k - shift) % 8) + 8) % 8 < 3 && R(g, x, y, 1, 1, light))
  if (bad) for (const [x, y] of bad) R(g, x - 1, y - 1, 3, 3, (x + y) & 2 ? '#d3202c' : '#ff6b5e')
  for (const [x, y] of [path[0], path[path.length - 1]]) {
    const X = Math.round(x),
      Y = Math.round(y)
    R(g, X - 3, Y - 3, 7, 7, PAL.line)
    R(g, X - 2, Y - 2, 5, 5, core)
    R(g, X - 1, Y - 1, 2, 2, '#ffffff')
  }
}

function dashes(g, pts, color, phase, on = 3, off = 2) {
  walk(pts, (x, y, k) => (((k - phase) % (on + off)) + on + off) % (on + off) < on && R(g, x, y, 1, 1, color))
}
function ring(g, cx, cy, r, color, gap = 2, turn = 0) {
  const n = Math.max(24, Math.round(r * 6))
  for (let k = 0; k < n; k++) {
    if ((k + turn) % (gap * 2) >= gap) continue
    const a = (k / n) * Math.PI * 2
    R(g, Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 1, 1, color)
  }
}

// Where the rain will leave a puddle: a dashed ring, and a drop to say why.
const DROP = ['..#..', '..#..', '.###.', '#####', '#####', '.###.']
export function forecastRing(g, o, strong) {
  if (strong)
    for (let y = -o.r; y <= o.r; y++) for (let x = -o.r; x <= o.r; x++) if (x * x + y * y < o.r * o.r && (x + y) % 4 === 0 && (x - y) % 4 === 0) R(g, o.x + x, o.y + y, 1, 1, 'rgba(160, 215, 245, 0.75)')
  ring(g, o.x, o.y + 1, o.r, 'rgba(24, 38, 58, 0.5)', 3)
  ring(g, o.x, o.y, o.r, strong ? '#c4ecff' : 'rgba(196, 236, 255, 0.7)', 3)
  DROP.forEach((row, y) => [...row].forEach((ch, x) => ch === '#' && R(g, o.x - 2 + x, o.y - 3 + y, 1, 1, x === 1 && y === 3 ? '#ffffff' : strong ? '#7cc8f0' : 'rgba(124, 200, 240, 0.7)')))
}

// ---------- the ants ----------

export function drawAnt(g, a, now, crumb) {
  if (a.stun > 0) {
    const c = tumble(Math.floor(now * 12 + a.i) % 2)
    g.drawImage(c, Math.round(a.x - 4), Math.round(a.y - 4))
    // Seeing stars.
    for (let k = 0; k < 2; k++) {
      const t = now * 7 + a.i + k * Math.PI
      R(g, Math.round(a.x + Math.cos(t) * 4), Math.round(a.y - 6 + Math.sin(t) * 1.5), 1, 1, '#fff0a0')
    }
    return
  }
  const c = ant(wayOf(a.hx, a.hy), Math.floor(now * 11 + a.i * 0.7) % 2)
  g.drawImage(c, Math.round(a.x - c.width / 2), Math.round(a.y - (c.height - 1) / 2))
  if (crumb) carried(g, Math.round(a.x + a.hx * 4), Math.round(a.y + a.hy * 4), crumb)
}
export function carried(g, x, y, [lit, plain, dark]) {
  R(g, x - 1, y - 1, 3, 3, plain)
  R(g, x - 1, y - 1, 2, 1, lit)
  R(g, x + 1, y + 1, 1, 1, dark)
  R(g, x, y + 1, 1, 1, dark)
}

export const drawBeetle = (g, x, y, right, step) => {
  for (let v = -3; v <= 3; v++) R(g, Math.round(x) - 9 + Math.abs(v), Math.round(y) + 6 + v, 19 - Math.abs(v) * 2, 1, 'rgba(38, 20, 12, 0.3)')
  g.drawImage(beetleSprite(right, step), Math.round(x) - (right ? 9 : BEETLE_W - 10), Math.round(y) - ((BEETLE_H / 2) | 0))
}

// What's been carried home, heaped round the way in.
function store(g, n, crumbs, colors) {
  const many = Math.min(110, Math.ceil(crumbs / 2))
  for (let k = 0; k < many; k++) {
    const a = k * 2.39996,
      r = 0.42 + 0.5 * Math.sqrt(k / 110)
    const x = Math.round(n.x + Math.cos(a) * r * 15),
      y = Math.round(n.y + Math.sin(a) * r * 13)
    R(g, x, y, 2, 2, colors[k % 5 === 0 ? 0 : 1])
    R(g, x, y + 1, 2, 1, colors[2])
  }
}

const cached = {}
const keep = (key, make) => (cached[key] ??= make())

function food(g, f) {
  const { x, y, kind } = f.food
  for (let v = -3; v <= 3; v++) R(g, x - 12 + Math.abs(v) * 2, y + 11 + v, 26 - Math.abs(v) * 4, 1, 'rgba(38, 20, 12, 0.32)')
  // A few crumbs about the place.
  const col = crumbOf(kind)
  for (let k = 0; k < 7; k++) {
    const a = k * 0.9 + h3(x, y, k),
      r = 13 + h3(k, x, y) * 5
    R(g, Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r * 0.8), k % 3 ? 1 : 2, 1, col[k % 2])
  }
  g.drawImage(keep('food:' + kind, () => foodSprite(kind)), x - ((FOOD_W / 2) | 0), y - ((FOOD_H / 2) | 0))
}
// Picnic Sunday: the sandwich, smaller by the mouthful.
function sandwich(g, p, left) {
  const step = Math.ceil((left / p.crumbs) * SANDWICH_STEPS)
  if (step) for (let v = -2; v <= 2; v++) R(g, p.x - 11 + Math.abs(v), p.y + 8 + v, 23 - Math.abs(v) * 2, 1, 'rgba(38, 20, 12, 0.32)')
  g.drawImage(keep('sandwich:' + step, () => sandwichSprite(step)), p.x - 12, p.y - 11)
}

// ---------- the weather and the light ----------

// The edge of a cloud's shadow, ragged, then all shade behind it.
const CLOUD = 96
function cloud() {
  const c = makeCanvas(CLOUD, AH)
  const g = ctx2d(c)
  for (let y = 0; y < AH; y++)
    for (let x = 0; x < CLOUD; x++) {
      const puff = Math.sin(y * 0.045) * 13 + Math.sin(y * 0.11 + 2) * 7 + (h3(x >> 3, y >> 3, 9) - 0.5) * 16
      if ((x + puff) / CLOUD + (dither(x, y) - 0.5) * 0.34 > 0.45) R(g, x, y, 1, 1, '#4a4f78')
    }
  return c
}
function weather(g, view) {
  const { field: f, colony: c } = view
  const to = untilRain(view)
  if (!c.rained && to < SHADE) {
    const k = 1 - to / SHADE
    const x = Math.round(AW - k * (AW + CLOUD))
    g.globalAlpha = 0.14 + 0.08 * k
    g.drawImage(keep('cloud', cloud), x, 0)
    if (x + CLOUD < AW) R(g, x + CLOUD, 0, AW - x - CLOUD, AH, '#4a4f78')
    g.globalAlpha = 1
  } else if (c.rained) {
    const t = (c.tick - f.rain) / (SHOWER * 1.15)
    if (t < 1) {
      g.globalAlpha = 0.2 * (t > 0.75 ? (1 - t) * 4 : 1)
      R(g, 0, 0, AW, AH, '#3c4a78')
      g.globalAlpha = 1
    }
  }
  const dusk = clamp((c.tick - (LIMIT - DUSK)) / DUSK, 0, 1)
  if (dusk > 0) {
    // Warm the colours rather than wash them out.
    g.globalCompositeOperation = 'multiply'
    g.globalAlpha = dusk * 0.6
    R(g, 0, 0, AW, AH, '#ffbe8c')
    g.globalAlpha = 1
    g.globalCompositeOperation = 'source-over'
  }
  if (view.reduced) return
  if (raining(view)) for (let i = 0; i < drops.length; i += view.planning ? 3 : 1) R(g, Math.round(drops[i].x), Math.round(drops[i].y), 1, 4, 'rgba(208, 230, 255, 0.6)')
  for (const s of splashes) {
    const r = 1 + Math.floor(s.age * 12)
    R(g, s.x - r, s.y, 1, 1, 'rgba(226, 240, 255, 0.8)')
    R(g, s.x + r, s.y, 1, 1, 'rgba(226, 240, 255, 0.8)')
    if (r > 1) R(g, s.x - r + 1, s.y - 1, r * 2 - 1, 1, 'rgba(226, 240, 255, 0.35)')
    else R(g, s.x, s.y - 1, 1, 1, 'rgba(226, 240, 255, 0.9)')
  }
  if (flash > 0) {
    g.globalAlpha = Math.min(0.5, flash * 2.5)
    R(g, 0, 0, AW, AH, '#eaf2ff')
    g.globalAlpha = 1
  }
}

// ---------- the frame ----------

let wet = null,
  wetOf = null

export function draw(g, view) {
  const { field: f, ground, colony: c, now } = view
  g.globalAlpha = 1
  g.drawImage(ground, 0, 0)
  const legs = view.moving ? now : 0

  if (c.rained) {
    if (wetOf !== ground) {
      wet = wetGround(ground, f)
      wetOf = ground
    }
    const since = c.tick - f.rain
    // Soaked in a few seconds, and drying slowly once the sun's back.
    g.globalAlpha = Math.min(1, 0.35 + since / 60) * clamp(1 - (since - SHOWER * 1.5) / (LIMIT * 0.5), 0.35, 1)
    g.drawImage(wet, 0, 0)
    g.globalAlpha = 1
  } else for (const s of spots) R(g, s.x, s.y, s.big ? 2 : 1, s.big ? 2 : 1, 'rgba(48, 28, 18, 0.45)')

  if (!c.rained) for (const o of f.rainPuddles) forecastRing(g, o, view.overlays)
  if (view.planning) beat(g, f.beetle)

  // Scent trails, then the rain's puddles, which drown what's under them.
  if (c.trails[0]) scent(g, c.trails[0], 0, now, view.drafts?.[0].length ? 0.3 : 1)
  if (c.trails[1]) scent(g, c.trails[1], 1, now, view.drafts?.[1].length ? 0.3 : 1)
  if (c.rained) {
    for (const o of f.rainPuddles) puddle(g, o, Math.sqrt(pool))
  }
  view.drafts?.forEach((d, w) => {
    const bad = view.marks?.[w]?.blocked
    if (d.length) draft(g, d, w, now, bad)
    else if (bad && c.trails[w]) for (const [x, y] of bad) R(g, x - 1, y - 1, 3, 3, (x + y) & 2 ? '#d3202c' : '#ff6b5e')
  })

  store(g, f.nest, c.crumbs, crumbOf(f.food.kind))
  food(g, f)
  if (f.picnic) sandwich(g, f.picnic, c.sandwich)

  for (const a of c.ants) if (a.mode !== 'nest') drawAnt(g, a, legs, a.carry ? crumbOf(f.food.kind, a.carry) : null)
  const bug = beetleAt(f, c.tick)
  drawBeetle(g, bug.x, bug.y, bug.hx >= 0, Math.floor(legs * 6) % 2)

  for (const b of bits) {
    g.globalAlpha = Math.min(1, b.life * 4)
    R(g, Math.round(b.x), Math.round(b.y), b.size, b.size, b.color)
  }
  g.globalAlpha = 1
  weather(g, view)

  tags.length = 0
  if (view.planning) notes(g, view)
  if (view.ghost) for (const [[w, p]] of view.ghost) draft(g, p, w, now)
  else if (view.held?.spot) spot(g, view.held.spot, view.held.stuck ? 'STUCK HERE' : 'WORST QUEUE', view.held.stuck ? '#ff6b5e' : '#ffc04a', now, true)
  if (view.pen) penAt(g, view)
  for (const fl of floats) {
    g.globalAlpha = Math.min(1, fl.life * 2.5)
    drawText(g, said(fl), fl.x, fl.y, fl.color, { outline: PAL.line, center: true })
  }
  g.globalAlpha = 1
  if (view.label) banner(g, view.label)
}

// The ground the beetle covers: anything an ant shouldn't be on.
function beat(g, b) {
  const len = Math.hypot(b.bx - b.ax, b.by - b.ay)
  const lane = keep([b.ax, b.ay, b.bx, b.by].join(), () => {
    const c = makeCanvas(AW, AH)
    const g = ctx2d(c)
    const ux = (b.bx - b.ax) / len,
      uy = (b.by - b.ay) / len
    for (let y = 0; y < AH; y++)
      for (let x = 0; x < AW; x++) {
        const t = clamp((x - b.ax) * ux + (y - b.ay) * uy, 0, len)
        const d = Math.hypot(x - b.ax - ux * t, y - b.ay - uy * t)
        if (d > BEETLE_R + 0.5) continue
        if (d > BEETLE_R - 0.8) (x + y) & 2 && R(g, x, y, 1, 1, '#123a30')
        else if ((x + y) % 6 < 2) R(g, x, y, 1, 1, 'rgba(18, 58, 48, 0.42)')
      }
    return c
  })
  g.drawImage(lane, 0, 0)
}

// ---------- notes on the plan ----------

function notes(g, view) {
  const { field: f, colony: c, now, drafts } = view
  const w = view.editing
  const pulse = 17 + Math.round(Math.sin(view.reduced ? 0 : now * 5) + 1)
  const turn = view.reduced ? 0 : Math.floor(now * 8)
  const ends = [f.nest, f.food]
  const [from, to] = w ? [ends[1], ends[0]] : ends
  const live = drafts[w].length > 0
  if (!live && w != null) {
    ring(g, from.x, from.y + 1, pulse, PAL.line, 3, turn)
    ring(g, from.x, from.y, pulse, DRAFT[w][1], 3, turn)
    if (!c.rained) tag(g, 'DRAG FROM HERE', from.x, from.y - (w ? -19 : 26), DRAFT[w][1])
  }
  if (w != null) ring(g, to.x, to.y, 19, DRAFT[w][0], 2)

  // What a crumb of each food is worth.
  if (!w || live) tag(g, '+1 EACH', f.food.x, f.food.y + 18, '#ffffff')
  if (f.picnic && c.sandwich > 0) tag(g, '+2 EACH · ' + c.sandwich + ' LEFT', f.picnic.x, f.picnic.y + 13, '#ffe38a')

  // How it'll go, as far as the ants can tell.
  const o = view.outlook
  if (o) {
    const goal = view.about ? ends[0] : o.sandwich ? f.picnic : ends[1]
    if (o.stuck) spot(g, o.stuck, 'STUCK HERE', '#ff6b5e', now, view.reduced)
    else if (o.arrive != null && !c.rained) tag(g, (view.about ? 'FIRST CRUMB ' : 'FIRST ANT ') + clock(o.arrive), goal.x, view.about ? goal.y - 24 : goal.y + 28, DRAFT[view.about][1])
    for (const q of o.queues) spot(g, q, 'QUEUE', '#ffc04a', now, view.reduced)
  }

  if (!c.rained) tag(g, 'RAIN ' + clock(f.rain), f.rainPuddles[0].x, f.rainPuddles[0].y - f.rainPuddles[0].r - 9, '#bfe8ff')
  const b = f.beetle
  tag(g, 'BEETLE', (b.ax + b.bx) / 2, Math.min(b.ay, b.by) - 17, '#8ff0c4')
}

// A spot where the ants will bunch up, or won't get past.
function spot(g, q, text, color, now, still) {
  const r = 9 + (still ? 0 : Math.floor(now * 3) % 2)
  ring(g, q.x, q.y + 1, r, PAL.line, 4)
  ring(g, q.x, q.y, r, color, 4)
  const side = q.x < AW / 2 ? 1 : -1
  tag(g, text, q.x + side * (13 + textWidth(text) / 2), q.y - 2, color)
}

// The keyboard's pen: a cross with its middle open, and the line it'd draw.
const ARMS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]
function penAt(g, { pen: { x, y, bad, from }, editing, now, reduced }) {
  if (from) {
    dashes(g, [from, [x, y]], PAL.line, 0, 1, 0)
    dashes(g, [from, [x, y]], DRAFT[editing][0], reduced ? 0 : Math.floor(now * 14), 4, 2)
  }
  const gap = 3 + (reduced ? 0 : Math.floor(now * 3) % 2)
  const arm = (dx, dy, grow, color) => {
    const at = (p, d) => p + d * gap - (d < 0 ? 4 : 0) - grow
    R(g, at(x, dx), at(y, dy), (dx ? 5 : 1) + grow * 2, (dy ? 5 : 1) + grow * 2, color)
  }
  for (const [dx, dy] of ARMS) arm(dx, dy, 1, PAL.line)
  for (const [dx, dy] of ARMS) arm(dx, dy, 0, bad ? '#ff6b5e' : '#ffffff')
}

// A label on a dark plate, moved down or up if another one's in its place.
const tags = []
function tag(g, text, x, y, color) {
  const w = textWidth(text) + 5
  const X = clamp(Math.round(x - w / 2), 1, AW - w - 1)
  let Y = Math.round(y) - 2
  for (const d of [0, 10, -10, 20, -20]) {
    Y = clamp(Math.round(y) - 2 + d, 1, AH - 10)
    if (!tags.some((t) => X < t.x + t.w + 1 && t.x < X + w + 1 && Math.abs(Y - t.y) < 10)) break
  }
  tags.push({ x: X, y: Y, w })
  R(g, X, Y, w, 9, 'rgba(34, 16, 11, 0.86)')
  R(g, X, Y + 9, w, 1, 'rgba(34, 16, 11, 0.35)')
  drawText(g, text, X + 3, Y + 2, color)
}

function banner(g, label) {
  const w = textWidth(label.text) + 14
  const x = Math.round(AW / 2 - w / 2)
  R(g, x + 1, 4, w - 2, 15, PAL.line)
  R(g, x, 5, w, 13, PAL.line)
  R(g, x + 1, 5, w - 2, 12, label.bg || '#6b4126')
  R(g, x + 1, 5, w - 2, 1, 'rgba(255, 255, 255, 0.25)')
  R(g, x + 1, 16, w - 2, 1, 'rgba(0, 0, 0, 0.3)')
  drawText(g, label.text, x + 7, 9, label.color || '#ffffff')
}

export { AW, AH }
