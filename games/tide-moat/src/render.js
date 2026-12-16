// Draws one frame of the beach. Water, trenches and walls are drawn pixel by
// pixel from the tide's grid, smoothed between cells: shallow water is clear
// turquoise over the sand, deeper water darker, with foam at its edges, swell
// lines rolling in from the sea and ripples running the way the stream flows.
// The castle is drawn as columns of sand, one per cell, so it slumps exactly
// where the water eats it. Then the flag, the bucket and spade, a crab, gulls,
// spray and the planning overlays.
import { R, drawText, textWidth, h3, rgb, makeCanvas, ctx2d } from './pixel.js'
import { PAL, bucket, spade } from './paint.js'
import { AW, AH, GW, GH, CELL, DIG, idx, SEA_ROWS, CASTLE_H as CASTLE_ROWS } from './beach.js'

let floats = [],
  puffs = [],
  spray = [],
  frameCanvas = null,
  frameCtx = null,
  frameImg = null,
  frameBuf = null,
  lastSea = 0

export function resetEffects() {
  floats = []
  puffs = []
  spray = []
}
export function floatText(x, y, text, color = '#ffffff') {
  floats.push({ x, y, text, color, life: 1.3 })
}
export function sandPuff(x, y) {
  for (let k = 0; k < 6; k++)
    puffs.push({ x, y: y - 4, vx: (Math.random() - 0.5) * 30, vy: -10 - Math.random() * 20, life: 0.5 + Math.random() * 0.3 })
}

export function updateEffects(dt, view) {
  const t = view.tide
  // Spray where a rising surge meets the sand.
  if (view.moving && !view.reduced && t.seaLevel != null) {
    const rising = t.seaLevel > lastSea + 0.0005
    lastSea = t.seaLevel
    if (rising && t.sea && Math.random() < 0.9) {
      for (let k = 0; k < 6; k++) {
        const x = Math.floor(Math.random() * GW)
        // The topmost sea cell in this column.
        let y = GH - 1
        while (y > 0 && t.sea[idx(x, y - 1)]) y--
        if (y >= GH - SEA_ROWS) continue
        spray.push({ x: x * CELL + Math.random() * 4, y: y * CELL + 1, vx: (Math.random() - 0.5) * 8, vy: -14 - Math.random() * 14, life: 0.35 + Math.random() * 0.25 })
      }
    }
  }
  for (const p of puffs) {
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.vy += 60 * dt
    p.life -= dt
  }
  for (const s of spray) {
    s.x += s.vx * dt
    s.y += s.vy * dt
    s.vy += 50 * dt
    s.life -= dt
  }
  puffs = puffs.filter((p) => p.life > 0).slice(-80)
  spray = spray.filter((s) => s.life > 0).slice(-120)
  for (const f of floats) {
    f.life -= dt
    f.y -= dt * 10
  }
  floats = floats.filter((f) => f.life > 0)
}

const C = Object.fromEntries(Object.entries(PAL).map(([k, v]) => [k, rgb(v)]))
const pack = (r, g, b) => (255 << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)

// Bilinear weights per pixel column and row, worked out once.
const TX = new Float32Array(AW),
  X0 = new Int16Array(AW),
  X1 = new Int16Array(AW),
  TY = new Float32Array(AH),
  Y0 = new Int16Array(AH),
  Y1 = new Int16Array(AH)
for (let x = 0; x < AW; x++) {
  const f = Math.max(0, Math.min(GW - 1, (x + 0.5 - 2) / CELL))
  X0[x] = Math.floor(f)
  X1[x] = Math.min(GW - 1, X0[x] + 1)
  TX[x] = f - X0[x]
}
for (let y = 0; y < AH; y++) {
  const f = Math.max(0, Math.min(GH - 1, (y + 0.5 - 2) / CELL))
  Y0[y] = Math.floor(f)
  Y1[y] = Math.min(GH - 1, Y0[y] + 1)
  TY[y] = f - Y0[y]
}
const bil = (f, x, y) => {
  const r0 = Y0[y] * GW,
    r1 = Y1[y] * GW,
    tx = TX[x],
    ty = TY[y]
  const a = f[r0 + X0[x]],
    b = f[r0 + X1[x]],
    c = f[r1 + X0[x]],
    d = f[r1 + X1[x]]
  return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty
}

