// Draws one frame of the field: ground, obstacles and fences, the flock and
// the dog sorted by depth, dust and cloud shadows, and the live overlays.
import { R, drawText, textWidth, clamp } from './pixel.js'
import { PAL, tree, rock, bush, sheep as sheepSprite, dog as dogSprite, shadowBlob, cloud } from './paint.js'
import { AW, AH, GATE, fenceY } from './field.js'
import { FLEE, BARK, BARK_COOL } from './flock.js'

let dust = [],
  floats = [],
  clouds = null,
  sheepShadow = null,
  dogShadow = null

export function resetEffects() {
  dust = []
  floats = []
}
export function floatText(x, y, text, color = '#ffffff') {
  floats.push({ x, y, text, color, life: 1.3 })
}

const facing = (vx, vy, last) => (Math.abs(vx) + Math.abs(vy) < 0.05 ? last : Math.abs(vx) > Math.abs(vy) ? (vx > 0 ? 1 : 3) : vy > 0 ? 2 : 0)

export function updateEffects(dt, view) {
  clouds ??= [0, 1, 2].map((k) => ({ img: cloud(k + 3), x: (k * 110) % AW, y: 30 + k * 95, v: 3 + k }))
  if (!view.reduced) for (const c of clouds) c.x = c.x + c.v * dt > AW + 20 ? -100 : c.x + c.v * dt
  if (view.moving && !view.reduced) {
    for (const s of view.herd.sheep) {
      const sp = Math.abs(s.vx) + Math.abs(s.vy)
      if (sp > 1 && Math.random() < dt * 8) dust.push({ x: s.x - s.vx * 3, y: s.y + 2, life: 0.5 })
    }
    const d = view.herd.dog
    if (d.tx != null && Math.random() < dt * 10) dust.push({ x: d.x, y: d.y + 2, life: 0.4 })
  }
  for (const p of dust) {
    p.life -= dt
    p.y -= dt * 4
  }
  dust = dust.filter((p) => p.life > 0).slice(-120)
  for (const f of floats) {
    f.life -= dt
    f.y -= dt * 10
  }
  floats = floats.filter((f) => f.life > 0)
}

const looks = new Map()
function obstacleSprite(o) {
  const key = o.kind + o.r + ':' + o.look
  if (!looks.has(key)) looks.set(key, o.kind === 'tree' ? tree(o.look) : o.kind === 'rock' ? rock(o.r) : o.kind === 'bush' ? bush(o.r, o.look) : null)
  return looks.get(key)
}

export function draw(g, view) {
  const { field, ground, fences, herd, now } = view
  sheepShadow ??= shadowBlob(8, 4)
  dogShadow ??= shadowBlob(9, 4)
  g.globalCompositeOperation = 'source-over'
  g.globalAlpha = 1
  g.drawImage(ground, 0, 0)

  // Everything that stands up, sorted by where it meets the ground.
  const items = []
  for (const o of field.obstacles) {
    const img = obstacleSprite(o)
    if (img) items.push({ y: o.y + (o.kind === 'tree' ? 6 : o.r), draw: () => g.drawImage(img, o.x - (o.kind === 'tree' ? 10 : o.r + 2), o.y - (o.kind === 'tree' ? 14 : o.r + 2)) })
  }
  items.push({ y: -1, draw: () => g.drawImage(fences, 0, 0) })
  const step = Math.floor(now * 8) % 2
  herd.sheep.forEach((s, i) => {
    s.face = facing(s.vx, s.vy, s.face ?? 1)
    const run = Math.abs(s.vx) + Math.abs(s.vy) > 0.4
    const img = sheepSprite(s.face, run ? (step + i) % 2 : 0, i === field.black)
    const bob = run ? (Math.floor(now * 10 + i) % 2) : 0
    items.push({
      y: s.y + 3,
      draw: () => {
        g.drawImage(sheepShadow, Math.round(s.x) - 4, Math.round(s.y) + 1)
        g.drawImage(img, Math.round(s.x) - 4, Math.round(s.y) - 4 - bob)
      },
    })
  })
  const d = herd.dog
  const dogRun = d.tx != null
  d.face = dogRun ? d.dir : d.face ?? d.dir
  const dimg = dogSprite(d.face, dogRun ? step : 0)
  items.push({
    y: d.y + 3,
    draw: () => {
      g.drawImage(dogShadow, Math.round(d.x) - 4, Math.round(d.y) + 1)
      g.drawImage(dimg, Math.round(d.x) - 4, Math.round(d.y) - 5)
    },
  })
  items.sort((a, b) => a.y - b.y)
  // Fences go in order with the rest only roughly; draw them first.
  for (const it of items) it.draw()

  g.fillStyle = '#c9b98a'
  for (const p of dust) {
    g.globalAlpha = clamp(p.life * 2, 0, 0.8)
    g.fillRect(Math.round(p.x), Math.round(p.y), 1, 1)
  }
  g.globalAlpha = 1

  if (view.overlays) overlays(g, view)

  // Cloud shadows drift over the field.
  if (clouds) {
    g.globalAlpha = 0.14
    for (const c of clouds) g.drawImage(c.img, Math.round(c.x), Math.round(c.y))
    g.globalAlpha = 1
  }

  for (const f of floats) {
    g.globalAlpha = clamp(f.life * 1.5, 0, 1)
    drawText(g, f.text, f.x, f.y, f.color, { outline: '#1a2414', center: true })
  }
  g.globalAlpha = 1
  if (view.label) banner(g, view.label)
}

