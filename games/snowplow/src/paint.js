// Pixel art for the town, painted once per day: the snowy ground, yards,
// houses, trees and the four buildings that matter, plus the plowed version of
// every street, which the renderer reveals as the plow goes by.
import { makeCanvas, ctx2d, R, h3, hashStr, shade } from './pixel.js'
import {
  AW,
  AH,
  NX,
  NY,
  EDGES,
  BLOCKS,
  BX,
  nodeXY,
  edgeEnds,
  horizontal,
  blockEdges,
  neighbour,
  edgeBetween,
  LOT_HOUSE,
  LOT_TREES,
  LOT_SNOWMAN,
} from './town.js'

export const PAL = {
  snow: '#eef2fa',
  snowShade: '#dbe3f1',
  snowDeep: '#c7d2e8',
  sparkle: '#ffffff',
  street: '#f8faff',
  curb: '#b4c1db',
  yard: '#dfe7f3',
  asphalt: '#575e78',
  asphaltDark: '#4a5069',
  asphaltLight: '#646b86',
  line: '#c9a94a',
  bank: '#f4f7fc',
  bankShade: '#c4cee4',
  pine: '#2e5a4c',
  pineDark: '#22463b',
  pineLight: '#3f7361',
  trunk: '#6b4a36',
  fence: '#8b6b54',
  window: '#2d3352',
  lit: '#ffd77a',
  litHot: '#fff3c4',
  door: '#5a3c2f',
  roof: '#f7f9fe',
  roofShade: '#bdc8df',
  eave: '#6d5d55',
  brick: '#a5483d',
  metal: '#8d97ab',
  orange: '#ec8a2c',
  yellow: '#f2c230',
  red: '#d8433a',
  lamp: '#3b3f52',
}
const WALLS = ['#b55a4c', '#d6a25a', '#6c8db0', '#77a077', '#c7b59c', '#8f72a0', '#c9787e', '#5f9a9a']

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
// Where a lot's house sits: a pinwheel of 12 x 12 quarters in the 24 x 24 block.
export function lotXY(lot) {
  const b = lot >> 2,
    k = lot & 3
  const [x, y] = blockXY(b)
  return [x + (k === 1 || k === 2 ? 13 : 1), y + (k >= 2 ? 13 : 1)]
}

// ---------- sprites ----------

function sprite(w, h, fn) {
  const c = makeCanvas(w, h)
  fn(ctx2d(c))
  return c
}

export function pine(v = 0) {
  const tall = v % 3 === 0
  const h = tall ? 12 : 10
  return sprite(7, h, (g) => {
    const tiers = tall ? [[0, 1], [3, 2], [6, 3]] : [[0, 1], [3, 2], [5, 3]]
    for (const [y0, half] of tiers) {
      for (let k = 0; k < 4; k++) {
        const w = Math.min(half + Math.floor(k / 1.5), 3)
        R(g, 3 - w, y0 + k, w * 2 + 1, 1, k === 0 ? PAL.sparkle : k === 1 ? PAL.roof : PAL.pine)
        if (k >= 2) R(g, 3 - w, y0 + k, 1, 1, PAL.pineDark)
        if (k >= 2) R(g, 3 + w, y0 + k, 1, 1, PAL.pineLight)
      }
    }
    R(g, 3, h - 2, 1, 2, PAL.trunk)
  })
}

export function snowman() {
  return sprite(7, 9, (g) => {
    R(g, 2, 0, 3, 1, '#2a2a36')
    R(g, 1, 1, 5, 1, '#2a2a36')
    R(g, 2, 2, 3, 2, PAL.sparkle)
    R(g, 2, 2, 1, 1, '#2a2a36')
    R(g, 4, 2, 1, 1, '#2a2a36')
    R(g, 3, 3, 2, 1, PAL.orange)
    R(g, 1, 4, 5, 4, PAL.sparkle)
    R(g, 1, 7, 5, 1, PAL.snowShade)
    R(g, 3, 5, 1, 1, '#2a2a36')
    R(g, 0, 4, 1, 1, PAL.trunk)
    R(g, 6, 4, 1, 1, PAL.trunk)
    R(g, 2, 8, 3, 1, PAL.snowDeep)
  })
}

