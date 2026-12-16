// Pixel art for the mountain, painted once per run: groomed snow with contour
// lines, the forest beyond the safety nets, ice and powder, the start hut, the
// finish line, the timing posts and the chairlift towers. Sprites for trees,
// rocks, gates, chairs and the skier are drawn each frame by the renderer.
import { makeCanvas, ctx2d, R, h3, hashStr, shade, dither } from './pixel.js'
import { AW, AH, leftAt, rightAt, slopeAt } from './course.js'

export const PAL = {
  snow: '#f3f7fd',
  snowLine: '#e8eff9',
  snowShade: '#d9e4f4',
  snowDeep: '#c4d3ea',
  contour: '#ccd9ee',
  offSnow: '#e4ecf8',
  offShade: '#cbd8ec',
  ice: '#cdeefb',
  iceMid: '#b2e0f4',
  iceEdge: '#93cbe6',
  powder: '#ffffff',
  powderShade: '#e2eaf7',
  net: '#ff8a3d',
  netDark: '#c4612a',
  pine: '#2a6b48',
  pineDark: '#1b4a33',
  pineLight: '#3f8a5c',
  trunk: '#6b4426',
  rock: '#7d8696',
  rockDark: '#596172',
  rockLight: '#a3abb9',
  wood: '#8a5a33',
  woodDark: '#5e3b20',
  roof: '#b8423f',
  red: '#ff5d6c',
  redDark: '#c23848',
  blue: '#3d6bff',
  blueDark: '#2441b8',
  steel: '#5e6878',
  steelLight: '#8d97a8',
  cable: '#3b4250',
  split: '#5aa8ff',
}

function sprite(w, h, fn) {
  const c = makeCanvas(w, h)
  fn(ctx2d(c))
  return c
}
const inEllipse = (e, x, y, grow = 0) => {
  const dx = (x - e.x) / (e.rx + grow),
    dy = (y - e.y) / (e.ry + grow)
  return dx * dx + dy * dy < 1
}

// A pine, 11 x 15, its trunk's foot at (5, 14). `look` varies the snow on it.
const pineCache = new Map()
export function pine(look = 0, dark = false) {
  const key = look + '|' + dark
  if (pineCache.has(key)) return pineCache.get(key)
  const c = sprite(11, 15, (g) => {
    const base = dark ? shade(PAL.pine, -0.25) : PAL.pine
    const deep = dark ? shade(PAL.pineDark, -0.25) : PAL.pineDark
    const lit = dark ? shade(PAL.pineLight, -0.2) : PAL.pineLight
    R(g, 5, 12, 1, 3, PAL.trunk)
    const tiers = [
      [1, 4, 3],
      [5, 4, 4],
      [8, 5, 5],
    ]
    for (const [top, h, half] of tiers)
      for (let y = 0; y < h; y++) {
        const w = Math.max(1, Math.round(((y + 1) / h) * half))
        R(g, 5 - w, top + y, w * 2 + 1, 1, base)
        R(g, 5 + 1, top + y, w, 1, deep)
        R(g, 5 - w, top + y, 1, 1, lit)
      }
    R(g, 5, 0, 1, 1, base)
    // Snow on the boughs.
    g.fillStyle = '#ffffff'
    for (const [top, h, half] of tiers) {
      const y = top + h - 1
      for (let x = -half; x <= half; x++) if (h3(x + 9, y, look) < (look === 2 ? 0.75 : 0.45)) g.fillRect(5 + x, y, 1, 1)
    }
    g.fillRect(5, 0, 1, 1)
    if (look) g.fillRect(4, 2, 3, 1)
  })
  pineCache.set(key, c)
  return c
}

export function rock(r) {
  return sprite(r * 2 + 3, r * 2 + 2, (g) => {
    const cx = r + 1,
      cy = r + 1
    for (let y = -r; y <= r; y++)
      for (let x = -r - 1; x <= r + 1; x++) {
        const d = (x * x) / ((r + 1) * (r + 1)) + (y * y) / (r * r)
        if (d > 1.05) continue
        g.fillStyle = y < -r / 2 ? '#ffffff' : x > 0 || y > r / 2 ? PAL.rockDark : x < 0 && y < 0 ? PAL.rockLight : PAL.rock
        g.fillRect(cx + x, cy + y, 1, 1)
      }
  })
}

export function shadowBlob(w, h) {
  return sprite(w, h, (g) => {
    g.fillStyle = 'rgba(70, 90, 140, 0.22)'
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const dx = (x + 0.5 - w / 2) / (w / 2),
          dy = (y + 0.5 - h / 2) / (h / 2)
        if (dx * dx + dy * dy <= 1) g.fillRect(x, y, 1, 1)
      }
  })
}

