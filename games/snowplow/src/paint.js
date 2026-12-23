// Pixel art for the town. Three values do the work: yards are the middle blue,
// snowed-in streets the brightest thing on the map, cleared ones the darkest,
// so the job left to do shows at a glance. Everything is painted twice, by
// night and by the light of 7:00, and the renderer fades from one to the other.
import { makeCanvas, ctx2d, R, h3, hashStr, rgb, shade } from './pixel.js'
import { AW, AH, NX, NY, NODES, EDGES, BLOCKS, BX, nodeXY, edgeEnds, horizontal, blockEdges, neighbour, edgeBetween, blockCorner, LOT_HOUSE, LOT_TREES, LOT_SNOWMAN } from './town.js'
import { LOOK } from './plan.js'

const mix = (a, b, k) => {
  const p = rgb(a),
    q = rgb(b)
  return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * k).toString(16).padStart(2, '0')).join('')
}

export const NIGHT = {
  wild: '#34457c',
  wildLight: '#3d5089',
  wildDark: '#2c3b6d',
  yard: '#4b609f',
  yardLight: '#5d74b6',
  yardDark: '#42558f',
  street: '#c3d3f8',
  streetLight: '#dbe6ff',
  streetShade: '#a9bcec',
  curb: '#7f95d2',
  drift: '#8ba1dd',
  driftDark: '#6d84c6',
  asphalt: '#2a2c45',
  asphaltDark: '#232439',
  asphaltLight: '#363955',
  line: '#8a6f52',
  slush: '#868cb4',
  slushDark: '#565b85',
  bank: '#eaf1ff',
  bankShade: '#93a9e2',
  dust: '#aebfec',
  pine: '#23465c',
  pineDark: '#19324a',
  pineSnow: '#8198d6',
  trunk: '#33304c',
  roof: '#8ea4de',
  roofLight: '#a9bcf0',
  roofShade: '#6277b8',
  eave: '#30355f',
  window: '#232a50',
  door: '#2c2c50',
  wallTint: '#3b4880',
  wallMix: 0.62,
  figure: '#93a7df',
}
export const DAWN = {
  wild: '#b9b0d8',
  wildLight: '#c6bee2',
  wildDark: '#aca2ce',
  yard: '#c2b8dd',
  yardLight: '#d5ccea',
  yardDark: '#b3a8d2',
  street: '#fff4ea',
  streetLight: '#ffffff',
  streetShade: '#ecdbe2',
  curb: '#ab9ccb',
  drift: '#efdfe2',
  driftDark: '#dac7d9',
  asphalt: '#4d4c6b',
  asphaltDark: '#434260',
  asphaltLight: '#5a5978',
  line: '#b79a72',
  slush: '#a9a1ba',
  slushDark: '#7d7896',
  bank: '#ffffff',
  bankShade: '#d3c3e0',
  dust: '#e8d9e4',
  pine: '#3e6f68',
  pineDark: '#2f574f',
  pineSnow: '#f3ebf6',
  trunk: '#6b4a46',
  roof: '#f3ebf6',
  roofLight: '#ffffff',
  roofShade: '#cbbfdf',
  eave: '#6f6488',
  window: '#4a4a74',
  door: '#5e4a62',
  wallTint: '#9a8fb8',
  wallMix: 0.45,
  figure: '#fffaf6',
}
// The things that matter keep their own colours, whatever the light.
export const PAL = {
  ink: '#10122a',
  lit: '#ffd77a',
  litHot: '#fff3c4',
  amber: '#ffb52e',
  orange: '#ff8f24',
  yellow: '#ffd21f',
  red: '#e8432f',
  brick: '#b0483a',
  white: '#ffffff',
  steel: '#aab3c8',
  sparkle: '#ffffff',
}
const WALLS = ['#c9614f', '#e0a553', '#6f9bc8', '#7db07b', '#d9c6a4', '#a07cb6', '#dc8590', '#62aaa6']

