// Draws a frame of the museum as pixel art. The scene is composed on a small
// 240x304 canvas (16 art pixels per tile), then scaled up without smoothing.
import { COLS, FLOOR, PLINTH, LOCK, solidAt, tileAt } from './grid.js'
import { T, AW, AH, INK, makeCanvas, ctx2d, R, ellipsePoints, drawText, textWidth } from './pixel.js'
import { paintBuilding } from './building.js'
import { guardSprite, thiefSprite, halo } from './sprites.js'

export const C = {
  route: '#7cf5c4',
  loud: '#ff9a3c',
  bad: '#ff5d6c',
  gold: '#f2c14e',
  white: '#f6f3ea',
  ink: INK,
}

const P = (v) => Math.round(v * T)

let art = null,
  ag = null,
  chars = null,
  cg = null,
  light = null,
  lg = null,
  shadeCanvas = null,
  sg = null,
  shadeData = null
function surfaces() {
  if (art) return
  art = makeCanvas(AW, AH)
  ag = ctx2d(art)
  chars = makeCanvas(AW, AH)
  cg = ctx2d(chars)
  light = makeCanvas(AW, AH)
  lg = ctx2d(light, { willReadFrequently: true })
  shadeCanvas = makeCanvas(AW, AH)
  sg = ctx2d(shadeCanvas)
  shadeData = sg.createImageData(AW, AH)
}

// ---------- per-wing cache ----------

const wings = new Map()
function prepared(wing) {
  const key = wing.seed + ':' + wing.index
  let w = wings.get(key)
  if (w) return w
  w = paintBuilding(wing)
  w.ambient = ambientLight(wing, w)
  if (wings.size > 6) wings.clear()
  wings.set(key, w)
  return w
}

function glow(g, x, y, r, color) {
  const grad = g.createRadialGradient(x, y, 0, x, y, r)
  grad.addColorStop(0, color(1))
  grad.addColorStop(0.55, color(0.6))
  grad.addColorStop(1, color(0))
  g.fillStyle = grad
  g.fillRect(x - r, y - r, r * 2, r * 2)
}

// Lights that never move: picture lights, the lanterns at the door and the
// green glow of the exit. Red is warm light, blue is the exit's green.
function ambientLight(wing, w) {
  const c = makeCanvas(AW, AH)
  const g = ctx2d(c)
  g.globalCompositeOperation = 'lighter'
  const warm = (k) => (a) => `rgba(255,0,0,${a * k})`
  for (const p of wing.paintings) {
    if (p.face === 'down') glow(g, p.i * T + 8, p.j * T + 9, 14, warm(1))
    else glow(g, p.i * T + 8, (p.j - 1) * T + 7, 13, warm(1))
  }
  for (const l of w.lanterns) glow(g, l.x, l.y, 16, warm(0.85))
  glow(g, w.exit.x, w.exit.y, 46, (a) => `rgba(0,0,255,${a})`)
  return c
}

// ---------- light and dark ----------

export function conePolygon(grid, g, def, rays = 30) {
  const pts = [{ x: g.x, y: g.y }]
  for (let k = 0; k <= rays; k++) {
    const a = g.a - def.half + (2 * def.half * k) / rays
    const dx = Math.cos(a),
      dy = Math.sin(a)
    let d = 0.3
    while (d < def.range && !solidAt(grid, g.x + dx * d, g.y + dy * d)) d += 0.06
    d = Math.min(d, def.range)
    pts.push({ x: g.x + dx * d, y: g.y + dy * d })
  }
  return pts
}
function polygon(g, pts) {
  g.beginPath()
  pts.forEach((p, i) => (i ? g.lineTo(p.x * T, p.y * T) : g.moveTo(p.x * T, p.y * T)))
  g.closePath()
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16)
const DARK = 0.5
let vignette = null
function vignetteMap() {
  if (vignette) return vignette
  vignette = new Float32Array(AW * AH)
  for (let y = 0; y < AH; y++)
    for (let x = 0; x < AW; x++) {
      const dx = (x - AW / 2) / (AW / 2),
        dy = (y - AH / 2) / (AH / 2)
      const d = Math.sqrt(dx * dx * 0.8 + dy * dy * 0.6)
      vignette[y * AW + x] = Math.max(0, d - 0.6) * 0.25
    }
  return vignette
}