const rel = new Float32Array(GW * GH)
const speed = new Float32Array(GW * GH)

function surface(view) {
  const { tide: t, base, now } = view
  const src = view.preview || t
  for (let i = 0; i < rel.length; i++) {
    rel[i] = t.castle[i] > 0 ? 0 : src.trench[i] ? -DIG : src.heap[i]
    const w = t.water[i]
    speed[i] = w > 0.02 ? Math.sqrt(t.fx[i] * t.fx[i] + t.fy[i] * t.fy[i]) / (w < 0.15 ? 0.15 : w) : 0
  }
  frameBuf.set(base.pixels)
  const W = t.water,
    WET = t.wet,
    SEA = t.sea
  const slow = view.moving ? now : 0
  const swell = Math.floor(slow * 10)
  const spark = Math.floor(now * 3)
  for (let y = 0; y < AH; y++)
    for (let x = 0; x < AW; x++) {
      const o = y * AW + x
      const p = frameBuf[o]
      let r = p & 255,
        g = (p >> 8) & 255,
        b = (p >> 16) & 255
      const cell = ((y >> 2) * GW + (x >> 2)) | 0
      // Damp where the water has been.
      const wet = bil(WET, x, y)
      if (wet > 0.04) {
        const k = 1 - 0.2 * (wet > 1 ? 1 : wet)
        r *= k
        g *= k
        b *= k
      }
      // Trenches and walls.
      const rv = bil(rel, x, y)
      if (rv < -0.5) {
        const deep = -rv / DIG
        const up = bil(rel, x, y > 1 ? y - 2 : y),
          dn = bil(rel, x, y < AH - 2 ? y + 2 : y)
        let col = deep > 0.8 ? C.trench : C.trenchD
        if (deep < 0.8 && dn < up) col = C.trench // the far wall catches the light
        if (deep < 0.55) col = dn < up ? C.damp : C.trenchD
        const n = h3(x, y, 3)
        const k = (n > 0.9 ? 0.92 : 1) * (1 - 0.15 * (wet > 1 ? 1 : wet))
        r = col[0] * k
        g = col[1] * k
        b = col[2] * k
      } else if (rv > 0.35) {
        const up = bil(rel, x, y > 1 ? y - 2 : y),
          dn = bil(rel, x, y < AH - 2 ? y + 2 : y)
        const gy = dn - up
        let col = gy > 0.35 ? C.heapL : gy < -0.35 ? C.heapD : C.heap
        if (rv < 0.9 && gy <= 0.35) col = C.sandSh
        const n = h3(x, y, 5)
        const k = (n > 0.92 ? 0.94 : n < 0.05 ? 1.04 : 1) * (1 - 0.18 * (wet > 1 ? 1 : wet))
        r = col[0] * k
        g = col[1] * k
        b = col[2] * k
      }
      // Water.
      const w = bil(W, x, y)
      if (w > 0.03) {
        const sea = SEA && SEA[cell]
        let cr, cg, cb, a
        if (w < 0.3) {
          ;[cr, cg, cb] = C.waterS
          a = 0.35 + w
        } else if (w < 1.2) {
          const t2 = (w - 0.3) / 0.9
          cr = C.waterS[0] + (C.waterM[0] - C.waterS[0]) * t2
          cg = C.waterS[1] + (C.waterM[1] - C.waterS[1]) * t2
          cb = C.waterS[2] + (C.waterM[2] - C.waterS[2]) * t2
          a = 0.7 + t2 * 0.15
        } else if (w < 3.5) {
          const t2 = (w - 1.2) / 2.3
          cr = C.waterM[0] + (C.waterD[0] - C.waterM[0]) * t2
          cg = C.waterM[1] + (C.waterD[1] - C.waterM[1]) * t2
          cb = C.waterM[2] + (C.waterD[2] - C.waterM[2]) * t2
          a = 0.88
        } else {
          const t2 = Math.min(1, (w - 3.5) / 4)
          cr = C.waterD[0] + (C.sea[0] - C.waterD[0]) * t2
          cg = C.waterD[1] + (C.sea[1] - C.waterD[1]) * t2
          cb = C.waterD[2] + (C.sea[2] - C.waterD[2]) * t2
          a = 0.95
        }
        r = r + (cr - r) * a
        g = g + (cg - g) * a
        b = b + (cb - b) * a
        let foam = 0
        // Foam at the water's edge.
        if (w < 0.4) {
          const dry = (xx, yy) => xx < 0 || yy < 0 || xx >= AW || yy >= AH || bil(W, xx, yy) < 0.03
          if (dry(x - 2, y) || dry(x + 2, y) || dry(x, y - 2) || dry(x, y + 2)) foam = (x + y) & 1 ? 0.7 : 0.4
        }
        // Swell rolling in.
        if (sea && w > 0.5) {
          const wob = (h3(x >> 4, 1, 9) - 0.5) * 6 + ((x & 15) < 8 ? (x & 7) / 2 : 4 - (x & 7) / 2)
          const v = (((y + swell + wob) % 17) + 17) % 17
          if (v < 1) foam = Math.max(foam, w < 2 ? 0.6 : 0.35)
          else if (v < 2.2 && w < 2.5) foam = Math.max(foam, 0.18)
        }
        // Ripples running with the flow.
        const s = speed[cell]
        if (s > 0.03 && !sea) {
          const fx = t.fx[cell],
            fy = t.fy[cell]
          const m = Math.sqrt(fx * fx + fy * fy) || 1
          const ph = (x * fx + y * fy) / m - slow * 22
          const v = ((ph % 6) + 6) % 6
          if (v < 1 && h3(x, y, 1) > 0.25) foam = Math.max(foam, 0.45)
        }
        if (w > 0.4 && h3(x, y, spark) > 0.996) foam = 1
        if (foam) {
          r = r + (C.foam[0] - r) * foam
          g = g + (C.foam[1] - g) * foam
          b = b + (C.foam[2] - b) * foam
        }
      }
      frameBuf[o] = pack(r, g, b)
    }
  frameCtx.putImageData(frameImg, 0, 0)
}

