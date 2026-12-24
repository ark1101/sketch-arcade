// How to play, in four moving pictures. Each is 96 x 60, twelve cells by seven
// and a half, painted with the map's own sprites.
import { GRASS, FOREST, BRUSH, CABIN, WATER, N, idx } from './land.js'
import { T, R, h3, makeCanvas, ctx2d } from './pixel.js'
import { paintGround, paintBurnt, burnMask, pine, snag, cabin, CABIN_W, WINDOW, flame, dugTile, puff, crewMan, plane, sign, wetTile } from './paint.js'

// A meadow with a stand of pines, and the same burnt, to cut the pictures from.
const W = 12,
  H = 8
let sets = null
function ground() {
  if (sets) return sets
  const land = new Uint8Array(N).fill(GRASS)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (h3(x, y, 77) < 0.3) land[idx(x, y)] = BRUSH
  const green = paintGround({ land })
  return (sets = { green, burnt: paintBurnt({ land }, green) })
}

// The fire is a front moving right: `reach(y)` is how far it's got in each row,
// in cells, and it burns for `deep` cells behind that.
const PINES = [[9, 1], [10, 1], [11, 2], [10, 5], [11, 5], [9, 6], [11, 7], [1, 1], [2, 2], [1, 5], [3, 6]]
const patch = makeCanvas(12, 12)
function scene(g, t, { reach = () => -9, deep = 2.4, dug = [], marked = [], home = null, wet = [] }) {
  const { green, burnt } = ground()
  g.drawImage(green, 0, 0)
  const at = (x, y) => reach(y) - x // cells past the front
  const pg = ctx2d(patch)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (at(x, y) < 1.2) continue
      pg.globalCompositeOperation = 'copy'
      pg.drawImage(burnMask((x + y) & 3), 0, 0)
      pg.globalCompositeOperation = 'source-in'
      pg.drawImage(burnt, 2 - x * T, 2 - y * T)
      g.drawImage(patch, x * T - 2, y * T - 2)
    }
  const cut = (x, y) => dug.some(([a, b]) => a === x && b === y)
  for (const [x, y] of dug) g.drawImage(dugTile((x + y) % 3, (cut(x, y - 1) ? 0 : 1) | (cut(x + 1, y) ? 0 : 2) | (cut(x, y + 1) ? 0 : 4) | (cut(x - 1, y) ? 0 : 8)), x * T, y * T)
  for (const [x, y] of wet) g.drawImage(wetTile((x + y) & 3), x * T, y * T)
  for (let y = 0; y < H; y++) {
    for (const [x, py] of PINES) if (py === y && !cut(x, y)) g.drawImage(at(x, y) > 1.4 ? snag((x + y) % 5) : pine((x + y) % 3, x % 3), x * T - 1, y * T - (at(x, y) > 1.4 ? 3 : 5))
    if (home && home[1] === y) {
      const X = home[0] * T + (T - CABIN_W) / 2,
        Y = y * T - 5
      g.drawImage(cabin(false), X, Y)
      R(g, X + WINDOW[0], Y + WINDOW[1], WINDOW[2], WINDOW[3], '#ffd36b')
    }
    for (let x = 0; x < W; x++) {
      const p = at(x, y)
      if (p < 0 || p > deep || cut(x, y)) continue
      const img = flame(PINES.some(([a, b]) => a === x && b === y) ? 2 : 1, p < 0.3 ? 0 : p < deep - 0.8 ? 1 : 2, (Math.floor(t * 10) + x * 3 + y * 5) & 7, 1)
      g.drawImage(img, x * T + 4 - (img.width >> 1), y * T + T - img.height)
    }
  }
  for (const [x, y] of marked) box(g, x, y, t)
}
function box(g, x, y, t) {
  const march = Math.floor(t * 4) % 4
  for (let p = 0; p < T - 1; p++) {
    if ((p + march) % 3 === 2) continue
    R(g, x * T + p, y * T, 1, 1, '#ffd36b')
    R(g, x * T + 7, y * T + p, 1, 1, '#ffd36b')
    R(g, x * T + 7 - p, y * T + 7, 1, 1, '#ffd36b')
    R(g, x * T, y * T + 7 - p, 1, 1, '#ffd36b')
  }
}
function smoke(g, x, y, t, tone = 1, n = 5) {
  for (let k = 0; k < n; k++) {
    const p = (t * 0.5 + k / n) % 1
    g.globalAlpha = 0.55 * (1 - p)
    const r = 2 + Math.round(p * 3)
    g.drawImage(puff(r, tone), Math.round(x + p * 16 + k * 3 - r), Math.round(y - p * 16 - r))
  }
  g.globalAlpha = 1
}
function crewAt(g, x, y, t, dig) {
  for (const k of [0, 1]) g.drawImage(crewMan(dig ? [2, 3, 3, 4][Math.floor(t * 8 + k * 2) % 4] : 0), Math.round(x) - 9 + k * 8, Math.round(y) - 7 + k * 2)
}
// A pointer, for where your finger goes.
const HAND = ['kk......', 'kwk.....', 'kwwk....', 'kwwwk...', 'kwwwwk..', 'kwwwwwk.', 'kwwkkk..', 'kkk.....']
const hand = (g, x, y) => HAND.forEach((row, j) => [...row].forEach((c, i) => c !== '.' && R(g, Math.round(x) + i, Math.round(y) + j, 1, 1, c === 'k' ? '#07060d' : '#f6f3ea')))

