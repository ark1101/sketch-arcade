// Draws one frame of the reef: light rippling over the sand, kelp swaying,
// the silver shoals swirling round their loops, the anemone waving, the lost
// fish waiting, the line of minnows, the barracuda on its beat (tensing, then
// lunging), morays snapping out of their holes, bubbles, and the overlays you
// plan with.
import { R, drawText, textWidth, makeCanvas, ctx2d, h3 } from './pixel.js'
import { PAL } from './paint.js'
import { AW, AH, MORAY_R, SENSE_R, SHOAL_R, TURTLE_R, shoalAt, turtleAt } from './reef.js'
import { DART_COOL } from './swim.js'

let floats = [],
  bits = [],
  caustics = null

export function resetEffects() {
  floats = []
  bits = []
}
export function floatText(x, y, text, color = '#ffffff') {
  floats.push({ x, y, text, color, life: 1.3 })
}
export function burst(x, y, color, n = 8) {
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2
    bits.push({ x, y, vx: Math.cos(a) * 18, vy: Math.sin(a) * 18, color, life: 0.5 })
  }
}

export function updateEffects(dt) {
  for (const b of bits) {
    b.x += b.vx * dt
    b.y += b.vy * dt
    b.vx *= 0.9
    b.vy *= 0.9
    b.life -= dt
  }
  bits = bits.filter((b) => b.life > 0).slice(-120)
  for (const f of floats) {
    f.life -= dt
    f.y -= dt * 10
  }
  floats = floats.filter((f) => f.life > 0)
}

// Light rippling on the sand: a few frames of a soft net of bright lines.
function makeCaustics() {
  const frames = []
  for (let k = 0; k < 8; k++) {
    const c = makeCanvas(AW, AH)
    const g = ctx2d(c)
    g.fillStyle = 'rgba(220, 255, 255, 0.16)'
    const t = (k / 8) * Math.PI * 2
    for (let y = 0; y < AH; y += 1)
      for (let x = 0; x < AW; x += 1) {
        const v = Math.sin(x * 0.11 + t + Math.sin(y * 0.07 + t) * 1.5) + Math.sin(y * 0.13 - t + Math.sin(x * 0.05 - t) * 1.5)
        if (v > 1.45 && v < 1.75) g.fillRect(x, y, 1, 1)
      }
    frames.push(c)
  }
  return frames
}

// A fish at any angle, head at (x, y), facing (dx, dy).
export function fish(g, x, y, dx, dy, len, body, dark, light, wag = 0) {
  const nx = -dy,
    ny = dx
  for (let i = 0; i <= len; i++) {
    const t = i / len
    const w = t < 0.25 ? 1 : t < 0.75 ? 1.4 : 0.6
    const sway = wag * t * t
    const cx = x - dx * i + nx * sway,
      cy = y - dy * i + ny * sway
    for (let s = -w; s <= w; s += 1) R(g, Math.round(cx + nx * s), Math.round(cy + ny * s), 1, 1, s > 0.5 ? dark : s < -0.5 ? light : body)
  }
  // Tail fin.
  const tx = x - dx * (len + 1) + nx * wag,
    ty = y - dy * (len + 1) + ny * wag
  R(g, Math.round(tx + nx * 1.5), Math.round(ty + ny * 1.5), 1, 1, dark)
  R(g, Math.round(tx - nx * 1.5), Math.round(ty - ny * 1.5), 1, 1, dark)
  R(g, Math.round(tx - dx), Math.round(ty - dy), 1, 1, body)
  // Eye.
  R(g, Math.round(x - dx + nx * 0.6), Math.round(y - dy + ny * 0.6), 1, 1, PAL.ink)
}