export const blockXY = (b) => {
  const [x, y] = nodeXY((b % BX) + Math.floor(b / BX) * NX)
  return [x + 4, y + 4]
}
// The rectangle a street covers between its two intersections.
export function edgeRect(e) {
  const [a, b] = edgeEnds(e)
  const [ax, ay] = nodeXY(a),
    [bx, by] = nodeXY(b)
  return horizontal(e) ? [ax + 4, ay - 4, bx - ax - 8, 8] : [ax - 4, ay + 4, 8, by - ay - 8]
}
// A block holds four houses in a pinwheel, each set back from its own street
// with a path out to it.
const HOUSE_AT = [
  [1, 2],
  [12, 1],
  [13, 12],
  [2, 13],
]
const PATH_AT = [
  [5, 0, 2, 3],
  [21, 7, 3, 2],
  [17, 21, 2, 3],
  [0, 19, 3, 2],
]
export function lotXY(lot) {
  const [x, y] = blockXY(lot >> 2)
  return [x + HOUSE_AT[lot & 3][0], y + HOUSE_AT[lot & 3][1]]
}
export function pathRect(lot) {
  const [x, y] = blockXY(lot >> 2)
  const [px, py, w, h] = PATH_AT[lot & 3]
  return [x + px, y + py, w, h]
}
export const chimneyXY = (lot, look) => {
  const [x, y] = lotXY(lot)
  return [x + ((look >> 3) & 1 ? 7 : 2), y]
}

// ---------- sprites ----------

function sprite(w, h, fn) {
  const c = makeCanvas(w, h)
  fn(ctx2d(c))
  return c
}
function rows(g, art, colors, x0 = 0, y0 = 0) {
  art.forEach((row, y) => [...row].forEach((ch, x) => ch !== '.' && R(g, x0 + x, y0 + y, 1, 1, colors[ch])))
}

const PINES = [
  ['...s...', '..sPp..', '..sPp..', '.ssPPp.', '..PPp..', '.sPPPp.', 'ssPPPpp', '..PPp..', '.sPPPp.', 'ssPPPpp', '...t...'],
  ['...s...', '..sPp..', '.ssPPp.', '..PPp..', '.sPPPp.', 'ssPPPpp', '.PPPpp.', '...t...'],
]
export const pine = (p, v = 0) => sprite(7, 11, (g) => rows(g, PINES[v % 3 === 0 ? 0 : 1], { s: p.pineSnow, P: p.pine, p: p.pineDark, t: p.trunk }, 0, v % 3 === 0 ? 0 : 3))

const SNOWMAN = ['..hhh..', '.hhhhh.', '..www..', '..eoe..', '.rrrrr.', 't.www.t', '.wwewW.', '.wwewW.', '..wWW..']
export const snowman = (p) => sprite(7, 9, (g) => rows(g, SNOWMAN, { h: p.eave, w: p.figure, W: p.roofShade, e: p.eave, o: mix(PAL.orange, p.wallTint, 0.35), r: mix(PAL.red, p.wallTint, 0.4), t: p.trunk }))

