// Draws a frame of the museum as pixel art. The scene is composed on a small
// 240x304 canvas (16 art pixels per tile), then scaled up without smoothing.
import { COLS, FLOOR, PLINTH, LOCK, solidAt, tileAt } from './grid.js'
import { T, AW, AH, INK, makeCanvas, ctx2d, R, h3, hashStr, ellipsePoints, drawText, textWidth } from './pixel.js'
import { paintBuilding } from './building.js'
import { hung } from './art.js'
import { stillLight, skylights, makeScene, relight } from './light.js'
import { guardSprite, thiefSprite, thiefPose, halo } from './sprites.js'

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
  litData = null
// The last few lit museums, oldest first.
let lits = []
function surfaces() {
  if (art) return
  art = makeCanvas(AW, AH)
  ag = ctx2d(art)
  chars = makeCanvas(AW, AH)
  cg = ctx2d(chars)
  lits = Array.from({ length: 5 }, () => ({ key: '', g: ctx2d(makeCanvas(AW, AH)) }))
  litData = ag.createImageData(AW, AH)
}

// ---------- per-wing cache ----------

const wings = new Map()
function prepared(wing) {
  const key = wing.seed + ':' + wing.index
  let w = wings.get(key)
  if (w) return w
  w = paintBuilding(wing)
  w.key = key
  w.still = stillLight(wing, { ...w, moons: skylights(wing, (k) => h3(hashStr(key), k, 77)) })
  w.scenes = new Map()
  if (wings.size > 6) wings.clear()
  wings.set(key, w)
  return w
}

// The building as it stands now (which frames still hang, the door shut or
// open), with the lights that never move already on it.
function sceneOf(wing, w, mask, key) {
  const id = mask + ':' + !!key
  let scene = w.scenes.get(id)
  if (scene) return scene
  const c = makeCanvas(AW, AH)
  const g = ctx2d(c, { willReadFrequently: true })
  g.drawImage(w.image, 0, 0)
  hang(g, wing, mask)
  if (wing.lock) lockDoor(g, wing.lock, !!key)
  scene = makeScene(g.getImageData(0, 0, AW, AH).data, w.still)
  if (w.scenes.size > 8) w.scenes.clear()
  w.scenes.set(id, scene)
  return scene
}

// How far a guard has got in making sense of what it sees, 0 to 1.
const heat = (g, cam) => (g.mode === 'spot' ? 1 : Math.min(1, (g.sus || 0) / 0.3) * (cam ? 1 : 0.55))

// The lit museum. Working out the light is the dear part of a frame, so while
// nobody moves an earlier one is used again.
function museum(wing, w, f, dim) {
  const pose = f.guards.map((g) => [g.x.toFixed(3), g.y.toFixed(3), g.a.toFixed(3), heat(g).toFixed(1)].join()).join(';')
  const key = [w.key, f.mask, !!f.key, dim, pose].join('|')
  const had = lits.find((l) => l.key === key)
  if (had) return had.g.canvas
  const lit = lits.shift()
  lits.push(lit)
  lit.key = key
  relight(
    litData.data,
    sceneOf(wing, w, f.mask, f.key),
    wing.grid,
    f.guards.map((g, i) => ({ g, def: wing.guards[i], heat: heat(g, wing.guards[i].kind === 'camera') })),
    dim,
  )
  lit.g.putImageData(litData, 0, 0)
  lit.g.drawImage(w.glow, 0, 0)
  return lit.g.canvas
}

// The edge of what a guard sees, for outlines.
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

// Where a painting hangs. On the far side of a wall it stands on an easel.
function paintingBox(p) {
  const img = hung(p)
  const x = p.i * T + 8 - img.width / 2,
    y = (p.face === 'down' ? p.j * T + 15 : (p.j - 1) * T + 11) - img.height
  return { x, y, w: img.width, h: img.height }
}

