// Pixel art for the mountain, painted once per run: the snow and its relief, the
// forest beyond the nets and its long shadows, ice, powder and moguls, the start
// house, the timing lines and the finish. Also the sprites the renderer moves
// about: trees, rocks, gates, spectators and the lift's chairs.
//
// The light is low and comes from the top left, so everything throws a shadow
// down and to the right. The snow gets its colour from one number per pixel, how
// deep in shade it is, and shows it as lines down the hill: the steeper the pitch,
// the closer and darker the grooming.
import { makeCanvas, ctx2d, R, h3, hashStr, shade, dither, rgb, drawText, textWidth, lerp, BIG } from './pixel.js'
import { AW, AH, FINISH, leftAt, rightAt, slopeAt } from './course.js'

export const PAL = {
  ink: '#1b2240',
  ice: '#bfeaf9',
  iceMid: '#9bdcf3',
  iceEdge: '#5fb2d8',
  net: '#ff8a3d',
  netDark: '#c4612a',
  pine: '#2a6b48',
  pineDark: '#184632',
  pineLight: '#4a9a63',
  trunk: '#5b3a20',
  rock: '#78819a',
  rockDark: '#4b5268',
  rockLight: '#a5adc0',
  wood: '#8a5a33',
  woodDark: '#5e3b20',
  woodLight: '#a9733f',
  roof: '#b8423f',
  red: '#ff4a5c',
  redDark: '#b3283b',
  blue: '#3d6bff',
  blueDark: '#2340b0',
  steel: '#5e6878',
  steelLight: '#9aa4b6',
  cable: '#3b4250',
  split: '#2f7fe0',
  skin: '#f1c9a0',
}
// Snow from full light to deep shade.
export const SNOW = ['#ffffff', '#f4f9ff', '#e5eefb', '#d2e0f5', '#bccfec', '#a3bae0', '#8aa3d2', '#728cc0']
export const COATS = ['#ff5d6c', '#ffd25c', '#3d6bff', '#22c38e', '#b25dff', '#ff9f43']

// How far a shadow reaches for each pixel of height.
const CAST = [0.95, 0.38]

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
// Smooth noise in [0, 1), `size` pixels from one value to the next.
function soft(x, y, size, seed) {
  const gx = Math.floor(x / size),
    gy = Math.floor(y / size)
  const ease = (t) => t * t * (3 - 2 * t)
  const tx = ease(x / size - gx),
    ty = ease(y / size - gy)
  return lerp(lerp(h3(gx, gy, seed), h3(gx + 1, gy, seed), tx), lerp(h3(gx, gy + 1, seed), h3(gx + 1, gy + 1, seed), tx), ty)
}

// ---------- trees and rocks ----------

// A pine in three sizes: small and tall ones stand in the forest, and the middle
// one is the kind you can hit. Each knows where its foot is.
const TIERS = [
  [[1, 3, 2], [3, 4, 3]],
  [[1, 4, 3], [4, 5, 4], [8, 5, 5]],
  [[1, 4, 2], [4, 5, 4], [8, 6, 5], [12, 6, 6]],
]
const pines = new Map()
export function pine(look = 0, size = 1, far = false) {
  const key = look + '|' + size + '|' + far
  if (pines.has(key)) return pines.get(key)
  const tiers = TIERS[size]
  const [top, tall, half] = tiers[tiers.length - 1]
  const w = half * 2 + 3,
    h = top + tall + 2,
    m = half + 1
  const k = far ? -0.22 : 0
  const [base, deep, lit] = [PAL.pine, PAL.pineDark, PAL.pineLight].map((c) => shade(c, k))
  const edge = shade(PAL.pineDark, -0.3)
  const white = far ? '#c9d8f0' : '#ffffff',
    grey = far ? '#9fb3d8' : '#cfdef4'
  const c = sprite(w, h, (g) => {
    R(g, m, h - 3, 1, 3, PAL.trunk)
    for (const [y0, n, wide] of tiers)
      for (let y = 0; y < n; y++) {
        const r = Math.max(1, Math.round(((y + 1) / n) * wide))
        R(g, m - r, y0 + y, r * 2 + 1, 1, base)
        R(g, m + 1, y0 + y, r, 1, deep)
        R(g, m - r, y0 + y, Math.max(1, r >> 1), 1, lit)
        R(g, m + r, y0 + y, 1, 1, edge)
        if (y === n - 1) for (let x = -r; x <= r; x += 2) R(g, m + x, y0 + y, 1, 1, edge)
      }
    // Snow lying on the boughs, on the side the light comes from.
    tiers.forEach(([y0, n, wide], t) => {
      const r = Math.max(1, Math.round(((n - 1) / n) * wide))
      const long = Math.max(2, r - (look === t % 3 ? 0 : 1))
      R(g, m - r, y0 + n - 2, long, 1, white)
      R(g, m - r + 1, y0 + n - 1, Math.max(1, long - 1), 1, grey)
      if (look === 2 || t === look) R(g, m + 1, y0 + n - 2, 2, 1, grey)
    })
    R(g, m, 0, 1, 2, white)
    R(g, m - 1, 2, 2, 1, white)
  })
  c.foot = [m, h - 1]
  c.half = half
  pines.set(key, c)
  return c
}