// A house from the front, roof deep in snow. Dark, it keeps its head down among
// the yards; dug out, it's in full colour with the lights on.
const houseCache = new Map()
export function house(p, look, lit) {
  const key = (lit ? 'lit' : p === DAWN ? 'dawn' : 'night') + look
  if (!houseCache.has(key)) houseCache.set(key, paintHouse(p, look, lit))
  return houseCache.get(key)
}
function paintHouse(p, look, lit) {
  const paint = WALLS[look % WALLS.length]
  const wall = lit ? paint : mix(paint, p.wallTint, p.wallMix)
  const roof = lit ? '#eef3ff' : p.roof,
    roofLight = lit ? '#ffffff' : p.roofLight,
    roofShade = lit ? '#b3bfe2' : p.roofShade
  const chim = (look >> 3) & 1 ? 7 : 2
  const gable = (look >> 5) & 1
  return sprite(10, 10, (g) => {
    R(g, chim, 0, 1, 3, lit ? PAL.brick : mix(PAL.brick, p.wallTint, p.wallMix))
    R(g, chim, 0, 1, 1, roofLight)
    if (gable) {
      R(g, 4, 0, 2, 1, roofLight)
      R(g, 3, 1, 4, 1, roof)
      R(g, 2, 2, 6, 1, roof)
      R(g, 1, 3, 8, 1, roof)
      R(g, 4, 3, 2, 1, wall)
    } else {
      R(g, 2, 1, 6, 1, roofLight)
      R(g, 1, 2, 8, 1, roof)
      R(g, 0, 3, 10, 1, roof)
    }
    R(g, 0, 4, 10, 1, roofShade)
    R(g, 0, 5, 10, 1, lit ? '#5b3f4a' : p.eave)
    R(g, 0, 6, 10, 4, wall)
    R(g, 9, 6, 1, 4, shade(wall, -0.18))
    R(g, 0, 9, 10, 1, shade(wall, -0.22))
    R(g, 1, 6, 2, 2, lit ? PAL.lit : p.window)
    R(g, 7, 6, 2, 2, lit ? PAL.lit : p.window)
    R(g, 4, 7, 2, 3, lit ? '#6b3f36' : p.door)
    if (lit) {
      R(g, 1, 6, 1, 1, PAL.litHot)
      R(g, 7, 6, 1, 1, PAL.litHot)
      R(g, 5, 8, 1, 1, PAL.lit)
    }
  })
}

// The 3x5 letters the signs need, straight onto a canvas.
const TINY = {
  A: ['.#.', '#.#', '###', '#.#', '#.#'],
  B: ['##.', '#.#', '##.', '#.#', '##.'],
  C: ['.##', '#..', '#..', '#..', '.##'],
  D: ['##.', '#.#', '#.#', '#.#', '##.'],
  E: ['###', '#..', '##.', '#..', '###'],
  G: ['.##', '#..', '#.#', '#.#', '.##'],
  H: ['#.#', '#.#', '###', '#.#', '#.#'],
  L: ['#..', '#..', '#..', '#..', '###'],
  O: ['.#.', '#.#', '#.#', '#.#', '.#.'],
  P: ['##.', '#.#', '##.', '#..', '#..'],
  S: ['.##', '#..', '.#.', '..#', '##.'],
  T: ['###', '.#.', '.#.', '.#.', '.#.'],
  U: ['#.#', '#.#', '#.#', '#.#', '###'],
}
function drawTiny(g, s, x, y, color) {
  g.fillStyle = color
  for (const ch of s) {
    TINY[ch].forEach((row, dy) => [...row].forEach((c, dx) => c === '#' && g.fillRect(x + dx, y + dy, 1, 1)))
    x += 4
  }
}

