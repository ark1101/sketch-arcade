// Draws one frame of the garden: the soil, scent trails that shimmer in the
// direction the ants walk, the food, the beetle on its beat, forty ants with
// their legs going, the rain and the puddles it leaves, the light going gold
// towards sunset, and the planning overlays.
import { R, drawText, textWidth } from './pixel.js'
import { PAL, puddle, food as foodSprite, beetle as beetleSprite, FOODS } from './paint.js'
import { AW, AH, beetleAt } from './field.js'
import { LIMIT, TPS } from './colony.js'

let floats = [],
  drops = null,
  splashes = [],
  foodImg = null,
  foodKind = null

export function resetEffects() {
  floats = []
  splashes = []
}
export function floatText(x, y, text, color = '#ffffff') {
  floats.push({ x, y, text, color, life: 1.3 })
}

const raining = (view) => view.colony.rained && view.colony.tick - view.field.rain < 20 * TPS

export function updateEffects(dt, view) {
  drops ??= Array.from({ length: 70 }, (_, i) => ({ x: (i * 53) % AW, y: (i * 97) % AH, v: 160 + (i % 5) * 20 }))
  if (raining(view) && !view.reduced) {
    for (const d of drops) {
      d.y += d.v * dt
      d.x -= d.v * dt * 0.2
      if (d.y > AH) {
        if (Math.random() < 0.4) splashes.push({ x: d.x, y: AH - Math.random() * AH, life: 0.25 })
        d.y -= AH + 10
        d.x = Math.random() * (AW + 40)
      }
    }
  }
  for (const s of splashes) s.life -= dt
  splashes = splashes.filter((s) => s.life > 0).slice(-60)
  for (const f of floats) {
    f.life -= dt
    f.y -= dt * 10
  }
  floats = floats.filter((f) => f.life > 0)
}

// Scent: dots along the trail, drifting the way the ants walk.
function scent(g, path, color, now, alpha) {
  // A faint band of scent, with brighter specks drifting along it.
  g.globalAlpha = alpha * 0.3
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1],
      [bx, by] = path[i]
    const n = Math.max(1, Math.round(Math.max(Math.abs(bx - ax), Math.abs(by - ay))))
    for (let s = 0; s < n; s++) R(g, Math.round(ax + ((bx - ax) * s) / n), Math.round(ay + ((by - ay) * s) / n), 1, 1, color)
  }
  let carry = (((now * 10) % 4) + 4) % 4
  g.globalAlpha = alpha
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1],
      [bx, by] = path[i]
    const len = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay))
    let d = carry
    for (; d < len; d += 4) R(g, Math.round(ax + ((bx - ax) * d) / len), Math.round(ay + ((by - ay) * d) / len), 1, 1, color)
    carry = d - len
  }
  g.globalAlpha = 1
}

function dashes(g, pts, color, phase, on = 3, off = 2) {
  let k = 0
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1],
      [bx, by] = pts[i]
    const n = Math.max(1, Math.round(Math.max(Math.abs(bx - ax), Math.abs(by - ay))))
    for (let s = 0; s < n; s++, k++) {
      if ((((k - phase) % (on + off)) + on + off) % (on + off) >= on) continue
      R(g, Math.round(ax + ((bx - ax) * s) / n), Math.round(ay + ((by - ay) * s) / n), 1, 1, color)
    }
  }
}

function ring(g, cx, cy, r, color, gap = 2) {
  g.fillStyle = color
  const n = Math.max(24, Math.round(r * 6))
  for (let k = 0; k < n; k++) {
    if (k % (gap * 2) >= gap) continue
    const a = (k / n) * Math.PI * 2
    g.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 1, 1)
  }
}