function lighting(wing, w, guards) {
  lg.globalCompositeOperation = 'source-over'
  lg.fillStyle = '#000'
  lg.fillRect(0, 0, AW, AH)
  lg.globalCompositeOperation = 'lighter'
  lg.drawImage(w.ambient, 0, 0)
  guards.forEach((g, i) => {
    const def = wing.guards[i]
    const cam = def.kind === 'camera'
    const hot = g.mode === 'spot' || (cam && g.sus > 0.3)
    const k = cam ? 0.6 : 1
    const grad = lg.createRadialGradient(g.x * T, g.y * T, 2, g.x * T, g.y * T, def.range * T)
    grad.addColorStop(0, hot ? `rgb(0,${255 * k},0)` : `rgb(${255 * k},0,0)`)
    grad.addColorStop(1, hot ? `rgb(0,${120 * k},0)` : `rgb(${120 * k},0,0)`)
    lg.fillStyle = grad
    polygon(lg, conePolygon(wing.grid, g, def))
    lg.fill()
    if (!cam) glow(lg, g.x * T, g.y * T - 6, 12, (a) => `rgba(150,0,0,${a})`)
  })
  const src = lg.getImageData(0, 0, AW, AH).data
  const out = shadeData.data
  const vig = vignetteMap()
  for (let y = 0, p = 0; y < AH; y++) {
    const row = (y & 3) * 4
    for (let x = 0; x < AW; x++, p++) {
      const o = p * 4
      const r = src[o],
        gr = src[o + 1],
        b = src[o + 2]
      const sum = r + gr + b
      let lit = sum / 255
      if (lit > 1) lit = 1
      let lvl = Math.floor(lit * 3 + BAYER[row + (x & 3)]) / 3
      if (lvl > 1) lvl = 1
      if (lvl <= 0) {
        out[o] = 6
        out[o + 1] = 8
        out[o + 2] = 22
        out[o + 3] = Math.min(255, (DARK + vig[p]) * 255)
        continue
      }
      // Tint by where the light comes from: warm lamps, red alarm, green exit.
      const tr = (r * 255 + gr * 255 + b * 80) / sum,
        tg = (r * 214 + gr * 86 + b * 240) / sum,
        tb = (r * 140 + gr * 72 + b * 150) / sum
      const keep = 1 - lvl
      out[o] = 6 * keep + tr * lvl
      out[o + 1] = 8 * keep + tg * lvl
      out[o + 2] = 22 * keep + tb * lvl
      out[o + 3] = (DARK * keep + 0.17 * lvl) * 255
    }
  }
  sg.putImageData(shadeData, 0, 0)
  ag.drawImage(shadeCanvas, 0, 0)
}

// ---------- pixel strokes ----------

// Stamp squares along a polyline (in tiles). dash = [on, off] in art pixels.
function stamp(g, pts, size, color, dash = null, phase = 0) {
  if (pts.length < 2) return
  g.fillStyle = color
  const off = Math.floor(size / 2)
  let s = phase,
    lx = null,
    ly = null
  for (let i = 1; i < pts.length; i++) {
    const ax = pts[i - 1].x * T,
      ay = pts[i - 1].y * T,
      bx = pts[i].x * T,
      by = pts[i].y * T
    const len = Math.hypot(bx - ax, by - ay)
    const n = Math.max(1, Math.ceil(len * 2))
    for (let k = 0; k <= n; k++) {
      const x = Math.floor(ax + ((bx - ax) * k) / n),
        y = Math.floor(ay + ((by - ay) * k) / n)
      const d = s + (len * k) / n
      if (x === lx && y === ly) continue
      if (dash && d % (dash[0] + dash[1]) >= dash[0]) continue
      lx = x
      ly = y
      g.fillRect(x - off, y - off, size, size)
    }
    s += len
  }
  return s
}

function line(g, pts, color, dash) {
  stamp(g, pts, 4, INK, dash)
  stamp(g, pts, 2, color, dash)
}