// The four places that matter. They stand out by colour (orange depot, yellow
// bus barn, red gas station, brick school) and each says what it is.
const buildings = new Map()
export function building(kind, open = false) {
  const key = kind + open
  if (!buildings.has(key)) buildings.set(key, sprite(24, 24, (g) => BUILD[kind](g, open)))
  return buildings.get(key)
}
const snowRoof = (g, x, y, w, h) => {
  R(g, x + 1, y, w - 2, 1, '#ffffff')
  R(g, x, y + 1, w, h - 2, '#eaf0ff')
  R(g, x, y + h - 1, w, 1, '#a9b8e2')
}
const signboard = (g, s, x, y, back, ink) => {
  const w = s.length * 4 + 1
  R(g, x, y, w, 7, back)
  drawTiny(g, s, x + 1, y + 1, ink)
}
const BUILD = {
  // The public works garage: an orange roller door, and a heap of road salt.
  depot(g) {
    snowRoof(g, 0, 1, 22, 4)
    R(g, 1, 5, 20, 16, '#59638c')
    R(g, 1, 5, 20, 1, '#39406a')
    signboard(g, 'DEPOT', 0, 6, PAL.ink, '#ffb64d')
    R(g, 2, 13, 11, 8, '#7a3a12')
    for (let y = 14; y < 21; y += 2) R(g, 3, y, 9, 1, PAL.orange)
    R(g, 3, 13, 9, 1, PAL.orange)
    R(g, 16, 20, 7, 2, '#b9c6ea')
    R(g, 17, 18, 5, 2, '#e6edff')
    R(g, 18, 16, 3, 2, '#ffffff')
    R(g, 0, 21, 15, 1, '#39406a')
  },
  // The bus barn, with the school bus nosing out.
  garage(g) {
    snowRoof(g, 0, 0, 24, 4)
    R(g, 0, 4, 24, 17, '#7d5644')
    for (let y = 6; y < 21; y += 3) R(g, 0, y, 24, 1, '#6b4839')
    signboard(g, 'BUS', 1, 5, PAL.yellow, PAL.ink)
    R(g, 16, 5, 6, 5, '#2a2743')
    R(g, 17, 6, 4, 3, PAL.lit)
    R(g, 2, 12, 20, 9, '#231f38')
    R(g, 3, 13, 11, 8, PAL.yellow)
    R(g, 3, 12, 11, 1, '#ffe98a')
    R(g, 4, 14, 9, 3, '#2d3a63')
    R(g, 4, 14, 3, 1, '#7d93cc')
    R(g, 3, 18, 11, 1, '#b57f10')
    R(g, 4, 19, 2, 1, PAL.litHot)
    R(g, 11, 19, 2, 1, PAL.litHot)
    R(g, 3, 20, 11, 1, '#2b2436')
    R(g, 16, 14, 5, 7, '#4a3f57')
    for (let y = 15; y < 21; y += 2) R(g, 16, y, 5, 1, '#3a3148')
  },
  // Brick, a clock tower and a flag. The lights go on when the bus gets in.
  school(g, open) {
    R(g, 18, 0, 1, 7, '#dfe5f5')
    R(g, 19, 0, 4, 3, open ? '#7cf5c4' : PAL.red)
    R(g, 8, 1, 8, 7, PAL.brick)
    R(g, 7, 0, 10, 1, '#ffffff')
    R(g, 8, 1, 8, 1, '#dfe7fb')
    R(g, 10, 3, 4, 4, '#fff3d6')
    R(g, 12, 3, 1, 2, PAL.ink)
    R(g, 12, 5, 2, 1, PAL.ink)
    snowRoof(g, 0, 6, 8, 3)
    snowRoof(g, 16, 6, 8, 3)
    R(g, 0, 9, 24, 13, PAL.brick)
    for (let y = 17; y < 22; y += 2) for (let x = (y >> 1) & 1; x < 24; x += 3) R(g, x, y, 1, 1, '#8f372d')
    R(g, 0, 9, 24, 7, '#3a1c2b')
    drawTiny(g, 'SCHOOL', 0, 10, '#ffe9c2')
    const win = open ? PAL.lit : '#2d2f58'
    for (const x of [1, 5, 16, 20]) R(g, x, 17, 3, 3, win)
    if (open) for (const x of [1, 5, 16, 20]) R(g, x, 17, 1, 1, PAL.litHot)
    R(g, 10, 17, 4, 5, '#4a2430')
    R(g, 11, 18, 2, 4, open ? PAL.litHot : '#6e3a3f')
  },
  // Open all night: a lit canopy over two pumps.
  gas(g) {
    signboard(g, 'GAS', 0, 0, PAL.red, '#ffffff')
    R(g, 6, 7, 1, 2, '#dfe5f5')
    R(g, 15, 2, 9, 7, '#d8c7a6')
    R(g, 14, 1, 10, 2, '#ffffff')
    R(g, 17, 5, 5, 3, PAL.lit)
    snowRoof(g, 0, 8, 24, 3)
    R(g, 0, 11, 24, 2, PAL.red)
    R(g, 0, 11, 24, 1, '#ff7a5e')
    R(g, 1, 13, 22, 1, PAL.litHot)
    R(g, 1, 14, 22, 8, '#6d6480')
    for (let x = 1; x < 23; x += 1) for (let y = 14; y < 22; y++) if ((x + y) % 2 && y < 18) R(g, x, y, 1, 1, '#c9a56f')
    R(g, 2, 13, 1, 9, '#dfe5f5')
    R(g, 21, 13, 1, 9, '#dfe5f5')
    for (const x of [6, 14]) {
      R(g, x, 14, 4, 7, '#ffffff')
      R(g, x, 14, 4, 2, PAL.red)
      R(g, x + 1, 17, 2, 2, '#2d3a63')
      R(g, x + 4, 15, 1, 4, PAL.ink)
      R(g, x, 21, 4, 1, PAL.ink)
    }
  },
}