const LINE = [0, 1, 2, 3, 4, 5, 6, 7].map((y) => [6, y])
const front = (x, y) => x + Math.sin(y * 1.7) * 0.5

// Water lands on the cells a drop soaks.
const DROP = [4, 3]
const SOAK = [...Array(H * W).keys()].map((i) => [i % W, (i / W) | 0]).filter(([x, y]) => (x - DROP[0]) ** 2 + (y - DROP[1]) ** 2 <= 4)

function arrow(g, x, y, dx, color) {
  for (let k = 0; k < 11; k++) R(g, x + dx * k, y, 1, 3, color)
  for (let k = 0; k < 4; k++) R(g, x + dx * (10 + k), y - 3 + k, 1, 9 - k * 2, color)
}

export const STEPS = [
  {
    text: '<b>Drag to mark a firebreak.</b> Your crew digs it, and fire can’t cross.',
    still: 3.4,
    draw(g, t) {
      const s = t % 5
      const drawn = LINE.slice(0, Math.floor(s * 7))
      const n = Math.max(0, Math.min(8, Math.floor((s - 1.4) * 3.6)))
      scene(g, t, { reach: (y) => Math.min(6, front(1.4 + s * 1.2, y)), dug: LINE.slice(0, n), marked: drawn.slice(n) })
      if (s > 1.2 && n < 8) crewAt(g, 6 * T + 6, n * T + 6, t, true)
      if (s < 1.4) hand(g, 6 * T + 3, Math.min(7, s * 7) * T)
    },
  },
  {
    text: '<b>The dotted line</b> is where the fire will be in 15 seconds. Dig ahead of it.',
    still: 1,
    draw(g, t) {
      const s = t % 4
      const x = 1.6 + s * 0.7
      scene(g, t, { reach: (y) => front(x, y), home: [10, 4] })
      const march = Math.floor(t * 6) % 5
      for (let y = 0; y < 60; y++) {
        const px = Math.round((front(x, (y / T) | 0) + 3.6) * T)
        R(g, px - 1, y, 1, 1, 'rgba(26, 10, 14, 0.6)')
        if ((y + march) % 5 < 3) R(g, px, y, 1, 1, '#ffc04a')
      }
      if (x + 3.6 > 9.4) g.drawImage(sign('warn', Math.floor(t * 3) % 2), 10 * T, 4 * T - 18)
    },
  },
  {
    text: '<b>Two water drops.</b> Each puts out the flames under it and soaks the ground.',
    still: 2.3,
    draw(g, t) {
      const s = t % 4.4,
        k = (s - 1.8) * 30 // ticks from the splash
      const hit = k >= 0
      const wet = hit ? SOAK : []
      scene(g, t, { reach: (y) => front(3.4 + s * 0.3, y), wet: wet.filter(([x, y]) => front(4, y) < x) })
      if (hit) {
        const { burnt } = ground()
        for (const [x, y] of SOAK) if (front(4, y) >= x) g.drawImage(burnt, x * T, y * T, T, T, x * T, y * T, T, T)
        for (const [x, y] of SOAK) if (front(4, y) >= x && k < 60) smoke(g, x * T + 2, y * T + 4, t + x * 0.3 + y * 0.7, 3, 1)
      } else hand(g, DROP[0] * T + 4, DROP[1] * T + 4)
      const x = DROP[0] * T + 4 + k * 3,
        y = DROP[1] * T - 14
      if (k > -8 && k < 4) for (let d = 0; d < 40; d++) R(g, DROP[0] * T + 4 + Math.round((h3(d, 1, 591) - 0.5) * 26), y + Math.round(h3(d, Math.floor(t * 20), 590) * 30), 1, 2, d % 3 ? '#6aa6dc' : '#d6ecff')
      if (k > -40 && k < 50) {
        g.globalAlpha = 0.38
        g.drawImage(plane(0, true), Math.round(x) - 14, y + 14)
        g.globalAlpha = 1
        g.drawImage(plane(Math.floor(t * 20) & 1), Math.round(x) - 14, y - 10)
      }
    },
  },
  {
    text: '<b>The wind turns</b> after 15 seconds. Guard the new side, and the cabins.',
    still: 1.2,
    draw(g, t) {
      const s = t % 4,
        gone = s > 2
      const left = Math.max(1, Math.ceil((2 - s) * 2))
      scene(g, t, { reach: (y) => (Math.abs(y - 4) < 2.5 ? 4.6 : -9), deep: 2, home: [gone ? 2 : 9, 1], dug: gone ? [[2, 3], [2, 4], [2, 5], [2, 6]] : [] })
      R(g, 0, 44, 96, 16, '#151b31')
      R(g, 0, 43, 96, 1, '#07060d')
      const [now, next] = ['#ffd36b', '#7fd4ff']
      if (gone) arrow(g, 55, 51, -1, now)
      else {
        arrow(g, 10, 51, 1, now)
        for (let k = 0; k < 4; k++) R(g, 36 + k * 6, 50, 4, 5, k < left ? '#ff9a3c' : '#2a3150')
        if (Math.floor(t * 4) % 2) arrow(g, 84, 51, -1, next)
      }
    },
  },
]