function ring(g, x, y, rx, ry, color, every = 1) {
  g.fillStyle = color
  ellipsePoints(rx, ry).forEach(([dx, dy], k) => {
    if (k % every === 0) g.fillRect(x + dx, y + dy, 1, 1)
  })
}
function thickRing(g, x, y, rx, ry, color) {
  for (const [dx, dy] of ellipsePoints(rx, ry)) R(g, x + dx - 1, y + dy - 1, 3, 3, INK)
  ring(g, x, y, rx, ry, color)
}

function knot(g, x, y, big) {
  const s = big ? 7 : 5,
    h = Math.floor(s / 2)
  R(g, x - h - 1, y - h, s + 2, s, INK)
  R(g, x - h, y - h - 1, s, s + 2, INK)
  R(g, x - h, y - h, s, s, C.white)
  R(g, x - h, y + h, s, 1, '#c9c3b4')
  R(g, x + h, y - h, 1, s, '#c9c3b4')
}

function tag(g, x, y, text, fill = C.white, color = INK) {
  const w = textWidth(text) + 4
  R(g, x - 1, y - 1, w + 2, 9, INK)
  R(g, x, y, w, 7, fill)
  drawText(g, text, x + 2, y + 1, color)
}

function diamond(g, x, y, r, color) {
  for (let dy = -r - 1; dy <= r + 1; dy++) {
    const half = r + 1 - Math.abs(dy)
    R(g, x - half, y + dy, half * 2 + 1, 1, INK)
  }
  for (let dy = -r; dy <= r; dy++) {
    const half = r - Math.abs(dy)
    R(g, x - half, y + dy, half * 2 + 1, 1, color)
  }
  R(g, x, y - r + 1, 1, 1, '#fff6cf')
}

function cross(g, x, y, color) {
  for (let k = -3; k <= 3; k++) {
    R(g, x + k - 1, y + k - 1, 3, 3, INK)
    R(g, x + k - 1, y - k - 1, 3, 3, INK)
  }
  for (let k = -3; k <= 3; k++) {
    R(g, x + k, y + k, 1, 1, color)
    R(g, x + k, y - k, 1, 1, color)
  }
}

// ---------- paintings ----------

function pips(g, cx, y, value) {
  const n = value / 100,
    w = n * 3 - 1
  for (let k = 0; k < n; k++) {
    R(g, cx - Math.floor(w / 2) + k * 3 - 1, y - 1, 4, 4, INK)
  }
  for (let k = 0; k < n; k++) {
    R(g, cx - Math.floor(w / 2) + k * 3, y, 2, 2, '#ffd36b')
    R(g, cx - Math.floor(w / 2) + k * 3, y, 1, 1, '#fff3c4')
  }
}

function frame(g, x, y, w, h) {
  R(g, x - 1, y - 1, w + 2, h + 2, INK)
  R(g, x, y, w, h, '#d9a840')
  R(g, x, y, w, 1, '#f6d27a')
  R(g, x, y, 1, h, '#f6d27a')
  R(g, x, y + h - 1, w, 1, '#8f6a22')
  R(g, x + w - 1, y, 1, h, '#8f6a22')
  for (const [cx, cy] of [
    [x, y],
    [x + w - 1, y],
    [x, y + h - 1],
    [x + w - 1, y + h - 1],
  ])
    R(g, cx, cy, 1, 1, '#ffe9a8')
}