// Round signs on the corners the rules are about: where the tank fills, and
// where the bus leaves from and gets to.
const SIGNS = {
  gas: [PAL.red, '#ffffff', ['..#..', '.##..', '.###.', '#####', '.###.']],
  garage: [PAL.yellow, PAL.ink, ['#####', '#.#.#', '#####', '#####', '.#.#.']],
  school: ['#3f8bff', '#ffffff', ['..#..', '.###.', '#####', '##.##', '##.##']],
}
export function cornerSign(kind) {
  const [back, ink, art] = SIGNS[kind]
  return sprite(11, 11, (g) => {
    const disc = (r, color) => {
      for (let y = 0; y < 11; y++) for (let x = 0; x < 11; x++) if ((x - 5) ** 2 + (y - 5) ** 2 <= r * r + r * 0.6) R(g, x, y, 1, 1, color)
    }
    disc(5, PAL.ink)
    disc(4, back)
    rows(g, art, { '#': ink }, 3, 3)
  })
}

// ---------- the ground ----------

export function paintGround(town, p) {
  const seed = hashStr(town.seed)
  const c = makeCanvas(AW, AH)
  const g = ctx2d(c)
  R(g, 0, 0, AW, AH, p.wild)
  for (let y = 0; y < AH; y++)
    for (let x = 0; x < AW; x++) {
      const n = h3(x >> 2, y >> 1, seed) * 0.7 + h3(x, y, seed + 1) * 0.3
      if (n > 0.86) R(g, x, y, 1, 1, p.wildDark)
      else if (n < 0.1) R(g, x, y, 1, 1, p.wildLight)
    }

  // Yards: calm, so what's on them can be seen.
  for (let b = 0; b < BLOCKS; b++) {
    const [x, y] = blockXY(b)
    R(g, x, y, 24, 24, p.yard)
    for (let k = 0; k < 14; k++) {
      const px = Math.floor(h3(b, k, seed + 2) * 21),
        py = Math.floor(h3(b, k, seed + 3) * 23)
      R(g, x + px, y + py, 3, 1, k % 3 ? p.yardDark : p.yardLight)
    }
  }
  // Closed streets are part of the yards: a hedge runs where the road would be.
  for (let e = 0; e < EDGES; e++) {
    if (town.open[e]) continue
    const [x, y, w, h] = edgeRect(e)
    R(g, x, y, w, h, p.yard)
    const along = horizontal(e) ? w : h
    for (let k = 0; k < along - 3; k += 5) {
      const bx = horizontal(e) ? x + k : x + 2,
        by = horizontal(e) ? y + 2 : y + k
      R(g, bx, by, 4, 4, p.pine)
      R(g, bx, by, 4, 1, p.pineSnow)
      R(g, bx, by + 3, 4, 1, p.pineDark)
    }
  }
  for (let n = 0; n < NODES; n++) {
    const [x, y] = nodeXY(n)
    R(g, x - 4, y - 4, 8, 8, p.street)
    // A curb wherever no street leads off.
    for (let d = 0; d < 4; d++) {
      const m = neighbour(n, d)
      if (m >= 0 && town.open[edgeBetween(n, m)]) continue
      const [bx, by, bw, bh] = SIDES[d]
      R(g, x + bx, y + by, bw, bh, p.curb)
    }
  }

  const sprites = []
  // The forest around the town.
  for (let k = 0; k < 230; k++) {
    const x = Math.floor(h3(k, 1, seed) * (AW + 8)) - 4,
      y = Math.floor(h3(k, 2, seed) * (AH + 8)) - 2
    if (x > 13 && x < AW - 13 && y > 11 && y < AH - 6) continue
    sprites.push({ y: y + 5, draw: () => g.drawImage(pine(p, k), x - 3, y - 6) })
  }
  // Lots.
  for (let b = 0; b < BLOCKS; b++) {
    const [bx, by] = blockXY(b)
    const kind = town.specials[b]
    if (kind) {
      sprites.push({ y: by + 24, draw: () => g.drawImage(building(kind), bx, by + 1) })
      continue
    }
    for (let k = 0; k < 4; k++) {
      const lot = b * 4 + k
      const look = town.looks[lot]
      const [x, y] = lotXY(lot)
      if (town.lots[lot] === LOT_HOUSE) {
        sprites.push({
          y: y + 10,
          draw: () => {
            R(g, ...pathRect(lot), p.street)
            g.drawImage(house(p, look, false), x, y)
          },
        })
      } else if (town.lots[lot] === LOT_TREES) {
        const n = 1 + (look % 2)
        const qx = bx + (k === 1 || k === 2 ? 12 : 0),
          qy = by + (k >= 2 ? 12 : 0)
        for (let t = 0; t < n; t++) {
          const tx = n === 1 ? qx + 2 + ((look >> 1) % 4) : qx + t * 5,
            ty = qy + (t ? 1 : 0)
          sprites.push({ y: ty + 11, draw: () => g.drawImage(pine(p, look + t), tx, ty) })
        }
      } else if (town.lots[lot] === LOT_SNOWMAN) {
        sprites.push({ y: y + 11, draw: () => g.drawImage(snowman(p), x + 2, y + 1) })
      }
    }
  }
  sprites.sort((a, b) => a.y - b.y)
  for (const s of sprites) s.draw()
  return c
}
// The four sides of an intersection, north first.
export const SIDES = [
  [-4, -4, 8, 1],
  [3, -4, 1, 8],
  [-4, 3, 8, 1],
  [-4, -4, 1, 8],
]