function hang(g, wing, mask) {
  wing.paintings.forEach((p, k) => {
    const taken = mask & (1 << k)
    const box = paintingBox(p)
    if (p.face === 'down') {
      const x0 = p.i * T,
        y0 = p.j * T
      if (!taken) {
        // It leans out from the wall a little.
        R(g, box.x + 1, box.y + box.h, box.w - 1, 1, 'rgba(0,0,0,0.45)')
        R(g, box.x + box.w, box.y + 2, 1, box.h - 2, 'rgba(0,0,0,0.3)')
        g.drawImage(hung(p), box.x, box.y)
        return
      }
      // Where the frame hung, the paper never faded, and the nail is bare.
      R(g, x0 - 1, y0 + 4, 18, 8, 'rgba(255,244,214,0.3)')
      for (let x = -1; x < 17; x += 3) for (const y of [4, 11]) R(g, x0 + x, y0 + y, 2, 1, 'rgba(60,30,20,0.35)')
      R(g, x0 + 7, y0 + 5, 2, 1, '#e6e6f0')
      R(g, x0 + 7, y0 + 6, 1, 1, '#6a6a78')
      return
    }
    const x0 = p.i * T,
      y0 = (p.j - 1) * T
    const wood = '#b07a4c',
      woodD = '#7c5030'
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
    if (!taken) g.drawImage(hung(p), box.x, box.y)
  })
}

