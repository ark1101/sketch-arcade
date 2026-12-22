// Draws one frame of the field: the grass, whatever stands on it sorted by
// depth, the dog and her flock going about their business, the light of the
// day, and the marks that help you work. Nothing here feeds back into the run.
import { R, h3, drawText, textWidth, textImage, clamp, makeCanvas, ctx2d } from './pixel.js'
import { PAL, tree, rock, bush, shadowBlob, cloud, growth, hurdle } from './paint.js'
import { sheep as sheepSprite, dog as dogSprite, place, FACES } from './sprites.js'
import { AW, AH, fenceY } from './field.js'
import { FLEE, BARK, BARK_COOL, BLACK_FLEE, BLACK_POINTS, LIMIT, TPS } from './flock.js'

const FEET = 3 // a sprite's feet are this far below the spot the rules use
const RING_TIME = 0.3 // a bark takes this long to reach as far as it goes

// ---------- effects ----------

let bits = [], // dust, splashes, sparkles and confetti
  floats = [],
  callouts = [],
  birds = null,
  clouds = null,
  turf = null

export function resetEffects() {
  bits = []
  floats = []
  callouts = []
  birds = null
}
export const busy = () => bits.length > 0 || floats.length > 0 || callouts.length > 0

export function floatText(x, y, text, color = '#ffffff') {
  floats.push({ x: clamp(x, textWidth(text) / 2 + 2, AW - textWidth(text) / 2 - 2), y, text, color, life: 1.3 })
}
// Big words over the field, for the moments that matter.
export function callout(text, y, color = '#fff4c8') {
  callouts = [{ text, y, color, age: 0 }]
}
function bit(x, y, vx, vy, life, color, fall = 0) {
  bits.push({ x, y, vx, vy, life, color, fall })
}
export function sparkle(x, y, n = 8, colors = ['#fff4c8', '#ffd25c', '#ffffff']) {
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + Math.random()
    const v = 14 + Math.random() * 18
    bit(x, y, Math.cos(a) * v, Math.sin(a) * v - 8, 0.4 + Math.random() * 0.3, colors[k % colors.length], 40)
  }
}
export function confetti(x, y) {
  const colors = ['#ffd25c', '#ff7d9c', '#7cf5c4', '#7fe0ff', '#ffffff']
  for (let k = 0; k < 90; k++) bit(x + (Math.random() - 0.5) * 50, y + Math.random() * 10, (Math.random() - 0.5) * 90, -30 - Math.random() * 70, 1.2 + Math.random() * 1.4, colors[k % 5], 75)
}

export function updateEffects(dt, view) {
  const { herd, reduced } = view
  if (reduced) bits = []
  else {
    clouds ??= [0, 1].map((k) => ({ img: cloud(k + 3), x: k * 150 - 40, y: 20 + k * 150, v: 3 + k }))
    for (const c of clouds) c.x = c.x + c.v * dt > AW + 20 ? -120 : c.x + c.v * dt
    if (view.moving) kickUp(dt, view.field, herd)
    flyBirds(dt, view)
  }
  for (const p of bits) {
    p.life -= dt
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.vy += p.fall * dt
  }
  bits = bits.filter((p) => p.life > 0).slice(-240)
  for (const f of floats) {
    f.life -= dt
    if (!reduced) f.y -= dt * 10
  }
  floats = floats.filter((f) => f.life > 0)
  for (const c of callouts) c.age += dt
  callouts = callouts.filter((c) => c.age < 1.7)
}

// Dust from hooves, grass from the dog's heels, and a splash in the pond.
function kickUp(dt, field, herd) {
  for (const s of herd.sheep) {
    const sp = Math.abs(s.vx) + Math.abs(s.vy)
    if (sp > 1 && Math.random() < dt * 8) bit(s.x - s.vx * 3, s.y + FEET, -s.vx * 4, -4, 0.5, '#cdbd8e')
  }
  const d = herd.dog
  if (d.tx == null) return
  const wet = inPond(field, d.x, d.y)
  if (Math.random() < dt * (wet ? 40 : 12)) bit(d.x + (Math.random() - 0.5) * 6, d.y + FEET, (Math.random() - 0.5) * 24, wet ? -26 : -10, 0.4, wet ? PAL.waterLight : '#cdbd8e', 60)
}
const inPond = (field, x, y) => field.obstacles.some((o) => o.kind === 'pond' && (x - o.x) ** 2 + ((y - o.y) / 0.8) ** 2 < o.r * o.r)