export function rock(r) {
  const c = sprite(r * 2 + 5, r * 2 + 4, (g) => {
    const cx = r + 2,
      cy = r + 1
    for (let y = -r; y <= r; y++)
      for (let x = -r - 2; x <= r + 2; x++) {
        const d = (x * x) / ((r + 1.3) * (r + 1.3)) + (y * y) / ((r + 0.2) * (r + 0.2))
        if (d > 1.05) continue
        const lit = x + y * 1.2
        R(g, cx + x, cy + y, 1, 1, y === -r || (y < 0 && lit < -r) ? '#ffffff' : d > 0.75 && lit > 0 ? '#343a4d' : lit > 1 ? PAL.rockDark : lit < -1 ? PAL.rockLight : PAL.rock)
      }
    R(g, cx, cy, 1, 2, '#343a4d')
  })
  c.foot = [r + 2, r + 1]
  return c
}

export function shadowBlob(w, h) {
  return sprite(w, h, (g) => {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const dx = (x + 0.5 - w / 2) / (w / 2),
          dy = (y + 0.5 - h / 2) / (h / 2)
        if (dx * dx + dy * dy <= 1) R(g, x, y, 1, 1, 'rgba(60, 82, 140, 0.32)')
      }
  })
}

// ---------- gates and people ----------

// One pole of a gate, its panel on the outside. `flap` is 0 to 2 as the wind has
// it; a missed gate goes grey. The pole's foot is at (6, 13).
const poles = new Map()
export function gatePole(color, state, flap, side) {
  const gone = state === 'miss'
  const key = (gone ? 'grey' : color) + flap + side
  if (poles.has(key)) return poles.get(key)
  const [col, deep, line] = gone ? ['#a4adbd', '#7d8696', '#596172'] : color === 'red' ? [PAL.red, PAL.redDark, '#6b1626'] : [PAL.blue, PAL.blueDark, '#15256e']
  const c = sprite(13, 14, (g) => {
    const at = (x, y, w, colour) => R(g, side < 0 ? 6 - x - w + 1 : 6 + x, y, w, 1, colour)
    R(g, 6, 0, 1, 14, col)
    R(g, 6, 9, 1, 2, '#ffffff')
    R(g, 6, 12, 1, 2, line)
    // The panel, its free edge rippling.
    for (let y = 0; y < 6; y++) {
      const w = 5 - (y === flap * 2 ? 1 : 0)
      at(1, y + 1, w, y === 2 || y === 3 ? '#ffffff' : y > 3 ? deep : col)
      at(w, y + 1, 1, y === 2 || y === 3 ? '#dfe6f5' : deep)
    }
    at(1, 7, 5, line)
  })
  poles.set(key, c)
  return c
}