function drawPaintings(g, wing, w, mask) {
  wing.paintings.forEach((p, k) => {
    const taken = mask & (1 << k)
    if (p.face === 'down') {
      const x0 = p.i * T,
        y0 = p.j * T
      // Picture light.
      R(g, x0 + 4, y0 + 1, 8, 2, INK)
      R(g, x0 + 5, y0 + 1, 6, 1, '#c9a347')
      R(g, x0 + 7, y0 + 2, 2, 1, '#6b5530')
      if (taken) {
        // Where the frame hung, the wallpaper is brighter, and the nail is bare.
        R(g, x0 + 1, y0 + 3, 14, 10, 'rgba(255,240,210,0.16)')
        for (let x = 1; x < 15; x += 2) {
          R(g, x0 + x, y0 + 3, 1, 1, '#c99a42')
          R(g, x0 + x, y0 + 12, 1, 1, '#c99a42')
        }
        for (let y = 4; y < 12; y += 2) {
          R(g, x0 + 1, y0 + y, 1, 1, '#c99a42')
          R(g, x0 + 14, y0 + y, 1, 1, '#c99a42')
        }
        R(g, x0 + 7, y0 + 5, 2, 1, '#9a9aa6')
        return
      }
      frame(g, x0 + 1, y0 + 3, 14, 10)
      g.drawImage(w.art[k], x0 + 2, y0 + 4)
      pips(g, x0 + 8, y0 + 13, p.value)
    } else {
      // Paintings on the far side of a wall stand on an easel in front of it.
      const x0 = p.i * T,
        y0 = (p.j - 1) * T
      const wood = '#7a4e2c',
        woodD = '#4e3019'
      R(g, x0 + 2, y0 + 15, 12, 1, 'rgba(0,0,0,0.4)')
      for (let k = 0; k < 6; k++) {
        R(g, x0 + 4 - Math.floor(k / 3), y0 + 10 + k, 2, 1, INK)
        R(g, x0 + 10 + Math.floor(k / 3), y0 + 10 + k, 2, 1, INK)
      }
      for (let k = 0; k < 6; k++) {
        R(g, x0 + 4 - Math.floor(k / 3), y0 + 10 + k, 1, 1, wood)
        R(g, x0 + 11 + Math.floor(k / 3), y0 + 10 + k, 1, 1, woodD)
      }
      R(g, x0 + 7, y0, 2, 11, INK)
      R(g, x0 + 7, y0 + 1, 1, 9, woodD)
      R(g, x0 + 2, y0 + 10, 12, 2, INK)
      R(g, x0 + 3, y0 + 10, 10, 1, wood)
      if (taken) return
      frame(g, x0 + 1, y0 + 1, 14, 9)
      g.drawImage(w.art[k], x0 + 2, y0 + 2, 12, 7)
      pips(g, x0 + 8, y0 + 13, p.value)
    }
  })
}

// ---------- glints ----------

// Every so often a glint of light sweeps across each painting still on the wall.
const GLINT_EVERY = 3.4,
  GLINT_FOR = 0.75
function glintAt(k, now) {
  const u = (now - k * 1.3 + GLINT_EVERY * 10) % GLINT_EVERY
  return u < GLINT_FOR ? u / GLINT_FOR : -1
}
function paintingBox(p) {
  return p.face === 'down' ? { x: p.i * T + 1, y: p.j * T + 3, w: 14, h: 10 } : { x: p.i * T + 1, y: (p.j - 1) * T + 1, w: 14, h: 9 }
}
function glint(g, box, u) {
  // A diagonal streak crosses the frame, then a star sparkles on its corner.
  const band = -box.h + u * (box.w + box.h + 6)
  g.fillStyle = 'rgba(255,250,230,0.6)'
  for (let y = 0; y < box.h; y++)
    for (let x = 0; x < box.w; x++) {
      const d = x + y - band
      if (d >= 0 && d < 2) g.fillRect(box.x + x, box.y + y, 1, 1)
    }
  if (u > 0.55) {
    const k = Math.sin(((u - 0.55) / 0.45) * Math.PI)
    const arm = Math.round(k * 3)
    const cx = box.x + box.w - 2,
      cy = box.y + 1
    R(g, cx - arm, cy, arm * 2 + 1, 1, '#fff6cf')
    R(g, cx, cy - arm, 1, arm * 2 + 1, '#fff6cf')
    if (arm > 1) R(g, cx, cy, 1, 1, '#ffffff')
  }
}
let glintState = { wing: null, mask: 0, key: false, drawn: false }
// True while a glint is showing, or one just ended and needs clearing.
export function animating(now) {
  const { wing, mask, key, drawn } = glintState
  if (drawn) return true
  if (key && sparkleAt(now) >= 0) return true
  return !!wing && wing.paintings.some((_, k) => !(mask & (1 << k)) && glintAt(k, now) >= 0)
}

// ---------- the locked door and its key ----------

const sparkleAt = (now) => {
  const u = (now + 0.4) % 1.7
  return u < 0.6 ? u / 0.6 : -1
}