function barracuda(g, c, now) {
  const len = 18
  let dx = c.dx,
    dy = c.dy
  const m = Math.sqrt(dx * dx + dy * dy) || 1
  dx /= m
  dy /= m
  const nx = -dy,
    ny = dx
  const shake = c.state === 'windup' ? (Math.floor(now * 30) % 2) - 0.5 : 0
  const wag = c.state === 'lunge' ? 0 : Math.sin(now * 6) * 1.2
  R(g, Math.round(c.x - dx * 9) - 8, Math.round(c.y - dy * 9) + 6, 16, 2, 'rgba(10, 30, 50, 0.25)')
  for (let i = 0; i <= len; i++) {
    const t = i / len
    const w = t < 0.12 ? 0.4 : t < 0.8 ? 1.3 : 0.6
    const sway = wag * t * t
    const cx = c.x + shake * nx - dx * i + nx * sway,
      cy = c.y + shake * ny - dy * i + ny * sway
    for (let s = -w; s <= w; s += 1) {
      let col = s > 0.5 ? PAL.cudaD : s < -0.5 ? PAL.cudaL : PAL.cuda
      if (i % 4 === 2 && s >= 0 && t > 0.2 && t < 0.8) col = PAL.cudaD
      R(g, Math.round(cx + nx * s), Math.round(cy + ny * s), 1, 1, col)
    }
  }
  const tx = c.x - dx * (len + 1) + nx * wag,
    ty = c.y - dy * (len + 1) + ny * wag
  for (const s of [-2, -1, 1, 2]) R(g, Math.round(tx + nx * s - dx * Math.abs(s)), Math.round(ty + ny * s - dy * Math.abs(s)), 1, 1, '#e8d04a')
  R(g, Math.round(c.x - dx * 2 + nx * 0.6), Math.round(c.y - dy * 2 + ny * 0.6), 1, 1, PAL.ink)
  // Teeth when it's going for you.
  if (c.state === 'windup' || c.state === 'lunge') R(g, Math.round(c.x), Math.round(c.y), 1, 1, '#ffffff')
}

function moray(g, hole, e, prey, now) {
  // The hole in the coral.
  R(g, hole.x - 3, hole.y - 2, 6, 4, '#1a1420')
  R(g, hole.x - 2, hole.y - 3, 4, 1, '#1a1420')
  let out = 0
  if (e.state === 'idle') out = 1 + (Math.floor(now * 1.5 + hole.x) % 4 === 0 ? 1 : 0)
  else if (e.state === 'windup') out = 4
  else if (e.state === 'strike') out = MORAY_R - 2
  else out = 0
  if (!out) return
  let dx = hole.face,
    dy = 0
  if (e.state === 'strike' && prey) {
    const ex = prey.x - hole.x,
      ey = prey.y - hole.y
    const d = Math.sqrt(ex * ex + ey * ey) || 1
    dx = ex / d
    dy = ey / d
  }
  const nx = -dy,
    ny = dx
  for (let i = 0; i <= out; i++) {
    const x = hole.x + dx * i + nx * Math.sin(i * 0.6) * (e.state === 'strike' ? 0.5 : 0),
      y = hole.y + dy * i + ny * Math.sin(i * 0.6) * (e.state === 'strike' ? 0.5 : 0)
    R(g, Math.round(x + nx), Math.round(y + ny), 1, 1, PAL.eelD)
    R(g, Math.round(x), Math.round(y), 1, 1, i % 3 ? PAL.eel : PAL.eelL)
    R(g, Math.round(x - nx), Math.round(y - ny), 1, 1, PAL.eel)
  }
  const hx = hole.x + dx * out,
    hy = hole.y + dy * out
  R(g, Math.round(hx + nx), Math.round(hy + ny), 1, 1, '#ffe14a')
  if (e.state !== 'idle') {
    // Jaws open.
    R(g, Math.round(hx + dx + nx * 1.5), Math.round(hy + dy + ny * 1.5), 1, 1, PAL.eelD)
    R(g, Math.round(hx + dx - nx * 1.5), Math.round(hy + dy - ny * 1.5), 1, 1, PAL.eelD)
    R(g, Math.round(hx + dx), Math.round(hy + dy), 1, 1, '#c2405f')
  }
}