// A few sparrows peck about in the grass, and go up when anyone runs by.
function flyBirds(dt, view) {
  const { field, herd, now } = view
  birds ??= Array.from({ length: 4 }, (_, k) => ({ k, up: false, wait: 0, trip: 0, ...perch(field, k, 0) }))
  for (const b of birds) {
    if (b.wait > 0) {
      b.wait -= dt
      if (b.wait <= 0) Object.assign(b, perch(field, b.k, ++b.trip), { up: false })
      continue
    }
    if (b.up) {
      b.x += b.vx * dt
      b.y += b.vy * dt
      b.high = Math.min(26, b.high + dt * 30)
      if (b.x < -10 || b.x > AW + 10 || b.y < -30) b.wait = 12 + b.k * 5
      continue
    }
    const { dog } = herd
    const scare = view.moving && ((dog.x - b.x) ** 2 + (dog.y - b.y) ** 2 < 34 ** 2 || herd.sheep.some((s) => (s.x - b.x) ** 2 + (s.y - b.y) ** 2 < 14 ** 2))
    if (!scare) continue
    const away = b.x > dog.x ? 1 : -1
    Object.assign(b, { up: true, high: 0, vx: away * (50 + b.k * 6), vy: -34 - b.k * 5, since: now })
  }
}
function perch(field, k, trip) {
  for (let n = 0; n < 12; n++) {
    const x = 20 + h3(k, trip, n) * (AW - 40),
      y = 70 + h3(k, trip, n + 50) * (AH - 100)
    if (!field.obstacles.some((o) => (x - o.x) ** 2 + (y - o.y) ** 2 < (o.r + 10) ** 2) && field.fences.every((f) => Math.abs(y - fenceY(f, x)) > 12)) return { x, y, high: 0 }
  }
  return { x: 20, y: 160, high: 0 }
}

// ---------- the flock and the dog, going about their business ----------

// How each animal looks right now: the way it faces, how far into its stride it
// is, and when it last jumped. Kept here, apart from the rules.
const minds = new WeakMap()
const mind = (who, face) => minds.get(who) || (minds.set(who, { face, turned: 0, walked: 0, x: null, y: null, alarm: 0, jump: -9 }), minds.get(who))

// Turn only when it's clearly going another way, so nobody flickers.
function turn(m, vx, vy, now) {
  const side = Math.abs(vx),
    long = Math.abs(vy)
  if (side + long < 0.06 || now - m.turned < 0.12) return
  const sideways = m.face === 'left' || m.face === 'right'
  const face = side > long * (sideways ? 0.7 : 1.3) ? (vx > 0 ? 'right' : 'left') : vy > 0 ? 'down' : 'up'
  if (face !== m.face) {
    m.face = face
    m.turned = now
  }
}
// Legs move with the ground covered, so no one skates.
function stride(m, x, y) {
  if (m.x != null) m.walked += Math.min(4, Math.hypot(x - m.x, y - m.y))
  m.x = x
  m.y = y
}

// The run's over, and the penned sheep spread out over the straw to lie down.
// Each heads for a place of its own; `went` is how many seconds they've had.
const beds = new WeakMap()
function settle({ pen }, herd, went) {
  if (!beds.has(herd)) {
    const free = Array.from({ length: 12 }, (_, k) => [pen.x + 9 + (k % 4) * 13 + ((k >> 2) % 2) * 4, pen.y + 11 + (k >> 2) * 10])
    const to = new Map()
    herd.sheep.forEach((s) => {
      if (!s.penned) return
      free.sort((a, b) => Math.hypot(a[0] - s.x, a[1] - s.y) - Math.hypot(b[0] - s.x, b[1] - s.y))
      to.set(s, free.shift())
    })
    beds.set(herd, to)
  }
  const to = beds.get(herd)
  return (s) => {
    const bed = to.get(s)
    if (!bed) return null
    const dx = bed[0] - s.x,
      dy = bed[1] - s.y
    const far = Math.hypot(dx, dy) || 1
    const k = Math.min(1, (went * 14) / far)
    return { x: Math.round(s.x + dx * k), y: Math.round(s.y + dy * k), vx: k < 1 ? dx / far : 0, vy: k < 1 ? dy / far : 0 }
  }
}

