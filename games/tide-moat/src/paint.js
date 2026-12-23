// The beach, painted once per day: sand shaded by its slope with faint contour
// lines so you can read which way water will run, damp sand and ripples near
// the sea, dunes with marram grass and a sand fence, the stream's gully and
// its plank bridge, rocks with barnacles and weed, shells, a starfish and the
// builder's footprints. The renderer draws water and trenches over this.
import { makeCanvas, ctx2d, R, h3, rgb } from './pixel.js'
import { AW, AH, GW, GH, CELL, polyDist2 } from './beach.js'

export const PAL = {
  ink: '#07060d',
  dune: '#f4e1b2',
  sand: '#e6c993',
  sandSh: '#d3b07a',
  damp: '#c7a06b',
  wet: '#b08957',
  grass: '#a3b95a',
  grassD: '#6b8535',
  grassL: '#cfd98a',
  fence: '#9a6a3f',
  fenceD: '#6b4527',
  rock: '#8f8a84',
  rockL: '#bdb7ae',
  rockD: '#5f5a55',
  rockDD: '#3f3b38',
  weed: '#4f7a3a',
  weedL: '#79a24f',
  barnacle: '#e9e4d6',
  shell: '#fbe7dc',
  shellP: '#f2a9a0',
  star: '#f08a4b',
  starD: '#c45f2a',
  castleTop: '#f6e4b4',
  castle: '#e0bf86',
  castleD: '#c09a62',
  castleW: '#9c7748',
  waterS: '#8fe3e2',
  waterM: '#41b2d0',
  waterD: '#1f76aa',
  sea: '#16598c',
  foam: '#f4fbff',
  trench: '#a7804f',
  trenchD: '#8a6640',
  heap: '#f1d9a2',
  heapL: '#fbecc4',
  heapD: '#c79f68',
  heapS: '#d8b57d', // a wall's shaded side
  face: '#b98d55', // where the sand drops away
  faceD: '#94693c',
  bucket: '#e4503f',
  bucketD: '#a8322a',
  spade: '#3f9ad6',
}

// A height at a pixel, from the cells around it.
function bilinear(f, px, py) {
  let fx = (px - 2) / CELL,
    fy = (py - 2) / CELL
  if (fx < 0) fx = 0
  if (fy < 0) fy = 0
  if (fx > GW - 1) fx = GW - 1
  if (fy > GH - 1) fy = GH - 1
  const x0 = Math.floor(fx),
    y0 = Math.floor(fy)
  const x1 = x0 < GW - 1 ? x0 + 1 : x0,
    y1 = y0 < GH - 1 ? y0 + 1 : y0
  const tx = fx - x0,
    ty = fy - y0
  const a = f[y0 * GW + x0],
    c = f[y0 * GW + x1],
    d = f[y1 * GW + x0],
    e = f[y1 * GW + x1]
  return (a + (c - a) * tx) * (1 - ty) + (d + (e - d) * tx) * ty
}

const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

