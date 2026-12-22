// The reef's animals as little pictures. Each is a shape written in its own
// terms (how far back from the nose, how far to the side), turned to one of 32
// headings and baked once with a dark outline, so a fish looks the same and
// stays crisp whichever way it swims.
import { R, makeCanvas, ctx2d, rgb } from './pixel.js'
import { PAL } from './paint.js'
import { BIG } from '../../../arcade/lib/pixel.js'

export const INK = '#06182c'
const TURNS = 32
const WAGS = [-1, 0, 1, 0]

// A small fish, 12 long from nose to tail at full size, with its middle a
// little behind where the game says it is.
const littleFish = (size, body, dark, light, bands) => (u, v, wag) => {
  const a = u / size + 3.5 // 0 at the nose, 12 at the tip of the tail
  if (a < -0.2 || a > 12) return null
  const w = Math.abs(v / size - wag * (a / 12) ** 2 * 2.6)
  const half = a < 8.4 ? 3.1 * Math.sqrt(Math.sin(Math.PI * Math.min(1, (a + 0.6) / 9.6))) : 0.9 + (a - 8.4) * 0.75
  if (a > 4.6 && a < 6.4 && w > half && w < half + 1.5) return dark // a fin each side
  if (w > half) return null
  if (a > 1.2 && a < 2.7 && w > 1 && w < 2.4) return INK
  if (bands.some(([from, to]) => a >= from && a < to)) return '#ffffff'
  if (a > 8.4) return a > 10.6 ? light : body
  return w > half - 0.8 ? dark : w < 0.9 ? light : body
}

// The barracuda: a long bar of muscle, red eyes, and jaws that open.
const cudaShape =
  ({ open = false, tired = false, coil = 0 }) =>
  (u, v, wag) => {
    const a = u + 3
    if (a < 0 || a > 29) return null
    const bend = wag * (a / 29) ** 2 * 3 + coil * Math.sin((a / 29) * Math.PI * 2) * 2.4
    const s = v - bend,
      w = Math.abs(s)
    let half = a < 9 ? 0.8 + a * 0.26 : a < 18 ? 3.1 : a < 24 ? 3.1 - (a - 18) * 0.35 : 1 + (a - 24) * 0.85
    if (a >= 24 && w < (a - 25) * 0.7) return null // the fork in its tail
    if (open && a < 6) {
      // Jaws apart, with teeth.
      if (w < (6 - a) * 0.5) return a < 1 ? null : '#8c1f2f'
      half += 1.1
      if (w < (6 - a) * 0.5 + 1 && Math.round(a) % 2) return '#ffffff'
    }
    if (a > 11 && a < 15 && w > half && w < half + 2.6 - (a - 11) * 0.5) return tired ? '#4d5f70' : PAL.cudaD
    if (w > half) return null
    const body = tired ? '#7d92a3' : PAL.cuda,
      dark = tired ? '#566a7c' : PAL.cudaD,
      light = tired ? '#94a8b7' : PAL.cudaL
    if (!open && a < 4.5 && w < 0.5) return dark
    if (a > 5.4 && a < 7.4 && w > 1) return tired ? INK : '#ff3b4e'
    if (a > 23) return dark
    if (a > 8 && a < 22 && w < 1.8 && Math.round(a) % 4 < 2) return dark
    return w > half - 1 ? light : body
  }

const silverFish = (u, v, wag) => {
  const a = u + 3
  const s = v - wag * (a / 8) ** 2
  if (a < 0 || a > 8) return null
  const half = a < 5.6 ? 1.9 * Math.sqrt(Math.sin((Math.PI * (a + 0.7)) / 6.9)) : 0.5 + (a - 5.6) * 0.8
  if (Math.abs(s) > half) return null
  if (a > 0.8 && a < 2 && Math.abs(s) > 0.5) return INK
  return a > 5.6 ? '#6f97b4' : s > 0.6 ? '#7ba3bf' : s < -0.6 ? '#e6f3fa' : '#b3d0e0'
}