// A house seen from the front, roof deep in snow. `lit` lights the windows.
const houseCache = new Map()
export function house(look, lit) {
  const key = look * 2 + (lit ? 1 : 0)
  if (!houseCache.has(key)) houseCache.set(key, paintHouse(look, lit))
  return houseCache.get(key)
}
function paintHouse(look, lit) {
  const wall = WALLS[look % WALLS.length]
  const chim = (look >> 3) & 1 ? 7 : 2
  return sprite(10, 10, (g) => {
    R(g, chim, 0, 1, 2, PAL.brick)
    R(g, chim, 0, 1, 1, PAL.sparkle)
    R(g, 2, 1, 6, 1, PAL.roof)
    R(g, 1, 2, 8, 1, PAL.roof)
    R(g, 0, 3, 10, 1, PAL.roof)
    R(g, 0, 4, 10, 1, PAL.roofShade)
    R(g, 0, 5, 10, 1, PAL.eave)
    R(g, 0, 6, 10, 4, wall)
    R(g, 9, 6, 1, 4, shade(wall, -0.2))
    R(g, 0, 9, 10, 1, shade(wall, -0.25))
    const win = lit ? PAL.lit : PAL.window
    R(g, 1, 6, 2, 2, win)
    R(g, 7, 6, 2, 2, win)
    if (lit) {
      R(g, 1, 6, 1, 1, PAL.litHot)
      R(g, 7, 6, 1, 1, PAL.litHot)
    }
    R(g, 4, 7, 2, 3, PAL.door)
    R(g, 5, 8, 1, 1, PAL.yellow)
    if ((look >> 4) & 1) R(g, 3, 1, 1, 1, PAL.sparkle)
  })
}