// Studded double doors in the wall, padlocked shut, or folded back once the
// thief has the key.
function lockDoor(g, lock, open) {
  const x0 = lock.x * T,
    y0 = lock.row * T
  R(g, x0, y0, 2 * T, 3, '#2b3150')
  R(g, x0, y0, 2 * T, 1, '#4a5378')
  R(g, x0, y0 + 3, 2 * T, 1, INK)
  const leaf = (x, w) => {
    R(g, x, y0 + 3, w, 13, INK)
    for (let y = 4; y < 15; y++)
      for (let dx = 1; dx < w - 1; dx++) R(g, x + dx, y0 + y, 1, 1, (x + dx) % 4 === 0 ? '#4e2f19' : y === 4 ? '#8a5a33' : '#6b4426')
    for (const by of [6, 12]) {
      R(g, x + 1, y0 + by, w - 2, 1, '#34343e')
      for (let dx = 2; dx < w - 2; dx += 4) R(g, x + dx, y0 + by, 1, 1, '#9a9aa8')
    }
  }
  if (!open) {
    leaf(x0, 16)
    leaf(x0 + 16, 16)
    R(g, x0 + 15, y0 + 4, 2, 11, INK)
  } else {
    leaf(x0, 5)
    leaf(x0 + 27, 5)
  }
}
// The padlock goes on above the dark, so the door can be found.
function padlock(g, lock, open) {
  const x0 = lock.x * T,
    y0 = lock.row * T
  if (!open) {
    R(g, x0 + 13, y0 + 6, 6, 4, INK)
    R(g, x0 + 14, y0 + 7, 1, 3, '#c9c1b0')
    R(g, x0 + 17, y0 + 7, 1, 3, '#c9c1b0')
    R(g, x0 + 14, y0 + 6, 4, 1, '#e6e1d6')
    R(g, x0 + 12, y0 + 9, 8, 6, INK)
    R(g, x0 + 13, y0 + 10, 6, 4, C.gold)
    R(g, x0 + 13, y0 + 10, 6, 1, '#ffe08a')
    R(g, x0 + 13, y0 + 13, 6, 1, '#b8913f')
    R(g, x0 + 15, y0 + 11, 2, 1, INK)
    R(g, x0 + 15, y0 + 12, 1, 1, INK)
  } else {
    // Open, hung on the left leaf.
    R(g, x0 + 1, y0 + 9, 4, 4, INK)
    R(g, x0 + 2, y0 + 10, 2, 2, C.gold)
    R(g, x0 + 3, y0 + 7, 1, 2, '#c9c1b0')
  }
}

function keySprite(g, x, y) {
  R(g, x - 5, y + 3, 11, 1, 'rgba(0,0,0,0.35)')
  R(g, x - 6, y - 2, 6, 5, INK)
  R(g, x - 5, y - 1, 4, 3, C.gold)
  R(g, x - 4, y, 2, 1, INK)
  R(g, x - 5, y - 1, 1, 1, '#fff2b0')
  R(g, x - 1, y - 1, 8, 3, INK)
  R(g, x - 1, y, 7, 1, C.gold)
  R(g, x + 3, y + 1, 4, 2, INK)
  R(g, x + 3, y + 1, 1, 1, '#d9a93a')
  R(g, x + 5, y + 1, 1, 1, '#d9a93a')
}

function keySparkle(g, x, y, u) {
  const arm = Math.round(Math.sin(u * Math.PI) * 3)
  R(g, x - arm, y, arm * 2 + 1, 1, '#fff6cf')
  R(g, x, y - arm, 1, arm * 2 + 1, '#fff6cf')
  R(g, x, y, 1, 1, '#ffffff')
}

// ---------- cameras ----------

const isCamera = (wing, i) => wing.guards[i]?.kind === 'camera'

