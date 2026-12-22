// Attract mode: each cabinet's screen loops a tiny demo of its game, drawn in
// code at 38 x 32 pixels. Every demo is a pure function of time.
import { R, P, h3, drawText, textWidth, dither, INK, FONTS } from './pixel.js'

export const SW = 38,
  SH = 32

const tri = (u) => 1 - Math.abs(((u % 2) + 2) % 2 - 1) // 0..1..0 over 2
const seg = (u, a, b) => Math.max(0, Math.min(1, (u - a) / (b - a)))
const mix = (a, b, k) => a + (b - a) * k

function band(g, text, y, color, bg = 'rgba(7,6,13,0.75)') {
  R(g, 0, y - 1, SW, 7, bg)
  drawText(g, text, SW / 2, y, color, { center: true })
}

// ---------- Frame Job: a thief, a guard and a painting ----------

function frameJob(g, t) {
  const u = t % 9
  R(g, 0, 0, SW, SH, '#22170f')
  for (let y = 7; y < SH; y++) for (let x = 0; x < SW; x++) if ((x + y * 2) % 6 === 0 || (x * 2 - y + 60) % 9 === 0) P(g, x, y, '#2c1e14')
  R(g, 0, 0, SW, 6, '#3a2550')
  R(g, 0, 6, SW, 1, '#b8913f')
  // The painting, until it's lifted.
  const lifted = u > 5.6
  if (!lifted) {
    R(g, 15, 1, 8, 5, '#b8913f')
    R(g, 16, 2, 6, 3, '#3f7fb8')
    R(g, 16, 4, 3, 1, '#5fbf6a')
    R(g, 19, 2, 2, 1, '#f2e2a0')
    if (u % 3 < 0.25) P(g, 22, 1, '#ffffff')
  } else R(g, 15, 1, 8, 5, '#2c1a3a')
  // A plinth to hide behind.
  R(g, 25, 19, 5, 5, '#8c8478')
  R(g, 25, 19, 5, 1, '#c9c1b0')
  R(g, 26, 15, 3, 4, '#d6cfbf')
  // The guard paces, flashlight first.
  const gp = tri(u / 4.5)
  const gx = Math.round(mix(5, 31, gp)),
    gy = 12
  const right = Math.floor(u / 4.5) % 2 === 0
  for (let y = 0; y < 13; y++)
    for (let x = 0; x < 16; x++) {
      const sx = gx + (right ? x + 1 : -x - 1),
        sy = gy + 1 + y
      if (y > x * 1.1 || y < x * 0.2 - 1) continue
      if (dither(sx, sy) < 0.55 - x * 0.025) P(g, sx, sy, 'rgba(255,217,138,0.55)')
    }
  R(g, gx - 1, gy - 3, 3, 1, '#1b2a55')
  P(g, gx, gy - 2, '#f1c9a0')
  R(g, gx - 1, gy - 1, 3, 3, '#3d5ccc')
  P(g, gx + (right ? 1 : -1), gy, '#ffd98a')
  // The thief: along the bottom, a wait behind the plinth, up to the frame, out.
  let tx, ty
  if (u < 2.4) [tx, ty] = [mix(2, 26, seg(u, 0, 2.4)), 28]
  else if (u < 3.6) [tx, ty] = [26, 28]
  else if (u < 5.2) [tx, ty] = [mix(26, 19, seg(u, 3.6, 5.2)), mix(28, 9, seg(u, 3.6, 5.2))]
  else if (u < 6) [tx, ty] = [19, 9]
  else [tx, ty] = [mix(19, 40, seg(u, 6, 7.4)), 9]
  tx = Math.round(tx)
  ty = Math.round(ty)
  R(g, tx - 2, ty + 2, 5, 1, '#7cf5c4')
  R(g, tx - 1, ty - 3, 3, 4, '#15131f')
  P(g, tx, ty - 2, '#7cf5c4')
  if (lifted && u < 7.4) R(g, tx + 1, ty - 4, 2, 2, '#e2b44c')
  if (u > 5.2 && u < 6.2) drawText(g, '+300', tx, ty - 10 - (u - 5.2) * 4, '#f2c14e', { center: true, outline: INK })
  if (u > 7.4) band(g, 'ESCAPED', 13, '#7cf5c4')
}

// ---------- Firebreak: fire spreads until it meets the line ----------