function building(kind) {
  return sprite(24, 24, (g) => {
    if (kind === 'depot') {
      // The public works garage, with a salt pile.
      R(g, 1, 2, 17, 4, PAL.roof)
      R(g, 1, 6, 17, 1, PAL.roofShade)
      R(g, 1, 7, 17, 13, PAL.metal)
      for (let x = 2; x < 18; x += 2) R(g, x, 7, 1, 13, shade(PAL.metal, -0.12))
      R(g, 4, 11, 10, 9, PAL.orange)
      for (let y = 12; y < 20; y += 2) R(g, 4, y, 10, 1, shade(PAL.orange, -0.2))
      R(g, 4, 8, 10, 2, '#2f3448')
      drawTiny(g, 'DPW', 5, 8, '#ffd77a')
      // Salt dome.
      for (let k = 0; k < 6; k++) R(g, 19 - k / 2, 14 + k, 1 + k, 1, k < 2 ? PAL.sparkle : '#9c8770')
      R(g, 18, 20, 6, 1, '#7b6853')
    } else if (kind === 'garage') {
      // The bus barn: two doors, a school bus nosing out of one.
      R(g, 0, 2, 24, 4, PAL.roof)
      R(g, 0, 6, 24, 1, PAL.roofShade)
      R(g, 0, 7, 24, 13, '#9a6a4f')
      for (let y = 8; y < 20; y += 3) R(g, 0, y, 24, 1, shade('#9a6a4f', -0.15))
      R(g, 2, 10, 9, 10, '#3a3346')
      R(g, 13, 10, 9, 10, '#3a3346')
      R(g, 3, 13, 7, 7, PAL.yellow)
      R(g, 4, 14, 5, 2, '#2d3352')
      R(g, 3, 18, 7, 1, '#26232c')
      R(g, 3, 17, 1, 1, PAL.litHot)
      R(g, 9, 17, 1, 1, PAL.litHot)
      R(g, 13, 10, 9, 5, '#7e7a74')
      drawTiny(g, 'BUS', 13, 3, PAL.red)
    } else if (kind === 'school') {
      R(g, 0, 4, 24, 4, PAL.roof)
      R(g, 0, 8, 24, 1, PAL.roofShade)
      R(g, 9, 0, 6, 5, PAL.brick)
      R(g, 10, 0, 4, 1, PAL.roof)
      R(g, 11, 2, 2, 2, '#f1e4c6')
      R(g, 0, 9, 24, 12, PAL.brick)
      for (let y = 10; y < 21; y += 2) for (let x = (y >> 1) & 1; x < 24; x += 4) R(g, x, y, 1, 1, shade(PAL.brick, -0.18))
      R(g, 0, 9, 24, 1, '#e9e2d4')
      drawTiny(g, 'SCHOOL', 1, 11, '#f6eedc')
      for (const x of [2, 7, 15, 20]) R(g, x, 17, 2, 2, PAL.window)
      R(g, 11, 16, 2, 5, PAL.door)
      R(g, 22, 0, 1, 8, '#c9cdd6')
      R(g, 19, 0, 3, 2, PAL.red)
    } else if (kind === 'gas') {
      // Canopy, two pumps and a little shop.
      R(g, 1, 1, 22, 3, PAL.roof)
      R(g, 1, 4, 22, 2, PAL.red)
      R(g, 1, 6, 22, 1, shade(PAL.red, -0.3))
      R(g, 4, 7, 1, 7, '#b9bcc6')
      R(g, 19, 7, 1, 7, '#b9bcc6')
      for (const x of [8, 14]) {
        R(g, x, 8, 3, 5, '#e6e8ee')
        R(g, x, 9, 3, 1, PAL.red)
        R(g, x + 1, 13, 1, 1, '#5a5f70')
      }
      R(g, 3, 15, 18, 2, PAL.roof)
      R(g, 3, 17, 18, 5, '#e3d7bf')
      R(g, 5, 18, 4, 3, PAL.window)
      R(g, 15, 18, 3, 4, PAL.door)
      drawTiny(g, 'GAS', 10, 18, PAL.red)
    }
  })
}

// The 3x5 font, straight onto a canvas (pixel.js keeps the cached version).
const TINY = {
  A: ['.#.', '#.#', '###', '#.#', '#.#'],
  B: ['##.', '#.#', '##.', '#.#', '##.'],
  C: ['.##', '#..', '#..', '#..', '.##'],
  D: ['##.', '#.#', '#.#', '#.#', '##.'],
  G: ['.##', '#..', '#.#', '#.#', '.##'],
  H: ['#.#', '#.#', '###', '#.#', '#.#'],
  L: ['#..', '#..', '#..', '#..', '###'],
  O: ['.#.', '#.#', '#.#', '#.#', '.#.'],
  P: ['##.', '#.#', '##.', '#..', '#..'],
  S: ['.##', '#..', '.#.', '..#', '##.'],
  U: ['#.#', '#.#', '#.#', '#.#', '###'],
  W: ['#.#', '#.#', '###', '###', '#.#'],
}
function drawTiny(g, s, x, y, color) {
  g.fillStyle = color
  for (const ch of s) {
    const rows = TINY[ch]
    rows.forEach((row, dy) => [...row].forEach((c, dx) => c === '#' && g.fillRect(x + dx, y + dy, 1, 1)))
    x += 4
  }
}

// ---------- the ground ----------

