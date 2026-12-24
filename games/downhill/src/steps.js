// The how-to-play pictures: four little scenes, 96 x 60, drawn with the game's own
// snow, gates and skier (see howTo in arcade/lib/parts.js).
import { R, h3, drawText } from './pixel.js'
import { SNOW, pine, rock, gatePole, icePatch, powderPatch } from './paint.js'
import { drawSkier } from './skier.js'
import { bigText, gateMark } from './render.js'

const W = 96,
  H = 60
const JACKET = '#ff5d6c'
const skier = { lean: 0, s: 2, stance: 0, down: 0, air: 0, airT: 14, hx: 0, hy: 1 }

// Groomed snow, sliding up the picture by `by` pixels.
function snow(g, by = 0) {
  R(g, 0, 0, W, H, SNOW[2])
  for (let x = 0; x < W; x += 4) R(g, x, 0, 1, H, SNOW[1])
  for (let x = 2; x < W; x += 8) R(g, x, 0, 1, H, SNOW[3])
  for (let k = 0; k < 5; k++) {
    const y = Math.floor((((k * 14 - by) % 70) + 70) % 70) - 5
    for (let x = 0; x < W; x++) if ((x + k * 3) % 7 < 4) R(g, x, y + Math.round(Math.sin(x / 9 + k)), 1, 1, SNOW[4])
  }
}
// A point part of the way down a path of [x, y]s, and which way it's going.
function along(pts, p) {
  const at = Math.max(0, Math.min(pts.length - 1.001, p * (pts.length - 1)))
  const i = Math.floor(at),
    f = at - i
  const [ax, ay] = pts[i],
    [bx, by] = pts[i + 1]
  const L = Math.hypot(bx - ax, by - ay) || 1
  return { x: ax + (bx - ax) * f, y: ay + (by - ay) * f, hx: (bx - ax) / L, hy: (by - ay) / L }
}
// A smooth line through a few points.
const curve = (pts, n = 30) =>
  Array.from({ length: n + 1 }, (_, k) => {
    const at = (k / n) * (pts.length - 1),
      i = Math.min(pts.length - 2, Math.floor(at)),
      f = at - i
    const [a, b, c, d] = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(pts.length - 1, i + 2)]]
    return [0, 1].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * f + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * f * f + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * f ** 3))
  })
function tracks(g, pts, p) {
  for (let q = 0; q < p; q += 0.012) {
    const a = along(pts, q)
    for (const s of [-1, 1]) R(g, Math.round(a.x - a.hy * 1.7 * s), Math.round(a.y + a.hx * 1.7 * s), 1, 1, SNOW[6])
  }
}
function dots(g, pts, p) {
  for (let k = 1; k <= 4; k++) {
    if (p + k * 0.07 > 1) return
    const a = along(pts, p + 0.05 + k * 0.07)
    R(g, Math.round(a.x) - 1, Math.round(a.y) - 1, 3, 3, '#ffffff')
    R(g, Math.round(a.x) - 1, Math.round(a.y) - 1, 2, 2, '#ff6a1f')
  }
}
// A pointing hand, its fingertip at (x, y).
const HAND = ['..oo....', '.oHHo...', '.oHHo...', '.oHHooo.', 'ooHHHHHo', 'oHHHHHHo', '.oHHHHHo', '..oHHHo.', '..ooooo.']
function hand(g, x, y, held) {
  if (held) for (let k = 0; k < 12; k++) R(g, Math.round(x + Math.cos(k / 1.91) * 6), Math.round(y + Math.sin(k / 1.91) * 5), 1, 1, '#ff6a1f')
  HAND.forEach((row, r) => [...row].forEach((c, i) => c !== '.' && R(g, x - 3 + i, y + r, 1, 1, c === 'o' ? '#17132b' : '#ffffff')))
}
const poles = (g, gt, flap) => {
  if (!gt.state) for (let x = gt.x1 + 2; x < gt.x2; x += 2) R(g, x, gt.y, 1, 1, gt.color === 'red' ? '#f7929f' : '#8ba6f8')
  g.drawImage(gatePole(gt.color, gt.state, flap, -1), gt.x1 - 6, gt.y - 13)
  g.drawImage(gatePole(gt.color, gt.state, flap, 1), gt.x2 - 6, gt.y - 13)
}
const gate = (x, y, color) => ({ x, y, x1: x - 12, x2: x + 12, color })