function drawSheep(g, view, i, x, y, v) {
  const { herd, now, moving, reduced } = view
  const s = herd.sheep[i],
    black = i === view.field.black
  const m = mind(s, ['right', 'left', 'down'][i % 3])
  turn(m, v.vx, v.vy, now)
  stride(m, x, y)
  const speed = Math.hypot(v.vx, v.vy)
  // A fright: a hop on the spot, as the bark reaches her or the dog does.
  if (s.alarm > 0.8 && m.alarm < 0.3 && moving) {
    const bark = view.bark && view.bark.age < 0.1 ? Math.min(1, Math.hypot(s.x - view.bark.x, s.y - view.bark.y) / BARK) * RING_TIME : 0
    m.jump = now + bark
  }
  m.alarm = s.alarm
  const since = now - m.jump
  let hop = since >= 0 && since < 0.28 && !reduced ? Math.round(4 * Math.sin((since / 0.28) * Math.PI)) : 0
  let pose = 'up',
    step = 0
  if ((moving || (view.over && s.penned)) && speed > 0.05) step = 1 + (Math.floor(m.walked / 2.4) % 4)
  if (view.cheer) {
    // All in: everyone's hopping.
    hop = reduced ? 0 : Math.max(0, Math.round(3 * Math.sin(now * 9 + i * 1.7)))
  } else if (step && view.over) pose = 'up'
  else if (s.penned && (view.over || (speed < 0.05 && herd.tick - s.at > 90))) pose = (i + Math.floor(now / 6)) % 4 ? 'lie' : 'up'
  else if (s.alarm < 0.3 && speed < 0.35) {
    // Grazing, with a look round now and then.
    const look = h3(i, Math.floor(now * 0.5 + i * 0.37), 7)
    pose = look < 0.25 ? 'up' : Math.floor(now * 3 + i) % 2 ? 'graze' : 'chew'
  }
  const bob = step && s.alarm > 0.3 && !hop ? Math.floor(m.walked / 2.4 + 0.5) % 2 : 0
  place(g, sheepSprite(m.face, pose, step, black), x, y + FEET - hop - bob)
  if (since >= 0 && since < 0.5) R(g, x, y - 13 - hop, 1, 3, '#ffffff'), R(g, x, y - 9 - hop, 1, 1, '#ffffff')
}

// She clears a fence as she crosses it: fences only stop sheep.
function leap(field, d) {
  if (d.tx == null) return 0
  const dx = d.tx - d.x,
    dy = d.ty - d.y
  const far = Math.hypot(dx, dy)
  if (far < 1) return 0
  const ux = (dx / far) * 9,
    uy = (dy / far) * 9
  let up = 0
  for (const [ax, ay, bx, by] of field.walls) {
    const wx = bx - ax,
      wy = by - ay
    const det = ux * wy - uy * wx
    if (Math.abs(det) < 0.01) continue
    const t = ((ax - d.x) * wy - (ay - d.y) * wx) / det, // along her way, -1 to 1 within reach
      u = ((ax - d.x) * uy - (ay - d.y) * ux) / det
    if (u >= 0 && u <= 1 && Math.abs(t) < 1) up = Math.max(up, 1 - t * t)
  }
  return up
}

function drawDog(g, view, x, y, up) {
  const { herd, now, reduced } = view
  const d = herd.dog
  const m = mind(d, 'up')
  stride(m, x, y)
  const running = view.moving && d.tx != null
  m.face = FACES[d.dir]
  const barking = view.bark && view.bark.age < 0.35
  let pose = 'lie',
    step = 0,
    hop = 0
  if (running) {
    pose = 'run'
    step = up ? 0 : Math.floor(m.walked / 4) % 4
  } else if (view.cheer) {
    pose = Math.floor(now * 3) % 2 ? 'bark' : 'stand'
    hop = reduced ? 0 : Math.max(0, Math.round(3 * Math.sin(now * 9)))
  } else if (barking) pose = 'bark'
  else if (!view.moving && !view.over) pose = 'stand'
  else if (d.cool > 0 && Math.floor(now * 6) % 2) pose = 'pant'
  place(g, dogSprite(m.face, pose, step), x, y + FEET - hop - Math.round(up * 7))
}

// ---------- the frame ----------