function kelpBed(g, k, now, moving) {
  const t = moving ? now : 0
  for (let b = 0; b < 9; b++) {
    const a = h3(k.x, b, 1) * Math.PI * 2,
      rr = h3(k.y, b, 2) * k.r * 0.85
    const bx = k.x + Math.cos(a) * rr,
      by = k.y + Math.sin(a) * rr * 0.8
    const len = 7 + Math.floor(h3(b, k.x, 3) * 6)
    const ph = h3(b, k.y, 4) * 6
    for (let i = 0; i < len; i++) {
      const sway = Math.sin(t * 1.4 + ph + i * 0.3) * (i / len) * 3
      R(g, Math.round(bx + sway + i * 0.3), Math.round(by - i), 2, 1, i > len - 3 ? PAL.kelpL : i % 3 ? PAL.kelp : PAL.kelpD)
    }
    R(g, Math.round(bx) - 1, Math.round(by) + 1, 3, 1, PAL.kelpD)
  }
}

function anemone(g, home, now) {
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2
    const sway = Math.sin(now * 2 + k) * 0.25
    for (let i = 1; i <= 7; i++) {
      const r = i
      const x = home.x + Math.cos(a + sway * (i / 7)) * r,
        y = home.y + Math.sin(a + sway * (i / 7)) * r * 0.8
      R(g, Math.round(x), Math.round(y), 1, 1, i > 5 ? PAL.anemL : i > 2 ? PAL.anem : PAL.anemD)
    }
  }
  R(g, home.x - 1, home.y - 1, 3, 3, PAL.anemD)
}

function shoal(g, sh, tick, now) {
  const c = shoalAt(sh, tick)
  for (let k = 0; k < 11; k++) {
    const a = now * 1.3 + (k / 11) * Math.PI * 2 + h3(k, 1, 9)
    const r = 4 + (k % 4) * 3
    const x = c.x + Math.cos(a) * r,
      y = c.y + Math.sin(a) * r * 0.7
    const dx = -Math.sin(a),
      dy = Math.cos(a) * 0.7
    const m = Math.sqrt(dx * dx + dy * dy) || 1
    fish(g, x, y, dx / m, dy / m, 3, PAL.silver, PAL.silverD, '#ffffff', 0)
  }
}

// Turtle Friday: a green sea turtle, her shadow on the sand marking where
// a fish is safe, and her loop dotted in while you plan.
function turtle(g, f, tick, now, guide) {
  const c = turtleAt(f, tick)
  if (guide) {
    ring(g, c.x, c.y, TURTLE_R, 'rgba(170, 255, 200, 0.55)', 2, now * 0.6, now * 0.6 + Math.PI * 2)
    if (tick === 0) dashes(g, f.turtle.loop.concat([f.turtle.loop[0]]), 'rgba(170, 255, 200, 0.3)', 0, 1, 4)
  }
  const x = Math.round(c.x),
    y = Math.round(c.y)
  const dx = c.dx,
    dy = c.dy,
    px = -dy,
    py = dx
  const at = (a, b) => [Math.round(x + dx * a + px * b), Math.round(y + dy * a + py * b)]
  g.fillStyle = 'rgba(4, 22, 40, 0.28)'
  for (let a = -6; a <= 6; a++) for (let b = -5; b <= 5; b++) if ((a * a) / 36 + (b * b) / 25 <= 1) g.fillRect(x + a + 3, y + b + 4, 1, 1)
  // Flippers, rowing.
  const row = Math.sin(now * 3) * 2
  for (const side of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const [fx, fy] = at(3 - k * 0.6 + row * 0.4, side * (5 + k))
      R(g, fx, fy, 2, 2, '#5aa36a')
    }
    const [bx, by] = at(-5, side * 4)
    R(g, bx, by, 2, 2, '#5aa36a')
  }
  // Shell and head.
  for (let a = -6; a <= 6; a++)
    for (let b = -5; b <= 5; b++) {
      if ((a * a) / 36 + (b * b) / 25 > 1) continue
      const [sx, sy] = at(a, b)
      const edge = (a * a) / 36 + (b * b) / 25 > 0.62
      const plate = ((a + 6) >> 2) + ((b + 5) >> 2)
      R(g, sx, sy, 1, 1, edge ? '#3c6e3f' : plate % 2 ? '#6c9a4a' : '#7fb05a')
    }
  for (let k = 0; k < 3; k++) {
    const [hx, hy] = at(7 + k, 0)
    R(g, hx, hy, 2, 2, '#8cc07a')
  }
  const [ex, ey] = at(9, 1)
  R(g, ex, ey, 1, 1, '#0a2238')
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
function ring(g, cx, cy, r, color, gap = 2, from = 0, to = Math.PI * 2) {
  g.fillStyle = color
  const n = Math.max(24, Math.round(r * 6))
  for (let k = 0; k <= n; k++) {
    if (k % (gap * 2) >= gap) continue
    const a = from + ((to - from) * k) / n
    g.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 1, 1)
  }
}