export function paintBeach(b) {
  const c = makeCanvas(AW, AH)
  const g = ctx2d(c)
  const img = g.createImageData(AW, AH)
  const px = img.data
  const dune = rgb(PAL.dune),
    sand = rgb(PAL.sand),
    sandSh = rgb(PAL.sandSh),
    damp = rgb(PAL.damp),
    wet = rgb(PAL.wet)
  const low = b.tide[0].low,
    high = b.tide[b.tide.length - 1].peak
  // The rocks stand on the sand and are painted after it, so it's shaded without them.
  const ground = b.ground.slice()
  for (const [rx, ry, rr] of b.rocks)
    for (let y = Math.floor(ry - rr - 1); y <= ry + rr + 1; y++)
      for (let x = Math.floor(rx - rr - 1); x <= rx + rr + 1; x++) {
        const d2 = (x - rx) ** 2 + (y - ry) ** 2
        if (x >= 0 && y >= 0 && x < GW && y < GH && d2 <= rr * rr) ground[y * GW + x] -= 3 + 2 * (1 - d2 / (rr * rr)) ** 2
      }
  const H = new Float32Array(AW * AH)
  for (let y = 0; y < AH; y++) for (let x = 0; x < AW; x++) H[y * AW + x] = bilinear(ground, x + 0.5, y + 0.5)
  for (let y = 0; y < AH; y++)
    for (let x = 0; x < AW; x++) {
      const i = y * AW + x
      const h = H[i]
      // Dry sand up top, damp below the high-water line, wet near the low one.
      let col
      if (y < 36) col = mix(sand, dune, Math.min(1, (36 - y) / 20))
      else col = sand
      if (h < high) col = mix(col, damp, Math.min(1, (high - h) / 3) * 0.55)
      if (h < low + 1) col = mix(col, wet, Math.min(1, (low + 1 - h) / 2) * 0.8)
      // Light from the top left: slopes facing it are brighter.
      const hx = H[i + (x < AW - 1 ? 1 : 0)] - H[i - (x > 0 ? 1 : 0)]
      const hy = H[i + (y < AH - 1 ? AW : 0)] - H[i - (y > 0 ? AW : 0)]
      const light = (hx + hy) * 2.2 + 0.4 // the beach itself falls towards the sea
      if (light > 0.05) col = mix(col, sandSh, Math.min(0.7, light))
      else if (light < -0.05) col = mix(col, dune, Math.min(0.5, -light))
      // Grain.
      const n = h3(x, y, 7)
      const k = n < 0.08 ? 0.93 : n > 0.95 ? 1.05 : 1
      // Contour lines, one per hand of height, dotted.
      const band = Math.floor(h)
      const edge = (x < AW - 1 && Math.floor(H[i + 1]) !== band) || (y < AH - 1 && Math.floor(H[i + AW]) !== band)
      const contour = edge && (x + y) % 3 !== 0 && y > 30 ? 0.9 : 1
      // Ripples on the lower beach.
      let ripple = 1
      if (h < high + 0.5 && y > 40) {
        const wob = (h3(Math.floor(x / 9), 3, 9) - 0.5) * 3
        const v = (y + wob + ((x % 18) < 9 ? (x % 9) / 3 : 3 - (x % 9) / 3)) % 7
        if (v < 1) ripple = 0.94
        else if (v < 2) ripple = 1.03
      }
      const o = i * 4
      const m = k * contour * ripple
      px[o] = col[0] * m
      px[o + 1] = col[1] * m
      px[o + 2] = col[2] * m
      px[o + 3] = 255
    }
  g.putImageData(img, 0, 0)

  footprints(g, b)
  shells(g, b)
  for (const rk of b.rocks) rock(g, rk)
  fence(g, b)
  grass(g, b)
  bridge(g, b)
  // Which rock a pixel belongs to, from 1: a rock is round, and its cells are square.
  const rocky = new Uint8Array(AW * AH)
  for (const [k, [rx, ry, rr]] of b.rocks.entries()) {
    const r = rr * CELL + 1
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if ((x * x) / (r * r) + (y * y) / (r * r * 0.72) <= 1) rocky[Math.floor(P(ry) + y - 1) * AW + Math.floor(P(rx) + x)] = k + 1
  }
  return { canvas: c, pixels: new Uint32Array(g.getImageData(0, 0, AW, AH).data.buffer.slice(0)), rocky }
}

const P = (x) => x * CELL + 2 // a cell's centre, in pixels

function rock(g, [rx, ry, rr]) {
  const cx = P(rx),
    cy = P(ry),
    r = rr * CELL + 1
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y * 1.4 <= r * r) R(g, Math.round(cx + x + 3), Math.round(cy + y + 2), 1, 1, '#bd9660') // its shadow
  // Weed and a dark wet foot.
  for (let a = 0; a < 28; a++) {
    const t = a / 28
    const ex = Math.round(cx + Math.cos(t * 6.283) * (r + 1)),
      ey = Math.round(cy + Math.sin(t * 6.283) * (r * 0.8 + 1)) + 1
    if (ey < cy) continue
    R(g, ex, ey, 1, 1 + (a % 3 === 0 ? 1 : 0), a % 2 ? PAL.weed : PAL.weedL)
  }
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++) {
      const d = (x * x) / (r * r) + (y * y) / (r * r * 0.72)
      if (d > 1) continue
      const lit = -x * 0.5 - y * 0.8
      const n = h3(cx + x, cy + y, 31)
      let col = lit > r * 0.35 ? PAL.rockL : lit < -r * 0.3 ? PAL.rockD : PAL.rock
      if (d > 0.82 && lit < 0) col = PAL.rockDD
      if (n > 0.93 && d < 0.8) col = PAL.barnacle
      else if (n < 0.06) col = PAL.rockD
      R(g, cx + x, cy + y - 1, 1, 1, col)
    }
}

function shells(g, b) {
  for (const [x, y, kind] of b.shells) {
    const cx = Math.floor(x / CELL),
      cy = Math.floor(y / CELL)
    if (polyDist2(cx, cy, b.stream) < 12) continue
    const box = b.castleBox
    if (cx >= box.x0 - 2 && cx <= box.x1 + 2 && cy >= box.y0 - 3 && cy <= box.y1 + 2) continue
    if (b.rocks.some(([rx, ry, rr]) => (rx - cx) ** 2 + (ry - cy) ** 2 < (rr + 1.5) ** 2)) continue
    if (kind === 0) {
      // A starfish.
      R(g, x, y - 2, 1, 5, PAL.star)
      R(g, x - 2, y, 5, 1, PAL.star)
      R(g, x - 1, y + 1, 1, 1, PAL.star)
      R(g, x + 1, y + 1, 1, 1, PAL.star)
      R(g, x - 2, y + 2, 1, 1, PAL.starD)
      R(g, x + 2, y + 2, 1, 1, PAL.starD)
      R(g, x, y, 1, 1, PAL.starD)
    } else if (kind <= 2) {
      // A scallop.
      R(g, x - 1, y, 3, 2, PAL.shell)
      R(g, x, y - 1, 1, 1, PAL.shell)
      R(g, x - 1, y + 1, 1, 1, PAL.shellP)
      R(g, x + 1, y + 1, 1, 1, PAL.shellP)
      R(g, x, y + 2, 1, 1, PAL.shellP)
    } else if (kind === 3) {
      // A whelk.
      R(g, x, y, 2, 2, PAL.shell)
      R(g, x + 2, y + 1, 1, 1, PAL.shellP)
      R(g, x + 1, y + 1, 1, 1, PAL.sandSh)
    } else {
      // A pebble.
      R(g, x, y, 2, 1, PAL.rock)
      R(g, x, y + 1, 2, 1, PAL.rockD)
    }
  }
}