const looks = new Map()
function obstacle(o) {
  const key = o.kind + o.r + ':' + o.look
  if (!looks.has(key)) looks.set(key, o.kind === 'tree' ? tree(o.look) : o.kind === 'rock' ? rock(o.r, o.look) : bush(o.r, o.look))
  return looks.get(key)
}
const shadows = new Map()
function shadow(g, x, y, w, h) {
  const key = w * 100 + h
  if (!shadows.has(key)) shadows.set(key, shadowBlob(w, h))
  g.drawImage(shadows.get(key), Math.round(x - w / 2), Math.round(y - h / 2))
}

// The grass with the wind going over it, redrawn eight times a second.
function paintTurf(view) {
  const { field, ground, now, reduced } = view
  if (turf?.ground !== ground) turf = { ground, img: makeCanvas(AW, AH), plants: growth(field), at: -1 }
  const at = reduced ? 0 : Math.floor(now * 8)
  if (turf.at === at) return turf.img
  turf.at = at
  const g = (turf.g ??= ctx2d(turf.img))
  g.drawImage(ground, 0, 0)
  const t = at / 8
  for (const { x, y, flower } of turf.plants) {
    const gust = Math.sin((x + y * 0.5) / 26 - t * 1.5) + Math.sin(x / 11 + t * 0.7) * 0.4
    const lean = gust > 0.75 ? 1 : 0
    if (flower) {
      R(g, x, y - 1, 1, 2, PAL.tuft)
      R(g, x + lean, y - 3, 1, 1, flower)
      R(g, x - 1 + lean, y - 2, 3, 1, flower)
      R(g, x + lean, y - 2, 1, 1, flower === PAL.flowerB ? PAL.earthDark : PAL.flowerB)
    } else {
      R(g, x, y - 1, 1, 2, PAL.tuft)
      R(g, x + 2, y, 1, 1, PAL.tuft)
      R(g, x + (lean ? 1 : -1), y - 1 - lean, 1, 1, lean ? PAL.tuftLight : PAL.tuft)
    }
  }
  // Glints on the water.
  for (const o of field.obstacles)
    if (o.kind === 'pond')
      for (let k = 0; k < 6; k++) {
        const on = (Math.floor(t * 1.5) + k) % 3
        if (on) R(g, Math.round(o.x + (h3(k, o.look, 1) - 0.5) * o.r * 1.3), Math.round(o.y + (h3(k, o.look, 2) - 0.5) * o.r * 0.9), on + 1, 1, PAL.waterLight)
      }
  return turf.img
}

// The sun goes over as the clock runs down: a pale morning, noon, then gold.
// It falls on the grass in full and on the animals only faintly: the wool has
// to stay white against the straw.
const DAY = ['#e6ecff', '#f3f5ff', '#ffffff', '#ffffff', '#ffffff', '#fffaf0', '#fff5e4', '#ffeed6', '#ffe8cb', '#ffe0be']
const FAINT = ['#f6f8ff', '#ffffff', '#ffffff', '#ffffff', '#ffffff', '#ffffff', '#fffcf6', '#fff9ee', '#fff5e4', '#fff0da']
function sunlight(g, colors, t) {
  const color = colors[clamp(Math.floor(t * DAY.length), 0, DAY.length - 1)]
  if (color === '#ffffff') return
  g.globalCompositeOperation = 'multiply'
  R(g, 0, 0, AW, AH, color)
  g.globalCompositeOperation = 'source-over'
}

