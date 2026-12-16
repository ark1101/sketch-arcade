// Draws one frame: the town, the lamps and the lamplighter, then the night
// over it all with holes where the light is, then what the wind is about to
// do, and the animations of the turn just taken.
import { R, drawText, textWidth, clamp, lerp, makeCanvas, ctx2d } from './pixel.js'
import { PAL, lampPost, lamplighter, lightPool, chevrons, rainCloud, tileCenter, px, py } from './paint.js'
import { AW, AH, TILE, DIRS } from './town.js'

let puffs = [],
  floats = [],
  dark = null,
  dg = null

export function resetEffects() {
  puffs = []
  floats = []
}
export function floatText(x, y, text, color = '#ffffff') {
  floats.push({ x, y, text, color, life: 1.2 })
}
export function puff(x, y) {
  for (let k = 0; k < 7; k++) puffs.push({ x: x + (Math.random() - 0.5) * 4, y: y + (Math.random() - 0.5) * 3, vx: (Math.random() - 0.5) * 10, vy: -6 - Math.random() * 8, life: 0.6 + Math.random() * 0.4 })
}
export function sparkle(x, y) {
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2
    puffs.push({ x, y, vx: Math.cos(a) * 18, vy: Math.sin(a) * 18, life: 0.35, spark: true })
  }
}

export function updateEffects(dt) {
  for (const p of puffs) {
    p.life -= dt
    p.x += p.vx * dt
    p.y += p.vy * dt
    if (!p.spark) p.vx *= 0.92
  }
  puffs = puffs.filter((p) => p.life > 0).slice(-160)
  for (const f of floats) {
    f.life -= dt
    f.y -= dt * 10
  }
  floats = floats.filter((f) => f.life > 0)
}

// How dark it is at turn t: dusk, deep night, then the grey before dawn.
const SKY = [
  [0, [30, 30, 80], 0.5],
  [6, [10, 14, 40], 0.8],
  [29, [6, 10, 30], 0.84],
  [36, [70, 46, 86], 0.48],
]
export function skyAt(t) {
  for (let k = 1; k < SKY.length; k++) {
    const [t1, c1, a1] = SKY[k]
    if (t <= t1) {
      const [t0, c0, a0] = SKY[k - 1]
      const u = clamp((t - t0) / (t1 - t0), 0, 1)
      return { rgb: c0.map((v, i) => Math.round(lerp(v, c1[i], u))), a: lerp(a0, a1, u) }
    }
  }
  const [, c, a] = SKY[SKY.length - 1]
  return { rgb: c, a }
}

const lampTop = (cx, cy) => cy + 7 - 20

