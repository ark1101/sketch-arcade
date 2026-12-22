// Pixel art for the field, painted once per day: three paddocks of grass, the
// hedges round them, the track worn from gate to gate, the pen and the pond.
// The fences, trees, rocks and bushes stand up, so they're separate pictures
// that the flock can walk behind.
import { makeCanvas, ctx2d, R, h3, hashStr, shade } from './pixel.js'
import { AW, AH, GATE, fenceY } from './field.js'

export const PAL = {
  // One green per paddock, from the rough pasture up to the mown one by the pen.
  grass: ['#5f9d45', '#68a84a', '#71b150'],
  grassDark: ['#548e3d', '#5e9c43', '#67a549'],
  grassLight: ['#6eab4e', '#77b654', '#82c05c'],
  tuft: '#4a8137',
  tuftLight: '#93cc67',
  flowerA: '#f4f1e4',
  flowerB: '#ffd25c',
  flowerC: '#e58ab0',
  earth: '#a5925c',
  earthLight: '#b9a66c',
  earthDark: '#8c7d4c',
  wood: '#96643a',
  woodDark: '#5e3b20',
  woodLight: '#c08a54',
  straw: '#d9bd6a',
  strawDark: '#b89a4c',
  strawLight: '#ead07e',
  water: '#3f8fc4',
  waterDeep: '#2f73a6',
  waterLight: '#8fd0ee',
  shore: '#4d7f38',
  reed: '#7a8c3a',
  leaf: '#3f7f3a',
  leafDark: '#2b5a2d',
  leafLight: '#5fa84e',
  leafShine: '#85c465',
  trunk: '#6b4426',
  rock: '#8d8f96',
  rockDark: '#62646c',
  rockLight: '#c0c2c8',
  berry: '#c8434f',
  shadow: 'rgba(24, 46, 22, 0.36)',
}

function sprite(w, h, fn) {
  const c = makeCanvas(w, h)
  fn(ctx2d(c))
  return c
}
function disc(g, cx, cy, r, color, squash = 1) {
  g.fillStyle = color
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++) if (x * x + (y * y) / (squash * squash) <= r * r + r * 0.6) g.fillRect(cx + x, cy + y, 1, 1)
}

// Which paddock a spot is in: 0 where the flock starts, 2 by the pen.
export const paddock = (field, x, y) => field.fences.reduce((n, f) => n + (y < fenceY(f, x) ? 1 : 0), 0)

// Smooth, patchy noise for the lie of the land.
function patches(x, y, size, seed) {
  const u = x / size,
    v = y / size
  const i = Math.floor(u),
    j = Math.floor(v)
  const a = u - i,
    b = v - j
  const top = h3(i, j, seed) * (1 - a) + h3(i + 1, j, seed) * a,
    low = h3(i, j + 1, seed) * (1 - a) + h3(i + 1, j + 1, seed) * a
  return top * (1 - b) + low * b
}

// The way generations of sheep have gone: up to each gate and on to the pen,
// round whatever's in the way. Points about a pixel apart.
export function track(field) {
  const { pen, fences, start, obstacles } = field
  const gates = fences.map((f) => [f.gx, fenceY(f, f.gx)])
  const mid = start.reduce((a, [x, y]) => [a[0] + x / start.length, a[1] + y / start.length], [0, 0])
  const stops = [mid, ...gates, [(pen.gx0 + pen.gx1) / 2, pen.y + pen.h]]
  const out = []
  for (let k = 1; k < stops.length; k++) {
    const [ax, ay] = stops[k - 1],
      [bx, by] = stops[k]
    const bend = Math.min(48, Math.abs(ay - by) * 0.6)
    const leg = []
    for (let n = 0; n <= 200; n++) {
      const t = n / 200,
        s = 1 - t
      leg.push([
        s * s * s * ax + 3 * s * s * t * ax + 3 * s * t * t * bx + t * t * t * bx,
        s * s * s * ay + 3 * s * s * t * (ay - bend) + 3 * s * t * t * (by + bend) + t * t * t * by,
      ])
    }
    for (const o of obstacles) goRound(leg, o)
    out.push(...leg)
  }
  return out
}
// Bends a stretch of track to one side of whatever it would have run into.
function goRound(leg, o) {
  const room = o.r + 9
  const far = leg.map(([x, y]) => Math.hypot(x - o.x, y - o.y))
  const near = far.indexOf(Math.min(...far))
  if (far[near] >= room) return
  const [px, py] = leg[near]
  const [ax, ay] = leg[Math.max(0, near - 1)],
    [bx, by] = leg[Math.min(leg.length - 1, near + 1)]
  const long = Math.hypot(bx - ax, by - ay) || 1
  let nx = -(by - ay) / long,
    ny = (bx - ax) / long
  if (nx * (px - o.x) + ny * (py - o.y) < 0) [nx, ny] = [-nx, -ny]
  leg.forEach((p, n) => {
    const away = Math.hypot(p[0] - px, p[1] - py) / (room * 2.4)
    // The ends stay put, at the gates.
    const ease = Math.min(1, n / 20, (leg.length - 1 - n) / 20)
    const push = away < 1 ? (room - far[near]) * (0.5 + 0.5 * Math.cos(away * Math.PI)) * ease : 0
    p[0] += nx * push
    p[1] += ny * push
  })
}