// Someone come to watch, 5 x 8, seen from the front or from behind. Arms go up
// when there's something to cheer.
const people = new Map()
export function person(k, up, back = false) {
  const key = k + '|' + up + '|' + back
  if (people.has(key)) return people.get(key)
  const coat = COATS[k % COATS.length],
    hat = COATS[(k * 5 + 2) % COATS.length]
  const c = sprite(7, 9, (g) => {
    R(g, 2, 1, 3, 1, hat)
    R(g, 3, 0, 1, 1, '#ffffff')
    R(g, 2, 2, 3, 2, back ? shade(hat, -0.15) : PAL.skin)
    R(g, 1, 4, 5, 3, coat)
    R(g, 5, 4, 1, 3, shade(coat, -0.25))
    R(g, 2, 7, 1, 2, PAL.ink)
    R(g, 4, 7, 1, 2, PAL.ink)
    if (up) {
      R(g, 0, 1, 1, 4, coat)
      R(g, 6, 1, 1, 4, shade(coat, -0.25))
      R(g, 0, 0, 1, 1, PAL.skin)
      R(g, 6, 0, 1, 1, PAL.skin)
    }
  })
  people.set(key, c)
  return c
}

// Where people stand along the nets: a few at each timing line and by some gates,
// wherever there's room outside. { x, y, k }.
export function watchers(course) {
  const seed = hashStr(course.seed)
  const lift = liftX(course)
  const out = []
  const spots = [...course.splits.map((y) => y - 2), course.gates[1].y, course.gates[4].y, course.finish - 14, course.finish - 4]
  spots.forEach((y, s) => {
    for (const side of [-1, 1])
      for (let j = 0; j < 3; j++) {
        const py = Math.round(y + (h3(s, j, seed) - 0.5) * 9),
          x = Math.round(side < 0 ? leftAt(course, py) - 5 - j * 5 : rightAt(course, py) + 5 + j * 5)
        if (x < 3 || x > AW - 4 || Math.abs(x - lift.x) < 7 || h3(s * 7 + j, side, seed) < 0.2) continue
        out.push({ x, y: py, k: Math.floor(h3(s, j * 3 + side, seed + 5) * 30) })
      }
  })
  return out.sort((a, b) => a.y - b.y)
}

// ---------- the ground ----------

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

function forest(course, seed, people) {
  const lift = liftX(course)
  const trees = []
  for (let y = -4; y < AH + 12; y += 5)
    for (let x = -4; x < AW + 5; x += 7) {
      const jx = x + Math.floor(h3(x, y, seed + 21) * 5),
        jy = y + Math.floor(h3(x, y, seed + 22) * 4)
      const yy = jy < 0 ? 0 : jy >= AH ? AH - 1 : jy
      const out = Math.max(leftAt(course, yy) - jx, jx - rightAt(course, yy))
      if (out < 6 || Math.abs(jx - lift.x) < 6 || h3(x, y, seed + 23) < 0.12) continue
      if (people.some((p) => Math.abs(p.x - jx) < 7 && jy - p.y > -5 && jy - p.y < 16)) continue
      const size = out < 9 ? 0 : h3(x, y, seed + 25) < 0.25 ? 0 : h3(x, y, seed + 26) < 0.4 ? 2 : 1
      trees.push({ x: jx, y: jy, look: Math.floor(h3(x, y, seed + 24) * 3), size, far: out > 16 })
    }
  return trees.sort((a, b) => a.y - b.y)
}

// Lines down the hill, filling in one column at a time as the shade deepens.
const GROOM = [0, 2, 1, 3, 8, 10, 9, 11, 4, 6, 5, 7, 12, 14, 13, 15]
const groomed = (x, y) => (GROOM[(x & 3) * 4 + (y & 3)] + 0.5) / 16

