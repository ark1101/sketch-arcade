// Pixel art for the field, painted once per day: grass, the fences and their
// gates, the pen, the pond, trees, rocks and bushes; and the sprites for the
// sheep and the dog.
import { makeCanvas, ctx2d, R, h3, hashStr, shade } from './pixel.js'
import { AW, AH, GATE, fenceY } from './field.js'

export const PAL = {
  grass: '#6fae4b',
  grassDark: '#5e9a40',
  grassLight: '#86c45a',
  tuft: '#4e8636',
  flowerA: '#f4f1e4',
  flowerB: '#ffd25c',
  flowerC: '#e58ab0',
  wood: '#8a5a33',
  woodDark: '#5e3b20',
  woodLight: '#b07a48',
  straw: '#d9bd6a',
  strawDark: '#b89a4c',
  water: '#3f8fc4',
  waterDeep: '#2f73a6',
  waterLight: '#8fd0ee',
  shore: '#5a8d3e',
  reed: '#7a8c3a',
  leaf: '#3f7f3a',
  leafDark: '#2d6230',
  leafLight: '#5aa04c',
  trunk: '#6b4426',
  rock: '#8d8f96',
  rockDark: '#6a6c74',
  rockLight: '#b4b6bc',
  berry: '#c8434f',
  shadow: 'rgba(28, 52, 22, 0.35)',
  wool: '#f6f3ea',
  woolShade: '#d6d0c0',
  face: '#2e2830',
  black: '#2b2730',
  blackShade: '#1c1a20',
  dog: '#1e1b22',
  dogWhite: '#f4f1ea',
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

export function paintGround(field) {
  const seed = hashStr(field.seed)
  const c = makeCanvas(AW, AH)
  const g = ctx2d(c)
  R(g, 0, 0, AW, AH, PAL.grass)
  // Mown stripes and speckled grass.
  for (let y = 0; y < AH; y++)
    for (let x = 0; x < AW; x++) {
      const stripe = Math.floor((x + y * 0.3) / 16) % 2
      const n = h3(x, y, seed)
      if (n < 0.08) R(g, x, y, 1, 1, PAL.grassDark)
      else if (n > 0.94) R(g, x, y, 1, 1, PAL.grassLight)
      else if (stripe && n > 0.6) R(g, x, y, 1, 1, '#74b34f')
    }
  for (let k = 0; k < 260; k++) {
    const x = Math.floor(h3(k, 1, seed) * AW),
      y = Math.floor(h3(k, 2, seed) * AH)
    R(g, x, y, 1, 2, PAL.tuft)
    R(g, x + 1, y + 1, 1, 1, PAL.tuft)
  }
  for (let k = 0; k < 70; k++) {
    const x = Math.floor(h3(k, 3, seed) * AW),
      y = Math.floor(h3(k, 4, seed) * AH)
    const col = [PAL.flowerA, PAL.flowerB, PAL.flowerC][k % 3]
    R(g, x, y, 1, 1, col)
    if (k % 4 === 0) R(g, x + 2, y + 1, 1, 1, col)
  }
  // A worn track leading up to the pen.
  const { pen } = field
  const mid = (pen.gx0 + pen.gx1) / 2
  for (let y = pen.y + pen.h; y < pen.y + pen.h + 26; y++) {
    const w = 14 - (y - pen.y - pen.h) / 3
    for (let x = Math.round(mid - w / 2); x < mid + w / 2; x++) if (h3(x, y, seed + 9) < 0.55) R(g, x, y, 1, 1, '#a08a5a')
  }

  // The pen: straw inside, a trough, wooden walls.
  R(g, pen.x, pen.y, pen.w, pen.h, PAL.straw)
  for (let k = 0; k < 120; k++) {
    const x = pen.x + 1 + Math.floor(h3(k, 5, seed) * (pen.w - 2)),
      y = pen.y + 1 + Math.floor(h3(k, 6, seed) * (pen.h - 2))
    R(g, x, y, 2, 1, k % 2 ? PAL.strawDark : '#ead07e')
  }
  R(g, pen.x + 4, pen.y + 4, 14, 5, '#6d6f78')
  R(g, pen.x + 5, pen.y + 5, 12, 3, PAL.water)
  R(g, pen.x + 5, pen.y + 5, 12, 1, PAL.waterLight)

  // The pond.
  for (const o of field.obstacles) if (o.kind === 'pond') pond(g, o, seed)
  return c
}

function pond(g, o, seed) {
  disc(g, o.x, o.y + 1, o.r + 1, PAL.shore, 0.8)
  disc(g, o.x, o.y, o.r, PAL.water, 0.8)
  disc(g, o.x + 1, o.y + 1, o.r - 4, PAL.waterDeep, 0.8)
  for (let k = 0; k < 6; k++) {
    const a = h3(k, o.look, seed)
    const x = Math.round(o.x + (a - 0.5) * o.r * 1.2),
      y = Math.round(o.y + (h3(k, 2, o.look) - 0.5) * o.r)
    R(g, x, y, 2, 1, PAL.waterLight)
  }
  // Lily pads and reeds.
  R(g, o.x - 4, o.y - 2, 3, 2, PAL.leafLight)
  R(g, o.x + 5, o.y + 3, 3, 2, PAL.leafLight)
  R(g, o.x + 6, o.y + 3, 1, 1, PAL.flowerC)
  for (let k = 0; k < 5; k++) {
    const x = o.x - o.r + 2 + k * 2,
      y = o.y + Math.round(o.r * 0.55)
    R(g, x, y - 3, 1, 4, PAL.reed)
    if (k % 2) R(g, x, y - 4, 1, 2, '#6b4a2c')
  }
}

// Fences, gates and the pen walls, drawn over everything on the ground.
export function paintFences(field) {
  const c = makeCanvas(AW, AH)
  const g = ctx2d(c)
  const rail = (x0, y0, x1, y1) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))
    for (let k = 0; k <= n; k++) {
      const x = Math.round(x0 + ((x1 - x0) * k) / (n || 1)),
        y = Math.round(y0 + ((y1 - y0) * k) / (n || 1))
      R(g, x, y + 1, 1, 1, PAL.shadow)
      R(g, x, y - 1, 1, 1, PAL.woodLight)
      R(g, x, y, 1, 1, PAL.wood)
    }
    for (let k = 0; k <= n; k += 8) {
      const x = Math.round(x0 + ((x1 - x0) * k) / (n || 1)),
        y = Math.round(y0 + ((y1 - y0) * k) / (n || 1))
      R(g, x, y - 3, 2, 4, PAL.woodDark)
      R(g, x, y - 3, 1, 1, PAL.woodLight)
    }
  }
  for (const f of field.fences) {
    const a = f.gx - GATE / 2,
      b = f.gx + GATE / 2
    rail(0, f.y0, a, fenceY(f, a))
    rail(b, fenceY(f, b), AW, f.y1)
    // Gate posts and the gate swung open.
    for (const x of [a, b]) {
      const y = Math.round(fenceY(f, x))
      R(g, Math.round(x) - 1, y - 5, 3, 7, PAL.woodDark)
      R(g, Math.round(x) - 1, y - 5, 3, 1, PAL.woodLight)
    }
    const ay = Math.round(fenceY(f, a))
    for (let k = 0; k < 11; k++) {
      R(g, Math.round(a) + 1 + Math.floor(k / 3), ay - 1 - k, 1, 1, PAL.woodLight)
      R(g, Math.round(a) + 4 + Math.floor(k / 3), ay - 1 - k, 1, 1, PAL.wood)
    }
  }
  const { pen } = field
  for (const [x0, y0, x1, y1] of field.walls.slice(field.fences.length * 2)) rail(x0, y0, x1, y1)
  R(g, pen.gx0 - 1, pen.y + pen.h - 5, 3, 7, PAL.woodDark)
  R(g, pen.gx1 - 1, pen.y + pen.h - 5, 3, 7, PAL.woodDark)
  return c
}

