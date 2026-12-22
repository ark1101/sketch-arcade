// The how-to-play in four moving pictures, and the little ones in the panel's
// legend, all drawn with the game's own sprites.
import { R, makeCanvas, ctx2d, clamp, dither } from './pixel.js'
import { PAL } from './paint.js'
import { sprite, sign, bubbleRing, heart, bones, INK } from './sprites.js'
import { zone, ring, dashes, tag, anemone as home } from './render.js'
import { kelp } from './water.js'

const W = 96,
  H = 60

function sea(g) {
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) R(g, x, y, 2, 2, PAL.deep[Math.min(9, Math.floor(6.4 - (y / H) * 4 + dither(x >> 1, y >> 1)))])
}
const mark = (g, x, y) => {
  ring(g, x, y, 4, INK)
  ring(g, x, y, 3, '#fff4cf')
}
const lerp = (a, b, t) => a + (b - a) * clamp(t, 0, 1)

const bed = { x: 60, y: 33, r: 14 }

export const STEPS = (touch) => [
  {
    text: `<b>Hold ${touch ? 'your finger' : 'the mouse button'}</b> on the reef and your minnow follows. Get it home to the anemone.`,
    still: 1.4,
    draw(g, t) {
      t %= 3.6
      sea(g)
      home(g, { x: 78, y: 17 }, t)
      const [mx, my] = [lerp(34, 78, t / 2), lerp(36, 17, t / 2)]
      const x = lerp(14, 78, (t - 0.3) / 2.3),
        y = lerp(48, 17, (t - 0.3) / 2.3)
      if (t < 2.5) {
        dashes(g, [[x, y], [mx, my]], 'rgba(255, 244, 207, 0.7)', Math.floor(t * 12), 2, 3)
        mark(g, mx, my)
      } else for (const k of [-1, 0, 1]) heart(g, 78 + k * 9, 14 - (t - 2.5) * 9 - (k ? 0 : 4))
      sprite(g, 'you', x, y, 0.9, -0.43, t * 9)
    },
  },
  {
    text: 'Swim close to <b>lost fish</b> and they fall in behind. Every fish home is 100 points.',
    still: 0.6,
    draw(g, t) {
      t %= 3.4
      sea(g)
      const x = -6 + t * 34
      const spots = [[30, 22], [58, 36]]
      const line = [x]
      spots.forEach(([sx, sy], i) => {
        const met = (sx + 6) / 34
        if (t < met) {
          bubbleRing(g, sx, sy, 8)
          sprite(g, 'kin', sx - 1, sy, 1, 0, t * 6)
          return
        }
        const back = x - (i + 1) * 12
        const k = (t - met) * 2.4
        if (k < 0.7) ring(g, sx, sy, 8 + k * 10, '#d8fbff')
        sprite(g, 'kin', lerp(sx, back, k), lerp(sy, 30, k), 1, 0, t * 9 + i)
        line.push(back)
      })
      sprite(g, 'you', x, 30, 1, 0, t * 9)
    },
  },
  {
    text: 'Keep out of the <b>red stripes</b>. A barracuda lunges at what it sees; a moray snaps from its hole.',
    still: 1.5,
    draw(g, t) {
      t %= 3
      sea(g)
      const x = lerp(94, 62, t / 1.2)
      const seen = t > 1.2 && t < 1.9
      const eaten = t > 2.05
      const cx = t < 1.9 ? lerp(20, 24, t) : lerp(24, 60, (t - 1.9) / 0.15)
      g.drawImage(zone(44, 0, seen), Math.round(cx) - 44, 30 - 44)
      if (!eaten) sprite(g, 'kin', x, 30, -1, 0, t * 9)
      else ring(g, 62, 30, 4 + (t - 2.05) * 22, '#ff4f5e')
      sprite(g, seen ? 'cudaOpen' : t > 1.9 && !eaten ? 'cudaLunge' : 'cuda', cx, 30, 1, 0, t * (seen ? 24 : 4))
      if (seen) sign(g, 20, 13, Math.floor(t * 10) % 2 === 0)
    },
  },
  {
    text: `<b>Dart</b> (${touch ? 'the button, or tap a second finger' : 'Space, or the right button'}) to get clear, or hide in <b>kelp</b> and silver shoals.`,
    still: 2,
    draw(g, t) {
      t %= 3.2
      sea(g)
      const x = t < 1 ? lerp(4, 22, t) : lerp(22, 60, (t - 1) / 0.35)
      const inside = x > 48
      kelp(g, bed, t, false)
      if (t > 1 && t < 1.5) for (const s of [-4, 0, 4]) dashes(g, [[x - 14, 33 + s], [x - 28, 33 + s]], 'rgba(230, 250, 255, 0.8)', 0, 5, 2)
      sprite(g, inside ? 'youHid' : 'you', x, 33, 1, 0, t * (t > 1 && t < 1.4 ? 26 : 9))
      kelp(g, bed, t, true)
      if (inside) {
        ring(g, bed.x, bed.y, bed.r + 1, '#9dffd8', 2, t * 0.5)
        tag(g, 'HIDDEN', 60, 52, '#9dffd8')
      }
    },
  },
]

// ---------- the legend ----------

const pics = new Map()
// A 24 x 16 picture of one thing on the map, as the address of an image.
export function pic(kind) {
  if (pics.has(kind)) return pics.get(kind)
  const c = makeCanvas(24, 16)
  const g = ctx2d(c)
  const draws = {
    you: () => sprite(g, 'you', 8, 8, -1, 0),
    home: () => {
      sprite(g, 'kin', 8, 8, -1, 0)
      heart(g, 20, 4)
    },
    lost: () => {
      bubbleRing(g, 12, 8, 7)
      sprite(g, 'kin', 11, 8, -1, 0)
    },
    late: () => sprite(g, 'kin', 9, 8, -1, 0),
    eaten: () => bones(g, 12, 8),
    danger: () => {
      R(g, 0, 0, 24, 16, PAL.deep[3])
      g.drawImage(zone(18, null, true), 6, 2, 24, 16, 0, 0, 24, 16)
    },
    moray: () => sign(g, 12, 9),
    kelp: () => {
      R(g, 0, 0, 24, 16, 'rgba(8, 52, 54, 0.9)')
      for (let b = 0; b < 6; b++) for (let i = 0; i < 9 + (b % 3) * 2; i++) R(g, 2 + b * 4 + (i % 4 < 2 ? 0 : 1), 15 - i, 2, 1, i > 7 ? PAL.kelpL : PAL.kelp)
    },
  }
  draws[kind]?.()
  const url = c.toDataURL()
  pics.set(kind, url)
  return url
}