export function drawAnt(g, a, now, crumb) {
  const x = a.x,
    y = a.y,
    hx = a.hx,
    hy = a.hy,
    px = -hy,
    py = hx
  const P = (u, v, col) => R(g, Math.round(x + hx * u + px * v), Math.round(y + hy * u + py * v), 1, 1, col)
  if (a.stun > 0) {
    // Bowled over: legs in the air, twitching.
    const k = Math.floor(now * 14) % 2
    P(0, 0, PAL.ant)
    P(-1, 0, PAL.ant)
    P(1, 0, PAL.antLight)
    P(k ? 1 : 0, 1.6, PAL.ant)
    P(k ? 0 : 1, -1.6, PAL.ant)
    P(-1, k ? 1.6 : -1.6, PAL.ant)
    return
  }
  const step = Math.floor(now * 12 + a.i * 0.7) % 2 ? 0.7 : -0.7
  P(-2, 0, PAL.ant)
  P(-1.2, 0, PAL.ant)
  P(0, 0, PAL.antLight)
  P(1.3, 0, PAL.ant)
  // Legs, three a side in two steps.
  P(step, 1.5, PAL.ant)
  P(-step, -1.5, PAL.ant)
  P(-0.8 - step, 1.4, PAL.ant)
  P(-0.8 + step, -1.4, PAL.ant)
  if (crumb) P(2.5, 0, crumb)
}

export function draw(g, view) {
  const { field: f, ground, colony: c, now } = view
  g.globalAlpha = 1
  g.drawImage(ground, 0, 0)
  if (foodKind !== f.food.kind) {
    foodImg = foodSprite(f.food.kind)
    foodKind = f.food.kind
  }
  const crumbCol = FOODS[f.food.kind].color

  // The rain's puddles, spreading out once it comes; a forecast before.
  if (c.rained) {
    const grow = Math.min(1, (c.tick - f.rain + 1) / 45)
    for (const o of f.rainPuddles) puddle(g, o, view.reduced ? 1 : grow)
  } else {
    for (const o of f.rainPuddles) ring(g, o.x, o.y, o.r, view.overlays ? 'rgba(159, 210, 238, 0.85)' : 'rgba(159, 210, 238, 0.45)', 2)
  }
  // Scent trails, and the ones being drawn.
  if (c.trails[0]) scent(g, c.trails[0], PAL.out, now, view.editing === 0 ? 0.35 : 0.9)
  if (c.trails[1]) scent(g, c.trails[1], PAL.home, now, view.editing === 1 ? 0.35 : 0.9)
  const phase = Math.floor(now * 12)
  if (view.drafts)
    view.drafts.forEach((d, w) => {
      if (!d || !d.length) return
      const col = w ? '#ffd23a' : '#ff7aa0'
      dashes(g, d, col, phase, 4, 2)
      const [ex, ey] = d[d.length - 1]
      R(g, Math.round(ex) - 1, Math.round(ey) - 1, 3, 3, col)
      R(g, Math.round(ex), Math.round(ey), 1, 1, '#ffffff')
    })

  g.drawImage(foodImg, f.food.x - 11, f.food.y - 11)
  if (f.picnic) sandwich(g, f.picnic, c.sandwich, view.overlays)

  // The beetle's beat and the beetle.
  const b = f.beetle
  if (view.overlays) dashes(g, [[b.ax, b.ay], [b.bx, b.by]], 'rgba(143, 224, 192, 0.45)', 0, 1, 3)
  const bug = beetleAt(f, c.tick)
  const stepB = Math.floor((view.moving ? now : 0) * 6) % 2
  R(g, Math.round(bug.x) - 6, Math.round(bug.y) + 5, 13, 2, 'rgba(30, 18, 10, 0.3)')
  g.drawImage(beetleSprite(bug.hx >= 0, stepB), Math.round(bug.x) - 7, Math.round(bug.y) - 6)

  for (const a of c.ants) if (a.mode !== 'nest') drawAnt(g, a, view.moving ? now : 0, a.carry === 2 ? '#f4d27a' : a.carry ? crumbCol : null)

  // The light: grey under the rain, gold toward sunset.
  if (c.rained && c.tick - f.rain < 22 * TPS) {
    const t = (c.tick - f.rain) / (22 * TPS)
    g.globalAlpha = 0.28 * (t < 0.1 ? t * 10 : t > 0.8 ? (1 - t) * 5 : 1)
    R(g, 0, 0, AW, AH, '#2a3550')
    g.globalAlpha = 1
  }
  const dusk = c.tick > LIMIT - 40 * TPS ? (c.tick - (LIMIT - 40 * TPS)) / (40 * TPS) : 0
  if (dusk > 0) {
    g.globalAlpha = dusk * 0.3
    R(g, 0, 0, AW, AH, '#ff8a3c')
    g.globalAlpha = 1
  }
  if (raining(view) && !view.reduced) {
    for (const d of drops) {
      R(g, Math.round(d.x), Math.round(d.y), 1, 3, 'rgba(200, 225, 255, 0.55)')
    }
    for (const s of splashes) {
      R(g, Math.round(s.x) - 1, Math.round(s.y), 1, 1, 'rgba(220, 235, 255, 0.7)')
      R(g, Math.round(s.x) + 1, Math.round(s.y), 1, 1, 'rgba(220, 235, 255, 0.7)')
    }
  }

  if (view.overlays && view.planning) overlays(g, view)
  for (const fl of floats) {
    g.globalAlpha = Math.min(1, fl.life * 2)
    drawText(g, fl.text, fl.x, fl.y, fl.color, { outline: '#2a1712', center: true })
  }
  g.globalAlpha = 1
  if (view.label) banner(g, view.label)
}