// Where the wind has something to move: spots of longer grass and flowers.
export function growth(field) {
  const seed = hashStr(field.seed)
  const out = []
  for (let k = 0; k < 230; k++) {
    const x = Math.floor(h3(k, 1, seed) * (AW - 12)) + 6,
      y = Math.floor(h3(k, 2, seed) * (AH - 12)) + 6
    if (blocked(field, x, y)) continue
    // Flowers grow in drifts, mostly out of the mower's way.
    const drift = patches(x, y, 34, seed + 5)
    const wild = paddock(field, x, y) === 0 ? 0.5 : 0.62
    out.push({ x, y, flower: drift > wild ? [PAL.flowerA, PAL.flowerB, PAL.flowerA, PAL.flowerC][k % 4] : null })
  }
  return out
}
function blocked(field, x, y) {
  const { pen } = field
  if (x > pen.x - 4 && x < pen.x + pen.w + 4 && y > pen.y - 6 && y < pen.y + pen.h + 6) return true
  return field.obstacles.some((o) => (x - o.x) ** 2 + (y - o.y) ** 2 < (o.r + 5) ** 2)
}

export function paintGround(field) {
  const seed = hashStr(field.seed)
  const c = makeCanvas(AW, AH)
  const g = ctx2d(c)
  // How far each spot is from the track.
  const worn = new Float32Array(AW * AH).fill(99)
  const wear = (px, py, reach, ease = 0) => {
    for (let y = Math.max(0, Math.floor(py - reach)); y < Math.min(AH, py + reach); y++)
      for (let x = Math.max(0, Math.floor(px - reach)); x < Math.min(AW, px + reach); x++) {
        const d = Math.hypot(x - px, y - py) - ease
        if (d < worn[y * AW + x]) worn[y * AW + x] = d
      }
  }
  for (const [x, y] of track(field)) wear(x, y, 7)
  for (const f of field.fences) for (let k = -10; k <= 10; k += 2) wear(f.gx + k, fenceY(f, f.gx + k), 9, 3)
  for (let x = field.pen.gx0 + 2; x < field.pen.gx1; x += 2) wear(x, field.pen.y + field.pen.h, 9, 3)

  for (let y = 0; y < AH; y++)
    for (let x = 0; x < AW; x++) {
      const p = paddock(field, x, y)
      const n = h3(x, y, seed)
      const lie = patches(x, y, 26, seed + 1) + (n - 0.5) * 0.35
      // The pasture is patchy; the other two are mown, one across, one up and down.
      let tone = lie > 0.68 ? 1 : lie < 0.3 ? -1 : 0
      if (p) {
        const band = p === 1 ? y - field.fences[1].y0 + x * 0.22 : x - field.pen.x
        const across = (((band % 26) + 26) % 26) / 13 // 0-2: light, then dark
        const edge = Math.min(across % 1, 1 - (across % 1))
        const light = across < 1
        tone = edge < 0.08 && n < 0.5 ? 0 : light ? 1 : 0
        if (n < 0.05) tone = -1
      }
      // The mower never gets right up to a fence.
      for (const f of field.fences) {
        const d = y - fenceY(f, x)
        if (Math.abs(x - f.gx) > GATE / 2 && d > -5 - n * 2 && d < 4 + n * 3) tone = -1
      }
      let color = tone > 0 ? PAL.grassLight[p] : tone < 0 ? PAL.grassDark[p] : PAL.grass[p]
      const d = worn[y * AW + x]
      if (d < 1.5 ? n < 0.8 : d < 3.5 ? n < 0.55 : d < 5.5 && n < 0.22) color = n < 0.12 ? PAL.earthDark : n > 0.4 ? PAL.earthLight : PAL.earth
      R(g, x, y, 1, 1, color)
    }
  // Blades of grass the wind leaves alone.
  for (let k = 0; k < 300; k++) {
    const x = Math.floor(h3(k, 11, seed) * AW),
      y = Math.floor(h3(k, 12, seed) * AH)
    if (worn[y * AW + x] < 4) continue
    R(g, x, y, 1, 2, k % 5 ? PAL.grassDark[paddock(field, x, y)] : PAL.tuft)
  }

  pen(g, field.pen, seed)
  for (const o of field.obstacles) if (o.kind === 'pond') pond(g, o, seed)
  hedges(g, seed)
  return c
}