// The castle: a column of sand per cell, drawn back to front.
const TOWERS = [
  [0, 0],
  [7, 0],
  [0, 5],
  [7, 5],
]
function merlon(g, x, y) {
  R(g, x, y, 2, 1, '#fff6da')
  R(g, x, y + 1, 2, 1, PAL.castleTop)
  R(g, x, y + 2, 2, 2, PAL.castle)
}
function castle(g, view) {
  const { b, tide: t, now } = view
  const box = b.castleBox
  const Hk = 1.5
  const C2 = t.castle
  const hAt = (x, y) => (x < box.x0 || x > box.x1 || y < box.y0 || y > box.y1 ? 0 : C2[idx(x, y)])
  // Its shadow on the sand, falling down and to the right.
  g.globalAlpha = 0.22
  for (let y = box.y0; y <= box.y1; y++)
    for (let x = box.x0; x <= box.x1; x++) {
      const c = C2[idx(x, y)]
      if (c <= 0.5) continue
      R(g, x * CELL + 2, y * CELL + 2, 4 + Math.round(c * 0.5), 3, '#5a3d1e')
    }
  g.globalAlpha = 1
  for (let y = box.y0; y <= box.y1; y++)
    for (let x = box.x0; x <= box.x1; x++) {
      const i = idx(x, y)
      const c = C2[i]
      if (c <= 0) continue
      const full = b.castle[i]
      const h = Math.round(c * Hk)
      const px = x * CELL,
        py = y * CELL
      const part = b.part[i]
      const worn = c < full - 0.3
      const wet = t.wet[i] > 0.3 || (y + 1 < GH && t.wet[i + GW] > 0.3)
      // Front face.
      R(g, px, py + 4 - h, 4, h, PAL.castle)
      if (part <= 4) for (let k = 3; k < h - 1; k += 3) R(g, px, py + 4 - h + k, 4, 1, PAL.castleD)
      if (hAt(x + 1, y) < c - 0.3) R(g, px + 3, py + 4 - h, 1, h, PAL.castleD)
      if (hAt(x - 1, y) < c - 0.3) R(g, px, py + 4 - h, 1, h, '#ecd09b')
      if (wet) R(g, px, py + 4 - Math.min(h, 3), 4, Math.min(h, 3), PAL.castleW)
      // Top face, lit from the top left.
      R(g, px, py - h, 4, 4, worn ? PAL.castle : PAL.castleTop)
      if (hAt(x, y - 1) < c - 0.3) R(g, px, py - h, 4, 1, '#fff6da')
      if (hAt(x + 1, y) < c - 0.3) R(g, px + 3, py - h, 1, 4, PAL.castle)
      if (worn) for (let k = 0; k < 4; k++) if (h3(x, y, k) < 0.5) R(g, px + k, py - h + (k & 1 ? 1 : 2), 1, 2, PAL.castleD)
      // Battlements along the back and front of the towers and the keep.
      if (!worn) {
        const lx = x - box.x0,
          ly = y - box.y0
        let back = false,
          front = false
        if (part <= 3) {
          const [tx, ty] = TOWERS[part]
          back = ly === ty
          front = ly === ty + 2
        } else if (part === 4) {
          back = ly === 3
          front = ly === 4
        }
        if (back) merlon(g, px + 1, py - h - 2)
        if (front) merlon(g, px + 1, py - h + 2)
        // Windows in the front towers, a door in the keep.
        if (part >= 2 && part <= 3 && ly === CASTLE_ROWS - 1 && lx % 7 === 1 && h > 9) {
          R(g, px + 1, py + 4 - h + 6, 2, 3, PAL.castleW)
          R(g, px + 1, py + 4 - h + 5, 2, 1, PAL.castleD)
        }
        if (part === 4 && ly === 4 && (lx === 4 || lx === 5) && h > 9) R(g, px + (lx === 4 ? 2 : 0), py + 4 - 6, 2, 6, PAL.castleW)
      }
      // A gate in the front wall, and shells pressed into the back one.
      if (part === 5 && y === box.y1 && h > 5 && (x - box.x0 === 4 || x - box.x0 === 5)) R(g, px + (x - box.x0 === 4 ? 2 : 0), py + 4 - 5, 2, 5, PAL.castleW)
      if (part === 5 && y === box.y0 && h > 5 && x % 2 === 0) R(g, px + 1, py + 6 - h, 2, 1, PAL.shellP)
    }
  // The flag on the keep, while the keep stands.
  let kx = 0,
    ky = 0,
    kc = 0
  for (let y = box.y0; y <= box.y1; y++)
    for (let x = box.x0; x <= box.x1; x++)
      if (b.part[idx(x, y)] === 4 && t.castle[idx(x, y)] > kc) {
        kc = t.castle[idx(x, y)]
        kx = x
        ky = y
      }
  if (kc > 3) {
    const fx = kx * CELL + 2,
      fy = ky * CELL - Math.round(kc * Hk) - 1
    R(g, fx, fy - 11, 1, 12, PAL.fenceD)
    const wave = view.moving || view.planning ? Math.floor(now * 5) % 2 : 0
    R(g, fx + 1, fy - 11, 5, 2, PAL.bucket)
    R(g, fx + 1, fy - 9, 4, 2, PAL.bucket)
    R(g, fx + 5, fy - 10 + wave, 2, 1, PAL.bucket)
    R(g, fx + 1, fy - 11, 2, 1, '#ffd6cf')
  } else if (kc > 0) {
    // Fallen over.
    const fx = kx * CELL,
      fy = ky * CELL - Math.round(kc * Hk) + 2
    R(g, fx - 6, fy, 11, 1, PAL.fenceD)
    R(g, fx - 8, fy - 1, 3, 3, PAL.bucket)
  }
}