export function paintGround(town) {
  const seed = hashStr(town.seed)
  const c = makeCanvas(AW, AH)
  const g = ctx2d(c)
  R(g, 0, 0, AW, AH, PAL.snow)
  // Soft drifts across the open snow.
  for (let y = 0; y < AH; y++)
    for (let x = 0; x < AW; x++) {
      const n = h3(x >> 2, y >> 1, seed) * 0.6 + h3(x, y, seed + 1) * 0.4
      if (n > 0.86) R(g, x, y, 1, 1, PAL.snowShade)
      else if (n < 0.03) R(g, x, y, 1, 1, PAL.sparkle)
    }

  // Yards: a slightly bluer square in each block, with a low hedge or fence.
  for (let b = 0; b < BLOCKS; b++) {
    const [x, y] = blockXY(b)
    R(g, x, y, 24, 24, PAL.yard)
    R(g, x, y, 24, 1, PAL.snowDeep)
    R(g, x, y, 1, 24, PAL.snowDeep)
    R(g, x, y + 23, 24, 1, PAL.sparkle)
    R(g, x + 23, y, 1, 24, PAL.sparkle)
    for (let k = 0; k < 60; k++) {
      const px = Math.floor(h3(b, k, seed + 2) * 24),
        py = Math.floor(h3(b, k, seed + 3) * 24)
      R(g, x + px, y + py, 1, 1, k % 3 ? PAL.snowShade : PAL.sparkle)
    }
  }

  // Unplowed streets: smooth, bright, edged by buried curbs.
  for (let e = 0; e < EDGES; e++) {
    if (!town.open[e]) continue
    const [x, y, w, h] = edgeRect(e)
    R(g, x, y, w, h, PAL.street)
    if (horizontal(e)) {
      R(g, x, y, w, 1, PAL.curb)
      R(g, x, y + h - 1, w, 1, PAL.curb)
    } else {
      R(g, x, y, 1, h, PAL.curb)
      R(g, x + w - 1, y, 1, h, PAL.curb)
    }
    if (town.depth[e] >= 26) {
      // A drift: wind-carved ridges across the street.
      for (let k = 0; k < 5; k++) {
        const t = 3 + k * 4 + Math.floor(h3(e, k, seed) * 2)
        if (horizontal(e)) {
          R(g, x + t, y + 1, 2, 6, PAL.sparkle)
          R(g, x + t + 2, y + 1, 1, 6, PAL.snowDeep)
        } else {
          R(g, x + 1, y + t, 6, 2, PAL.sparkle)
          R(g, x + 1, y + t + 2, 6, 1, PAL.snowDeep)
        }
      }
    } else {
      for (let k = 0; k < 8; k++) {
        const px = Math.floor(h3(e, k, seed + 4) * w),
          py = 1 + Math.floor(h3(e, k, seed + 5) * (h - 2))
        R(g, x + px, y + py, 1, 1, PAL.snowShade)
      }
    }
  }
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      const n = j * NX + i
      const [x, y] = nodeXY(n)
      let any = false
      for (let d = 0; d < 4; d++) {
        const m = neighbour(n, d)
        if (m >= 0 && town.open[edgeBetween(n, m)]) any = true
      }
      if (any) R(g, x - 4, y - 4, 8, 8, PAL.street)
    }

  // Closed streets: a hedge of snowy bushes where the road would be.
  for (let e = 0; e < EDGES; e++) {
    if (town.open[e]) continue
    const [x, y, w, h] = edgeRect(e)
    R(g, x, y, w, h, PAL.yard)
    const along = horizontal(e) ? w : h
    for (let k = 1; k < along - 2; k += 4) {
      const bx = horizontal(e) ? x + k : x + 2,
        by = horizontal(e) ? y + 2 : y + k
      R(g, bx, by, 4, 4, PAL.pine)
      R(g, bx, by, 4, 1, PAL.roof)
      R(g, bx + 1, by + 3, 3, 1, PAL.pineDark)
    }
  }

  // The forest around the town.
  const trees = []
  for (let k = 0; k < 140; k++) {
    const x = Math.floor(h3(k, 1, seed) * AW),
      y = Math.floor(h3(k, 2, seed) * AH)
    if (x > 12 && x < AW - 12 && y > 12 && y < AH - 12) continue
    trees.push([x - 3, y - 6, k])
  }

  // Lots.
  const sprites = []
  for (let b = 0; b < BLOCKS; b++) {
    const kind = town.specials[b]
    if (kind) {
      const [x, y] = blockXY(b)
      sprites.push({ y: y + 24, draw: () => g.drawImage(building(kind), x, y) })
      continue
    }
    for (let k = 0; k < 4; k++) {
      const lot = b * 4 + k
      const [x, y] = lotXY(lot)
      const look = town.looks[lot]
      if (town.lots[lot] === LOT_HOUSE) {
        sprites.push({ y: y + 10, draw: () => g.drawImage(house(look, false), x, y + 1) })
        // A mailbox by the street the house is on.
        const [mx, my] = [
          [x + 10, y - 1],
          [x + 10, y + 9],
          [x - 1, y + 8],
          [x - 1, y + 1],
        ][k]
        sprites.push({ y: my + 2, draw: () => (R(g, mx, my, 1, 2, PAL.trunk), R(g, mx, my, 1, 1, PAL.red)) })
      } else if (town.lots[lot] === LOT_TREES) {
        const n = 1 + (look % 2)
        for (let t = 0; t < n; t++) {
          const tx = n === 1 ? x + 2 + ((look >> 1) % 4) : x + t * 5,
            ty = y + (n === 2 && t ? 1 : 0) - (look % 3 === 0 ? 1 : 0)
          sprites.push({ y: ty + 11, draw: () => g.drawImage(pine(look + t), tx, ty) })
        }
      } else if (town.lots[lot] === LOT_SNOWMAN) {
        sprites.push({ y: y + 11, draw: () => g.drawImage(snowman(), x + 3, y + 2) })
      }
    }
  }
  for (const [x, y, k] of trees) sprites.push({ y: y + 11, draw: () => g.drawImage(pine(k), x, y) })

  sprites.sort((a, b) => a.y - b.y)
  for (const s of sprites) s.draw()
  return c
}