// A hedgerow all the way round: thick along the top, a rim at the sides.
function hedges(g, seed) {
  const clump = (x, y, r, k) => {
    disc(g, x, y + 1, r, PAL.leafDark)
    disc(g, x, y, r - 1, PAL.leaf)
    R(g, x - 1, y - r + 2, 2, 1, PAL.leafLight)
    if (h3(k, 21, seed) < 0.3) R(g, x + 1, y, 1, 1, h3(k, 22, seed) < 0.6 ? PAL.flowerA : PAL.berry)
  }
  g.fillStyle = PAL.shadow
  g.fillRect(0, 0, AW, 6)
  g.fillRect(0, 0, 4, AH)
  g.fillRect(AW - 3, 0, 3, AH)
  let k = 0
  for (let y = 4; y < AH + 4; y += 5) {
    clump(-1 + Math.floor(h3(k, 23, seed) * 2), y, 3, k++)
    clump(AW - Math.floor(h3(k, 23, seed) * 2), y, 3, k++)
  }
  for (let x = 0; x < AW + 4; x += 6) {
    clump(x, Math.floor(h3(k, 24, seed) * 2), 4, k++)
    clump(x + 3, AH, 3, k++)
  }
}

// The pen's floor: straw, and a trough of water along the back wall.
function pen(g, p, seed) {
  R(g, p.x, p.y, p.w, p.h, PAL.straw)
  for (let k = 0; k < 150; k++) {
    const x = p.x + 1 + Math.floor(h3(k, 5, seed) * (p.w - 3)),
      y = p.y + 1 + Math.floor(h3(k, 6, seed) * (p.h - 2))
    R(g, x, y, 2, 1, k % 2 ? PAL.strawDark : PAL.strawLight)
  }
  R(g, p.x, p.y, p.w, 3, 'rgba(70, 48, 16, 0.3)')
  R(g, p.x, p.y, 2, p.h, 'rgba(70, 48, 16, 0.22)')
  R(g, p.x + 5, p.y + 3, 15, 5, PAL.woodDark)
  R(g, p.x + 6, p.y + 4, 13, 3, PAL.water)
  R(g, p.x + 6, p.y + 4, 13, 1, PAL.waterLight)
}

function pond(g, o, seed) {
  disc(g, o.x, o.y + 1, o.r + 2, PAL.shore, 0.8)
  disc(g, o.x, o.y + 1, o.r + 1, PAL.earthDark, 0.8)
  disc(g, o.x, o.y, o.r, PAL.water, 0.8)
  disc(g, o.x + 1, o.y + 1, o.r - 4, PAL.waterDeep, 0.8)
  R(g, o.x - 4, o.y - 3, 3, 2, PAL.leafLight)
  R(g, o.x + 5, o.y + 3, 3, 2, PAL.leafLight)
  R(g, o.x + 6, o.y + 3, 1, 1, PAL.flowerC)
  for (let k = 0; k < 6; k++) {
    const x = o.x - o.r + 1 + k * 2,
      y = o.y + Math.round(o.r * 0.5) + (k % 2)
    R(g, x, y - 4, 1, 5, PAL.reed)
    if (k % 2) R(g, x, y - 5, 1, 2, '#6b4a2c')
  }
}