export function draw(g, view) {
  const { town, ground, now, lit, me } = view
  g.globalCompositeOperation = 'source-over'
  g.globalAlpha = 1
  g.drawImage(ground, 0, 0)

  // Lamps and the lamplighter, back to front.
  const items = town.lamps.map(([x, y], i) => {
    const [cx, cy] = tileCenter(x, y)
    return { y: cy + 7, draw: () => lampPost(g, cx, cy, !!lit[i], now) }
  })
  const [hx, hy] = me.at
  items.push({ y: hy + 7, draw: () => (view.tip = lamplighter(g, hx, hy, me.face, me.step, now, me.shield)) })
  items.sort((a, b) => a.y - b.y)
  for (const it of items) it.draw()

  // The night, with light cut out of it.
  dark ??= makeCanvas(AW, AH)
  dg ??= ctx2d(dark)
  const sky = skyAt(view.t)
  dg.globalCompositeOperation = 'source-over'
  dg.clearRect(0, 0, AW, AH)
  dg.fillStyle = `rgba(${sky.rgb.join(',')},${sky.a.toFixed(3)})`
  dg.fillRect(0, 0, AW, AH)
  dg.globalCompositeOperation = 'destination-out'
  const pool = lightPool(30),
    small = lightPool(15)
  town.lamps.forEach(([x, y], i) => {
    if (!lit[i]) return
    const [cx, cy] = tileCenter(x, y)
    dg.drawImage(pool, cx - 30, cy - 34)
  })
  if (view.tip) dg.drawImage(small, view.tip[0] - 15, view.tip[1] - 9)
  g.drawImage(dark, 0, 0)

  // Warm light where the lamps burn.
  g.globalCompositeOperation = 'lighter'
  g.globalAlpha = 0.16
  town.lamps.forEach(([x, y], i) => {
    if (!lit[i]) return
    const [cx, cy] = tileCenter(x, y)
    g.drawImage(warmPool(), cx - 22, cy - 28)
  })
  g.globalAlpha = 1
  g.globalCompositeOperation = 'source-over'

  // Dark lanterns stay findable in the dark.
  town.lamps.forEach(([x, y], i) => {
    if (lit[i]) return
    const [cx, cy] = tileCenter(x, y)
    const top = lampTop(cx, cy)
    R(g, cx - 2, top + 1, 4, 4, 'rgba(120,135,170,0.35)')
  })

  if (view.overlays) overlays(g, view)
  if (view.anim) animation(g, view.anim, now)

  for (const p of puffs) {
    g.globalAlpha = clamp(p.life * 1.6, 0, 0.9)
    R(g, Math.round(p.x), Math.round(p.y), p.spark ? 1 : 2, p.spark ? 1 : 2, p.spark ? '#fff2b8' : '#8a90a8')
  }
  g.globalAlpha = 1
  for (const f of floats) {
    g.globalAlpha = clamp(f.life * 1.6, 0, 1)
    drawText(g, f.text, f.x, f.y, f.color, { outline: PAL.ink, center: true })
  }
  g.globalAlpha = 1
  if (view.label) banner(g, view.label)
}

let warm = null
function warmPool() {
  if (warm) return warm
  warm = makeCanvas(44, 44)
  const w = ctx2d(warm)
  for (let y = 0; y < 44; y++)
    for (let x = 0; x < 44; x++) {
      const d = Math.hypot(x + 0.5 - 22, y + 0.5 - 22) / 22
      if (d < 1) R(w, x, y, 1, 1, `rgba(255,190,90,${(1 - d).toFixed(2)})`)
    }
  return warm
}

function dashes(g, cells, from, now, color) {
  if (!cells.length) return
  const [dx, dy] = DIRS[{ w: 'e', e: 'w', n: 's', s: 'n' }[from]]
  const phase = Math.floor(now * 14)
  for (const [x, y] of cells) {
    const [cx, cy] = tileCenter(x, y)
    for (let s = -TILE / 2; s < TILE / 2; s++) {
      const k = (dx || dy) > 0 ? s : -s
      if ((((k - phase) % 7) + 7) % 7 > 2) continue
      const off = dx ? 3 : 3
      R(g, Math.round(cx + dx * s + (dy ? off : 0)), Math.round(cy + dy * s + (dx ? -off : 0)), 1, 1, color)
      R(g, Math.round(cx + dx * s - (dy ? off : 0)), Math.round(cy + dy * s + (dx ? off : 0)), 1, 1, color)
    }
  }
}

function overlays(g, view) {
  const { town, now } = view
  // The turn after next: dim arrows and a ghost of the rain.
  for (const gst of view.later || []) chevrons(g, gst.from, gst.i, now, false)
  for (const s of view.laterRain || []) rainCloud(g, px(s[0]), py(s[1]), 2, 2, now, true)
  // The coming turn: bright arrows, the gust's path as far as it'll get, and
  // the lamps it'll put out.
  for (const s of view.nextRain || []) rainCloud(g, px(s[0]), py(s[1]), 2, 2, now, false)
  if (view.threat) {
    for (const gst of view.threat.gusts) {
      chevrons(g, gst.from, gst.i, now, true)
      dashes(g, gst.cells, gst.from, now, 'rgba(191,230,255,0.55)')
      if (gst.by === 'you') shieldMark(g, view.me.at, gst.from, now)
    }
    for (const i of view.threat.out) {
      const [cx, cy] = tileCenter(...town.lamps[i])
      danger(g, cx, lampTop(cx, cy), now)
    }
  }
  // Where she can step.
  if (view.moves)
    for (const [x, y, m] of view.moves) {
      const hover = view.hover && view.hover[0] === x && view.hover[1] === y
      corners(g, px(x), py(y), hover ? '#fff2b8' : 'rgba(255,242,184,0.4)', hover ? 4 : 2, m === 'z')
    }
}