// ---------- streets ----------

// Every open street in one state (see LOOK in plan.js), for the renderer to cut
// single streets out of. Corners come with them.
export function paintStreets(town, p, look) {
  const seed = hashStr(town.seed) + 7
  const c = makeCanvas(AW, AH)
  const g = ctx2d(c)
  const cleared = look >= LOOK.clear
  for (let e = 0; e < EDGES; e++) {
    if (!town.open[e]) continue
    const [x, y, w, h] = edgeRect(e)
    const flat = horizontal(e)
    // along the street, then across it
    const put = (a, b, la, lb, color) => (flat ? R(g, x + a, y + b, la, lb, color) : R(g, x + b, y + a, lb, la, color))
    if (cleared) road(put, 24, p, look, e, seed)
    else snowed(put, 24, p, look, e, seed)
  }
  for (let n = 0; n < NODES; n++) {
    const [x, y] = nodeXY(n)
    const put = (a, b, la, lb, color) => R(g, x - 4 + a, y - 4 + b, la, lb, color)
    if (!cleared) put(0, 0, 8, 8, p.street)
    else {
      road(put, 8, p, look, 500 + n, seed, true)
      for (const [a, b] of [[0, 0], [7, 0], [0, 7], [7, 7]]) put(a, b, 1, 1, p.bank)
    }
  }
  return c
}