// ---------- things that stand up ----------

// Two rails on posts. The line itself is where the sheep are stopped.
function rail(g, x0, y0, x1, y1) {
  const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))))
  const at = (k) => [Math.round(x0 + ((x1 - x0) * k) / n), Math.round(y0 + ((y1 - y0) * k) / n)]
  const steep = Math.abs(y1 - y0) > Math.abs(x1 - x0)
  for (let k = 0; k <= n; k++) {
    const [x, y] = at(k)
    if (steep) {
      R(g, x, y - 5, 1, 5, PAL.wood)
      continue
    }
    R(g, x, y + 1, 1, 1, PAL.shadow)
    R(g, x, y - 5, 1, 1, PAL.woodLight)
    R(g, x, y - 4, 1, 1, PAL.wood)
    R(g, x, y - 2, 1, 1, PAL.woodLight)
    R(g, x, y - 1, 1, 1, PAL.wood)
  }
  for (let k = 0; k <= n; k += 9) post(g, ...at(k))
  post(g, ...at(n))
}
function post(g, x, y, tall = 7) {
  R(g, x, y - tall + 1, 2, tall, PAL.woodDark)
  R(g, x, y - tall + 1, 1, tall - 1, PAL.wood)
  R(g, x, y - tall, 2, 1, PAL.woodLight)
}

// The fences and the pen, back to front. Each one says who is behind it, so the
// flock can be drawn before or after: { img, behind(x, y) }.
export function paintFences(field) {
  const { pen, fences, walls } = field
  const penWalls = walls.slice(fences.length * 2) // back, left, right, then the two by the way in
  const layer = (draw, behind) => {
    const img = makeCanvas(AW, AH)
    draw(ctx2d(img))
    return { img, behind }
  }
  const out = [
    layer(
      (g) => penWalls.slice(0, 3).forEach((w) => rail(g, ...w)),
      (x, y) => y < pen.y,
    ),
    layer(
      (g) => {
        penWalls.slice(3).forEach((w) => rail(g, ...w))
        post(g, pen.gx0 - 1, pen.y + pen.h, 10)
        post(g, pen.gx1, pen.y + pen.h, 10)
      },
      (x, y) => y < pen.y + pen.h,
    ),
  ]
  for (const f of [...fences].reverse())
    out.push(
      layer(
        (g) => {
          const a = f.gx - GATE / 2,
            b = f.gx + GATE / 2
          rail(g, 0, f.y0, a, fenceY(f, a))
          rail(g, b, fenceY(f, b), AW, f.y1)
          // The gate, swung wide open.
          const x = Math.round(a),
            y = Math.round(fenceY(f, a))
          for (let k = 0; k < 9; k++) {
            R(g, x - 1 - (k >> 1), y - 5 - k, 1, 1, PAL.woodLight)
            R(g, x - 1 - (k >> 1), y - 2 - k, 1, 1, PAL.wood)
          }
          post(g, x - 5, y - 9, 6)
          post(g, x - 1, y, 10)
          post(g, Math.round(b), Math.round(fenceY(f, b)), 10)
        },
        (x, y) => y < fenceY(f, x),
      ),
    )
  return out
}

// The hurdle across the pen, once everyone's in.
export function hurdle(pen) {
  const w = pen.gx1 - pen.gx0 - 1
  return sprite(w, 9, (g) => {
    for (const y of [1, 4, 7]) {
      R(g, 0, y, w, 1, PAL.woodLight)
      R(g, 0, y + 1, w, 1, PAL.wood)
    }
    for (let x = 0; x < w; x++) R(g, x, 8 - Math.floor((x / w) * 8), 1, 1, PAL.woodDark)
    R(g, 0, 0, 1, 9, PAL.woodDark)
    R(g, w - 1, 0, 1, 9, PAL.woodDark)
  })
}