function footprints(g, b) {
  // The builder walked down from the dunes to the castle, then out to the sea.
  const box = b.castleBox
  const sx = b.source[0] < GW / 2 ? AW - 40 : 40
  const tx = (box.x0 + box.x1) * 2 + 2,
    ty = box.y0 * CELL - 6
  const steps = 22
  for (let k = 0; k < steps; k++) {
    const t = k / steps
    const x = Math.round(sx + (tx - sx) * t + (k % 2 ? 2 : -2)),
      y = Math.round(18 + (ty - 18) * t)
    R(g, x, y, 2, 3, PAL.sandSh)
    R(g, x, y + 3, 1, 1, PAL.sandSh)
  }
}

function fence(g, b) {
  // A slatted sand fence along the foot of the dunes, with a gap for the stream.
  const gap = P(b.source[0])
  for (let x = 2; x < AW - 2; x += 5) {
    if (Math.abs(x - gap) < 14) continue
    const y = 30 + Math.round(h3(x, 1, 4) * 2)
    R(g, x, y - 7, 2, 8, PAL.fence)
    R(g, x + 1, y - 7, 1, 8, PAL.fenceD)
    R(g, x - 1, y + 1, 4, 1, PAL.sandSh)
  }
  for (const yy of [25, 28]) {
    for (let x = 0; x < AW; x++) {
      if (Math.abs(x - gap) < 13) continue
      if (h3(x, yy, 2) < 0.08) continue
      R(g, x, yy + Math.round(h3(Math.floor(x / 5), yy, 5) * 2), 1, 1, PAL.fenceD)
    }
  }
}

function grass(g, b) {
  const gap = P(b.source[0])
  for (let k = 0; k < 70; k++) {
    const x = Math.floor(h3(k, 1, 77) * AW),
      y = 2 + Math.floor(h3(k, 2, 77) * 22)
    if (Math.abs(x - gap) < 10) continue
    const tall = 3 + Math.floor(h3(k, 3, 77) * 4)
    for (let s = -2; s <= 2; s++) {
      const lean = s * 0.6
      for (let t = 0; t < tall - Math.abs(s); t++) R(g, Math.round(x + s + lean * (t / tall) * 2), y - t, 1, 1, t > tall - 3 ? PAL.grassL : s % 2 ? PAL.grassD : PAL.grass)
    }
  }
}

function bridge(g, b) {
  // A plank footbridge where the path over the dunes crosses the stream.
  const x = P(b.source[0]) - 9,
    y = 12
  for (let k = 0; k < 5; k++) {
    R(g, x, y + k * 3, 19, 2, PAL.fence)
    R(g, x, y + k * 3 + 2, 19, 1, PAL.fenceD)
    R(g, x + 3 + ((k * 5) % 11), y + k * 3, 1, 1, PAL.fenceD)
  }
  R(g, x - 1, y - 2, 2, 17, PAL.fenceD)
  R(g, x + 18, y - 2, 2, 17, PAL.fenceD)
}

// The red bucket and the blue spade, left by the castle.
export function bucket(g, x, y, tipped) {
  if (tipped) {
    R(g, x - 3, y + 1, 7, 4, PAL.bucket)
    R(g, x - 3, y + 4, 7, 1, PAL.bucketD)
    R(g, x + 4, y + 1, 1, 4, PAL.bucketD)
    R(g, x - 4, y, 1, 6, PAL.bucketD)
    return
  }
  R(g, x - 3, y - 6, 7, 1, PAL.bucketD)
  R(g, x - 3, y - 5, 7, 6, PAL.bucket)
  R(g, x - 2, y + 1, 5, 1, PAL.bucketD)
  R(g, x - 3, y - 5, 1, 6, PAL.bucketD)
  R(g, x + 2, y - 4, 1, 4, '#f17a69')
  R(g, x - 4, y - 8, 1, 3, PAL.ink)
  R(g, x + 4, y - 8, 1, 3, PAL.ink)
  R(g, x - 3, y - 9, 7, 1, PAL.ink)
}
export function spade(g, x, y) {
  R(g, x, y - 9, 1, 7, PAL.fence)
  R(g, x - 1, y - 10, 3, 1, PAL.fenceD)
  R(g, x - 2, y - 2, 5, 3, PAL.spade)
  R(g, x - 1, y + 1, 3, 1, PAL.spade)
  R(g, x - 2, y - 2, 1, 3, '#2a6fa0')
}
