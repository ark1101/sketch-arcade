// Draws one frame. The sand, the water and the castle come from surface.js;
// this adds what's on top: flags, the builder and the crab, spray and flying
// sand, the plan's trenches and warnings, and the labels.
import { R, drawText, textWidth, h3, makeCanvas, ctx2d, hashStr } from './pixel.js'
import { PAL, bucket, spade } from './paint.js'
import { compose, peak } from './surface.js'
import { builder, flag, crab, gull, warn, spadeAt } from './sprites.js'
import { AW, AH, GW, GH, CELL, SEA_ROWS, TRENCH_R, idx } from './beach.js'

// ---------- things in the air ----------

let bits = [], // spray, crumbs, dust and bunting: { x, y, vx, vy, life, color, size, fall }
  floats = [], // words
  foam = new Float32Array(GW * GH), // where the sea has just been
  before = new Uint8Array(GW * GH),
  shake = 0

export function resetEffects() {
  bits = []
  floats = []
  foam.fill(0)
  before.fill(0)
  shake = 0
}
export function floatText(x, y, text, color = '#ffffff', life = 1.5) {
  // Never two on top of each other: the older ones move up.
  const w = textWidth(text)
  let top = y
  for (const f of floats.slice().reverse())
    if (Math.abs(f.x - x) < (w + textWidth(f.text)) / 2 + 2 && f.y > top - 9 && f.y < y + 9) top = f.y = top - 9
  floats.push({ x, y, text, color, life })
}
const throwBits = (n, at) => {
  for (let k = 0; k < n; k++) bits.push({ life: 0.4 + Math.random() * 0.4, size: 1, fall: 70, ...at(k) })
  if (bits.length > 260) bits = bits.slice(-260)
}
const wide = (v) => (Math.random() - 0.5) * v

// Water thrown up where a wave meets a wall.
export const splash = (x, y, big = 1) => throwBits(5 * big, () => ({ x: x + wide(5), y: y - 3, vx: wide(26), vy: -22 - Math.random() * 26 * big, color: Math.random() < 0.3 ? '#8fe3e2' : '#f4fbff' }))
export const crumbs = (x, y, n = 6) => throwBits(n, (k) => ({ x: x + wide(4), y: y - 4, vx: wide(34), vy: -12 - Math.random() * 22, color: k % 3 ? PAL.castle : PAL.castleD, size: k % 4 === 0 ? 2 : 1 }))
export function collapse(x, y) {
  throwBits(26, (k) => ({ x: x + wide(12), y: y - Math.random() * 12, vx: wide(44), vy: -14 - Math.random() * 30, life: 0.5 + Math.random() * 0.6, color: k % 3 ? PAL.castle : k % 2 ? PAL.castleD : PAL.castleTop, size: k % 3 === 0 ? 2 : 1 }))
  throwBits(14, () => ({ x: x + wide(10), y: y + 2, vx: wide(50), vy: -wide(6) - 5, life: 0.5 + Math.random() * 0.5, fall: 0, color: 'rgba(246, 228, 180, 0.7)', size: 2 }))
  shake = 0.45
}
const PARTY = ['#ffd36b', '#ff5d6c', '#7cf5c4', '#8fd0ff', '#ffffff']
export const bunting = (x, y) => throwBits(90, (k) => ({ x: x + wide(16), y: y - 8, vx: wide(110), vy: -50 - Math.random() * 70, life: 1.2 + Math.random() * 1.4, fall: 80, color: PARTY[k % PARTY.length], size: k % 3 ? 1 : 2, flutter: 1 }))
export const dig = (x, y) => throwBits(5, (k) => ({ x: x + wide(6), y, vx: wide(30), vy: -14 - Math.random() * 18, life: 0.25 + Math.random() * 0.25, color: k % 2 ? PAL.trenchD : PAL.heap }))

// Whether anything's still moving that a pause would leave hanging.
// Words from the last wave go when the next thing happens.
export const clearFloats = () => (floats = [])
export const busyAir = () => bits.length > 0 || floats.length > 0 || shake > 0