// Snow nobody has touched. It climbs over the curbs as it deepens, and once it
// takes six minutes to get through it's heaped in ridges.
function snowed(put, len, p, look, e, seed) {
  put(0, 0, len, 8, p.street)
  if (look === LOOK.buried) {
    // Drifts right across the road, each with a lit crest and a dark lee side.
    for (let a = 0; a < len; a++)
      for (let b = 0; b < 8; b++) {
        const wave = (a + Math.round(Math.sin((b + e) * 0.9) * 1.5) + 24) % 6
        put(a, b, 1, 1, wave === 0 ? p.streetLight : wave === 1 ? p.driftDark : wave === 2 ? p.drift : wave === 3 ? p.streetShade : p.street)
      }
    return
  }
  const deeper = look === LOOK.deeper
  for (let a = 0; a < len; a++) {
    // The curbs, showing through less and less.
    const n = h3(e, a, seed),
      m = h3(e, a + 50, seed)
    if (!deeper || n < 0.4) put(a, 0, 1, 1, p.curb)
    if (!deeper || m < 0.4) put(a, 7, 1, 1, p.curb)
  }
  for (let k = 0; k < (deeper ? 9 : 4); k++) {
    const a = Math.floor(h3(e, k, seed + 4) * (len - 4)),
      b = 1 + Math.floor(h3(e, k, seed + 5) * 6)
    put(a, b, deeper ? 4 : 3, 1, k % 3 === 2 ? p.streetLight : p.streetShade)
  }
}

// A plowed road between its banks, and the new snow settling on it.
function road(put, len, p, look, e, seed, corner = false) {
  if (look === LOOK.refilled) {
    // Snowed over again: four minutes, not two. Grey, with two wheel tracks, so
    // it still shows as done once.
    put(0, 0, len, 8, p.slush)
    for (let a = 0; a < len; a++)
      for (let b = 1; b < 7; b++) {
        const n = h3(a, b + e * 9, seed)
        if (n < 0.16) put(a, b, 1, 1, p.dust)
        else if (!corner && (b === 2 || b === 5) && n > 0.3) put(a, b, 1, 1, p.slushDark)
      }
  } else {
    // Salt Saturday's roads are gritted brown, and stay that way.
    put(0, 0, len, 8, look === LOOK.salted ? mix(p.asphalt, '#8a5a3c', 0.3) : p.asphalt)
    for (let a = 0; a < len; a++)
      for (let b = 1; b < 7; b++) {
        const n = h3(a, b + e * 9, seed)
        if (n < 0.1) put(a, b, 1, 1, p.asphaltDark)
        else if (n > 0.93) put(a, b, 1, 1, p.asphaltLight)
      }
    if (!corner) for (let a = 2; a < len - 2; a += 5) put(a, 3, 3, 2, p.line)
    const share = { [LOOK.dusted]: 0.16, [LOOK.dusty]: 0.4 }[look] ?? 0
    for (let a = 0; a < len; a++)
      for (let b = 1; b < 7; b++) {
        if (h3(a * 3, b + e * 5, seed + 3) < share) put(a, b, 1, 1, p.dust)
        if (look === LOOK.salted && h3(a, b + e * 7, seed + 4) < 0.12) put(a, b, 1, 1, '#c98f62')
      }
  }
  if (corner) return
  // Banks of pushed snow, lumpy.
  for (let a = 0; a < len; a++) {
    const n = h3(e, a, seed),
      m = h3(e, a + 99, seed)
    put(a, 0, 1, 1, n > 0.25 ? p.bank : p.bankShade)
    put(a, 7, 1, 1, m > 0.25 ? p.bank : p.bankShade)
    if (n > 0.72) put(a, 1, 1, 1, p.bankShade)
    if (m > 0.72) put(a, 6, 1, 1, p.bankShade)
  }
}

