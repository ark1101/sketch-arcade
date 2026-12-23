// What happens for a moment and is gone: words that float up, sparks, rings in
// the water, hearts at home, bones after a gulp, the jolt that goes with it.
// None of it touches the swim.
import { R, drawText, textWidth, clamp } from './pixel.js'
import { heart, bones, INK } from './sprites.js'
import { AW, AH } from './reef.js'

let floats = [],
  bits = [],
  rings = [],
  jolt = 0,
  still = false

// Someone who'd rather things didn't move gets the words and rings, no jolt.
export const calm = (on) => (still = on)

export function resetEffects() {
  floats = []
  bits = []
  rings = []
  jolt = 0
}
export const busy = () => floats.length + bits.length + rings.length > 0 || jolt > 0

export function floatText(x, y, text, color = '#ffffff') {
  // Two at once stack up instead of landing on each other.
  for (const f of floats) if (Math.abs(f.x - x) < 40 && Math.abs(f.y - y) < 8) y = f.y + 8
  floats.push({ x, y, text, color, life: 1.4 })
}
export function burst(x, y, color, n = 8, speed = 26) {
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + k
    const v = speed * (0.6 + ((k * 7) % 5) / 8)
    bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, color, life: 0.4 + ((k * 3) % 4) / 10, size: k % 3 ? 1 : 2 })
  }
}
export const ripple = (x, y, from, to, color, life = 0.45) => rings.push({ x, y, from, to, color, life, all: life })

// A lost fish's bubble bursts as it joins the line.
export function popBubble(x, y) {
  ripple(x, y, 7, 15, '#d8fbff', 0.35)
  burst(x, y, '#d8fbff', 10, 38)
}
export function gulp(x, y) {
  jolt = 0.35
  ripple(x, y, 3, 20, '#ff4f5e', 0.5)
  burst(x, y, '#ff4f5e', 8, 30)
  burst(x, y, '#ffffff', 6, 18)
  bits.push({ x, y, vx: 0, vy: -9, life: 1.5, kind: 'bones' })
}
export function welcome(x, y) {
  ripple(x, y, 6, 24, '#ffc4f3', 0.6)
  for (let k = 0; k < 5; k++) bits.push({ x: x + (k - 2) * 5, y, vx: (k - 2) * 7, vy: -14 - ((k * 5) % 4) * 4, life: 0.9 + (k % 3) * 0.2, kind: 'heart' })
}
export function bubbleAt(x, y, n = 1) {
  for (let k = 0; k < n; k++) bits.push({ x: x + ((k * 5) % 3) - 1, y: y + ((k * 3) % 3) - 1, vx: ((k * 7) % 5) - 2, vy: -10 - k * 2, color: 'rgba(216, 250, 255, 0.75)', life: 0.6 + k * 0.05, size: 1 + (k % 2) })
}

export function updateEffects(dt) {
  jolt = Math.max(0, jolt - dt)
  for (const b of bits) {
    b.x += b.vx * dt
    b.y += b.vy * dt
    b.vx *= 1 - 3.5 * dt
    if (!b.kind) b.vy *= 1 - 3.5 * dt
    b.life -= dt
  }
  bits = bits.filter((b) => b.life > 0).slice(-160)
  for (const r of rings) r.life -= dt
  rings = rings.filter((r) => r.life > 0)
  for (const f of floats) {
    f.life -= dt
    f.y -= dt * 9
  }
  floats = floats.filter((f) => f.life > 0)
}

// How far the picture is knocked, in whole pixels.
export function shove(now) {
  if (still || jolt <= 0) return [0, 0]
  const n = Math.ceil(jolt * 7)
  const k = Math.floor(now * 30) % 4
  return [[n, 0], [-n, 1], [0, -n], [-1, n]][k]
}

export function drawEffects(g, hoop) {
  for (const r of rings) {
    const t = 1 - r.life / r.all
    g.globalAlpha = Math.min(1, (r.life / r.all) * 1.6)
    hoop(g, r.x, r.y, r.from + (r.to - r.from) * (1 - (1 - t) ** 2), r.color)
  }
  g.globalAlpha = 1
  for (const b of bits) {
    if (b.kind) {
      if (b.life < 0.3 && Math.floor(b.life * 20) % 2) continue
      ;(b.kind === 'heart' ? heart : bones)(g, b.x, b.y)
    } else R(g, Math.round(b.x), Math.round(b.y), b.size || 1, b.size || 1, b.color)
  }
}
export function drawWords(g) {
  for (const f of floats) {
    if (f.life < 0.25 && Math.floor(f.life * 24) % 2) continue
    // Kept inside the picture, whatever's at the edge.
    const half = textWidth(f.text) / 2 + 2
    drawText(g, f.text, clamp(f.x, half, AW - half), clamp(f.y, 3, AH - 8), f.color, { outline: INK, center: true })
  }
}