export function updateEffects(dt, view, loud) {
  const t = view.tide
  if (t.sea) {
    const fade = Math.exp(-dt * (loud ? 1.1 : 0.7))
    for (let i = 0; i < foam.length; i++) {
      if (before[i] && !t.sea[i]) foam[i] = 1
      else if (foam[i]) foam[i] = foam[i] < 0.03 ? 0 : foam[i] * fade
      before[i] = t.sea[i]
    }
    // Spray along the front of a wave as it runs up the sand.
    if (view.sea.rush > 0.5 && loud && !view.reduced)
      for (let k = 0; k < 4; k++) {
        const x = Math.floor(Math.random() * GW)
        let y = GH - 1
        while (y > 0 && t.sea[idx(x, y - 1)]) y--
        if (y < GH - SEA_ROWS) throwBits(1, () => ({ x: x * CELL + Math.random() * 4, y: y * CELL + 1, vx: wide(10), vy: -12 - Math.random() * 14, color: '#f4fbff' }))
      }
  }
  for (const p of bits) {
    p.x += (p.vx + (p.flutter ? Math.sin(p.life * 9 + p.vx) * 22 : 0)) * dt
    p.y += p.vy * dt
    p.vy += p.fall * dt
    if (p.flutter && p.vy > 26) p.vy = 26
    p.life -= dt
  }
  bits = bits.filter((p) => p.life > 0)
  for (const f of floats) {
    f.life -= dt
    f.y -= dt * 8
  }
  floats = floats.filter((f) => f.life > 0)
  shake = Math.max(0, shake - dt)
}

// ---------- the plan ----------