const KINDS = {
  // You: the brightest thing in the water, two white bands and a pale edge.
  you: { reach: 11, shape: littleFish(1.05, '#ff8f1f', '#d95f12', '#ffb94d', [[3.1, 4.4], [6.8, 7.8]]), edge: '#fff4cf' },
  // The rest of the family: smaller and yellower.
  kin: { reach: 9, shape: littleFish(0.7, PAL.minnow, PAL.minnowD, PAL.minnowL, [[3.2, 4.6]]) },
  kinLead: { reach: 10, shape: littleFish(0.86, PAL.minnow, PAL.minnowD, PAL.minnowL, [[3.2, 4.6]]), edge: '#fff4cf' },
  cuda: { reach: 29, shape: cudaShape({}) },
  cudaOpen: { reach: 29, shape: cudaShape({ open: true, coil: 1 }) },
  cudaLunge: { reach: 29, shape: cudaShape({ open: true }) },
  cudaTired: { reach: 29, shape: cudaShape({ tired: true }) },
  silver: { reach: 7, shape: silverFish, plain: true },
}

// Hidden, a fish is as dim as the kelp it's in, with a green edge.
const mix = (a, b, t) => {
  const p = rgb(a),
    q = rgb(b)
  return `rgb(${p.map((v, i) => Math.round(v + (q[i] - v) * t)).join(', ')})`
}
const dim = (shape) => (u, v, wag) => {
  const col = shape(u, v, wag)
  return col && col !== INK ? mix(col, '#1c6f68', 0.42) : col
}
for (const k of ['you', 'kin', 'kinLead']) KINDS[k + 'Hid'] = { ...KINDS[k], shape: dim(KINDS[k].shape), edge: '#9dffd8' }

export const turnOf = (dx, dy) => (Math.round((Math.atan2(dy, dx) / (Math.PI * 2)) * TURNS) + TURNS) % TURNS

const baked = new Map()
function bake(kind, turn, frame) {
  const key = kind + '/' + turn + '/' + frame
  let b = baked.get(key)
  if (b) return b
  const { reach, shape, edge, plain } = KINDS[kind]
  const r = reach + 3,
    n = r * 2 + 1
  const a = (turn / TURNS) * Math.PI * 2
  const dx = Math.cos(a),
    dy = Math.sin(a)
  const cells = new Array(n * n).fill(null)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const px = x - r,
        py = y - r
      cells[y * n + x] = shape(-(px * dx + py * dy), py * dx - px * dy, WAGS[frame])
    }
  const rim = (colour) => {
    const was = cells.slice()
    for (let y = 1; y < n - 1; y++)
      for (let x = 1; x < n - 1; x++) {
        const i = y * n + x
        if (!was[i] && (was[i - 1] || was[i + 1] || was[i - n] || was[i + n])) cells[i] = colour
      }
  }
  if (edge) rim(edge)
  if (!plain) rim(INK)
  const c = makeCanvas(n, n),
    sh = makeCanvas(n, n)
  const g = ctx2d(c),
    gs = ctx2d(sh)
  cells.forEach((col, i) => {
    if (!col) return
    R(g, i % n, Math.floor(i / n), 1, 1, col)
    R(gs, i % n, Math.floor(i / n), 1, 1, 'rgba(3, 18, 38, 0.3)')
  })
  b = { c, sh, r }
  baked.set(key, b)
  return b
}

const wagFrame = (wag) => ((Math.floor(wag) % 4) + 4) % 4