// Up over the dark: the brass lamp above each frame, and the pips that say
// what it's worth.
function lampsAndPips(g, wing, mask) {
  wing.paintings.forEach((p, k) => {
    const box = paintingBox(p)
    const x = p.i * T + 8
    if (p.face === 'down') {
      R(g, x - 4, box.y - 3, 8, 2, INK)
      R(g, x - 3, box.y - 3, 6, 1, '#e0b85a')
      R(g, x - 3, box.y - 2, 6, 1, '#fff3c4')
    }
    if (!(mask & (1 << k))) pips(g, x, box.y + box.h + (p.face === 'down' ? 1 : 2), p.value)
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

// Every so often the thief looks one way, then the other, before setting off.
// Returns the way to face, or null to go on as before.
export function glanceAt(now) {
  const u = now % 5.2
  return u > 4 && u < 4.5 ? 0 : u >= 4.5 && u < 5 ? Math.PI : null
}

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

// A speech bubble over a guard. `full` fills it from the bottom, red: how close
// the guard is to being sure.
function bubble(g, x, y, glyph, fill, full = 0) {
  R(g, x - 5, y - 9, 11, 9, INK)
  R(g, x - 4, y - 10, 9, 11, INK)
  R(g, x - 4, y - 9, 9, 9, fill)
  const h = Math.round(Math.min(1, full) * 9)
  if (h) R(g, x - 4, y - h, 9, h, C.bad)
  R(g, x - 1, y + 1, 3, 2, INK)
  R(g, x, y, 1, 2, h ? C.bad : fill)
  drawText(g, glyph, x, y - 7, INK, { center: true })
}

// ---------- tracks ----------

const STRIDE = 4 / T
const tracks = new WeakMap()
// Footprints for a whole run, left and right in turn, each with its moment.
export function footprints(run) {
  let out = tracks.get(run)
  if (out) return out
  out = []
  let side = 1,
    acc = 0
  for (let i = 1; i < run.frames.length; i++) {
    const a = run.frames[i - 1].thief,
      b = run.frames[i].thief
    const d = Math.hypot(b.x - a.x, b.y - a.y)
    if (d < 1e-6) continue
    acc += d
    if (acc < STRIDE) continue
    acc -= STRIDE
    out.push({ x: Math.round(b.x * T - ((b.y - a.y) / d) * 1.5 * side), y: Math.round(b.y * T + ((b.x - a.x) / d) * 1.5 * side), t: run.frames[i].t, loud: b.loud })
    side = -side
  }
  tracks.set(run, out)
  return out
}

// ---------- the lift ----------

// The painting comes off its hook, into the thief's arms, then into the sack.
function carry(g, wing, f) {
  const th = f.thief
  let k = -1,
    best = 0.7
  wing.paintings.forEach((p, i) => {
    const d = Math.hypot(p.x - th.x, p.y - th.y)
    if (f.mask & (1 << i) && d < best) {
      best = d
      k = i
    }
  })
  if (k < 0) return
  const p = wing.paintings[k],
    img = hung(p),
    box = paintingBox(p),
    u = th.liftP ?? 0.5
  const hx = P(th.x) - img.width / 2,
    hy = P(th.y) - 6 - img.height / 2
  if (u < 0.75) {
    const v = Math.min(1, u / 0.35)
    g.drawImage(img, Math.round(box.x + (hx - box.x) * v), Math.round(box.y + (hy - box.y) * v - Math.sin(v * Math.PI) * 3))
    return
  }
  const n = 1 - (u - 0.75) / 0.3
  const w = Math.max(4, Math.round(img.width * n)),
    h = Math.max(3, Math.round(img.height * n))
  g.drawImage(img, P(th.x) - Math.round(w / 2), P(th.y) - 6 - Math.round(h / 2), w, h)
}

// ---------- the whole frame ----------

// Corners round the square a keyboard player is pointing at.
function brackets(g, x, y, color) {
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    R(g, x + sx * 7 - (sx > 0 ? 3 : 1), y + sy * 7 - 1, 5, 3, INK)
    R(g, x + sx * 7 - 1, y + sy * 7 - (sy > 0 ? 3 : 1), 3, 5, INK)
  }
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    R(g, x + sx * 7 - (sx > 0 ? 2 : 0), y + sy * 7, 3, 1, color)
    R(g, x + sx * 7, y + sy * 7 - (sy > 0 ? 2 : 0), 1, 3, color)
  }
}

export function drawScene(ctx, s) {
  surfaces()
  const { wing, frame: f } = s
  const w = prepared(wing)
  const time = s.time || 0
  const g = ag
  g.globalAlpha = 1
  g.drawImage(museum(wing, w, f, s.caught ? 0.62 : 1), 0, 0)
  lampsAndPips(g, wing, f.mask)

  const loot = wing.paintings.filter((_, i) => f.mask & (1 << i)).length
  const th = f.thief
  const cast = []
  f.guards.forEach((gd, i) => {
    if (isCamera(wing, i)) return cameraBody(g, gd)
    cast.push({ x: gd.x, y: gd.y, img: guardSprite(gd.a, step(moved(gd, s.prev?.guards[i]), time), wing.guards[i].skin) })
  })
  const pose = s.caught ? 'caught' : th.lift ? 'lift' : null
  cast.push({
    x: th.x,
    y: th.y,
    img: pose ? thiefPose(pose, loot) : thiefSprite(s.glance ?? th.a, step(th.moving && !th.wait, time), loot),
    halo: s.caught ? C.bad : C.route,
  })
  for (const c of cast) shadowAt(g, P(c.x), P(c.y))
  const lock = wing.lock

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
        stamp(g, [...pts, pts[0]], 1, 'rgba(190,212,255,0.6)', [1, 3])
    })
  for (const p of s.prints || []) {
    if (p.t > f.t) break
    g.fillStyle = p.loud ? 'rgba(255,190,130,0.8)' : 'rgba(246,243,234,0.6)'
    g.fillRect(p.x, p.y, 1, 1)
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
  // What a click here would add to the route.
  if (s.reach?.length > 1) stamp(g, s.reach, 1, 'rgba(246,243,234,0.75)', [2, 2])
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
    drawText(g, s.ghosts.label, P(at.x), P(at.y) + (P(at.y) < 20 ? 12 : -14), C.white, { outline: INK, center: true })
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
  // Whoever has the thief in their sights, and the line between them.
  if (s.glare) {
    const { from, to } = s.glare
    stamp(g, [from, to], 3, INK, [3, 2])
    stamp(g, [from, to], 1, C.bad, [3, 2])
  }
  if (s.caught) thickRing(g, tx, ty - 6, 12, 12, C.bad)
  thickRing(g, tx, ty, 7, 3, s.caught ? C.bad : C.route)

  people(wing, w, cast)

  if (th.lift) {
    if (!s.caught) carry(g, wing, f)
    const pct = th.liftP ?? 0.5
    R(g, tx - 7, ty - 29, 15, 5, INK)
    R(g, tx - 6, ty - 28, 13, 3, '#3a2c10')
    R(g, tx - 6, ty - 28, Math.max(1, Math.round(13 * pct)), 3, C.gold)
  } else if (th.wait && s.running) bubble(g, tx, ty - 24, '...', C.white)

  // Where the thief was seen along the way, numbered as in the panel.
  for (const c of s.calls || []) {
    const x = P(c.x),
      y = P(c.y)
    const color = c.caught ? C.bad : c.peak > 0.5 ? C.loud : '#ffd36b'
    diamond(g, x, y, 2, color)
    tag(g, x - 1 - Math.floor(textWidth(String(c.n)) / 2), y - 13, String(c.n), color)
  }

  f.guards.forEach((gd, i) => {
    const cam = isCamera(wing, i)
    const gx = P(gd.x) + (cam ? 12 : 0),
      gy = Math.max(11, P(gd.y) - (cam ? 8 : 24))
    if (gd.mode === 'spot' || gd.sus > 0.55) bubble(g, gx, gy, '!', '#ffb3a8', gd.sus)
    else if (gd.mode === 'listen' || gd.sus > 0.02) bubble(g, gx, gy, '?', '#ffd36b', gd.sus)
  })
  if (s.glare?.name) {
    // On the side of the guard away from the thief.
    const { from, to, name } = s.glare
    const n = textWidth(name) + 6
    const right = to.x < from.x || (to.x === from.x && from.x < COLS / 2)
    tag(g, Math.max(2, Math.min(AW - n, right ? P(from.x) + 9 : P(from.x) - 7 - n)), Math.max(2, P(from.y) - 14), name, C.bad)
  }
  for (const pop of s.pops || []) {
    g.globalAlpha = Math.max(0, Math.min(1, 2 - pop.age * 2))
    drawText(g, pop.text, Math.max(12, Math.min(AW - 12, P(pop.x))), Math.max(3, P(pop.y) - 36) - pop.age * (P(pop.y) < 40 ? -14 : 10), C.gold, { outline: INK, center: true })
    g.globalAlpha = 1
  }
  if (s.cursor) brackets(g, P(s.cursor.x), P(s.cursor.y), s.cursor.held ? C.gold : C.white)

  ctx.imageSmoothingEnabled = false
  ctx.drawImage(art, 0, 0, ctx.canvas.width, ctx.canvas.height)
}

function drawPlan(g, plan) {
  const { path, blocked, samples, grabs, knots, origin, hold, escaped, key, lockedAt } = plan
  let stops = null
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
    } else if (!escaped && knots.length) {
      thickRing(g, P(end.x), P(end.y), 4, 4, C.bad)
      if (plan.short && !plan.quiet) stops = end
    }
  }
  knots.forEach((k, i) => {
    if (k.x === origin.x && k.y === origin.y) return
    knot(g, P(k.x), P(k.y), i === knots.length - 1)
  })
  knots.forEach((k) => {
    if (k.wait && !(k.x === origin.x && k.y === origin.y)) tag(g, P(k.x) + 5, P(k.y) - 12, k.wait + 'S')
  })
  if (hold) tag(g, P(origin.x) + 5, P(origin.y) - 28, hold + 'S')
  if (stops) {
    const n = textWidth('STOPS SHORT') + 6
    tag(g, Math.max(18, Math.min(AW - 18 - n, P(stops.x) - Math.floor(n / 2))), P(stops.y) + 7, 'STOPS SHORT', C.bad)
  }
}