// A dashed line marching along a trench that's only planned.
function dashes(g, pts, color, phase, on, off) {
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

// The name of the line the wave will reach, out on the open beach, on the side
// away from the castle.
function nameReach(g, view) {
  const { reach, b } = view
  const col = b.cx < GW / 2 ? GW - 8 : 7
  let row = GH - SEA_ROWS
  while (row > 0 && reach[idx(col, row - 1)]) row--
  tag(g, 'WAVE ' + view.nextWave + ' REACHES', col * CELL + 2, row * CELL - 9, '#bfefff')
}

// A warning on each side of the castle that water's going to get to.
function warnings(g, view) {
  const box = view.b.castleBox
  const mx = (box.x0 + box.x1 + 1) * 2,
    my = (box.y0 + box.y1 + 1) * 2 - 6
  const at = { front: [mx, (box.y1 + 1) * CELL + 3], back: [mx, box.y0 * CELL - 14], left: [box.x0 * CELL - 5, my], right: [(box.x1 + 1) * CELL + 5, my] }
  const hop = view.reduced ? 0 : view.beat % 4 === 0 ? 1 : 0
  for (const side of view.warn) warn(g, at[side][0], at[side][1] - hop)
}

function pen(g, view) {
  const { cursor, pins } = view
  if (pins) for (const [x, y] of pins) R(g, x - 1, y - 1, 3, 3, PAL.ink), R(g, x, y, 1, 1, '#ffffff')
  if (cursor) {
    // A ring as wide as the trench, and the spade stood in it.
    const [cx, cy] = cursor
    for (let k = 0; k < 28; k++) {
      const a = (k / 28) * Math.PI * 2
      const lit = ((k + view.beat) >> 1) & 1
      R(g, Math.round(cx + Math.cos(a) * TRENCH_R), Math.round(cy + Math.sin(a) * TRENCH_R), 1, 1, lit ? '#ffffff' : PAL.ink)
    }
    spadeAt(g, cx, cy)
  }
  const end = view.stroke?.[view.stroke.length - 1]
  if (!end || view.left == null) return
  const out = view.left < 1
  tag(g, out ? 'NO SPADE LEFT' : Math.round(view.left) + ' LEFT', end[0], Math.max(4, end[1] - (view.touch ? 34 : cursor ? 26 : 17)), out ? '#ff9a8c' : '#ffe9b8')
}

// ---------- labels ----------

function tag(g, text, x, y, color) {
  const w = textWidth(text) + 6
  const left = Math.max(1, Math.min(AW - w - 1, Math.round(x - w / 2)))
  R(g, left, Math.round(y) - 2, w, 9, PAL.ink)
  R(g, left + 1, Math.round(y) - 1, w - 2, 7, '#16324a')
  drawText(g, text, left + 3, y, color)
}

function banner(g, label) {
  const w = textWidth(label.text) + 10
  const x = Math.round(AW / 2 - w / 2)
  R(g, x, 5, w, 13, PAL.ink)
  R(g, x + 1, 6, w - 2, 11, label.bg || '#1f4d6e')
  R(g, x + 1, 6, w - 2, 1, 'rgba(255, 255, 255, 0.2)')
  drawText(g, label.text, AW / 2, 9, label.color || '#ffffff', { center: true })
}

// Storm Thursday: a grey wash, slanting rain, and an arrow on the side the
// swell drives in from.
function storm(g, view) {
  const { b } = view
  R(g, 0, 0, AW, AH, 'rgba(40, 52, 72, 0.18)')
  if (!view.reduced) {
    g.fillStyle = 'rgba(224, 238, 250, 0.6)'
    const t = view.time
    for (let k = 0; k < 80; k++) {
      const x = (h3(k, 1, 5) * (AW + 40) + t * 70) % (AW + 40),
        y = (h3(k, 2, 5) * AH + t * 210) % AH
      const px = Math.round(b.storm.side > 0 ? AW - x : x)
      for (let j = 0; j < 4; j++) g.fillRect(px + (j >> 1) * (b.storm.side > 0 ? -1 : 1), Math.round(y) + j, 1, 1)
    }
  }
  const y = (GH - SEA_ROWS) * CELL - 4
  const x = b.storm.side > 0 ? AW - 26 : 26
  tag(g, 'SWELL', x, y, '#ffd36b')
  const ax = b.storm.side > 0 ? x - 22 : x + 22,
    d = -b.storm.side
  for (const [dx, dy, color] of [[0, 1, PAL.ink], [0, 0, '#ffd36b']]) {
    R(g, ax - 4 + dx, y + 2 + dy, 9, 1, color)
    for (let k = 1; k <= 3; k++) {
      R(g, ax + d * (4 - k) + dx, y + 2 - k + dy, 1, 1, color)
      R(g, ax + d * (4 - k) + dx, y + 2 + k + dy, 1, 1, color)
    }
  }
}

// ---------- on the beach ----------

const FLAGS = [
  ['#ff5d6c', '#a8322a'],
  ['#ffd36b', '#c99a35'],
  ['#5bb2ea', '#2a6fa0'],
  ['#7cf5c4', '#2f9d6b'],
]
// A pennant on every tower and the big flag on the keep, for as long as they
// stand. Lose more than a fifth of one and it leans; more still, and it's gone.
function flags(g, view) {
  const { b, tide: t, parts } = view
  const own = FLAGS[hashStr(b.builder) % FLAGS.length]
  const flap = view.reduced ? 0 : view.beat % 2
  for (const p of [0, 1, 4, 2, 3]) {
    if (parts[p] < 0.35) continue
    const top = peak(b, t, p)
    if (!top) continue
    const x = Math.round(top.x) - 1
    if (parts[p] >= 0.8) flag(g, x, top.y, p === 4 ? 13 : 7, p === 4 ? [PAL.bucket, PAL.bucketD] : own, flap, p === 4)
    else {
      // Leaning.
      for (let k = 0; k < 7; k++) R(g, x + Math.floor(k / 2), top.y - k + 1, 1, 1, PAL.fenceD)
      R(g, x + 3, top.y - 5, 3, 3, p === 4 ? PAL.bucketD : own[1])
    }
  }
}

// Who built it stands well back from the water, and takes it all to heart.
function audience(g, view) {
  const { b, tide: t } = view
  const under = view.plan || t
  const box = b.castleBox
  const away = b.stream[2][0] < b.cx ? 1 : -1
  let spot = null
  for (const [dx, dy] of [[9, -5], [-9, -5], [10, -9], [-10, -9], [12, -13], [-12, -13], [9, -17], [-9, -17]]) {
    const x = (dx * away > 0 ? box.x1 + Math.abs(dx) - 4 : box.x0 - Math.abs(dx) + 4) | 0,
      y = box.y0 + dy
    if (x < 2 || x > GW - 3 || b.rocks.some(([rx, ry, rr]) => Math.abs(rx - x) < rr + 2 && Math.abs(ry - y) < rr + 3)) continue
    let dry = true
    for (let yy = y - 1; yy <= y + 1; yy++) for (let xx = x - 1; xx <= x + 1; xx++) if (t.water[idx(xx, yy)] > 0.02 || under.trench[idx(xx, yy)] || under.heap[idx(xx, yy)] > 0) dry = false
    if (!dry) continue
    spot = [x * CELL + 2, y * CELL + 2]
    break
  }
  if (!spot) return
  const [x, y] = spot
  const jump = !view.reduced && ((view.mood === 'cheer' && view.beat % 2) || (view.mood === 'fret' && view.beat % 4 === 0)) ? 1 : 0
  R(g, x - 3, y + 1, 9, 2, 'rgba(90, 61, 30, 0.35)')
  g.drawImage(builder(b.builder, view.mood), x - 4, y - 11 - jump * (view.mood === 'cheer' ? 3 : 1))
}

function furniture(g, view) {
  const { b, tide: t } = view
  // Bucket and spade by the castle, on the side away from the stream.
  const box = b.castleBox
  const away = b.stream[2][0] < b.cx ? 1 : -1
  const clear = (s) => {
    const cx = s > 0 ? box.x1 + 3 : box.x0 - 3
    return !b.rocks.some(([rx, ry, rr]) => Math.abs(rx - cx) < rr + 3 && Math.abs(ry - box.y0 - 2) < rr + 4)
  }
  const side = clear(away) || !clear(-away) ? away : -away
  const bx = side > 0 ? (box.x1 + 3) * CELL : (box.x0 - 3) * CELL
  const by = (box.y0 + 2) * CELL
  const bc = idx(Math.max(0, Math.min(GW - 1, Math.floor(bx / CELL))), Math.floor(by / CELL))
  const under = view.plan || t
  bucket(g, bx, by, t.wet[bc] > 0.5 || under.trench[bc] || under.heap[bc] > 0)
  spade(g, bx + side * 7, by + 2)
}

// A crab scuttling sideways just above the waterline.
function scuttle(g, view) {
  const { b, tide: t } = view
  const k = (view.time * 0.16) % 2
  const x = Math.round((b.cx < GW / 2 ? AW - 80 : 20) + (k < 1 ? k : 2 - k) * 60)
  let row = GH - SEA_ROWS
  const col = Math.max(0, Math.min(GW - 1, x >> 2))
  if (t.sea) while (row > 0 && t.sea[idx(col, row - 1)]) row--
  // It keeps out of trenches and off walls.
  const under = view.plan || t
  const i = idx(col, Math.max(0, row - 2))
  if (under.trench[i] || under.heap[i] > 0) return
  crab(g, x, row * CELL - 6, view.beat % 2)
}

function gulls(g, view) {
  const t = view.time * 14
  for (let k = 0; k < 2; k++) {
    const x = ((t * (1 + k * 0.3) + k * 170) % (AW + 80)) - 40
    if (x < -8 || x > AW + 8) continue
    const y = 40 + k * 16 + Math.sin(view.time * 0.7 + k * 2) * 5
    gull(g, Math.round(x), Math.round(y), (view.beat >> 1) % 3 === k)
  }
}

// ---------- a frame ----------

let frame = null
export function draw(g, view) {
  if (!frame) {
    const c = makeCanvas(AW, AH)
    const ctx = ctx2d(c)
    const img = ctx.createImageData(AW, AH)
    frame = { c, ctx, img, buf: new Uint32Array(img.data.buffer) }
  }
  const { b } = view
  compose(frame.buf, b, { ...view, foam })
  frame.ctx.putImageData(frame.img, 0, 0)
  g.globalAlpha = 1
  g.drawImage(frame.c, 0, 0)

  const march = view.reduced ? 0 : view.beat * 2
  if (view.drafts) for (const d of view.drafts) dashes(g, d, 'rgba(255, 255, 255, 0.8)', march, 3, 3)
  if (view.stroke?.length > 1) dashes(g, view.stroke, '#ffffff', march, 4, 2)

  flags(g, view)
  furniture(g, view)
  audience(g, view)
  scuttle(g, view)

  for (const p of bits) R(g, Math.round(p.x), Math.round(p.y), p.size, p.size, p.color)

  if (b.storm) storm(g, view)
  else gulls(g, view)
  if (view.reach) nameReach(g, view)
  if (view.warn) warnings(g, view)
  if (view.flagged) tag(g, view.flagged.text, view.flagged.x, view.flagged.y, view.flagged.color)
  pen(g, view)
  for (const f of floats) {
    g.globalAlpha = f.life < 0.3 ? 0.5 : 1
    drawText(g, f.text, Math.max(textWidth(f.text) / 2 + 2, Math.min(AW - textWidth(f.text) / 2 - 2, f.x)), f.y, f.color, { outline: '#10283c', center: true })
  }
  g.globalAlpha = 1
  if (view.label) banner(g, view.label)
  if (shake > 0 && !view.reduced) {
    const s = Math.ceil(shake * 4)
    g.drawImage(g.canvas, 0, 0, AW, AH, h3(view.frame, 1) < 0.5 ? s : -s, h3(view.frame, 2) < 0.5 ? 1 : -1, AW, AH)
  }
}