function corners(g, x0, y0, col, len, inset) {
  const a = inset ? 3 : 1,
    b = TILE - 1 - a
  for (const [x, y, sx, sy] of [[a, a, 1, 1], [b, a, -1, 1], [a, b, 1, -1], [b, b, -1, -1]]) {
    R(g, x0 + x + (sx < 0 ? -len + 1 : 0), y0 + y, len, 1, col)
    R(g, x0 + x, y0 + y + (sy < 0 ? -len + 1 : 0), 1, len, col)
  }
}

function danger(g, cx, top, now) {
  const on = Math.floor(now * 4) % 2
  const col = on ? PAL.wind : '#6fa0c8'
  R(g, cx - 5, top - 2, 3, 1, col)
  R(g, cx - 5, top - 2, 1, 3, col)
  R(g, cx + 3, top - 2, 3, 1, col)
  R(g, cx + 5, top - 2, 1, 3, col)
  R(g, cx - 5, top + 8, 3, 1, col)
  R(g, cx - 5, top + 6, 1, 3, col)
  R(g, cx + 3, top + 8, 3, 1, col)
  R(g, cx + 5, top + 6, 1, 3, col)
}

// A bright arc on the windward side of her: the gust breaks here.
function shieldMark(g, [x, y], from, now) {
  const [dx, dy] = { w: [-1, 0], e: [1, 0], n: [0, -1], s: [0, 1] }[from]
  const col = Math.floor(now * 5) % 2 ? '#ffffff' : PAL.wind
  const cx = Math.round(x + dx * 10),
    cy = Math.round(y - 3 + dy * 12)
  for (let k = -4; k <= 4; k++) {
    const bend = Math.abs(k) > 2 ? 1 : 0
    if (dx) R(g, cx - dx * bend, cy + k, 1, 1, col)
    else R(g, cx + k, cy - dy * bend, 1, 1, col)
  }
}

// The turn's gusts sweeping in, each as far as it got.
function animation(g, anim, now) {
  for (const s of anim.streaks) {
    const p = s.progress
    if (p <= 0 || p >= 1.4) continue
    const head = clamp(p, 0, 1) * s.len
    const tail = Math.max(0, head - 26 - p * 6)
    g.globalAlpha = clamp(1.4 - p, 0, 1)
    for (let d = tail; d < head; d += 1) {
      const x = s.x0 + s.dx * d,
        y = s.y0 + s.dy * d
      const wob = Math.round(Math.sin(d * 0.35 + now * 20) * 2)
      R(g, Math.round(x + (s.dy ? wob : 0)), Math.round(y + (s.dx ? wob : 0)), 1, 1, d > head - 4 ? '#ffffff' : PAL.wind)
      if ((d | 0) % 5 === 0) R(g, Math.round(x + (s.dy ? -wob : 0)), Math.round(y + (s.dx ? -wob - 3 : 0)), 1, 1, 'rgba(191,230,255,0.6)')
    }
    g.globalAlpha = 1
  }
}

function banner(g, label) {
  const w = textWidth(label.text) + 8
  const x = Math.round(AW / 2 - w / 2)
  R(g, x, 5, w, 11, PAL.ink)
  R(g, x + 1, 6, w - 2, 9, label.bg || '#26304f')
  drawText(g, label.text, AW / 2, 8, label.color || '#ffffff', { center: true })
}