export function draw(g, view) {
  const { field, layers, herd, now } = view
  const time = clamp(herd.tick / LIMIT, 0, 1)
  const sun = Math.round(-3 + time * 7) // which way the shadows fall, and how far
  g.globalCompositeOperation = 'source-over'
  g.globalAlpha = 1
  g.drawImage(paintTurf(view), 0, 0)
  sunlight(g, DAY, time)

  const bed = view.over ? settle(field, herd, view.reduced ? 99 : view.went) : null
  const goes = herd.sheep.map((s) => bed?.(s) || s)
  const spots = goes.map((v, i) => (v === herd.sheep[i] ? view.at(i, v) : [v.x, v.y]))
  const dogAt = view.at(-1, herd.dog)
  marksBelow(g, view, dogAt)

  const up = view.moving ? leap(field, herd.dog) : 0
  for (const o of field.obstacles) if (o.kind !== 'pond') shadow(g, o.x + sun, o.y + obstacle(o).base, o.kind === 'tree' ? 18 : o.r * 2 + 3, o.kind === 'tree' ? 8 : o.r + 2)
  for (const [x, y] of spots) shadow(g, x + sun / 2, y + FEET, 13, 5)
  shadow(g, dogAt[0] + sun / 2, dogAt[1] + FEET, up ? 10 : 13, 4)

  // Back to front: what's behind each fence, then the fence.
  const items = []
  for (const o of field.obstacles) {
    if (o.kind === 'pond') continue
    const it = obstacle(o)
    items.push({ x: o.x, y: o.y + it.base, draw: () => g.drawImage(it.img, o.x - it.ox, o.y - it.oy) })
  }
  spots.forEach(([x, y], i) => items.push({ x, y: y + FEET, walker: true, draw: () => drawSheep(g, view, i, x, y, goes[i]) }))
  items.push({ x: dogAt[0], y: dogAt[1] + FEET, walker: true, draw: () => drawDog(g, view, dogAt[0], dogAt[1], up) })
  items.sort((a, b) => a.y - b.y)
  let left = items
  for (const fence of layers) {
    const behind = left.filter((it) => fence.behind(it.x, it.y - FEET))
    left = left.filter((it) => !behind.includes(it))
    for (const it of behind) it.draw()
    g.drawImage(fence.img, 0, 0)
  }
  for (const it of left) it.draw()
  if (view.shut) {
    shutGate.img ??= hurdle(field.pen)
    g.drawImage(shutGate.img, field.pen.gx0 + 1, field.pen.y + field.pen.h - 7)
  }
  // Nobody's lost behind a tree: they show through it.
  for (const it of items) {
    if (!it.walker || !field.obstacles.some((o) => o.kind === 'tree' && Math.abs(o.x - it.x) < 15 && o.y + 6 > it.y && o.y - 16 < it.y)) continue
    g.globalAlpha = 0.45
    it.draw()
    g.globalAlpha = 1
  }

  for (const p of bits) R(g, Math.round(p.x), Math.round(p.y), 1, 1, p.color)
  if (birds && !view.reduced) for (const b of birds) drawBird(g, b, now)

  if (clouds && !view.reduced) {
    g.globalAlpha = 0.1
    for (const c of clouds) g.drawImage(c.img, Math.round(c.x), Math.round(c.y))
    g.globalAlpha = 1
  }
  sunlight(g, FAINT, time)

  marksAbove(g, view, spots, dogAt)
  words(g, view)
}
const shutGate = {}

function drawBird(g, b, now) {
  if (b.wait > 0) return
  const x = Math.round(b.x),
    y = Math.round(b.y)
  if (!b.up) {
    const peck = h3(b.k, Math.floor(now * 2.5), 3) < 0.4 ? 1 : 0
    R(g, x - 1, y, 3, 2, '#7a5836')
    R(g, x + 2, y - 1 + peck, 1, 1, '#4a3420')
    R(g, x - 2, y, 1, 1, '#4a3420')
    return
  }
  R(g, x - 1, y, 3, 1, PAL.shadow)
  const wing = Math.floor(now * 14 + b.k) % 2
  const top = y - Math.round(b.high)
  R(g, x - 1, top, 3, 1, '#5c4028')
  R(g, x - 3, top + (wing ? -1 : 1), 2, 1, '#7a5836')
  R(g, x + 2, top + (wing ? -1 : 1), 2, 1, '#7a5836')
}

// ---------- marks ----------

// A circle on the ground, exactly `r` from its middle: the rules measure
// straight across the field, so it isn't squashed to look flat.
const circles = new Map()
function circle(r) {
  if (!circles.has(r)) {
    const pts = []
    const n = Math.ceil(r * 7)
    let last = ''
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2
      const x = Math.round(Math.cos(a) * r),
        y = Math.round(Math.sin(a) * r)
      if (x + ',' + y !== last) pts.push([x, y])
      last = x + ',' + y
    }
    circles.set(r, pts)
  }
  return circles.get(r)
}
function ring(g, cx, cy, r, color, on = 1, off = 0, shift = 0) {
  g.fillStyle = color
  const x = Math.round(cx),
    y = Math.round(cy)
  circle(r).forEach(([dx, dy], k) => {
    if ((k + shift) % (on + off) < on) g.fillRect(x + dx, y + dy, 1, 1)
  })
}