// A boxy camera on a bracket, on the wall face above its spot, lens turned
// the way it looks.
function cameraBody(g, gd) {
  const x = P(gd.x),
    y = P(gd.y) - 14
  const dir = Math.cos(gd.a)
  const down = Math.sin(gd.a) > 0.85
  R(g, x - 1, y - 4, 3, 4, INK)
  R(g, x, y - 4, 1, 3, '#6b7385')
  R(g, x - 5, y - 1, 11, 7, INK)
  R(g, x - 4, y, 9, 5, '#b9bfcc')
  R(g, x - 4, y, 9, 1, '#e6e9f0')
  R(g, x - 4, y + 4, 9, 1, '#7d8496')
  // The lens.
  const lx = down ? x - 1 : dir > 0 ? x + 3 : x - 5
  const ly = down ? y + 4 : y + 1
  R(g, lx, ly, 3, 3, INK)
  R(g, lx + 1, ly + 1, 1, 1, '#5fa8ff')
}
function cameraLight(g, gd, on, hot) {
  const dir = Math.cos(gd.a)
  const x = P(gd.x) + (dir > 0 ? -3 : 3),
    y = P(gd.y) - 13
  R(g, x, y, 1, 1, on ? (hot ? '#ff5d6c' : '#ff8a5c') : '#5a2630')
}

// ---------- people ----------

const moved = (a, b) => !!b && Math.hypot(a.x - b.x, a.y - b.y) > 0.002
const step = (moving, time) => (moving ? Math.floor(time * 8) % 4 : 0)

function shadowAt(g, x, y) {
  R(g, x - 4, y - 1, 9, 2, 'rgba(0,0,0,0.4)')
  R(g, x - 3, y + 1, 7, 1, 'rgba(0,0,0,0.25)')
}

// Characters go on their own layer so plinths and door frames in front of
// them can cut them out, then the layer goes on top of the darkness.
function people(wing, w, list) {
  cg.clearRect(0, 0, AW, AH)
  const items = list.map((c) => ({ ...c, base: c.y }))
  for (const p of w.props) items.push({ prop: p, base: p.base })
  const rows = new Set(list.map((c) => Math.floor(c.y)))
  for (const j of rows)
    for (let i = 0; i < COLS; i++) {
      const t = tileAt(wing.grid, i, j)
      if (t !== FLOOR && t !== PLINTH && t !== LOCK) items.push({ tile: { i, j }, base: j + 1 })
    }
  items.sort((a, b) => a.base - b.base || (a.img ? -1 : 1))
  for (const it of items) {
    if (it.img) {
      cg.globalCompositeOperation = 'source-over'
      cg.globalAlpha = it.alpha ?? 1
      if (it.halo) cg.drawImage(halo(it.img, it.halo), P(it.x) - 10, P(it.y) - 23)
      cg.drawImage(it.img, P(it.x) - 9, P(it.y) - 22)
      cg.globalAlpha = 1
    } else {
      cg.globalCompositeOperation = 'destination-out'
      if (it.prop) cg.drawImage(it.prop.img, it.prop.x, it.prop.y)
      else cg.fillRect(it.tile.i * T, it.tile.j * T, T, T)
    }
  }
  cg.globalCompositeOperation = 'source-over'
  ag.drawImage(chars, 0, 0)
}

function bubble(g, x, y, glyph, fill) {
  R(g, x - 5, y - 9, 11, 9, INK)
  R(g, x - 4, y - 10, 9, 11, INK)
  R(g, x - 4, y - 9, 9, 9, fill)
  R(g, x - 1, y + 1, 3, 2, INK)
  R(g, x, y, 1, 2, fill)
  drawText(g, glyph, x, y - 7, INK, { center: true })
}

// ---------- the whole frame ----------