const FB = (() => {
  const cols = 19,
    rows = 16
  const line = new Set()
  for (let y = 2; y < rows; y++) line.add(y * cols + 11 + (y > 8 ? 1 : 0))
  const at = new Array(cols * rows).fill(Infinity)
  at[8 * cols + 1] = 0
  const queue = [8 * cols + 1]
  while (queue.length) {
    queue.sort((a, b) => at[a] - at[b])
    const c = queue.shift()
    const x = c % cols,
      y = Math.floor(c / cols)
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx,
        ny = y + dy
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue
      const n = ny * cols + nx
      if (line.has(n)) continue
      const step = (dx > 0 ? 0.16 : dx < 0 ? 0.5 : 0.3) * (0.7 + h3(n, 3) * 0.8)
      if (at[c] + step < at[n]) {
        at[n] = at[c] + step
        queue.push(n)
      }
    }
  }
  return { cols, rows, line, at }
})()

// Where the trees stand: loose rows, each on the grid square that burns it.
const TREES = []
for (let r = 0; r < 8; r++) for (let k = 0; k < 10; k++) TREES.push([k * 4 + (r % 2) * 2 - 1, r * 4 + 1])
function firebreak(g, t) {
  const u = t % 8
  const { cols, rows, line, at } = FB
  const fire = u - 0.9
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const c = y * cols + x
      const k = fire - at[c]
      let col = '#2f6e35'
      if (line.has(c)) col = y * 0.09 < u ? (h3(c, 8) < 0.5 ? '#8a5a33' : '#7a4c2a') : '#2f6e35'
      else if (k >= 0.7) col = h3(c, Math.floor(t * 4)) < 0.05 ? '#ff7a3c' : h3(c, 2) < 0.4 ? '#2a2422' : '#332a28'
      else if (k >= 0) col = ['#ffd36b', '#ff9a3c', '#ff5d3c'][Math.floor(t * 12 + c) % 3]
      R(g, x * 2, y * 2, 2, 2, col)
    }
  // Round-topped trees until the fire gets to them, stumps after.
  for (const [x, y] of TREES) {
    const c = Math.min(rows - 1, (y + 1) >> 1) * cols + Math.max(0, Math.min(cols - 1, (x + 1) >> 1))
    if (line.has(c) || line.has(c + 1) || line.has(c - 1)) continue
    const k = fire - at[c]
    if (k < 0) {
      R(g, x, y, 3, 2, '#4faa48')
      P(g, x + 1, y - 1, '#4faa48')
      P(g, x, y, '#8fd86a')
      P(g, x + 1, y + 2, '#1f4a28')
    } else if (k > 0.7) P(g, x + 1, y + 1, '#120e0e')
  }
  // Two of the crew dig the line, a cell at a time, as the fire comes on.
  if (u < 2.2)
    for (const lag of [0, 0.5]) {
      const v = u - lag
      if (v < 0) continue
      const py = Math.round(Math.min(rows, v / 0.09) * 2)
      if (py > SH + 4) continue
      const swing = Math.floor(t * 8 + lag * 2) % 2
      R(g, 22, py - 6, 3, 1, '#ffffff')
      P(g, 23, py - 5, '#f1c9a0')
      R(g, 22, py - 4, 3, 2, '#ffe04a')
      P(g, 22, py - 2, '#1a1426')
      P(g, 24, py - 2, '#1a1426')
      R(g, 25, py - 5 + swing * 2, 1, 2, '#e6e1d6')
    }
  if (u > 6) band(g, 'SAVED 61%', 13, '#ffd36b')
}

// ---------- Lamplighter: three lamps, a gust, and her in its way ----------