// Draws one with its game position at (x, y), facing (dx, dy). `wag` counts up
// as its tail beats: 0, 1, 2, 3 is there and back.
export function sprite(g, kind, x, y, dx, dy, wag = 1) {
  const b = bake(kind, turnOf(dx, dy), wagFrame(wag))
  g.drawImage(b.c, Math.round(x) - b.r, Math.round(y) - b.r)
}
// Its shadow, on the sand below.
export function shadowOf(g, kind, x, y, dx, dy, wag = 1, far = 5) {
  const b = bake(kind, turnOf(dx, dy), wagFrame(wag))
  g.drawImage(b.sh, Math.round(x) - b.r + Math.round(far * 0.6), Math.round(y) - b.r + far)
}

// ---------- signs ----------

// A row-by-row picture, one letter to a colour.
function picture(rows, colours) {
  const c = makeCanvas(rows[0].length, rows.length)
  const g = ctx2d(c)
  rows.forEach((row, y) => [...row].forEach((ch, x) => colours[ch] && R(g, x, y, 1, 1, colours[ch])))
  return c
}

const SIGN = [
  '......k......',
  '.....kwk.....',
  '....kwrwk....',
  '....kwrwk....',
  '...kwrxrwk...',
  '...kwrxrwk...',
  '..kwrrxrrwk..',
  '..kwrrxrrwk..',
  '.kwrrrrrrrwk.',
  '.kwrrrxrrrwk.',
  'kwrrrrrrrrrwk',
  'kwwwwwwwwwwwk',
  '.kkkkkkkkkkk.',
]
const HEART = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...']
const BONES = ['.........', '#..#.#.##', '.#######x', '#..#.#.##', '.........']
let signs = null
export function sign(g, x, y, hot = false) {
  signs ??= [picture(SIGN, { k: INK, w: '#ffffff', r: '#e8344a', x: '#ffffff' }), picture(SIGN, { k: INK, w: '#e8344a', r: '#ffffff', x: '#e8344a' })]
  g.drawImage(signs[hot ? 1 : 0], Math.round(x) - 6, Math.round(y) - 6)
}
let heartPic = null,
  bonesPic = null
export function heart(g, x, y) {
  heartPic ??= picture(HEART, { '#': '#ff9be6' })
  g.drawImage(heartPic, Math.round(x) - 3, Math.round(y) - 3)
}
export function bones(g, x, y) {
  bonesPic ??= picture(BONES, { '#': '#f4f7fa', x: INK })
  g.drawImage(bonesPic, Math.round(x) - 4, Math.round(y) - 2)
}

// The bubble a lost fish waits in: r pixels across the middle, with a glint.
const bubbles = new Map()
export function bubbleRing(g, x, y, r) {
  let c = bubbles.get(r)
  if (!c) {
    const n = r * 2 + 3
    c = makeCanvas(n, n)
    const b = ctx2d(c)
    for (let py = 0; py < n; py++)
      for (let px = 0; px < n; px++) {
        const d = Math.hypot(px - r - 1, py - r - 1)
        if (d > r + 0.4) continue
        if (d > r - 0.8) R(b, px, py, 1, 1, '#d8fbff')
        else R(b, px, py, 1, 1, 'rgba(190, 244, 255, 0.2)')
      }
    R(b, Math.round(r * 0.55), Math.round(r * 0.65), 2, 1, '#ffffff')
    R(b, Math.round(r * 0.55), Math.round(r * 0.65), 1, 2, '#ffffff')
    bubbles.set(r, c)
  }
  g.drawImage(c, Math.round(x) - r - 1, Math.round(y) - r - 1)
}

// Tall numbers for the last seconds.
const numbers = new Map()
export function bigText(g, text, x, y, scale, colour) {
  const key = text + colour
  let c = numbers.get(key)
  if (!c) {
    const rows = Array.from({ length: 7 }, (_, y) => [...text].map((ch) => (BIG[ch] || BIG['?'])[y]).join('.'))
    c = picture(rows, { '#': colour })
    numbers.set(key, c)
  }
  g.drawImage(c, Math.round(x - (c.width * scale) / 2), Math.round(y - (7 * scale) / 2), c.width * scale, 7 * scale)
}