// A crab scuttling sideways just above the waterline, decoration only.
function crab(g, view) {
  const { now, b, tide: t } = view
  const span = 60
  const time = view.moving || view.planning ? now : 0
  const k = (time * 0.2) % 2
  const u = k < 1 ? k : 2 - k
  const base = b.cx < GW / 2 ? AW - 80 : 20
  const x = Math.round(base + u * span)
  let row = GH - SEA_ROWS
  const col = Math.max(0, Math.min(GW - 1, x >> 2))
  if (t.sea) while (row > 0 && t.sea[idx(col, row - 1)]) row--
  const y = row * CELL - 6
  const step = Math.floor(time * 8) % 2
  R(g, x - 3, y + 2, 7, 1, 'rgba(60, 30, 20, 0.25)')
  R(g, x - 2, y - 1, 5, 3, '#e2563e')
  R(g, x - 1, y - 2, 3, 1, '#f07a5c')
  R(g, x - 4, y - 3, 2, 2, '#e2563e')
  R(g, x + 3, y - 3, 2, 2, '#e2563e')
  R(g, x - 1, y - 2, 1, 1, PAL.ink)
  R(g, x + 1, y - 2, 1, 1, PAL.ink)
  for (const s of [-1, 1]) {
    R(g, x + s * 3, y + (step ? 0 : 1), 1, 1, '#b8402c')
    R(g, x + s * 4, y + (step ? 1 : 0), 1, 1, '#b8402c')
  }
}