// Powder: a heap of soft white puffs, the brightest thing on the hill, with a blue
// edge underneath to lift it off the groomed snow. `put(x, y, colour)` paints.
export function powderPatch(put, e, seed) {
  for (let y = Math.floor(e.y - e.ry - 1); y <= e.y + e.ry + 2; y++)
    for (let x = Math.floor(e.x - e.rx - 1); x <= e.x + e.rx + 2; x++) {
      const wob = h3(x >> 2, y >> 2, seed + 7) * 1.4 - 0.7
      if (!inEllipse(e, x, y, wob)) {
        if (inEllipse(e, x - 1, y - 1, wob)) put(x, y, SNOW[6])
        continue
      }
      // The nearest puff, lit like a ball.
      let best = 9,
        lit = 0
      for (let gy = -1; gy <= 1; gy++)
        for (let gx = -1; gx <= 1; gx++) {
          const cx = (x >> 3) + gx,
            cy = (y >> 2) + gy
          const dx = x - (cx * 8 + h3(cx, cy, seed + 8) * 8),
            dy = (y - (cy * 4 + h3(cx, cy, seed + 9) * 4)) * 1.7
          const d = Math.sqrt(dx * dx + dy * dy)
          if (d < best) {
            best = d
            lit = dx + dy
          }
        }
      const v = lit > 3.4 ? 3 : lit > 1.8 ? 2 : lit > 0.8 ? 1 : 0
      put(x, y, h3(x, y, seed + 11) < 0.02 ? '#cdf3ff' : SNOW[v + (inEllipse(e, x + 1, y + 2, wob) ? 0 : 1)])
    }
}
// Ice: a blue-green pane with a hard edge, streaked with light.
export function icePatch(put, e) {
  for (let y = Math.floor(e.y - e.ry - 1); y <= e.y + e.ry + 1; y++)
    for (let x = Math.floor(e.x - e.rx - 1); x <= e.x + e.rx + 1; x++) {
      if (!inEllipse(e, x, y, 0.3)) continue
      const rim = !inEllipse(e, x - 1, y - 1, 0.3) || !inEllipse(e, x - 1, y, 0.3) || !inEllipse(e, x, y - 1, 0.3),
        far = !inEllipse(e, x + 1, y + 1, 0.3)
      const band = (x + y * 2 - e.x - e.y * 2 + 96) % 17
      put(x, y, rim ? '#3f93c4' : far ? '#e8fbff' : band < 2 || band === 4 ? '#ffffff' : band < 8 ? PAL.ice : dither(x, y) < 0.35 ? PAL.iceEdge : PAL.iceMid)
    }
}