function chevron(g, x, y, color) {
  g.fillStyle = color
  for (let k = -4; k <= 4; k++) g.fillRect(x + k, y + Math.abs(k), 1, 2)
}

function marksBelow(g, view, [dx, dy]) {
  const { field, herd, now, reduced } = view
  if (!view.live) return
  // The way through the next gate, or into the pen.
  const f = field.fences[herd.gate]
  const gx = Math.round(f ? f.gx : (field.pen.gx0 + field.pen.gx1) / 2),
    gy = Math.round(f ? fenceY(f, f.gx) : field.pen.y + field.pen.h)
  const beat = reduced ? 0 : Math.floor(now * 4) % 3
  for (let k = 0; k < 3; k++) chevron(g, gx, gy + 12 - k * 8, k === beat ? 'rgba(255,244,200,0.95)' : 'rgba(255,244,200,0.4)')
  // How near she can come before they run.
  ring(g, dx, dy, FLEE, 'rgba(255,255,255,0.6)', 3, 3)
  if (field.stubborn) {
    // The black sheep lets her come closer, so she has a circle of her own.
    const ewe = herd.sheep[field.black]
    if (!ewe.penned) {
      const [x, y] = view.at(field.black, ewe)
      const near = Math.hypot(x - dx, y - dy) < 80
      ring(g, x, y, BLACK_FLEE, near ? 'rgba(127,224,255,0.95)' : 'rgba(127,224,255,0.5)', 2, 3)
    }
  }
}

function dashes(g, ax, ay, bx, by, color, shift, on = 3, off = 3) {
  const n = Math.max(1, Math.round(Math.max(Math.abs(bx - ax), Math.abs(by - ay))))
  for (let k = 0; k < n; k++) if ((((k - shift) % (on + off)) + on + off) % (on + off) < on) R(g, Math.round(ax + ((bx - ax) * k) / n), Math.round(ay + ((by - ay) * k) / n), 1, 1, color)
}

function marksAbove(g, view, spots, [dx, dy]) {
  const { field, herd, now, reduced } = view
  const d = herd.dog
  // Where she's heading.
  if (view.moving && d.tx != null) {
    const x = Math.round(d.tx),
      y = Math.round(d.ty)
    dashes(g, dx, dy, x, y, 'rgba(255,248,220,0.65)', reduced ? 0 : Math.floor(now * 10))
    for (const [cx, cy] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) {
      R(g, x + cx - (cx > 0 ? 1 : 0), y + cy, 2, 1, '#fff4c8')
      R(g, x + cx, y + cy - (cy > 0 ? 1 : 0), 1, 2, '#fff4c8')
    }
  }
  // Your turn: she's here.
  if (view.waiting) ring(g, dx, dy - 1, 11 + (reduced ? 0 : Math.floor(now * 3) % 3), '#ffd25c', 2, 1)
  // A bark, spreading as far as it reaches and no farther.
  if (view.bark) {
    const { x, y, age } = view.bark
    const t = reduced ? 1 : Math.min(1, age / RING_TIME)
    g.globalAlpha = clamp((0.75 - age) * 3, 0, 1)
    ring(g, x, y, Math.max(4, Math.round(BARK * t)), '#fff4c8')
    if (t < 1) {
      ring(g, x, y, Math.max(3, Math.round(BARK * t) - 5), '#ffd25c', 2, 1)
      ring(g, x, y, Math.max(2, Math.round(BARK * t) - 10), '#ffd25c', 1, 2)
    }
    g.globalAlpha = 1
  }
  // Getting her breath back.
  if (view.live && d.cool > 0) {
    R(g, dx - 7, dy + 6, 14, 3, '#1a2414')
    R(g, dx - 6, dy + 7, Math.round((1 - d.cool / BARK_COOL) * 12), 1, '#ffd25c')
  }
  // Over here: whoever's gone off alone.
  const bounce = reduced ? 0 : Math.floor(now * 4) % 2
  if (view.waiting && field.stubborn) arrow(g, spots[field.black][0], spots[field.black][1] - 15 - bounce, '#7fe0ff')
  for (const i of view.strays) arrow(g, spots[i][0], spots[i][1] - 15 - bounce, i === field.black ? '#7fe0ff' : '#ffd25c')
  if (view.waiting && field.stubborn && !herd.tick) tag(g, "WON'T FLOCK · +" + BLACK_POINTS, spots[field.black][0], spots[field.black][1] - 24)
  if (view.hover != null) tag(g, field.names[view.hover].toUpperCase(), spots[view.hover][0], spots[view.hover][1] - 16)
}