const LAMPS = [8, 19, 30]
// Where she is at time u in the 9.5-second loop.
function lamplighterAt(u) {
  if (u < 4.2) return mix(2, 33, u / 4.2)
  if (u < 5.6) return mix(33, 14, seg(u, 4.2, 5.6))
  if (u < 7.8) return 14
  if (u < 8.6) return mix(14, 9, seg(u, 7.8, 8.6))
  return 9
}
function lamplighterDemo(g, t) {
  const u = t % 9.5
  // Sky, roofs and the street.
  R(g, 0, 0, SW, SH, '#0b0f26')
  P(g, 31, 3, '#f4f1e4')
  P(g, 6, 2, '#5a6290')
  P(g, 20, 4, '#5a6290')
  for (let k = 0; k < 5; k++) {
    const x = k * 8 - 1
    R(g, x, 7 + (k % 2), 8, 6 - (k % 2), ['#5a3328', '#3a4058', '#3a4a36'][k % 3])
    R(g, x, 7 + (k % 2), 8, 1, ['#7a4a3a', '#4e5674', '#4e6248'][k % 3])
    if (k % 2) R(g, x + 3, 10, 2, 2, '#ffcf6a')
  }
  R(g, 0, 13, SW, SH - 13, '#262a3c')
  for (let y = 14; y < SH; y += 3) for (let x = (y % 2) * 2; x < SW; x += 4) R(g, x, y, 3, 2, '#30354a')
  const me = Math.round(lamplighterAt(u))
  // Which lamps are lit: each catches as she first passes, the first goes
  // out in the gust and catches again on her way back.
  const lit = LAMPS.map((x) => u >= (x - 2) / 31 * 4.2)
  const out = u >= 6.6 && u < 8.4
  if (out) lit[0] = false
  // Light pools on the cobbles.
  LAMPS.forEach((x, k) => {
    if (!lit[k]) return
    for (let y = 13; y < SH; y++)
      for (let dx = -8; dx <= 8; dx++) {
        const d = Math.hypot(dx, (y - 22) * 1.3) / 9
        if (d < 1 && dither(x + dx, y) < 0.55 * (1 - d)) P(g, x + dx, y, '#6a5a48')
      }
  })
  // The posts and lanterns.
  LAMPS.forEach((x, k) => {
    R(g, x, 15, 1, 9, '#14182a')
    R(g, x - 1, 24, 3, 1, '#14182a')
    R(g, x - 1, 12, 3, 3, lit[k] ? '#ffd36b' : '#2e3550')
    if (lit[k]) P(g, x, 13, '#fff2b8')
  })
  // Her, with the pole and its little flame.
  const face = u >= 4.2 && u < 8.6 ? -1 : 1
  R(g, me - 1, 18, 3, 5, '#2f5a4a')
  R(g, me - 1, 16, 3, 2, '#e8c49a')
  R(g, me - 1, 15, 3, 1, '#2b2a3e')
  P(g, me - 1, 23, '#1e1d2a')
  P(g, me + 1, 23, '#1e1d2a')
  for (let k = 1; k <= 4; k++) P(g, me + face * k, 18 - k, '#9a7a52')
  P(g, me + face * 5, 12 + (Math.floor(t * 8) % 2), '#ffcf6a')
  // The wind: arrows at the edge, then the gust, which stops at her.
  if (u >= 5.6 && u < 6.4 && Math.floor(t * 6) % 2 === 0)
    for (let k = 0; k < 2; k++) {
      P(g, 1 + k * 3, 12, '#bfe6ff')
      P(g, 2 + k * 3, 13, '#bfe6ff')
      P(g, 1 + k * 3, 14, '#bfe6ff')
    }
  if (u >= 6.3 && u < 7.1) {
    const head = Math.min(me - 2, Math.round(mix(0, me - 2, seg(u, 6.3, 6.75))))
    for (let x = Math.max(0, head - 7); x <= head; x++) P(g, x, 13 + (x % 3 === 0 ? -1 : 0), x === head ? '#ffffff' : '#bfe6ff')
  }
  if (u >= 7 && u < 7.9) band(g, 'SAVED 2', 3, '#bfe6ff')
}

// ---------- Minnow: a small fish, a big one, and weed to hide in ----------

function minnow(g, t) {
  for (let y = 0; y < SH; y++) R(g, 0, y, SW, 1, y < 10 ? '#1d6fa3' : y < 22 ? '#185a8a' : '#134a73')
  for (let y = 0; y < 22; y++) for (let x = 0; x < SW; x++) if ((x - y + Math.floor(t * 6)) % 13 === 0 && dither(x, y) < 0.35) P(g, x, y, '#2f86bb')
  R(g, 0, SH - 3, SW, 3, '#c9a66b')
  for (let k = 0; k < 5; k++) {
    const bx = 3 + k * 8
    for (let y = 0; y < 9 + (k % 2) * 4; y++) P(g, bx + Math.round(Math.sin(t * 2 + y * 0.5 + k) * (y / 6)), SH - 4 - y, k % 2 ? '#3fae6a' : '#2f8f55')
  }
  const fx = 19 + Math.sin(t * 0.9) * 15,
    fy = 14 + Math.sin(t * 1.7) * 6
  const dir = Math.cos(t * 0.9) > 0 ? 1 : -1
  const px = 19 + Math.sin(t * 0.9 - 0.9) * 15,
    py = 14 + Math.sin(t * 1.7 - 1.5) * 6
  const pdir = Math.cos(t * 0.9 - 0.9) > 0 ? 1 : -1
  // The barracuda: long, low and all jaw.
  const bx = Math.round(px),
    by = Math.round(py)
  R(g, bx - 4, by - 1, 9, 3, '#8fa0b8')
  R(g, bx - 4, by - 1, 9, 1, '#5f7088')
  R(g, bx - 3, by + 2, 7, 1, '#c9d4e4')
  R(g, bx - pdir * 2, by - 2, 2, 1, '#5f7088')
  for (const [ex, ey] of [[5, 0], [6, -1], [6, 1], [7, -2], [7, 2]]) P(g, bx - pdir * ex, by + ey, '#5f7088')
  P(g, bx + pdir * 5, by - 1, '#5f7088')
  R(g, pdir > 0 ? bx + 5 : bx - 6, by + 1, 2, 1, '#c9d4e4')
  P(g, bx + pdir * 5, by, '#ffffff')
  P(g, bx + pdir * 3, by - 1, '#ffe04a')
  R(g, Math.round(fx) - 1, Math.round(fy), 3, 2, '#ff9a3c')
  P(g, Math.round(fx) - dir * 2, Math.round(fy), '#ffd36b')
  P(g, Math.round(fx) + dir, Math.round(fy), INK)
  for (let k = 0; k < 4; k++) {
    const by = SH - 4 - ((t * 7 + k * 9) % 30)
    P(g, 4 + k * 9 + Math.round(Math.sin(t * 3 + k)), by, '#bfe8ff')
  }
}