const TOWARD = curve([[24, 6], [25, 20], [42, 32], [64, 42]])
const THROUGH = curve([[22, 2], [28, 14], [35, 27], [42, 42], [44, 64]])

export const STEPS = [
  {
    text: 'Hold where you want to go, and the skier turns that way.',
    still: 1.3,
    draw(g, t) {
      const p = Math.min(1, (t % 3) / 2.2)
      snow(g)
      tracks(g, TOWARD, p)
      dots(g, TOWARD, p)
      drawSkier(g, { ...skier, ...along(TOWARD, p), lean: p > 0.25 && p < 0.7 ? -0.04 : 0 }, JACKET, t)
      hand(g, 72, 44, true)
    },
  },
  {
    text: 'Ski between the flags. A miss adds <b>10 seconds</b>.',
    still: 2.6,
    draw(g, t) {
      const p = Math.min(1, (t % 3.4) / 2.5)
      const a = along(THROUGH, p)
      const red = gate(34, 26, 'red'),
        blue = gate(72, 50, 'blue')
      red.state = a.y > 27 ? 'ok' : null
      blue.state = a.y > 50 ? 'miss' : null
      const flap = Math.floor(t * 6) % 3
      snow(g)
      tracks(g, THROUGH, p)
      for (const gt of [red, blue]) gateMark(g, gt.state === 'miss' ? { ...gt, y: gt.y - 5 } : gt, gt.state, {})
      poles(g, red, flap)
      poles(g, blue, flap)
      drawSkier(g, { ...skier, ...a }, JACKET, t)
    },
  },
  {
    text: '<b>Tuck</b> on the straights. <b>Brake</b> before a sharp turn.',
    still: 0.6,
    draw(g, t) {
      const k = t % 4
      const tuck = k < 2.2
      snow(g, tuck ? k * 70 : 154 + (1 - (1 - (k - 2.2) / 1.8) ** 2) * 50)
      if (tuck)
        for (let i = 0; i < 7; i++) {
          const y = H - ((t * 130 + h3(i, 3) * 80) % 80),
            x = 34 + (i % 2 ? 20 : 0) + Math.floor(h3(i, 4) * 9)
          R(g, x, y, 1, 9, i % 3 ? '#ffffff' : '#7f9fdc')
        }
      else
        for (let i = 0; i < 16; i++) {
          const q = (t * 2.4 + h3(i, 5)) % 1,
            side = i % 2 ? 1 : -1
          R(g, Math.round(48 + side * (5 + q * 14)), Math.round(36 - Math.sin(q * 3) * 7), 2, 2, '#ffffff')
        }
      drawSkier(g, { ...skier, x: 48, y: 34, stance: tuck ? 1 : 2 }, JACKET, t)
      bigText(g, tuck ? 'TUCK' : 'BRAKE', 48, 47, tuck ? '#1b2240' : '#b3283b', { outline: '#ffffff' })
    },
  },
  {
    text: 'Dodge trees and rocks. <b>Ice</b> won’t let you turn; <b>powder</b> is slow.',
    still: 1,
    draw(g, t) {
      snow(g)
      const put = (x, y, c) => R(g, x, y, 1, 1, c)
      icePatch(put, { x: 48, y: 18, rx: 13, ry: 7 })
      powderPatch(put, { x: 78, y: 18, rx: 13, ry: 9 }, 5)
      const tree = pine(1),
        stone = rock(3)
      g.drawImage(tree, 19 - tree.foot[0], 26 - tree.foot[1])
      g.drawImage(stone, 9 - stone.foot[0], 24 - stone.foot[1])
      drawSkier(g, { ...skier, x: 16, y: 46, down: 20 }, JACKET, t)
      drawText(g, 'ICE', 48, 29, '#2a6f9e', { outline: '#ffffff', center: true })
      drawText(g, 'POWDER', 78, 30, '#4a62a0', { outline: '#ffffff', center: true })
      const slip = (t % 2) / 2
      drawSkier(g, { ...skier, x: 40 + slip * 16, y: 47 + slip * 6, hx: 0.94, hy: 0.33 }, '#ffb02e', t)
      drawSkier(g, { ...skier, x: 78, y: 50 + ((t * 1.5) % 5) }, '#22c38e', t)
    },
  },
]