export function paintGround(course) {
  const seed = hashStr(course.seed)
  const c = makeCanvas(AW, AH)
  const g = ctx2d(c)
  const people = watchers(course)
  const trees = forest(course, seed, people)

  // How deep in shade each pixel is, as a step along SNOW.
  const deep = new Float32Array(AW * AH)
  // Contour lines: the steeper the ground, the closer they come.
  let climb = 0
  for (let y = 0; y < AH; y++) {
    const l = leftAt(course, y),
      rt = rightAt(course, y)
    const from = climb
    climb += slopeAt(course, y)
    const contour = Math.floor(climb / 11) !== Math.floor(from / 11)
    for (let x = 0; x < AW; x++) {
      let v
      if (x >= l && x <= rt) {
        // The lip of a pitch catches the light, and the run-out below it lies in
        // shade. The edges wander a pixel or three, as rolls in a hill do.
        const at = Math.max(4, Math.min(AH - 5, y + (soft(x, 0, 46, seed + 4) - 0.5) * 7))
        const s = slopeAt(course, at)
        const lip = slopeAt(course, at + 4) - slopeAt(course, at - 4)
        v = 1.75 + Math.max(0, Math.min(1, (s - 1.05) / 0.6)) * 1.7 - Math.max(0, Math.min(1, (0.85 - s) / 0.4)) * 0.8 - lip * 2.4
        v += (soft(x + 3, y + 3, 26, seed) - soft(x - 3, y - 3, 26, seed)) * 2.2
        // The groomer's passes, side by side, with a ridge where they meet.
        const u = ((x - l) / (rt - l)) * 7
        v += Math.floor(u) % 2 ? 0.16 : -0.06
        if ((u % 1) * (rt - l) < 7 && u > 0.5) v += 0.55
        // Banked up at the nets: one side in shade, the other in the sun.
        if (x - l < 8) v += (1 - (x - l) / 8) * 1.3
        if (rt - x < 6) v -= (1 - (rt - x) / 6) * 1.2
        if (contour) deep[Math.min(AH - 1, Math.max(0, y + Math.round(Math.sin(x / 17 + y) * 1.4))) * AW + x] += (x + y) % 5 < 3 ? 1.15 : 0
      } else v = 3 + (soft(x + 2, y + 2, 11, seed + 2) - soft(x - 2, y - 2, 11, seed + 2)) * 3
      deep[y * AW + x] += v
    }
  }
  // Moguls: round humps, bright on one side and dark on the other.
  for (const m of course.moguls || [])
    for (let y = m.y - 4; y <= m.y + 6; y++)
      for (let x = m.x - 6; x <= m.x + 8; x++) {
        const u = (x - m.x) / 5.6,
          v = (y - m.y) / 4
        const d = u * u + v * v,
          lit = u * 0.8 + v
        if (d <= 1) deep[y * AW + x] += lit < -0.35 ? -2.6 : lit > 0.35 ? 2.7 : lit * 2.4
        else if (((x - m.x - 3) / 5.6) ** 2 + ((y - m.y - 2) / 4) ** 2 < 1) deep[y * AW + x] += 1.2
      }

  // Long shadows from everything that stands. Overlaps don't get any darker.
  const cast = new Uint8Array(AW * AH)
  const throwShadow = (x, y, tall, wide) => {
    for (let up = 0; up < tall; up += 0.5) {
      const half = wide(up),
        cy = Math.round(y + up * CAST[1]),
        cx = x + up * CAST[0]
      if (cy < 0 || cy >= AH) continue
      for (let px = Math.round(cx - half); px <= Math.round(cx + half); px++) if (px >= 0 && px < AW) cast[cy * AW + px] = 1
    }
  }
  const treeShadow = (t, size) => {
    const [, foot] = pine(t.look, size).foot,
      half = pine(t.look, size).half
    throwShadow(t.x + 1, t.y, foot, (up) => (up < 2 ? 0.5 : (half * 0.9 * (foot - up)) / foot))
  }
  for (const t of trees) treeShadow(t, t.size)
  for (const t of course.trees) treeShadow(t, 1)
  for (const t of course.rocks) throwShadow(t.x, t.y + 1, t.r * 2, () => t.r)
  for (const gt of course.gates) for (const x of [gt.x1, gt.x2]) throwShadow(x, gt.y, 13, (up) => (up > 6 ? 2 : 0))
  for (const p of people) throwShadow(p.x, p.y, 7, () => 1.5)

  const img = g.createImageData(AW, AH)
  const put = (x, y, hex) => {
    if (x < 0 || y < 0 || x >= AW || y >= AH) return
    const i = (y * AW + x) * 4,
      [r, gr, b] = rgb(hex)
    img.data[i] = r
    img.data[i + 1] = gr
    img.data[i + 2] = b
    img.data[i + 3] = 255
  }
  for (let y = 0; y < AH; y++) {
    const l = leftAt(course, y),
      rt = rightAt(course, y)
    for (let x = 0; x < AW; x++) {
      const inside = x >= l && x <= rt
      const v = deep[y * AW + x] + (cast[y * AW + x] ? (inside ? 1.7 : 1.9) : 0)
      const k = Math.floor(v + (inside ? groomed(x, y) : dither(x, y)))
      put(x, y, SNOW[k < 0 ? 0 : k > 7 ? 7 : k])
    }
  }

  for (const e of course.powder) powderPatch(put, e, seed)
  for (const e of course.ice) icePatch(put, e)
  g.putImageData(img, 0, 0)

  // The lift line: a cleared strip, and its towers' feet.
  const lift = liftX(course)
  for (let y = 0; y < AH; y++) if (h3(lift.x, y, seed) < 0.3) for (const x of [lift.x - 3, lift.x + 3]) R(g, x, y, 1, 1, SNOW[5])

  // Safety nets along both edges: orange mesh on posts.
  for (const [edge, out] of [[leftAt, -1], [rightAt, 1]])
    for (let y = 0; y < AH; y++) {
      const x = Math.round(edge(course, y))
      R(g, x, y, 1, 1, y % 2 ? PAL.net : PAL.netDark)
      if (y % 2) R(g, x + out, y, 1, 1, PAL.net)
      else R(g, x + out * 2, y, 1, 1, 'rgba(196, 97, 42, 0.5)')
      if (y % 12 === 0) {
        R(g, x + out, y - 5, 1, 6, PAL.ink)
        R(g, x + out, y - 5, 1, 1, '#ffffff')
      }
    }
  for (const t of trees) {
    const p = pine(t.look, t.size, t.far)
    g.drawImage(p, t.x - p.foot[0], t.y - p.foot[1])
  }

  // Each gate's opening, dyed into the snow.
  for (const gt of course.gates) for (let x = gt.x1 + 2; x <= gt.x2 - 2; x += 2) R(g, x, gt.y, 1, 1, gt.color === 'red' ? '#f7929f' : '#8ba6f8')

  // Timing lines: dashes between two posts, and their name in the snow.
  course.splits.forEach((sy, i) => {
    const l = Math.round(leftAt(course, sy)),
      rt = Math.round(rightAt(course, sy))
    for (let x = l + 4; x < rt - 3; x++) if (x % 6 < 4) R(g, x, sy, 1, 1, '#7fb2f2')
    // On whichever side there's nothing standing on it.
    const words = 'SPLIT ' + (i + 1),
      wide = textWidth(words)
    const free = (x) => ![...course.trees, ...course.rocks].some((o) => o.x > x - 7 && o.x < x + wide + 7 && o.y > sy - 9 && o.y < sy + 14)
    drawText(g, words, free(l + 9) ? l + 9 : rt - 8 - wide, sy - 7, '#6d9fe6')
    for (const x of [l + 2, rt - 3]) {
      R(g, x - 1, sy - 8, 3, 9, PAL.ink)
      R(g, x, sy - 7, 1, 7, PAL.split)
      R(g, x, sy - 7, 1, 2, '#9ff0ff')
      R(g, x + 2, sy, 5, 1, SNOW[6])
    }
  })
  paintFinish(g, course, seed)
  paintStart(g, course)
  return c
}