// Street lamps hang over every other intersection.
export function lamps() {
  const out = []
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) if (!((i + j) % 2)) out.push(nodeXY(j * NX + i))
  return out
}

// Every street cleared: asphalt between snowbanks, ready to be revealed.
export function paintPlowed(town) {
  const seed = hashStr(town.seed) + 7
  const c = makeCanvas(AW, AH)
  const g = ctx2d(c)
  const road = (x, y, w, h) => {
    R(g, x, y, w, h, PAL.asphalt)
    for (let yy = y; yy < y + h; yy++)
      for (let xx = x; xx < x + w; xx++) {
        const n = h3(xx, yy, seed)
        if (n < 0.12) R(g, xx, yy, 1, 1, PAL.asphaltDark)
        else if (n > 0.92) R(g, xx, yy, 1, 1, PAL.asphaltLight)
      }
  }
  for (let e = 0; e < EDGES; e++) {
    if (!town.open[e]) continue
    const [x, y, w, h] = edgeRect(e)
    road(x, y, w, h)
    // Banks of pushed snow along both sides, lumpy, and a faint centre line.
    const along = horizontal(e) ? w : h
    for (let k = 0; k < along; k++) {
      const a = h3(e, k, seed),
        b = h3(e, k + 99, seed)
      const side = (off, n) => {
        const px = horizontal(e) ? x + k : x + off,
          py = horizontal(e) ? y + off : y + k
        R(g, px, py, 1, 1, n > 0.3 ? PAL.bank : PAL.bankShade)
      }
      side(0, a)
      side(horizontal(e) ? h - 1 : w - 1, b)
      if (a > 0.55) side(1, b)
      if (b > 0.55) side(horizontal(e) ? h - 2 : w - 2, a)
      if (k % 6 < 3 && k > 1 && k < along - 2) {
        const px = horizontal(e) ? x + k : x + 3,
          py = horizontal(e) ? y + 3 : y + k
        R(g, px, py, horizontal(e) ? 1 : 2, horizontal(e) ? 2 : 1, '#6a6f84')
      }
    }
  }
  for (let n = 0; n < NX * NY; n++) {
    const [x, y] = nodeXY(n)
    road(x - 4, y - 4, 8, 8)
    // Snow piled on the corners where no street continues.
    for (const [dx, dy] of [
      [-4, -4],
      [3, -4],
      [-4, 3],
      [3, 3],
    ])
      R(g, x + dx, y + dy, 1, 1, PAL.bank)
  }
  return c
}