export function drawScene(ctx, s) {
  surfaces()
  const { wing, frame: f } = s
  const w = prepared(wing)
  const time = s.time || 0
  const g = ag
  g.globalAlpha = 1
  g.drawImage(w.image, 0, 0)
  drawPaintings(g, wing, w, f.mask)

  const loot = wing.paintings.filter((_, i) => f.mask & (1 << i)).length
  const th = f.thief
  const cast = []
  f.guards.forEach((gd, i) => {
    if (isCamera(wing, i)) return cameraBody(g, gd)
    cast.push({ x: gd.x, y: gd.y, img: guardSprite(gd.a, step(moved(gd, s.prev?.guards[i]), time), wing.guards[i].skin) })
  })
  cast.push({
    x: th.x,
    y: th.y,
    img: thiefSprite(th.a, step(th.moving && !th.lift && !th.wait, time), loot),
    halo: s.caught ? C.bad : C.route,
  })
  for (const c of cast) shadowAt(g, P(c.x), P(c.y))
  const lock = wing.lock
  if (lock) lockDoor(g, lock, !!f.key)

  lighting(wing, w, f.guards)
  // The padlock and key catch the light, so they can be found in the dark.
  if (lock) padlock(g, lock, !!f.key)
  if (lock && !f.key) keySprite(g, P(lock.key.x), P(lock.key.y))
  const sparkle = lock && !f.key && s.now != null ? sparkleAt(s.now) : -1
  if (sparkle >= 0) keySparkle(g, P(lock.key.x) - 4, P(lock.key.y) - 3, sparkle)

  // A camera's field of view, dotted above the dark, and its light blinking.
  f.guards.forEach((gd, i) => {
    if (!isCamera(wing, i)) return
    const pts = conePolygon(wing.grid, gd, wing.guards[i], 18)
    const hot = gd.sus > 0.3
    stamp(g, [...pts, pts[0]], 1, hot ? 'rgba(255,93,108,0.9)' : 'rgba(143,211,255,0.75)', [1, 2], Math.floor(time * 6))
    cameraLight(g, gd, hot || Math.floor(time * 2) % 2 === 0, hot)
  })

  // Planning marks sit above the dark so they always read.
  if (s.patrols)
    wing.guards.forEach((def) => {
      const pts = def.patrol.points
      if (pts.length > 1 && pts.some((p) => p.x !== pts[0].x || p.y !== pts[0].y))
        stamp(g, [...pts, pts[0]], 1, 'rgba(170,195,255,0.55)', [1, 3])
    })
  if (s.trail?.length) {
    // Footprints along the way already walked, left and right in turn.
    const gap = 4 / T
    let side = 1,
      acc = 0
    g.fillStyle = 'rgba(246,243,234,0.55)'
    for (let i = 1; i < s.trail.length; i++) {
      const a = s.trail[i - 1],
        b = s.trail[i]
      const d = Math.hypot(b.x - a.x, b.y - a.y)
      if (d < 1e-6) continue
      const nx = -(b.y - a.y) / d,
        ny = (b.x - a.x) / d
      for (acc += d; acc >= gap; acc -= gap) {
        const u = 1 - (acc - gap) / d
        const x = a.x + (b.x - a.x) * u,
          y = a.y + (b.y - a.y) * u
        g.fillRect(Math.round(x * T + nx * 1.5 * side), Math.round(y * T + ny * 1.5 * side), 1, 1)
        side = -side
      }
    }
  }
  // The whole way walked, for the share card.
  if (s.walked?.length > 1) line(g, s.walked, C.route)
  // A suggested way through, dashed in gold under the player's own route.
  if (s.hint) {
    const { path, knots, origin } = s.hint
    line(g, path, C.gold, [3, 3])
    for (const k of knots) {
      const here = k.x === origin.x && k.y === origin.y
      if (k.wait) tag(g, P(k.x) + 5, P(k.y) - (here ? 28 : 12), k.wait + 'S', C.gold)
    }
    const end = path.at(-1)
    if (end) {
      R(g, P(end.x) - 2, P(end.y) - 2, 5, 5, INK)
      R(g, P(end.x) - 1, P(end.y) - 1, 3, 3, C.gold)
    }
  }
  if (s.plan) drawPlan(g, s.plan)

  if (s.ghosts) {
    s.ghosts.guards.forEach((gd, i) => {
      const def = wing.guards[i]
      const pts = conePolygon(wing.grid, gd, def, 16)
      stamp(g, [...pts, pts[0]], 1, '#ffd98a', [1, 2])
      if (isCamera(wing, i)) return
      g.globalAlpha = 0.5
      g.drawImage(guardSprite(gd.a, 0, def.skin), P(gd.x) - 9, P(gd.y) - 22)
      g.globalAlpha = 1
    })
    const at = s.ghosts.at
    thickRing(g, P(at.x), P(at.y), 5, 5, C.white)
    drawText(g, s.ghosts.label, P(at.x), P(at.y) - 14, C.white, { outline: INK, center: true })
  }

  for (const e of s.rings || []) {
    const age = e.age / 0.6
    const r = Math.round(3 + age * 16)
    g.globalAlpha = Math.max(0, 0.85 * (1 - age))
    ring(g, P(e.x), P(e.y), r, Math.round(r * 0.8), C.loud)
    g.globalAlpha = 1
  }

  let glinting = false
  if (s.now != null)
    wing.paintings.forEach((p, k) => {
      const u = f.mask & (1 << k) ? -1 : glintAt(k, s.now)
      if (u < 0) return
      glint(g, paintingBox(p), u)
      glinting = true
    })
  glintState = { wing, mask: f.mask, key: !!lock && !f.key, drawn: glinting || sparkle >= 0 }

  const tx = P(th.x),
    ty = P(th.y)
  if (s.caught) thickRing(g, tx, ty - 6, 11, 11, C.bad)
  thickRing(g, tx, ty, 7, 3, s.caught ? C.bad : C.route)

  people(wing, w, cast)

  if (th.lift) {
    const pct = th.liftP ?? 0.5
    R(g, tx - 7, ty - 29, 15, 5, INK)
    R(g, tx - 6, ty - 28, 13, 3, '#3a2c10')
    R(g, tx - 6, ty - 28, Math.max(1, Math.round(13 * pct)), 3, C.gold)
  } else if (th.wait && s.running) bubble(g, tx, ty - 24, '...', C.white)

  f.guards.forEach((gd, i) => {
    const cam = isCamera(wing, i)
    const gx = P(gd.x) + (cam ? 12 : 0),
      gy = P(gd.y) - (cam ? 8 : 24)
    if (gd.mode === 'spot' || gd.sus > 0.55) bubble(g, gx, gy, '!', C.bad)
    else if (gd.mode === 'listen' || gd.sus > 0.02) bubble(g, gx, gy, '?', '#ffd36b')
  })
  for (const pop of s.pops || []) {
    g.globalAlpha = Math.max(0, 1 - pop.age)
    drawText(g, pop.text, P(pop.x), P(pop.y) - 32 - pop.age * 10, C.gold, { outline: INK, center: true })
    g.globalAlpha = 1
  }

  ctx.imageSmoothingEnabled = false
  ctx.drawImage(art, 0, 0, ctx.canvas.width, ctx.canvas.height)
}