// The finish: a chequered line, the word stamped into the snow past it, and a
// padded tower at each end.
function paintFinish(g, course, seed) {
  const l = Math.round(leftAt(course, FINISH)),
    rt = Math.round(rightAt(course, FINISH))
  for (let x = l + 1; x < rt; x++) for (let k = 0; k < 4; k++) R(g, x, FINISH + k, 1, 1, ((x >> 1) + (k >> 1)) % 2 ? PAL.ink : '#ffffff')
  R(g, l + 1, FINISH - 1, rt - l - 1, 1, PAL.red)
  for (let y = FINISH + 5; y < AH; y++) for (let x = l + 1; x < rt; x++) if (h3(x, y, seed + 31) < 0.07) R(g, x, y, 1, 1, SNOW[5])
  // Seven-pixel letters, spread out.
  let x = Math.round((l + rt) / 2) - 26
  for (const ch of 'FINISH') {
    BIG[ch].forEach((row, y) => [...row].forEach((on, i) => on === '#' && R(g, x + i, FINISH + 6 + y, 1, 1, '#4f74d6')))
    x += BIG[ch][0].length + 4
  }
}

// The start house: a snowy roof, the word over an open door, and a ramp down to
// the wand. The three lamps on the front are lit by the countdown.
function paintStart(g, course) {
  const [sx] = course.start
  const x = sx - 17
  // Its shadow on the snow.
  for (let y = 0; y < 10; y++) R(g, x + 33, 10 + y, 5 + y, 1, SNOW[4])
  R(g, x + 1, 5, 33, 14, PAL.woodDark)
  for (let y = 6; y < 19; y += 3) R(g, x + 2, y, 31, 2, PAL.wood)
  R(g, x + 2, 6, 1, 13, PAL.woodLight)
  // Roof, with snow lying on it.
  for (let i = 0; i < 4; i++) R(g, x - 2 + i, 4 - i, 39 - i * 2, 1, i ? '#ffffff' : SNOW[4])
  R(g, x - 2, 5, 39, 1, PAL.roof)
  for (let i = 0; i < 8; i++) R(g, x + 1 + i * 4 + (i % 3), 6, 1, 1 + (i % 2), '#ffffff')
  // The board over the door.
  R(g, x + 5, 7, 25, 7, PAL.ink)
  R(g, x + 5, 7, 25, 1, PAL.blue)
  drawText(g, 'START', sx, 8, '#ffd25c', { center: true })
  R(g, x + 8, 14, 19, 6, '#241826')
  R(g, x + 9, 14, 17, 1, '#6b4a2a')
  for (const wx of [x + 3, x + 29]) {
    R(g, wx, 15, 3, 3, '#ffe9a6')
    R(g, wx, 16, 3, 1, '#d9a94e')
  }
  // Out of the door and down the ramp.
  R(g, x + 9, 19, 17, 6, SNOW[1])
  R(g, x + 8, 19, 1, 6, SNOW[5])
  R(g, x + 26, 19, 1, 6, SNOW[6])
  for (let i = 0; i < 3; i++) R(g, x + 11, 20 + i * 2, 13, 1, SNOW[3])
}