// Speckles of fresh snow on a cleared road, three levels deep.
export function paintDust(level) {
  const c = makeCanvas(AW, AH)
  const g = ctx2d(c)
  const share = [0.05, 0.12, 0.22][level]
  for (let y = 0; y < AH; y++)
    for (let x = 0; x < AW; x++) if (h3(x, y, 911) < share) R(g, x, y, 1, 1, h3(x, y, 912) < 0.5 ? PAL.street : PAL.snowShade)
  return c
}

// The plow from above, nose up: blade, cab, beacon, salt hopper.
const PLOW = ['bBBBBBBb', '.b.bb.b.', 'KOOOOOOK', 'KOWWWWOK', '.OOOOOO.', '.OY..YO.', '.oooooo.', 'KoGGGGoK', 'KoGgGGoK', '.oooooo.']
const BUS = ['.KYYYYK.', '.YLYYLY.', '.YYYYYY.', '.YWWWWY.', '.YYYYYY.', '.YYYYYY.', '.YKYYKY.', '.YYYYYY.', '.YYYYYY.', '.YKYYKY.', '.YYYYYY.', '.YYYYYY.', '.KYYYYK.']
const COLORS = {
  b: '#6b7386',
  B: '#c3c9d6',
  K: '#1c1d26',
  O: PAL.orange,
  o: '#b8641f',
  W: '#28324e',
  Y: PAL.yellow,
  y: '#ffe08a',
  G: '#8f96a6',
  g: '#d9dce4',
  L: '#fff6d0',
}
function vehicle(rows, d, beacon) {
  const h = rows.length,
    w = rows[0].length
  const big = Math.max(w, h)
  return sprite(big, big, (g) => {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let ch = rows[y][x]
        if (ch === '.') continue
        if (ch === 'Y' && rows === PLOW) ch = beacon ? 'y' : 'o'
        if (ch === 'y' && !beacon) ch = 'Y'
        // Rotate around the sprite's centre: 0 north, 1 east, 2 south, 3 west.
        const cx = x - (w - 1) / 2,
          cy = y - (h - 1) / 2
        const [rx, ry] = [
          [cx, cy],
          [-cy, cx],
          [-cx, -cy],
          [cy, -cx],
        ][d]
        R(g, Math.round(rx + (big - 1) / 2), Math.round(ry + (big - 1) / 2), 1, 1, COLORS[ch])
      }
  })
}
const plowCache = new Map()
export function plowSprite(d, beacon) {
  const key = 'p' + d + beacon
  if (!plowCache.has(key)) plowCache.set(key, vehicle(PLOW, d, beacon))
  return plowCache.get(key)
}
export function busSprite(d) {
  const key = 'b' + d
  if (!plowCache.has(key)) plowCache.set(key, vehicle(BUS, d, false))
  return plowCache.get(key)
}

export function glow(r, color = '255,214,140') {
  const c = makeCanvas(r * 2, r * 2)
  const g = c.getContext('2d')
  const grad = g.createRadialGradient(r, r, 0, r, r, r)
  grad.addColorStop(0, `rgba(${color},1)`)
  grad.addColorStop(0.4, `rgba(${color},0.45)`)
  grad.addColorStop(1, `rgba(${color},0)`)
  g.fillStyle = grad
  g.fillRect(0, 0, r * 2, r * 2)
  return c
}