function overlays(g, view) {
  const { field: f, colony: c, now } = view
  const pulse = 12 + Math.round(Math.sin(now * 5) + 1)
  const w = view.editing
  if (w === 0 && !(view.drafts?.[0]?.length)) ring(g, f.nest.x, f.nest.y, pulse, '#ff7aa0', 2)
  if (w === 1 && !(view.drafts?.[1]?.length)) ring(g, f.food.x, f.food.y, pulse + 2, '#ffd23a', 2)
  if (w === 0) ring(g, f.food.x, f.food.y, 16, 'rgba(255, 122, 160, 0.6)', 1)
  if (w === 1) ring(g, f.nest.x, f.nest.y, 16, 'rgba(255, 210, 58, 0.6)', 1)
  if (!c.rained) {
    const o = f.rainPuddles[0]
    tag(g, 'RAIN ' + clock(f.rain), o.x, o.y - o.r - 8, '#9fd2ee')
  }
  const b = f.beetle
  tag(g, 'BEETLE', (b.ax + b.bx) / 2, Math.min(b.ay, b.by) - 12, '#8fe0c0')
}

const clock = (ticks) => {
  const s = Math.ceil(ticks / TPS)
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}

function tag(g, text, x, y, color) {
  const w = textWidth(text) + 4
  R(g, Math.round(x - w / 2), Math.round(y) - 1, w, 7, 'rgba(42, 23, 18, 0.75)')
  drawText(g, text, x, y, color, { center: true })
}

function banner(g, label) {
  const w = textWidth(label.text) + 8
  const x = Math.round(AW / 2 - w / 2)
  R(g, x, 6, w, 11, '#2a1712')
  R(g, x + 1, 7, w - 2, 9, label.bg || '#5a3a24')
  drawText(g, label.text, AW / 2, 9, label.color || '#ffffff', { center: true })
}

export { AW, AH }

// Picnic Sunday: a triangle of sandwich that shrinks as the ants carry it off,
// with how many crumbs are left while you plan.
function sandwich(g, p, left, overlays) {
  const k = left / p.crumbs
  if (left > 0) {
    const n = Math.max(2, Math.round(p.r * (0.45 + 0.55 * k)))
    R(g, p.x - n, p.y + n - 1, n * 2 + 2, 2, 'rgba(30, 18, 10, 0.3)')
    for (let y = 0; y < n * 2; y++) {
      const w = Math.round((y + 1) * 0.5 + 1)
      const yy = p.y - n + y
      R(g, p.x - w, yy, w * 2 + 1, 1, y < 2 ? '#c98a4b' : '#f2e2b8')
      R(g, p.x - w, yy, 1, 1, '#c98a4b')
      R(g, p.x + w, yy, 1, 1, '#c98a4b')
      if (y === n) R(g, p.x - w + 1, yy, w * 2 - 1, 1, '#7cc25a')
      if (y === n + 2) R(g, p.x - w + 1, yy, w * 2 - 1, 1, '#ff7a60')
    }
  } else {
    for (let i = 0; i < 4; i++) R(g, p.x - 3 + i * 2, p.y + (i % 2), 1, 1, '#f2e2b8')
  }
  if (overlays && left > 0) drawText(g, left + ' X2', p.x, p.y + p.r + 4, '#fff3c8', { outline: '#3a2410', center: true })
}