function arrow(g, x, y, color) {
  // Seven wide, pointing down, with a dark edge.
  for (let k = 0; k < 5; k++) R(g, x - 4 + k, y + k, 9 - k * 2, 2, '#1a2414')
  R(g, x - 4, y - 1, 9, 1, '#1a2414')
  for (let k = 0; k < 4; k++) R(g, x - 3 + k, y + k, 7 - k * 2, 1, color)
}

// ---------- words ----------

function words(g, view) {
  for (const f of floats) {
    g.globalAlpha = clamp(f.life * 1.5, 0, 1)
    drawText(g, f.text, f.x, f.y, f.color, { outline: '#1a2414', center: true })
  }
  for (const c of callouts) {
    g.globalAlpha = clamp((1.7 - c.age) * 3, 0, 1)
    const pop = view.reduced ? 0 : Math.max(0, 6 - Math.floor(c.age * 60))
    big(g, c.text, AW / 2, c.y + pop, c.color)
  }
  g.globalAlpha = 1
  // The last ten seconds, in the empty corner beside the pen.
  const { pen } = view.field
  const corner = pen.x + pen.w / 2 < AW / 2 ? (pen.x + pen.w + AW) / 2 : pen.x / 2
  const left = LIMIT - view.herd.tick
  if (view.live && left <= 10 * TPS && left > 0) {
    const beat = !view.reduced && left % TPS > TPS * 0.75
    big(g, String(Math.ceil(left / TPS)), corner, beat ? 23 : 25, beat ? '#ffffff' : '#ff8a7a', 4)
    if (view.reduced || left % TPS > TPS / 2) edge(g, '#ff5d6c')
  }
  if (view.label) banner(g, view, corner)
}
function edge(g, color) {
  R(g, 0, 0, AW, 2, color)
  R(g, 0, AH - 2, AW, 2, color)
  R(g, 0, 0, 2, AH, color)
  R(g, AW - 2, 0, 2, AH, color)
}
function big(g, text, x, y, color, k = 2) {
  const img = textImage(text, color, '#1a2414')
  g.drawImage(img, Math.round(x - (img.width * k) / 2), Math.round(y), img.width * k, img.height * k)
}

function tag(g, text, x, y) {
  const w = textWidth(text) + 4
  const left = clamp(Math.round(x - w / 2), 1, AW - w - 1)
  R(g, left, y - 1, w, 7, '#1a2414')
  drawText(g, text, left + 2, y, '#ffffff')
}

// A sign: small in the corner while a run's played back, big over the field when
// it stops, wherever it covers the fewest animals.
function banner(g, { label, herd }, corner) {
  if (label.small) return tag(g, label.text, corner, 9)
  const w = Math.max(textWidth(label.text) * 2, label.sub ? textWidth(label.sub) + 4 : 0) + 18,
    h = label.sub ? 32 : 22
  const x = Math.round(AW / 2 - w / 2)
  const hides = (y) => [herd.dog, ...herd.sheep].filter((s) => Math.abs(s.x - AW / 2) < w / 2 + 8 && s.y > y - 6 && s.y < y + h + 10).length
  const y = [84, 144, 114, 174, 220].reduce((best, y) => (hides(y) < hides(best) ? y : best))
  R(g, x + 2, y + 2, w, h, 'rgba(20, 36, 16, 0.4)')
  R(g, x + 1, y - 1, w - 2, h + 2, '#1a2414')
  R(g, x, y, w, h, '#1a2414')
  R(g, x + 1, y + 1, w - 2, h - 2, label.bg || '#2f4a26')
  R(g, x + 1, y + 1, w - 2, 1, 'rgba(255, 255, 255, 0.25)')
  const img = textImage(label.text, label.color || '#ffffff')
  g.drawImage(img, Math.round(AW / 2 - img.width), y + 6, img.width * 2, img.height * 2)
  if (label.sub) drawText(g, label.sub, AW / 2, y + 21, label.bg ? '#ffd25c' : '#7fe0ff', { center: true })
}