function gulls(g, view) {
  if (view.reduced) return
  const t = view.now
  for (let k = 0; k < 2; k++) {
    const period = 17 + k * 6
    const u = ((t + k * 9) % period) / period
    const x = Math.round(-20 + u * (AW + 40)),
      y = Math.round(60 + k * 90 + Math.sin(t * 0.7 + k) * 8)
    const flap = Math.floor(t * 4 + k) % 2
    R(g, x + 6, y + 30, 5, 1, 'rgba(60, 50, 40, 0.18)')
    R(g, x, y, 1, 1, '#f4f4f0')
    R(g, x - 3, y - 1 - flap, 3, 1, '#f4f4f0')
    R(g, x + 1, y - 1 - flap, 3, 1, '#f4f4f0')
    R(g, x - 4, y - flap * 2, 1, 1, '#9aa0a8')
    R(g, x + 4, y - flap * 2, 1, 1, '#9aa0a8')
  }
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

// Where the next wave's biggest surge will reach: a dotted line of foam.
function forecast(g, view) {
  const m = view.flood
  if (!m) return
  const blink = Math.floor(view.now * 4) % 2
  g.fillStyle = 'rgba(244, 251, 255, 0.9)'
  for (let y = 0; y < GH - SEA_ROWS; y++)
    for (let x = 0; x < GW; x++) {
      const i = idx(x, y)
      if (!m[i]) continue
      const px = x * CELL,
        py = y * CELL
      if (y > 0 && !m[i - GW]) for (let k = 0; k < 4; k += 2) g.fillRect(px + k + ((x + blink) & 1), py, 1, 1)
      if (x > 0 && !m[i - 1]) for (let k = 0; k < 4; k += 2) g.fillRect(px, py + k + blink, 1, 1)
      if (x < GW - 1 && !m[i + 1]) for (let k = 0; k < 4; k += 2) g.fillRect(px + 3, py + k + blink, 1, 1)
    }
  // Label the line out on the open beach, on the side away from the castle.
  if (view.nextWave) {
    const col = view.b.cx < GW / 2 ? GW - 6 : 5
    let row = GH - SEA_ROWS
    while (row > 0 && m[idx(col, row - 1)]) row--
    tag(g, 'WAVE ' + view.nextWave, col * CELL + 2, row * CELL - 9, '#bfefff')
  }
}

// Storm Thursday: a grey wash, slanting rain, and a marker on the side the
// swell drives in from.
function storm(g, view) {
  const { b, now } = view
  R(g, 0, 0, AW, AH, 'rgba(40, 52, 72, 0.16)')
  if (!view.reduced) {
    g.fillStyle = 'rgba(214, 230, 246, 0.55)'
    const t = view.moving || view.planning ? now : 0
    for (let k = 0; k < 70; k++) {
      const x = (h3(k, 1, 5) * (AW + 40) + t * 60 * b.storm.side * -0.4) % (AW + 40),
        y = (h3(k, 2, 5) * AH + t * 180) % AH
      const px = Math.round(b.storm.side > 0 ? AW - x : x),
        py = Math.round(y)
      for (let j = 0; j < 3; j++) g.fillRect(px - j * b.storm.side * -1, py + j, 1, 1)
    }
  }
  // The label, and an arrow pointing the way the swell drives.
  const y = (GH - SEA_ROWS) * CELL - 12
  const x = b.storm.side > 0 ? AW - 26 : 26
  tag(g, 'SWELL', x, y, '#ffd36b')
  const ax = b.storm.side > 0 ? x - 20 : x + 20,
    d = -b.storm.side
  R(g, ax - 3, y + 2, 7, 1, '#ffd36b')
  for (let k = 1; k <= 2; k++) {
    R(g, ax + d * (3 - k), y + 2 - k, 1, 1, '#ffd36b')
    R(g, ax + d * (3 - k), y + 2 + k, 1, 1, '#ffd36b')
  }
}

function tag(g, text, x, y, color) {
  const w = textWidth(text) + 4
  const left = Math.max(1, Math.min(AW - w - 1, Math.round(x - w / 2)))
  R(g, left, Math.round(y) - 1, w, 7, 'rgba(20, 40, 60, 0.78)')
  drawText(g, text, left + 2, y, color)
}

function banner(g, label) {
  const w = textWidth(label.text) + 8
  const x = Math.round(AW / 2 - w / 2)
  R(g, x, 6, w, 11, '#10283c')
  R(g, x + 1, 7, w - 2, 9, label.bg || '#1f4d6e')
  drawText(g, label.text, AW / 2, 9, label.color || '#ffffff', { center: true })
}

export function draw(g, view) {
  if (!frameCanvas) {
    frameCanvas = makeCanvas(AW, AH)
    frameCtx = ctx2d(frameCanvas)
    frameImg = frameCtx.createImageData(AW, AH)
    frameBuf = new Uint32Array(frameImg.data.buffer)
  }
  surface(view)
  g.globalAlpha = 1
  g.drawImage(frameCanvas, 0, 0)
  const { b, now } = view

  // The trenches being planned: dashed down their middles.
  const phase = Math.floor(now * 12)
  if (view.drafts) for (const d of view.drafts) dashes(g, d, 'rgba(255, 255, 255, 0.85)', phase, 3, 3)
  if (view.stroke?.length > 1) dashes(g, view.stroke, '#ffffff', phase, 3, 2)

  // Bucket and spade by the castle, on the side away from the stream.
  const box = b.castleBox
  const away = b.stream[2][0] < b.cx ? 1 : -1
  const clear = (s) => {
    const cx = s > 0 ? box.x1 + 3 : box.x0 - 3
    return !b.rocks.some(([rx, ry, rr]) => Math.abs(rx - cx) < rr + 3 && Math.abs(ry - box.y0 - 2) < rr + 4)
  }
  const sideB = clear(away) || !clear(-away) ? away : -away
  const bx = sideB > 0 ? (box.x1 + 3) * CELL : (box.x0 - 3) * CELL
  const by = (box.y0 + 2) * CELL
  const bc = idx(Math.max(0, Math.min(GW - 1, Math.floor(bx / CELL))), Math.floor(by / CELL))
  const under = view.preview || view.tide
  const knocked = view.tide.wet[bc] > 0.5 || under.trench[bc] || under.heap[bc] > 0
  bucket(g, bx, by, knocked)
  spade(g, bx + sideB * 7, by + 2)

  castle(g, view)
  crab(g, view)

  for (const p of puffs) R(g, Math.round(p.x), Math.round(p.y), 1, 1, PAL.castle)
  for (const s of spray) R(g, Math.round(s.x), Math.round(s.y), 1, 1, 'rgba(244, 251, 255, 0.85)')

  if (view.planning) forecast(g, view)
  if (b.storm) storm(g, view)
  else gulls(g, view)
  for (const fl of floats) {
    g.globalAlpha = Math.min(1, fl.life * 2)
    drawText(g, fl.text, fl.x, fl.y, fl.color, { outline: '#10283c', center: true })
  }
  g.globalAlpha = 1
  if (view.label) banner(g, view.label)
}

export { AW, AH }
