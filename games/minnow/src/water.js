// The life in the water, all of it scenery: light rippling over the bottom,
// shafts of sun leaning in from the shallows, plankton drifting at two depths,
// bubbles, and kelp swaying in its beds. It stays pale, slow and behind the
// fish. Each part is drawn once into a few frames and only copied after that.
import { R, makeCanvas, ctx2d, h3, dither } from './pixel.js'
import { PAL } from './paint.js'
import { AW, AH } from './reef.js'

// ---------- light on the bottom ----------

const RIPPLES = 12
const TW = 80,
  TH = 76
const nets = []

// One frame of a net of light that tiles across the reef and loops: the lines
// halfway between a dozen points, each going round a small circle. It fades out
// with depth, a pixel at a time.
const KNOTS = Array.from({ length: 11 }, (_, i) => ({ x: h3(i, 21, 3) * TW, y: h3(i, 22, 3) * TH, r: 3 + h3(i, 23, 3) * 5, ph: h3(i, 24, 3) * Math.PI * 2 }))
function net(k) {
  const t = (k / RIPPLES) * Math.PI * 2
  const at = KNOTS.map((p) => [p.x + Math.cos(t + p.ph) * p.r, p.y + Math.sin(t + p.ph) * p.r])
  const tile = new Uint8Array(TW * TH)
  for (let y = 0; y < TH; y++)
    for (let x = 0; x < TW; x++) {
      let one = 1e9,
        two = 1e9
      for (const [px, py] of at) {
        const dx = ((((x - px + TW / 2) % TW) + TW) % TW) - TW / 2,
          dy = ((((y - py + TH / 2) % TH) + TH) % TH) - TH / 2
        const d = Math.sqrt(dx * dx + dy * dy * 1.6)
        if (d < one) [one, two] = [d, one]
        else if (d < two) two = d
      }
      tile[y * TW + x] = two - one < 1.5 ? 1 : 0
    }
  const c = makeCanvas(AW, AH)
  const g = ctx2d(c)
  for (let y = 0; y < AH; y++) {
    const lit = 1.05 - (y / AH) * 1.05
    g.fillStyle = `rgba(225, 255, 250, ${(0.08 + 0.13 * (1 - y / AH)).toFixed(3)})`
    for (let x = 0; x < AW; x++) if (tile[(y % TH) * TW + (x % TW)] && dither(x, y) < lit) g.fillRect(x, y, 1, 1)
  }
  return c
}
export function ripples(g, now) {
  const k = Math.floor(now * 5) % RIPPLES
  // One new frame a draw at most, so starting up never stalls.
  nets[k] ??= net(k)
  g.drawImage(nets[k], 0, 0)
}

// ---------- shafts of sun ----------

let shafts = null
const LEAN = 0.42
function makeShafts() {
  return [0, 1].map((n) => {
    const w = AW + 60
    const c = makeCanvas(w, AH)
    const g = ctx2d(c)
    g.fillStyle = 'rgba(235, 255, 245, 0.075)'
    for (let y = 0; y < 230; y++)
      for (let x = 0; x < w; x++) {
        const s = (x + y * LEAN) / 26 + n * 7
        const i = Math.floor(s),
          t = s - i
        // Each shaft has its own width and strength.
        const on = h3(i, n, 77)
        const beam = on > 0.45 ? Math.max(0, 1 - Math.abs(t - 0.5) / (0.16 + on * 0.24)) : 0
        if (beam * (1 - y / 230) * 1.5 > dither(x, y)) g.fillRect(x, y, 1, 1)
      }
    return c
  })
}
export function sun(g, now) {
  shafts ??= makeShafts()
  shafts.forEach((c, n) => {
    g.globalAlpha = 0.55 + 0.45 * Math.sin(now * (n ? 0.5 : 0.37) + n * 2)
    g.drawImage(c, Math.round(-30 + Math.sin(now * 0.11 + n * 3) * 24), 0)
  })
  g.globalAlpha = 1
}

// ---------- specks and bubbles ----------