// What hangs over everything: the lift's cables and towers.
export function paintOver(course) {
  const c = makeCanvas(AW, AH)
  const g = ctx2d(c)
  const { x } = liftX(course)
  for (let y = 0; y < AH; y++) {
    R(g, x - 2, y, 1, 1, PAL.cable)
    R(g, x + 2, y, 1, 1, PAL.cable)
    if (y % 2 === 0) R(g, x + 5, y, 1, 1, 'rgba(60, 82, 140, 0.25)')
  }
  for (let y = 20; y < AH; y += 76) {
    R(g, x, y - 9, 2, 12, PAL.steel)
    R(g, x, y - 9, 1, 12, PAL.steelLight)
    R(g, x - 4, y - 9, 9, 2, PAL.steel)
    R(g, x - 4, y - 9, 9, 1, PAL.steelLight)
  }
  return c
}

// A chair on the lift: empty, or with someone in it.
export function chair(full, jacket) {
  return sprite(5, 7, (g) => {
    R(g, 2, 0, 1, 3, PAL.cable)
    R(g, 0, 4, 5, 1, PAL.cable)
    R(g, 0, 5, 1, 1, PAL.steel)
    R(g, 4, 5, 1, 1, PAL.steel)
    if (full) {
      R(g, 1, 1, 3, 1, PAL.skin)
      R(g, 1, 0, 3, 1, '#2a2030')
      R(g, 1, 2, 3, 2, jacket)
      R(g, 1, 5, 1, 2, '#2a2030')
      R(g, 3, 5, 1, 2, '#2a2030')
    }
  })
}

// One of the padded towers at the finish, 7 x 22, foot at (3, 21).
export function tower() {
  return sprite(7, 22, (g) => {
    R(g, 0, 1, 7, 21, PAL.ink)
    R(g, 1, 0, 5, 1, PAL.ink)
    for (let y = 1; y < 21; y++) for (let x = 1; x < 6; x++) R(g, x, y, 1, 1, ((x - 1) >> 1) % 2 === (y >> 1) % 2 ? '#ffffff' : '#e23b4e')
    R(g, 5, 1, 1, 20, 'rgba(27, 34, 64, 0.35)')
  })
}