// ---------- Snowplow: snow piles up, the plow clears a way ----------

const ROUTE = [
  [2, 5],
  [34, 5],
  [34, 17],
  [4, 17],
  [4, 28],
  [36, 28],
]
function along(path, d) {
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1],
      [bx, by] = path[i]
    const len = Math.abs(bx - ax) + Math.abs(by - ay)
    if (d <= len) return [ax + Math.sign(bx - ax) * d, ay + Math.sign(by - ay) * d, i]
    d -= len
  }
  const [x, y] = path.at(-1)
  return [x, y, path.length]
}
function snowplow(g, t) {
  const u = t % 10
  const snow = Math.min(1, 0.35 + u * 0.08)
  R(g, 0, 0, SW, SH, '#1c2333')
  for (const [x, y] of [[2, 8], [12, 8], [22, 8], [10, 20], [20, 20], [28, 20]]) {
    R(g, x, y, 7, 6, '#4a3a5a')
    R(g, x - 1, y - 1, 9, 2, '#e9f1ff')
    P(g, x + 2, y + 3, h3(x, y, Math.floor(t)) < 0.8 ? '#ffd36b' : '#2a2030')
  }
  // Roads under snow, except where the plow has been.
  const done = Math.min(120, u * 14)
  const cleared = new Set()
  for (let d = 0; d <= done; d++) {
    const [x, y] = along(ROUTE, d)
    for (let k = -1; k <= 1; k++) {
      cleared.add(Math.round(x) + ',' + Math.round(y + k))
      cleared.add(Math.round(x + k) + ',' + Math.round(y))
    }
  }
  for (const [y0, x0, x1] of [[4, 0, SW], [16, 0, SW], [27, 0, SW]])
    for (let y = y0; y < y0 + 3; y++)
      for (let x = x0; x < x1; x++) P(g, x, y, cleared.has(x + ',' + y) ? '#3a4256' : dither(x, y) < snow ? '#e9f1ff' : '#9aa6bf')
  for (const [x0, y0, y1] of [[33, 4, 19], [3, 16, 30]])
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x0 + 3; x++) P(g, x, y, cleared.has(x + ',' + y) ? '#3a4256' : dither(x, y) < snow ? '#e9f1ff' : '#9aa6bf')
  const [x, y, leg] = along(ROUTE, done)
  const [ax, ay] = ROUTE[leg - 1] || ROUTE[0],
    [bx, by] = ROUTE[Math.min(leg, ROUTE.length - 1)]
  const dx = Math.sign(bx - ax),
    dy = Math.sign(by - ay)
  // The plow: an orange truck, its cab, a wide blade and a flashing light.
  const px = Math.round(x),
    py = Math.round(y),
    across = dx !== 0
  R(g, px - 2, py - 2, across ? 5 : 4, across ? 4 : 5, '#ff8a2c')
  R(g, across ? px - (dx < 0 ? 1 : 0) : px - 2, across ? py - 2 : py - 1, across ? 2 : 4, across ? 4 : 2, '#ffd36b')
  if (!across) R(g, px - 3, py + 3, 6, 1, '#ffffff')
  else R(g, dx < 0 ? px - 3 : px + 3, py - 3, 1, 6, '#ffffff')
  if (Math.floor(t * 4) % 2) R(g, px - 1, py - 1, 2, 2, '#ff3f54')
  for (let k = 0; k < 14; k++) {
    const sx = (h3(k, 1) * SW + Math.sin(t + k) * 2 + 40) % SW,
      sy = (h3(k, 2) * SH + t * (6 + (k % 3) * 2)) % SH
    P(g, sx, sy, '#ffffff')
  }
}

// ---------- Herd: a dog steers the flock into the pen ----------