const SPECKS = Array.from({ length: 44 }, (_, i) => ({ x: h3(i, 1, 5) * AW, y: h3(i, 2, 5) * AH, near: i % 3 === 0, ph: h3(i, 3, 5) * 6 }))
export function plankton(g, now) {
  for (const s of SPECKS) {
    // The near ones drift faster and sway wider.
    const v = s.near ? 5 : 2
    const x = (((s.x + now * v + Math.sin(now * 0.7 + s.ph) * v) % AW) + AW) % AW
    const y = (((s.y - now * v * 0.4 + Math.cos(now * 0.5 + s.ph) * v) % AH) + AH) % AH
    R(g, Math.round(x), Math.round(y), 1, 1, s.near ? 'rgba(220, 255, 240, 0.5)' : 'rgba(190, 235, 240, 0.28)')
  }
}
export function rising(g, f, now) {
  for (const [bx, by, ph] of f.bubbles) {
    const y = (((by - now * 14 - ph) % AH) + AH) % AH
    const x = Math.round(bx + Math.sin(now * 2 + ph) * 2)
    R(g, x, Math.round(y), 2, 2, 'rgba(200, 244, 255, 0.35)')
    R(g, x, Math.round(y), 1, 1, 'rgba(255, 255, 255, 0.7)')
  }
}

// ---------- kelp ----------

const SWAYS = 8
const beds = new WeakMap()

// A bed's blades, half of them behind anything swimming there and a few in
// front. The dark patch under them is exactly as wide as the bed hides.
function growBed(k) {
  const w = k.r * 2 + 14,
    h = k.r * 2 + 22
  const ox = k.r + 7,
    oy = k.r + 18
  const blades = Array.from({ length: Math.round(k.r * 1.7) }, (_, b) => {
    const a = h3(k.x, b, 1) * Math.PI * 2,
      rr = Math.sqrt(h3(k.y, b, 2)) * k.r * 0.92
    return { x: Math.cos(a) * rr, y: Math.sin(a) * rr, len: 9 + Math.floor(h3(b, k.x, 3) * 7), ph: h3(b, k.y, 4) * 6, front: b % 4 === 0 }
  }).sort((a, b) => a.y - b.y)
  const frame = (front, n) => {
    const c = makeCanvas(w, h)
    const g = ctx2d(c)
    if (!front)
      for (let y = -k.r; y <= k.r; y++)
        for (let x = -k.r; x <= k.r; x++) {
          const d = (x * x + y * y) / (k.r * k.r)
          if (d < 1 && dither(k.x + x, k.y + y) < 1.35 - d * 0.75) R(g, ox + x, oy + y, 1, 1, 'rgba(8, 52, 54, 0.62)')
        }
    for (const b of blades) {
      if (b.front !== front) continue
      for (let i = 0; i < b.len; i++) {
        const sway = Math.sin((n / SWAYS) * Math.PI * 2 + b.ph + i * 0.35) * (i / b.len) * 2.6
        const x = Math.round(ox + b.x + sway),
          y = Math.round(oy + b.y - i + 3)
        const tip = i > b.len - 4
        R(g, x, y, tip ? 1 : 2, 1, tip ? PAL.kelpL : PAL.kelp)
        R(g, x + (tip ? 1 : 2), y, 1, 1, PAL.kelpD)
        if (i % 4 === 2 && !tip) R(g, x + (i % 8 === 2 ? 3 : -1), y, 1, 1, PAL.kelp) // a leaf
      }
    }
    return c
  }
  return { ox, oy, back: Array.from({ length: SWAYS }, (_, n) => frame(false, n)), front: Array.from({ length: SWAYS }, (_, n) => frame(true, n)) }
}
export function kelp(g, k, now, front) {
  let b = beds.get(k)
  if (!b) beds.set(k, (b = growBed(k)))
  const n = Math.floor(now * 3 + k.x) % SWAYS
  g.drawImage((front ? b.front : b.back)[n], k.x - b.ox, k.y - b.oy)
}