function dashes(g, pts, color, phase, on = 3, off = 3) {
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
    g.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r * 0.85), 1, 1)
  }
}

function overlays(g, view) {
  const { field, herd, now } = view
  const phase = Math.floor(now * 10)
  // The next gate, or the pen, with chevrons pointing through it.
  const blink = Math.floor(now * 2.5) % 2 === 0
  let gx, gy
  if (herd.gate < field.fences.length) {
    const f = field.fences[herd.gate]
    gx = f.gx
    gy = fenceY(f, f.gx)
  } else {
    gx = (field.pen.gx0 + field.pen.gx1) / 2
    gy = field.pen.y + field.pen.h
  }
  if (view.planning) {
    for (let k = 0; k < 3; k++) {
      const y = Math.round(gy - 4 + k * 4 - (blink ? 1 : 0))
      const col = k === 0 ? '#ffffff' : 'rgba(255,255,255,0.55)'
      R(g, Math.round(gx) - 2, y, 1, 1, col)
      R(g, Math.round(gx) - 1, y - 1, 1, 1, col)
      R(g, Math.round(gx), y - 2, 1, 1, col)
      R(g, Math.round(gx) + 1, y - 1, 1, 1, col)
      R(g, Math.round(gx) + 2, y, 1, 1, col)
    }
  }
  // Where she's heading, and how far she reaches.
  const d = herd.dog
  if (view.running && d.tx != null) {
    dashes(g, [[d.x, d.y], [d.tx, d.ty]], 'rgba(255,248,220,0.6)', phase)
    R(g, Math.round(d.tx) - 1, Math.round(d.ty) - 1, 3, 3, '#fff4c8')
    R(g, Math.round(d.tx), Math.round(d.ty), 1, 1, '#2a2228')
  }
  if (view.live) ring(g, d.x, d.y, FLEE, 'rgba(255,255,255,0.35)', 3)
  if (view.planning) {
    const r = 7 + (Math.sin(now * 5) + 1)
    ring(g, d.x, d.y, r, '#ffd25c', 1)
  }
  // A bark spreads out to its full reach.
  if (view.bark) {
    const t = Math.min(1, view.bark.age / 0.35)
    g.globalAlpha = 1 - view.bark.age / 0.6
    ring(g, view.bark.x, view.bark.y, 6 + (BARK - 6) * t, '#ffe9a8', 2)
    ring(g, view.bark.x, view.bark.y, 3 + (BARK - 10) * t, '#ffffff', 1)
    g.globalAlpha = 1
  }
  // Her cooldown, as a small bar under her while she gets her breath back.
  if (view.live && d.cool > 0) {
    const w = Math.round((d.cool / BARK_COOL) * 10)
    R(g, Math.round(d.x) - 5, Math.round(d.y) + 5, 10, 1, 'rgba(26,36,20,0.6)')
    R(g, Math.round(d.x) - 5, Math.round(d.y) + 5, w, 1, '#ffe9a8')
  }
  // Each sheep's name when hovered.
  if (view.hover != null) {
    const s = herd.sheep[view.hover]
    tag(g, field.names[view.hover].toUpperCase(), s.x, s.y - 12)
  }
}

function tag(g, text, x, y) {
  const w = textWidth(text) + 4
  const left = Math.round(x - w / 2)
  R(g, left, y - 1, w, 7, '#1a2414')
  drawText(g, text, x, y, '#ffffff', { center: true })
}

function banner(g, label) {
  const w = textWidth(label.text) + 8
  const x = Math.round(AW / 2 - w / 2)
  R(g, x, 6, w, 11, '#1a2414')
  R(g, x + 1, 7, w - 2, 9, label.bg || '#2f4a26')
  drawText(g, label.text, AW / 2, 9, label.color || '#ffffff', { center: true })
}

export { GATE, AH }