function herd(g, t) {
  const u = t % 9
  R(g, 0, 0, SW, SH, '#4a9a3f')
  for (let k = 0; k < 40; k++) P(g, h3(k, 5) * SW, h3(k, 6) * SH, '#5cb04d')
  // The pen, with its gate open to the left.
  R(g, 27, 6, 10, 1, '#c9935a')
  R(g, 27, 22, 10, 1, '#c9935a')
  R(g, 36, 6, 1, 17, '#c9935a')
  R(g, 27, 6, 1, 5, '#c9935a')
  R(g, 27, 18, 1, 5, '#c9935a')
  for (const [x, y] of [[27, 5], [32, 5], [36, 5], [27, 11], [27, 17], [27, 21], [32, 21], [36, 21]]) R(g, x, y, 1, 2, '#f0c890')
  const k = Math.min(1, u / 6.5)
  const cx = mix(8, 31, k),
    cy = 14 + Math.sin(k * 6) * 4 * (1 - k)
  for (let s = 0; s < 6; s++) {
    const ox = Math.cos(s * 2.4) * (3 + (s % 3)) * (1 - k * 0.5),
      oy = Math.sin(s * 2.4) * (3 + (s % 2) * 2) * (1 - k * 0.4)
    const x = Math.round(cx + ox + Math.sin(t * 3 + s) * 0.6),
      y = Math.round(cy + oy)
    R(g, x, y + 2, 4, 1, '#37762f')
    R(g, x, y, 3, 2, '#f6f3ea')
    P(g, x + 3, y, '#2a2433')
  }
  // The collie, black and white, circling behind them with a bark now and then.
  const a = t * 2.2
  const dx = Math.round(cx - 9 + Math.cos(a) * 2),
    dy = Math.round(cy + Math.sin(a) * 7)
  R(g, dx, dy + 2, 5, 1, '#37762f')
  R(g, dx, dy, 4, 2, '#1a1426')
  R(g, dx + 3, dy - 1, 2, 2, '#1a1426')
  P(g, dx + 3, dy + 1, '#ffffff')
  P(g, dx + 4, dy, '#ffffff')
  P(g, dx - 1, dy - 1, '#ffffff')
  if (u < 6.5 && t % 1.4 < 0.35) for (const [ex, ey] of [[7, -2], [8, 0], [7, 2]]) P(g, dx + ex, dy + ey, '#ffe04a')
  if (u > 7) band(g, 'PENNED!', 13, '#f6f3ea')
}

// ---------- Downhill Line: carve between the gates ----------

function downhill(g, t) {
  const scroll = t * 14
  const lineX = (y) => 19 + Math.sin((y + scroll) / 9) * 9
  // Deep snow either side of a groomed piste that winds with the course.
  R(g, 0, 0, SW, SH, '#a9c3ea')
  for (let y = 0; y < SH; y++) {
    const x = Math.round(lineX(y))
    R(g, x - 11, y, 23, 1, '#c9dbf5')
    R(g, x - 10, y, 21, 1, Math.floor((y + scroll) / 2) % 3 ? '#eef5ff' : '#e2ecfb')
  }
  // Pines beside it, never on it, each with its shadow.
  for (let k = 0; k < 8; k++) {
    const y = (Math.round(((k * 9 - scroll) % 72) + 72) % 72) - 8
    if (y > SH) continue
    const lap = Math.floor((k * 9 - scroll) / 72)
    const x = Math.round(h3(k, lap) < 0.5 ? h3(k, lap, 2) * 6 + 1 : 36 - h3(k, lap, 2) * 6)
    if (Math.abs(x - lineX(y + 4)) < 13) continue
    R(g, x - 1, y + 7, 5, 1, '#86a4d4')
    R(g, x, y + 6, 1, 2, '#5a3a24')
    for (let r = 0; r < 6; r++) R(g, x - (r >> 1), y + r, (r >> 1) * 2 + 1, 1, r % 2 ? '#1f5f3c' : '#2f7f4a')
    P(g, x, y, '#ffffff')
  }
  // Gates: a pair of flags, red then blue.
  for (let k = 0; k < 3; k++) {
    const y = (Math.round(((k * 22 - scroll) % 66) + 66) % 66) - 6
    const x = Math.round(lineX(y + 3))
    const col = k % 2 ? '#ff3f54' : '#2f5bff'
    for (const side of [-1, 1]) {
      R(g, x + side * 7, y, 1, 6, '#2a2f45')
      R(g, side > 0 ? x + 8 : x - 9, y, 2, 3, col)
    }
  }
  // Two tracks behind the skier, who leans into the turn and throws up snow.
  const at = 13
  const turn = Math.cos((at + scroll) / 9)
  for (let y = 0; y < at; y++) for (const d of [-1, 1]) P(g, Math.round(lineX(y)) + d, y, '#9db8e2')
  const sx = Math.round(lineX(at)),
    lean = Math.round(turn * 1.4)
  R(g, sx - 2 - lean, at + 4, 2, 2, '#1a1426')
  R(g, sx + 1 - lean, at + 3 + Math.abs(lean), 2, 2, '#1a1426')
  R(g, sx - 1, at + 2, 3, 2, '#2a3a6a')
  R(g, sx - 1 + lean, at - 1, 3, 3, '#ff3f54')
  R(g, sx + lean, at - 3, 2, 2, '#ffd36b')
  if (lean) for (let k = 0; k < 3; k++) P(g, sx - lean * (3 + k), at + 4 - ((Math.floor(t * 12) + k) % 3), '#ffffff')
  if (t % 9 > 7.2) band(g, '58.24 S', 24, '#ffffff')
}