// Street lamps, on the corner of every other block.
export function lamps() {
  const out = []
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) if (!((i + j) % 2)) out.push(nodeXY(j * NX + i))
  return out
}

// Which corner each place belongs to, for its sign.
export const signCorners = (town) => [
  ['garage', town.garage],
  ['school', town.school],
  ['gas', town.gas],
]

// ---------- vehicles ----------

// The plow from above, nose up, with a blade wider than the street, a beacon and
// a hopper of salt. Dark all round, so it stands out on snow and on asphalt.
const PLOW = [
  'kkkkkkkkkkkk',
  'kBBBBBBBBBBk',
  'kbbbbbbbbbbk',
  '.kk.kbbk.kk.',
  '..kkkkkkkk..',
  '.kOOOOOOOOk.',
  '.kLOOOOOOLk.',
  '.kOWWWWWWOk.',
  '.kOWVWWWWOk.',
  '.kOOOYYOOOk.',
  '.koooYYoook.',
  '.kkkkkkkkkk.',
  '.kGGgGGgGGk.',
  '.kGgGGgGGGk.',
  '.kGGGgGGgGk.',
  '.kooooooook.',
  '..kkkkkkkk..',
]
const BUS = ['..kkkkkk..', '.kYYYYYYk.', '.kLYYYYLk.', '.kWWWWWWk.', '.kWVWWWWk.', '.kYYYYYYk.', '.kYyyyyYk.', '.kYYYYYYk.', '.kYyyyyYk.', '.kYYYYYYk.', '.kYyyyyYk.', '.kYYYYYYk.', '.kYyyyyYk.', '.kYYYYYYk.', '.koooookk.', '..kkkkkk..']
const COLORS = {
  k: PAL.ink,
  B: '#fff0c8',
  b: '#e3a02c',
  O: PAL.orange,
  o: '#c25d10',
  W: '#22305c',
  V: '#8fb0f0',
  Y: PAL.yellow,
  y: '#ffe98a',
  G: '#8d97b4',
  g: '#eef3ff',
  L: '#fffbe0',
}
function vehicle(art, d, beacon) {
  const h = art.length,
    w = art[0].length
  // An even box, so the centre of the art lands on the centre of the street.
  const big = Math.max(w, h) + (Math.max(w, h) % 2)
  return sprite(big, big, (g) => {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const ch = art[y][x]
        if (ch === '.') continue
        const color = art === PLOW && ch === 'Y' ? (beacon ? '#fff6b0' : '#ffb52e') : COLORS[ch]
        // Rotate around the sprite's centre: 0 north, 1 east, 2 south, 3 west.
        const cx = x - (w - 1) / 2,
          cy = y - (h - 1) / 2
        const [rx, ry] = [
          [cx, cy],
          [-cy, cx],
          [-cx, -cy],
          [cy, -cx],
        ][d]
        R(g, Math.round(rx + (big - 1) / 2), Math.round(ry + (big - 1) / 2), 1, 1, color)
      }
  })
}
const cars = new Map()
export function plowSprite(d, beacon) {
  const key = 'p' + d + beacon
  if (!cars.has(key)) cars.set(key, vehicle(PLOW, d, beacon))
  return cars.get(key)
}
export function busSprite(d) {
  const key = 'b' + d
  if (!cars.has(key)) cars.set(key, vehicle(BUS, d, false))
  return cars.get(key)
}

// A pool of light in hard pixels: rings of dither, not a gradient.
export function glow(r, color) {
  return sprite(r * 2, r * 2, (g) => {
    for (let y = 0; y < r * 2; y++)
      for (let x = 0; x < r * 2; x++) {
        const k = 1 - Math.hypot(x - r + 0.5, y - r + 0.5) / r
        if (k <= 0) continue
        if (k > 0.6 || (k > 0.3 && (x + y) % 2) || (x % 2 && y % 2)) R(g, x, y, 1, 1, color)
      }
  })
}

export { blockEdges, blockCorner, mix }