export function tree(look) {
  return sprite(20, 22, (g) => {
    disc(g, 11, 16, 7, PAL.shadow, 0.5)
    R(g, 9, 12, 2, 6, PAL.trunk)
    disc(g, 10, 9, 8, PAL.leafDark)
    disc(g, 9, 8, 7, PAL.leaf)
    disc(g, 7, 6, 3, PAL.leafLight)
    for (let k = 0; k < 8; k++) R(g, 4 + ((look >> (k % 5)) % 10), 3 + ((look * (k + 3)) % 10), 1, 1, PAL.leafLight)
    if (look % 3 === 0) for (let k = 0; k < 4; k++) R(g, 5 + k * 3, 6 + (k % 2) * 4, 1, 1, PAL.berry)
  })
}
export function rock(r) {
  return sprite(r * 2 + 4, r * 2 + 4, (g) => {
    disc(g, r + 3, r + 3, r, PAL.shadow, 0.6)
    disc(g, r + 2, r + 2, r, PAL.rockDark, 0.8)
    disc(g, r + 1, r + 1, r - 1, PAL.rock, 0.8)
    disc(g, r, r, Math.max(1, r - 3), PAL.rockLight, 0.8)
  })
}
export function bush(r, look) {
  return sprite(r * 2 + 4, r * 2 + 4, (g) => {
    disc(g, r + 3, r + 3, r, PAL.shadow, 0.6)
    disc(g, r + 2, r + 2, r, PAL.leafDark, 0.85)
    disc(g, r + 1, r + 1, r - 1, PAL.leafLight, 0.85)
    for (let k = 0; k < 4; k++) R(g, 2 + ((look >> k) % (r * 2 - 1)), 2 + ((look >> (k + 2)) % (r * 2 - 2)), 1, 1, k % 2 ? PAL.berry : PAL.flowerA)
  })
}