// ---------- Ant Trail: forty ants, one trail ----------

const trailAt = (s) => {
  // s in 0..1 from the nest (bottom left) to the food (top right).
  const x = 5 + s * 27 + Math.sin(s * 9) * 4
  const y = 27 - s * 21 + Math.sin(s * 5 + 1) * 3
  return [x, y]
}
function antTrail(g, t) {
  R(g, 0, 0, SW, SH, '#6b4a2f')
  for (let k = 0; k < 50; k++) P(g, h3(k, 7) * SW, h3(k, 8) * SH, h3(k, 9) < 0.5 ? '#7d5a3a' : '#5a3d26')
  for (let s = 0; s <= 1; s += 0.02) {
    const [x, y] = trailAt(s)
    if (Math.round(s * 50) % 2 === 0) P(g, x, y, '#8a6a46')
  }
  R(g, 2, 26, 6, 4, '#2a1a10')
  R(g, 3, 27, 4, 2, '#140c08')
  // The picnic: a corner of the blanket and a slice of melon.
  for (let y = 0; y < 9; y += 2) for (let x = 28; x < SW; x += 2) R(g, x, y, 2, 2, (x + y) % 4 ? '#f2e6dc' : '#d8485c')
  R(g, 30, 3, 7, 1, '#ff6f7c')
  R(g, 31, 4, 5, 1, '#ff6f7c')
  R(g, 31, 5, 5, 1, '#e9f7c8')
  R(g, 32, 6, 3, 1, '#4f9a45')
  P(g, 32, 3, '#3a1420')
  P(g, 34, 4, '#3a1420')
  for (let a = 0; a < 14; a++) {
    const back = a % 3 === 2
    let s = (t * 0.09 + a / 14) % 1
    if (back) s = 1 - s
    const [x, y] = trailAt(s)
    const wob = Math.sin(t * 9 + a * 1.7) * 0.8
    const ax = Math.round(x + wob + (back ? 1 : -1)),
      ay = Math.round(y + wob * 0.5)
    R(g, ax, ay, 2, 1, '#120a06')
    if (back) P(g, ax + 1, ay - 1, '#ffd36b')
  }
}

// ---------- Tide Moat: steer the sea around the castle ----------

function tideMoat(g, t) {
  const u = t % 10
  R(g, 0, 0, SW, SH, '#e8c98a')
  for (let k = 0; k < 40; k++) P(g, h3(k, 11) * SW, h3(k, 12) * SH, '#d6b572')
  // The channel, dug around the castle.
  const channel = []
  for (let y = 30; y >= 14; y--) channel.push([10, y])
  for (let x = 10; x <= 28; x++) channel.push([x, 14])
  for (let y = 14; y <= 30; y++) channel.push([28, y])
  const tide = 0.5 - 0.5 * Math.cos((u / 10) * Math.PI * 2)
  const filled = Math.floor(tide * channel.length * 1.1)
  channel.forEach(([x, y], i) => R(g, x - 1, y, 3, 1, i < filled ? '#3fa7d6' : '#b8955a'))
  // The castle.
  R(g, 14, 4, 10, 8, '#d9b06a')
  R(g, 13, 2, 3, 3, '#d9b06a')
  R(g, 22, 2, 3, 3, '#d9b06a')
  R(g, 18, 7, 2, 5, '#8a6a3a')
  R(g, 19, 0, 1, 3, '#6b4426')
  R(g, 20, 0, 2, 1, '#ff5d6c')
  // The sea comes and goes along the bottom.
  const level = SH - 2 - Math.round(tide * 4)
  for (let x = 0; x < SW; x++) {
    const top = level + Math.round(Math.sin(x / 3 + t * 3) * 1)
    R(g, x, top, 1, SH - top, '#2f86bb')
    P(g, x, top, '#e9f6ff')
  }
}

// ---------- Floodlight: a shootout on the canal under a sweeping light ----------