function tag(g, text, x, y, color) {
  const w = textWidth(text) + 4
  const left = Math.max(1, Math.min(AW - w - 1, Math.round(x - w / 2)))
  R(g, left, Math.round(y) - 1, w, 7, 'rgba(10, 30, 50, 0.78)')
  drawText(g, text, left + 2, y, color)
}
function banner(g, label) {
  const w = textWidth(label.text) + 8
  const x = Math.round(AW / 2 - w / 2)
  R(g, x, 6, w, 11, '#0a2238')
  R(g, x + 1, 7, w - 2, 9, label.bg || '#1d4f75')
  drawText(g, label.text, AW / 2, 9, label.color || '#ffffff', { center: true })
}

export function draw(g, view) {
  const { f, base, swim: s, now } = view
  const t = view.moving ? now : 0
  g.globalAlpha = 1
  g.drawImage(base, 0, 0)
  if (!view.reduced) {
    caustics ??= makeCaustics()
    g.drawImage(caustics[Math.floor(now * 6) % caustics.length], 0, 0)
  }
  // Rising bubbles.
  for (const [bx, by, ph] of f.bubbles) {
    const y = (((by - now * 14 - ph) % AH) + AH) % AH
    const x = bx + Math.sin(now * 2 + ph) * 2
    R(g, Math.round(x), Math.round(y), 2, 2, 'rgba(220, 250, 255, 0.5)')
    R(g, Math.round(x), Math.round(y), 1, 1, 'rgba(255, 255, 255, 0.8)')
  }
  for (const k of f.kelp) kelpBed(g, k, now, true)
  anemone(g, f.home, now)

  // Overlays to play by: the barracuda's beat, what it can see, the morays'
  // reach and the shoals' loops. Fainter once you're swimming.
  if (view.planning || view.live) {
    g.globalAlpha = view.planning ? 1 : 0.55
    for (let b = 0; b < f.barracudas.length; b++) {
      const beat = f.barracudas[b],
        c = s.cudas[b]
      dashes(g, [[beat.ax, beat.ay], [beat.bx, beat.by]], 'rgba(255, 210, 200, 0.55)', 0, 2, 3)
      const a = Math.atan2(c.dy, c.dx)
      ring(g, c.x, c.y, SENSE_R, 'rgba(255, 150, 140, 0.7)', 2, a - Math.PI / 2, a + Math.PI / 2)
    }
    for (const m of f.morays) ring(g, m.x, m.y, MORAY_R, 'rgba(200, 255, 140, 0.75)', 1)
    if (view.planning)
      for (const sh of f.shoals) {
        dashes(g, sh.loop.concat([sh.loop[0]]), 'rgba(230, 240, 255, 0.35)', 0, 1, 4)
      }
    g.globalAlpha = 1
  }

  // Lost fish waiting to be found.
  for (let i = 0; i < s.lost.length; i++) {
    const l = s.lost[i]
    if (l.found) continue
    const wag = Math.sin(now * 5 + i) * 1
    fish(g, l.x + 3, l.y, 1, 0, 5, PAL.minnow, PAL.minnowD, PAL.minnowL, wag)
    if (Math.floor(now * 2 + i) % 3 === 0) {
      R(g, Math.round(l.x), l.y - 7, 1, 3, '#ffffff')
      R(g, Math.round(l.x), l.y - 3, 1, 1, '#ffffff')
    }
  }
  for (const sh of f.shoals) shoal(g, sh, s.tick, now)
  if (f.turtle) turtle(g, f, s.tick, now, view.planning || view.live)

  // Where you're steering.
  const phase = Math.floor(now * 12)
  if (view.live && s.tx != null && s.fish[0].state !== 'home') {
    dashes(g, [[s.x, s.y], [s.tx, s.ty]], 'rgba(255, 224, 138, 0.55)', phase, 2, 3)
    R(g, Math.round(s.tx) - 1, Math.round(s.ty) - 1, 3, 3, '#ffe08a')
    R(g, Math.round(s.tx), Math.round(s.ty), 1, 1, '#0a2238')
  }

  // The line of minnows, tail first so the leader is on top.
  const tr = s.trail
  const last = tr.length / 2 - 1
  const line = s.fish.filter((m) => m.state === 'swim' || m.state === 'join').sort((a, b) => b.delay - a.delay)
  for (const m of line) {
    const k = Math.max(0, last - m.delay)
    let dx = 0,
      dy = -1
    if (m.id === 0 && m.state === 'swim' && k >= 2) {
      dx = s.x - tr[(k - 2) * 2]
      dy = s.y - tr[(k - 2) * 2 + 1]
    } else if (m.state === 'swim' && k >= 3) {
      dx = tr[k * 2] - tr[(k - 3) * 2]
      dy = tr[k * 2 + 1] - tr[(k - 3) * 2 + 1]
    }
    const d = Math.sqrt(dx * dx + dy * dy)
    if (d < 0.5) {
      dx = 0
      dy = -1
    } else {
      dx /= d
      dy /= d
    }
    const wag = Math.sin(t * 14 + m.id * 1.7) * 1.3
    fish(g, m.x, m.y, dx, dy, 5, PAL.minnow, PAL.minnowD, PAL.minnowL, wag)
    if (m.id === 0) R(g, Math.round(m.x - dx * 2 - dy), Math.round(m.y - dy * 2 + dx), 1, 1, '#ffffff')
  }
  // Fish safe at home, tucked into the anemone.
  const safe = s.fish.filter((m) => m.state === 'home')
  safe.forEach((m, i) => {
    const a = now * 1.5 + (i / Math.max(1, safe.length)) * Math.PI * 2
    fish(g, f.home.x + Math.cos(a) * 4, f.home.y + Math.sin(a) * 3, -Math.sin(a), Math.cos(a), 4, PAL.minnow, PAL.minnowD, PAL.minnowL, 0)
  })

  for (let k = 0; k < f.morays.length; k++) {
    const e = s.morays[k]
    moray(g, f.morays[k], e, s.fish.find((m) => m.id === e.prey), now)
  }
  for (const c of s.cudas) {
    barracuda(g, c, t)
    if (c.state === 'windup') drawText(g, '!', c.x, c.y - 10, '#ff4f5e', { outline: '#0a2238', center: true })
  }

  for (const b of bits) R(g, Math.round(b.x), Math.round(b.y), 1, 1, b.color)
  // A dart: a ring of water pushed out behind, then the wait to dart again.
  if (view.live && s.fish[0].state === 'swim') {
    const since = s.tick - s.darted
    if (since < 8) ring(g, s.x, s.y, 3 + since * 1.5, 'rgba(220, 250, 255, 0.8)', 1)
    if (s.cool > 0) {
      R(g, Math.round(s.x) - 5, Math.round(s.y) + 6, 10, 1, 'rgba(10, 34, 56, 0.7)')
      R(g, Math.round(s.x) - 5, Math.round(s.y) + 6, Math.round((s.cool / DART_COOL) * 10), 1, '#ffe08a')
    }
  }
  if (view.planning) {
    // Where you start from.
    ring(g, s.x, s.y, 9 + Math.round(Math.sin(now * 5) + 1), '#ffe08a', 2)
    tag(g, 'HOME', f.home.x, f.home.y + 12, '#ffb3f0')
  }
  for (const fl of floats) {
    g.globalAlpha = Math.min(1, fl.life * 2)
    drawText(g, fl.text, fl.x, fl.y, fl.color, { outline: '#0a2238', center: true })
  }
  g.globalAlpha = 1
  if (view.label) banner(g, view.label)
}

export { AW, AH, SHOAL_R }