// Trees, rocks and bushes: { img, ox, oy, base }, where (ox, oy) is the middle
// of the thing in the picture and `base` how far below it the ground is.
export function tree(look) {
  const img = sprite(24, 26, (g) => {
    R(g, 11, 14, 3, 8, PAL.trunk)
    R(g, 11, 14, 1, 8, shade(PAL.trunk, 0.2))
    R(g, 10, 21, 5, 1, PAL.trunk)
    // A crown of overlapping clumps, lit from the top left.
    const clumps = [[12, 10, 7], [6, 11, 4], [18, 11, 4], [8, 6, 5], [15, 6, 5], [9, 14, 4], [15, 14, 4]]
    for (const [x, y, r] of clumps) disc(g, x, y + 1, r, PAL.leafDark)
    for (const [x, y, r] of clumps) disc(g, x, y, r - 1, PAL.leaf)
    for (const [x, y, r] of [clumps[3], clumps[4], clumps[1], clumps[0]]) disc(g, x - 1, y - 1, Math.max(1, r - 3), PAL.leafLight)
    for (let k = 0; k < 12; k++) {
      const x = 4 + Math.floor(h3(k, look, 1) * 16),
        y = 3 + Math.floor(h3(k, look, 2) * 12)
      R(g, x, y, 1, 1, k % 3 ? PAL.leafDark : PAL.leafShine)
    }
    R(g, 6, 3, 2, 1, PAL.leafShine)
    R(g, 13, 3, 2, 1, PAL.leafShine)
    if (look % 3 === 0) for (let k = 0; k < 6; k++) R(g, 4 + Math.floor(h3(k, look, 3) * 16), 5 + Math.floor(h3(k, look, 4) * 11), 1, 1, PAL.berry)
  })
  return { img, ox: 12, oy: 16, base: 6 }
}
export function rock(r, look = 0) {
  const s = r * 2 + 4
  const img = sprite(s, s, (g) => {
    disc(g, r + 2, r + 2, r, PAL.rockDark, 0.85)
    disc(g, r + 1, r + 1, r - 1, PAL.rock, 0.85)
    disc(g, r, r, Math.max(1, r - 3), PAL.rockLight, 0.7)
    R(g, r + 1 + (look % 2), r + 2, 1, 2, PAL.rockDark)
    R(g, 2, r + 3, 2, 1, PAL.leafLight)
  })
  return { img, ox: r + 2, oy: r + 2, base: r - 1 }
}
export function bush(r, look) {
  const s = r * 2 + 5
  const img = sprite(s, s, (g) => {
    disc(g, r + 2, r + 2, r, PAL.leafDark, 0.9)
    disc(g, r + 1, r + 1, r - 1, PAL.leaf, 0.9)
    disc(g, r, r - 1, Math.max(1, r - 3), PAL.leafLight, 0.8)
    R(g, r - 1, 2, 2, 1, PAL.leafShine)
    for (let k = 0; k < 6; k++) R(g, 2 + Math.floor(h3(k, look, 5) * (s - 4)), 2 + Math.floor(h3(k, look, 6) * (s - 5)), 1, 1, look % 2 ? PAL.flowerA : PAL.berry)
  })
  return { img, ox: r + 2, oy: r + 2, base: r - 1 }
}

export function shadowBlob(w, h) {
  return sprite(w, h, (g) => {
    g.fillStyle = PAL.shadow
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (((x - (w - 1) / 2) / (w / 2)) ** 2 + ((y - (h - 1) / 2) / (h / 2)) ** 2 <= 1) g.fillRect(x, y, 1, 1)
  })
}

// A cloud's shadow, thinning out in a dither at its edge so it never looks like
// something on the ground.
export function cloud(seed) {
  const w = 110,
    h = 64
  const clumps = Array.from({ length: 9 }, (_, k) => [18 + k * 9 + h3(k, seed, 1) * 6, 32 + (h3(k, seed, 2) - 0.5) * 18, 9 + h3(k, seed, 3) * 8 + (k > 1 && k < 7 ? 5 : 0)])
  return sprite(w, h, (g) => {
    g.fillStyle = '#14281e'
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const deep = Math.max(...clumps.map(([cx, cy, r]) => 1 - Math.hypot(x - cx, (y - cy) * 1.4) / r))
        if (deep > 0.3 || (deep > 0.12 && (x + y) % 2) || (deep > 0 && x % 2 && y % 2)) g.fillRect(x, y, 1, 1)
      }
  })
}