function floodlight(g, t) {
  const u = t % 7
  for (let y = 0; y < SH; y++) R(g, 0, y, SW, 1, y < 8 ? '#0b0a1f' : y < 16 ? '#150f30' : '#1f1440')
  // The skyline, its windows, and the canal below.
  for (let k = 0; k < 7; k++) {
    const x = k * 6 - 1,
      h = 6 + Math.floor(h3(k, 5) * 10)
    R(g, x, 22 - h, 6, h, '#251c48')
    R(g, x, 22 - h, 6, 1, '#33285c')
    for (let y = 23 - h; y < 21; y += 2) for (let i = 1; i < 5; i += 2) if (h3(k, y, i) < 0.3) P(g, x + i, y, h3(i, y) < 0.5 ? '#ffcf6a' : '#7fe8ff')
  }
  R(g, 0, 22, SW, 10, '#0c2236')
  for (let k = 0; k < 6; k++) R(g, (k * 7 + Math.floor(t * 4)) % SW, 24 + (k % 4) * 2, 3, 1, '#2d5f7a')
  // The Moth's floodlight sweeping the water.
  const bx = 19 + Math.sin(t * 0.8) * 12
  for (let y = 0; y < SH; y++) {
    const half = 1 + y * 0.16
    const cx = 19 + (bx - 19) * (y / SH)
    g.fillStyle = 'rgba(255,248,200,0.08)'
    g.fillRect(Math.round(cx - half), y, Math.round(half * 2) + 1, 1)
  }
  // A Hookjaw rises behind a crate, a bracket closes on them, and down they go.
  R(g, 22, 22, 9, 5, '#6a4a2e')
  R(g, 22, 22, 9, 1, '#8a6a44')
  const rise = Math.min(1, seg(u, 0.8, 1.2)) * (u < 3.6 ? 1 : 1 - seg(u, 3.6, 4))
  const down = u > 3.1
  if (rise > 0 && !(down && Math.floor(u * 8) % 2)) {
    const y = Math.round(22 - rise * 7)
    R(g, 25, y, 3, 2, '#c0562c')
    P(g, 26, y, '#7ff0ff')
    R(g, 24, y + 2, 5, 5, '#c0562c')
    if (!down) R(g, 20, y + 3, 5, 1, '#3a3f4a')
  }
  if (u > 1.2 && u < 3.1) {
    const half = Math.round(3 + (1 - seg(u, 1.2, 3.1)) * 6)
    const c = u > 2.4 ? '#ff3b3b' : '#ffe86a'
    const cy = 18
    for (const [x, y] of [[26 - half, cy - half], [26 + half, cy - half], [26 - half, cy + half], [26 + half, cy + half]]) P(g, x, y, c)
  }
  // The crosshair finds them.
  const cx = Math.round(mix(10, 26, seg(u, 0.4, 2.6))),
    cy = Math.round(mix(10, 18, seg(u, 0.4, 2.6)))
  for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) P(g, cx + dx, cy + dy, '#ffffff')
  if (u > 2.9 && u < 3.1) R(g, 25, 16, 3, 3, '#fff2a0')
  if (u > 4.4 && u < 6.4) band(g, '+100', 9, '#ffd36b')
}

const DEMOS = {
  floodlight,
  lamplighter: lamplighterDemo,
  'frame-job': frameJob,
  firebreak,
  minnow,
  snowplow,
  herd,
  downhill,
  'ant-trail': antTrail,
  'tide-moat': tideMoat,
}

// ---------- the high-score page between demos ----------

const HUES = ['#ff5d6c', '#ffb02e', '#ffe45c', '#7cf2a0', '#5fd4ff', '#b48cff']
const DEMO_TIME = 14, // seconds of demo, then the scores
  SCORE_TIME = 4.5,
  CYCLE = DEMO_TIME + SCORE_TIME
const bigFits = (s) => [...s].every((c) => FONTS.big.glyphs[c]) && textWidth(s, 'big') <= SW - 2