function drawPlan(g, plan) {
  const { path, blocked, samples, grabs, knots, origin, hold, escaped, key, lockedAt } = plan
  if (blocked >= 0) {
    line(g, path.slice(0, blocked + 1), C.route)
    const rest = path.slice(Math.max(0, blocked - 1))
    stamp(g, rest, 4, INK, [4, 3])
    stamp(g, rest, 2, C.bad, [4, 3])
    const p = path[blocked]
    cross(g, P(p.x), P(p.y), C.bad)
  } else if (samples.length > 1) {
    const dash = plan.dashed ? [4, 3] : null
    stamp(g, samples, 4, INK, dash)
    // Mint is quiet, orange is loud.
    let start = 0
    for (let i = 1; i <= samples.length; i++) {
      if (i === samples.length || samples[i].loud !== samples[start].loud) {
        stamp(g, samples.slice(start, i + 1), 2, samples[start].loud ? C.loud : C.route, dash)
        start = i
      }
    }
    for (const gr of grabs) diamond(g, P(gr.x), P(gr.y), 3, C.gold)
    if (key) tag(g, P(key.x) + 5, P(key.y) - 12, 'KEY', C.gold)
    const end = samples.at(-1)
    if (lockedAt) {
      cross(g, P(lockedAt.x), P(lockedAt.y), C.bad)
      tag(g, P(lockedAt.x) + 5, P(lockedAt.y) - 12, 'LOCKED', C.bad)
    } else if (!escaped && knots.length) thickRing(g, P(end.x), P(end.y), 4, 4, C.bad)
  }
  knots.forEach((k, i) => {
    if (k.x === origin.x && k.y === origin.y) return
    knot(g, P(k.x), P(k.y), i === knots.length - 1)
  })
  knots.forEach((k) => {
    if (k.wait && !(k.x === origin.x && k.y === origin.y)) tag(g, P(k.x) + 5, P(k.y) - 12, k.wait + 'S')
  })
  if (hold) tag(g, P(origin.x) + 5, P(origin.y) - 28, hold + 'S')
}