// Which side the chairlift runs up: the wider strip of forest.
export function liftX(course) {
  let l = 0,
    r = 0
  for (let y = 0; y < AH; y += 8) {
    l += leftAt(course, y)
    r += AW - rightAt(course, y)
  }
  const n = Math.ceil(AH / 8)
  return l >= r ? { x: Math.max(6, Math.round(l / n / 2)), side: -1 } : { x: Math.min(AW - 6, Math.round(AW - r / n / 2)), side: 1 }
}

export function paintGround(course) {
  const seed = hashStr(course.seed)
  const c = makeCanvas(AW, AH)
  const g = ctx2d(c)
  // Height above the finish, for contour lines: steeper ground packs them closer.
  const height = []
  let hgt = 0
  for (let y = 0; y < AH; y++) {
    height.push(hgt)
    hgt += slopeAt(course, y)
  }
  for (let y = 0; y < AH; y++) {
    const l = leftAt(course, y),
      rt = rightAt(course, y),
      s = slopeAt(course, y)
    const steep = s > 1.15 ? Math.min(1, (s - 1.15) / 0.5) : 0
    const flat = s < 0.8 ? Math.min(1, (0.8 - s) / 0.4) : 0
    for (let x = 0; x < AW; x++) {
      const inside = x >= l && x <= rt
      let col
      if (!inside) col = dither(x, y) < 0.18 + h3(x >> 2, y >> 2, seed) * 0.15 ? PAL.offShade : PAL.offSnow
      else {
        // Groomed corduroy down the fall line, washed blue on the steeps.
        col = x % 3 === 0 ? PAL.snowLine : PAL.snow
        if (steep && dither(x, y) < steep * 0.6) col = x % 3 === 0 ? PAL.snowShade : '#e6edf9'
        if (flat && dither(x + 3, y) < flat * 0.4) col = '#fbfdff'
        if (h3(x, y, seed) < 0.012) col = PAL.snowShade
      }
      g.fillStyle = col
      g.fillRect(x, y, 1, 1)
    }
    // A contour line wherever the height crosses a step.
    if (y > 0 && Math.floor(height[y] / 11) !== Math.floor(height[y - 1] / 11))
      for (let x = Math.ceil(l) + 1; x < rt - 1; x++) {
        const wy = y + Math.round(Math.sin(x / 13 + y) * 1.2)
        if ((x + y) % 4 < 2) R(g, x, wy, 1, 1, PAL.contour)
      }
  }
  // Powder: soft heaps with shadowed undersides and a few sparkles.
  for (const e of course.powder)
    for (let y = Math.floor(e.y - e.ry - 2); y <= e.y + e.ry + 2; y++)
      for (let x = Math.floor(e.x - e.rx - 2); x <= e.x + e.rx + 2; x++) {
        const wob = h3(x >> 1, y >> 1, seed + 7) * 1.6
        if (!inEllipse(e, x, y, wob - 0.8)) continue
        const lumpy = h3(x >> 2, y >> 2, seed + 9)
        const under = !inEllipse(e, x, y - 2, wob - 0.8) || (lumpy > 0.7 && (y & 3) === 3)
        g.fillStyle = under ? PAL.powderShade : h3(x, y, seed + 11) < 0.03 ? '#dff3ff' : PAL.powder
        g.fillRect(x, y, 1, 1)
      }
  // Ice: glassy patches with streaks.
  for (const e of course.ice)
    for (let y = Math.floor(e.y - e.ry - 1); y <= e.y + e.ry + 1; y++)
      for (let x = Math.floor(e.x - e.rx - 1); x <= e.x + e.rx + 1; x++) {
        if (!inEllipse(e, x, y, h3(x, y, seed + 3) * 0.8 - 0.3)) continue
        const edge = !inEllipse(e, x, y, -1.3)
        const streak = (x - y * 2 + 64) % 9 === 0 && !edge
        g.fillStyle = edge ? PAL.iceEdge : streak ? '#ffffff' : inEllipse(e, x + 2, y + 1, -2) ? PAL.ice : PAL.iceMid
        g.fillRect(x, y, 1, 1)
      }

  // Moguls: round humps, lit from the top left, shadowed bottom right.
  for (const m of course.moguls || [])
    for (let y = m.y - 3; y <= m.y + 3; y++)
      for (let x = m.x - 5; x <= m.x + 5; x++) {
        const u = (x - m.x) / 5,
          v = (y - m.y) / 3
        const d = u * u + v * v
        if (d > 1) continue
        const lit = u + v * 1.4
        g.fillStyle = lit < -0.5 ? '#ffffff' : lit > 0.55 ? PAL.powderShade : d > 0.7 && lit > 0 ? '#d2dcef' : '#f3f7ff'
        g.fillRect(x, y, 1, 1)
      }

  // The forest beyond the nets, back rows first.
  const lift = liftX(course)
  const trees = []
  for (let y = -6; y < AH + 10; y += 5)
    for (let x = -4; x < AW + 4; x += 6) {
      const jx = x + Math.floor(h3(x, y, seed + 21) * 5),
        jy = y + Math.floor(h3(x, y, seed + 22) * 4)
      const yy = jy < 0 ? 0 : jy >= AH ? AH - 1 : jy
      if (jx > leftAt(course, yy) - 6 && jx < rightAt(course, yy) + 6) continue
      if (Math.abs(jx - lift.x) < 6) continue
      if (h3(x, y, seed + 23) < 0.18) continue
      trees.push([jx, jy, Math.floor(h3(x, y, seed + 24) * 3)])
    }
  trees.sort((a, b) => a[1] - b[1])
  const shadow = shadowBlob(9, 4)
  for (const [x, y, look] of trees) {
    g.drawImage(shadow, x - 3, y - 1)
    g.drawImage(pine(look, true), x - 5, y - 14)
  }
  // The lift line: a cleared strip and its towers.
  for (let y = 0; y < AH; y += 1)
    if (h3(lift.x, y, seed) < 0.3) {
      R(g, lift.x - 3, y, 1, 1, PAL.offShade)
      R(g, lift.x + 3, y, 1, 1, PAL.offShade)
    }

  // Safety nets along both edges: orange mesh on posts.
  for (const edge of [leftAt, rightAt]) {
    for (let y = 0; y < AH; y++) {
      const x = Math.round(edge(course, y))
      R(g, x, y, 1, 1, y % 2 ? PAL.net : PAL.netDark)
      if (y % 12 === 0) R(g, x, y - 2, 1, 3, PAL.woodDark)
    }
  }

  // Each gate's opening, brushed faintly into the snow.
  for (const gt of course.gates)
    for (let x = gt.x1 + 2; x <= gt.x2 - 2; x += 2) R(g, x, gt.y, 1, 1, gt.color === 'red' ? '#ffcdd3' : '#c9d5ff')

  // Timing splits: a dashed line between two blue posts.
  course.splits.forEach((sy, i) => {
    const l = Math.round(leftAt(course, sy)),
      rt = Math.round(rightAt(course, sy))
    for (let x = l + 2; x < rt - 1; x++) if (x % 6 < 3) R(g, x, sy, 1, 1, '#b9d6fb')
    for (const x of [l + 2, rt - 3]) {
      R(g, x, sy - 6, 2, 7, PAL.split)
      R(g, x, sy - 6, 1, 7, '#9ccbff')
      R(g, x - 1, sy + 1, 4, 1, 'rgba(70, 90, 140, 0.25)')
    }
  })

  // The finish: a red line across the snow.
  const fl = Math.round(leftAt(course, course.finish)),
    fr = Math.round(rightAt(course, course.finish))
  for (let x = fl + 1; x < fr; x++) R(g, x, course.finish, 1, 1, (x >> 1) % 2 ? PAL.red : PAL.redDark)
  // The finish area is stamped flat by boots.
  for (let y = course.finish + 2; y < AH; y++)
    for (let x = fl + 1; x < fr; x++) if (h3(x, y, seed + 31) < 0.06) R(g, x, y, 1, 1, PAL.snowShade)

  // The start hut.
  const [sx] = course.start
  const hx = sx < AW / 2 ? sx + 9 : sx - 25
  R(g, hx, 6, 16, 10, PAL.wood)
  for (let y = 7; y < 16; y += 3) R(g, hx, y, 16, 1, PAL.woodDark)
  R(g, hx + 3, 9, 4, 4, '#ffe9a6')
  R(g, hx + 3, 11, 4, 1, '#e9c56f')
  R(g, hx + 10, 10, 4, 6, PAL.woodDark)
  for (let i = 0; i < 4; i++) R(g, hx - 2 + i, 5 - i, 20 - i * 2, 1, i ? PAL.roof : shade(PAL.roof, -0.3))
  R(g, hx - 2, 5, 20, 1, '#ffffff')
  R(g, hx - 1, 2, 18, 1, '#ffffff')
  R(g, hx, 16, 16, 1, 'rgba(70, 90, 140, 0.25)')
  // The start wand between two posts.
  R(g, sx - 6, 18, 1, 6, PAL.steel)
  R(g, sx + 6, 18, 1, 6, PAL.steel)
  R(g, sx - 6, 18, 13, 1, PAL.steelLight)
  return c
}

// Little helpers the renderer uses for moving bits.
export function chair(full, jacket) {
  return sprite(5, 6, (g) => {
    R(g, 2, 0, 1, 3, PAL.cable)
    R(g, 0, 3, 5, 1, PAL.steel)
    R(g, 0, 4, 1, 1, PAL.steel)
    R(g, 4, 4, 1, 1, PAL.steel)
    if (full) {
      R(g, 1, 1, 3, 2, jacket)
      R(g, 2, 0, 1, 1, '#f1c9a0')
      R(g, 1, 4, 3, 1, '#2a2030')
    }
  })
}

export { shade }