// `low` leaves the bottom rows free for a label.
function hiScore(g, u, score, color, low) {
  const up = low ? 2 : 0 // everything moves up to make room

  R(g, 0, 0, SW, SH, '#0b0918')
  // Stars drifting down, and a frame in the cabinet's colour.
  for (let k = 0; k < 10; k++) {
    const x = Math.floor(h3(k, 3) * SW),
      y = Math.floor((h3(k, 7) * SH + u * (2 + (k % 3) * 2)) % SH)
    P(g, x, y, k % 3 ? '#2b2545' : '#4a4170')
  }
  for (let x = 0; x < SW; x += 2) {
    const on = (x / 2 + Math.floor(u * 10)) % 4 === 0
    P(g, x, 0, on ? color : '#1f1932')
    P(g, SW - 1 - x, SH - 1, on ? color : '#1f1932')
  }
  // HI SCORE, each letter in a rolling colour.
  const title = 'HI SCORE'
  let x = Math.round((SW - textWidth(title)) / 2)
  for (let i = 0; i < title.length; i++) {
    const ch = title[i]
    if (ch !== ' ') drawText(g, ch, x, 3 - (up ? 1 : 0), HUES[(i + Math.floor(u * 8)) % HUES.length])
    x += textWidth(ch) + 1
  }
  // The best, popping in: today's leader on the shared board, or else your own.
  const top = score.top
  const best = top ? top.score : score.best ?? '?'
  const pop = Math.min(1, u / 0.25)
  if (pop > 0.4) {
    const pct = best.endsWith('%') && bigFits(best.slice(0, -1))
    const num = pct ? best.slice(0, -1) : best
    const big = pct || bigFits(best)
    const w = textWidth(num, big ? 'big' : 'small') + (pct ? 1 + textWidth('%') : 0)
    const left = Math.round((SW - w) / 2)
    drawText(g, num, left, (big ? 11 : 12) - up, '#f6f3ea', { size: big ? 'big' : 'small', outline: '#3a2f63' })
    if (pct) drawText(g, '%', left + w - textWidth('%'), 13 - up, '#f6f3ea', { outline: '#3a2f63' })
  }
  // With a leader: their initials, then yours, taking turns.
  if (top) {
    const lines = [top.mine ? 'YOU #1' : top.initials]
    if (top.mine) {
      /* the top score is yours: nothing to add */
    } else if (score.today == null) lines.push('PLAY ME!')
    else if (textWidth('YOU ' + score.today) <= SW - 2) lines.push('YOU ' + score.today)
    else lines.push('YOU', score.today)
    const k = Math.floor(u / 1.1) % lines.length
    drawText(g, lines[k], SW / 2, 21 - up, k === 0 ? '#ffd36b' : lines[k] === 'PLAY ME!' ? '#7cf2a0' : color, { center: true })
    return
  }
  // A story game has no "today": it says how far you've got instead.
  if (score.note) {
    if (Math.floor(u * 3) % 2 === 0 || score.best) drawText(g, score.note, SW / 2, 21 - up, color, { center: true })
    return
  }
  // Today, or a nudge to play it.
  if (score.today != null) {
    const line = 'TODAY ' + score.today
    const text = textWidth(line) <= SW - 2 ? line : Math.floor(u / 1.1) % 2 ? score.today : 'TODAY'
    drawText(g, text, SW / 2, 21 - up, color, { center: true })
  }
  else if (Math.floor(u * 3) % 2 === 0) drawText(g, score.best ? 'NEW TODAY' : 'PLAY ME!', SW / 2, 21 - up, '#7cf2a0', { center: true })
}

// Draws one screen. `label` is an optional blinking line along the bottom;
// with `score`, the demo gives way to a high-score page now and then.
export function drawScreen(g, id, t, { label = null, title = null, score = null, color = '#f6f3ea', special = null } = {}) {
  g.clearRect(0, 0, SW, SH)
  const c = t % CYCLE
  const onScores = score && c >= DEMO_TIME
  ;(DEMOS[id] || frameJob)(g, t)
  if (onScores) {
    // The page wipes down over the demo, and back up at the end.
    const u = c - DEMO_TIME
    const wipe = Math.min(1, u / 0.3, (SCORE_TIME - u) / 0.3)
    const h = Math.round(SH * wipe)
    g.save()
    g.beginPath()
    g.rect(0, 0, SW, h)
    g.clip()
    hiScore(g, u, score, color, !!label)
    g.restore()
    if (h > 0 && h < SH) R(g, 0, h, SW, 1, '#f6f3ea')
  } else if (title && t % 9 < 1.4) titleBand(g, title, t % 9 / 1.4)
  // Today's special day, flashed between the title and the scores.
  else if (special && t % 9 >= 3 && t % 9 < 5.5 && Math.floor(t * 3) % 3) band(g, fitsScreen(special) ? special : 'TODAY!', 2, '#7fe0ff')
  if (label && Math.floor(t * 2.5) % 2 === 0) band(g, label, SH - 7, '#f6f3ea', 'rgba(7,6,13,0.8)')
}

export const fitsScreen = (text) => textWidth(text) <= SW - 2

// The cabinet's name: on one line if it fits, else a word at a time.
// `words` is the marquee's lines (or one string); `u` runs 0 to 1.
function titleBand(g, words, u) {
  const list = [words].flat()
  const whole = list.join(' ')
  const k = Math.min(list.length - 1, Math.floor(u * list.length))
  band(g, fitsScreen(whole) ? whole : list[k], 2, '#f6f3ea')
}
