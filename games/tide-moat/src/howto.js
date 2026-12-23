// The how-to-play in four pictures, in the beach's own sand and water.
import { R, h3, drawText } from './pixel.js'
import { PAL } from './paint.js'
import { flag, warn } from './sprites.js'

const W = 96,
  H = 60
const at = (t, from, to) => Math.min(1, Math.max(0, (t - from) / (to - from)))
const mix = (a, b, k) => a + (b - a) * k
const INK = '#3a2416'

function sand(g) {
  R(g, 0, 0, W, H, PAL.sand)
  for (let k = 0; k < 90; k++) R(g, Math.floor(h3(k, 1, 3) * W), Math.floor(h3(k, 2, 3) * H), k % 3 ? 1 : 2, 1, k % 2 ? PAL.sandSh : PAL.dune)
}
// A trench along the row y with its wall heaped above it, from x0 to x1.
function dug(g, x0, x1, y, high = 4) {
  if (x1 - x0 < 2) return
  const w = x1 - x0
  R(g, x0, y - 3 - high, w, 4, PAL.heap)
  R(g, x0, y - 3 - high, w, 1, PAL.heapL)
  R(g, x0, y + 1 - high, w, high, PAL.face)
  R(g, x0, y, w, 1, PAL.faceD)
  R(g, x0 + 1, y + 3, w - 2, 7, PAL.trench)
  R(g, x0 + 1, y + 3, w - 2, 3, PAL.trenchD)
  R(g, x0, y + 4, 1, 5, PAL.trenchD)
  for (let k = 0; k < w - 2; k += 5) R(g, x0 + 1 + k, y + 7 + (k & 1), 1, 1, PAL.trenchD)
}
// The castle, small: `gone` from 0 to 1 takes the front of it away.
function castle(g, x, y, gone = 0) {
  R(g, x + 1, y + 1, 26, 3, 'rgba(90, 61, 30, 0.35)')
  const block = (dx, w, h, dy = 0) => {
    if (h < 2) return
    R(g, x + dx, y + dy - h, w, h, PAL.castle)
    R(g, x + dx, y + dy - h, 1, h, '#fff6da')
    R(g, x + dx + w - 1, y + dy - h, 1, h, PAL.castleD)
    R(g, x + dx, y + dy - h, w, 3, PAL.castleTop)
    for (let k = 1; k < w - 1; k += 3) R(g, x + dx + k, y + dy - h - 2, 2, 2, '#fff6da')
  }
  block(1, 7, 15, -8)
  block(16, 7, 15, -8)
  block(8, 8, 18, -4)
  flag(g, x + 12, y - 23, 8, [PAL.bucket, PAL.bucketD], 0, true)
  block(4, 16, Math.round(8 - 6 * gone), 0)
  block(1, 7, Math.round(14 - 11 * gone), 1)
  block(16, 7, Math.round(14 - 9 * gone), 1)
  if (gone < 0.4) R(g, x + 10, y - 5, 4, 5, '#5b4029')
}
function sea(g, y, t, foam = 1) {
  if (y >= H) return
  const line = (x) => Math.round(Math.sin(x * 0.17 + t * 2) * 1.2)
  for (let x = 0; x < W; x++) {
    const top = Math.round(y) + line(x)
    R(g, x, top, 1, H - top, PAL.waterM)
    R(g, x, top + 9, 1, H - top, '#2388bb')
    R(g, x, top, 1, 1 + foam, PAL.foam)
    if ((x + Math.floor(t * 6)) % 9 < 4) R(g, x, top + 5 + foam, 1, 1, '#8fe3e2')
    if ((x + 40 - Math.floor(t * 4)) % 13 < 6) R(g, x, top + 13, 1, 1, '#5ccbd9')
  }
}
function stripes(g, y) {
  for (let yy = y; yy < H; yy++) for (let x = 0; x < W; x++) if (((x + yy) & 7) < 2) R(g, x, yy, 1, 1, '#6c97a5')
  for (let x = 0; x < W; x++) R(g, x, y, 1, 1, x % 6 < 4 ? '#ffffff' : '#165a90')
}
// A pointing hand, its fingertip at (x, y).
const HAND = ['..WW....', '..WW....', '..WW....', '..WWWWW.', 'WWWWWWWW', 'WWWWWWWW', '.WWWWWWW', '..WWWWW.']
function hand(g, x, y) {
  for (const [grow, color] of [[1, INK], [0, '#ffffff']])
    HAND.forEach((row, j) => [...row].forEach((c, i) => c === 'W' && R(g, x - 2 + i - grow, y + j - grow, 1 + grow * 2, 1 + grow * 2, color)))
}