// A sheep from above, facing one of four ways. `step` flickers its legs.
const sheepCache = new Map()
export function sheep(dir, step, black) {
  const key = dir * 4 + step * 2 + (black ? 1 : 0)
  if (sheepCache.has(key)) return sheepCache.get(key)
  const body = black ? PAL.black : PAL.wool,
    edge = black ? PAL.blackShade : PAL.woolShade
  // Facing east, then rotated.
  const rows = ['..LL..L.', '.WWWWw..', 'WWWWWWFF', 'WWWWWWFF', '.wWWWw..', '..LL..L.']
  if (step) {
    rows[0] = '...LL.L.'
    rows[5] = '.L..LL..'
  }
  const col = { W: body, w: edge, F: PAL.face, L: '#3a3238' }
  const c = sprite(8, 8, (g) => {
    for (let y = 0; y < 6; y++)
      for (let x = 0; x < 8; x++) {
        const ch = rows[y][x]
        if (ch === '.') continue
        const [px, py] = [
          [y + 1, 7 - x],
          [x, y + 1],
          [6 - y, x],
          [7 - x, 6 - y],
        ][dir]
        R(g, px, py, 1, 1, col[ch])
      }
  })
  sheepCache.set(key, c)
  return c
}

// The dog: a black-and-white collie.
const dogCache = new Map()
export function dog(dir, step) {
  const key = dir * 2 + step
  if (dogCache.has(key)) return dogCache.get(key)
  const rows = ['.L...L...', 'TKKKKKWK.', 'TKKKKWWKE', '.L...L...']
  if (step) {
    rows[0] = '..L...L..'
    rows[3] = 'L...L....'
  }
  const col = { K: PAL.dog, W: PAL.dogWhite, T: PAL.dogWhite, E: '#e88a8a', L: '#2a2228' }
  const c = sprite(9, 9, (g) => {
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 9; x++) {
        const ch = rows[y][x]
        if (ch === '.') continue
        const [px, py] = [
          [y + 2, 8 - x],
          [x, y + 2],
          [6 - y, x],
          [8 - x, 6 - y],
        ][dir]
        R(g, px, py, 1, 1, col[ch])
      }
  })
  dogCache.set(key, c)
  return c
}

export function shadowBlob(w, h) {
  return sprite(w, h, (g) => {
    g.fillStyle = PAL.shadow
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (((x - (w - 1) / 2) / (w / 2)) ** 2 + ((y - (h - 1) / 2) / (h / 2)) ** 2 <= 1) g.fillRect(x, y, 1, 1)
  })
}

export function cloud(seed) {
  const w = 90,
    h = 50
  return sprite(w, h, (g) => {
    g.fillStyle = '#14281e'
    for (let k = 0; k < 6; k++) {
      const cx = 20 + h3(k, seed, 1) * 50,
        cy = 15 + h3(k, seed, 2) * 20,
        r = 10 + h3(k, seed, 3) * 12
      for (let y = -r; y <= r; y++)
        for (let x = -r; x <= r; x++) if (x * x + y * y * 1.8 <= r * r) g.fillRect(Math.round(cx + x), Math.round(cy + y), 1, 1)
    }
  })
}

export { shade }