export const steps = (touch) => [
  {
    text: `<b>Drag</b>${touch ? '' : ' (or use the <b>arrow keys</b> and <b>Space</b>)'} to dig a trench. Its sand makes a <b>wall</b> on the castle’s side.`,
    still: 2.6,
    draw(g, t) {
      sand(g)
      t %= 4
      castle(g, 36, 31)
      const x = Math.round(mix(16, 78, at(t, 0.5, 2.3)))
      dug(g, 14, x, 43)
      if (t < 3.4) hand(g, x, 49)
    },
  },
  {
    text: 'Turn the <b>stream</b> aside. It runs <b>downhill</b>, and it’s heading for the castle.',
    still: 2.4,
    draw(g, t) {
      sand(g)
      t %= 4.4
      castle(g, 16, 52)
      // The trench runs down past the castle, on the slope to the sea.
      for (let k = 0; k <= 46; k++) {
        const x = 34 + Math.min(k, 26),
          y = 8 + k
        R(g, x - 8, y + 5, 5, 3, PAL.heap)
        R(g, x - 8, y + 5, 1, 3, PAL.heapL)
      }
      for (let k = 0; k <= 46; k++) R(g, 34 + Math.min(k, 26) - 3, 8 + k, 8, 6, k < 2 ? PAL.trenchD : PAL.trench), R(g, 34 + Math.min(k, 26) - 3, 8 + k, 1, 6, PAL.trenchD)
      const run = at(t, 0.3, 2.6) * 70
      for (let k = 0; k < run; k++) {
        const x = k < 14 ? 34 : 34 + Math.min(k - 14, 26),
          y = k < 14 ? k - 4 : 10 + (k - 14)
        R(g, x - 1, y, 5, 4, '#8fe3e2')
        R(g, x, y, 3, 3, (k + 60 - Math.floor(t * 14)) % 8 < 2 ? PAL.foam : PAL.waterM)
      }
    },
  },
  {
    text: 'The <b>stripes</b> are where the next wave gets to. It only tops a wall that’s <b>lower</b> than it.',
    still: 1.2,
    draw(g, t) {
      sand(g)
      t %= 4.6
      const up = at(t, 1.5, 2.2) - at(t, 2.9, 4)
      stripes(g, 44)
      castle(g, 36, 30)
      dug(g, 24, 74, 42, 5)
      if (t > 1.3) {
        const y = mix(62, 45, up)
        sea(g, y, t, up > 0.9 ? 3 : 1)
        dug(g, 24, 74, 42, 5)
        if (up > 0.6) R(g, 25, 45, 48, 7, PAL.waterM), R(g, 25, 45, 48, 1, PAL.foam)
        if (t > 2.1 && t < 2.8) for (let k = 0; k < 14; k++) R(g, 26 + k * 3.5, Math.round(42 - h3(k, Math.floor(t * 8)) * 9), 1, 2, PAL.foam)
      } else if (Math.floor(t * 4) % 4) drawText(g, 'WAVE 2', 13, 37, '#ffffff', { outline: INK, center: true })
    },
  },
  {
    text: '<b>Four waves</b>, each higher. Your score is how much is <b>still standing</b>.',
    still: 3.6,
    draw(g, t) {
      sand(g)
      t %= 5
      const n = Math.min(3, Math.floor(t))
      const u = t >= 4 ? 0 : t % 1
      const up = u < 0.4 ? u / 0.4 : 1 - (u - 0.4) / 0.6
      const gone = at(t, 3.35, 3.7)
      castle(g, 36, 37, gone)
      sea(g, 58 - n * 4 - up * (5 + n * 2.6), t, up > 0.7 ? 3 : 1)
      if (t < 3.35) drawText(g, 'WAVE ' + (n + 1), 15, 6, '#ffffff', { outline: INK, center: true })
      else drawText(g, Math.round(mix(100, 86, gone)) + '%', 80, 14, '#fff4c8', { outline: INK, center: true })
      if (t > 3 && t < 3.4) warn(g, 48, 44)
    },
  },
]
