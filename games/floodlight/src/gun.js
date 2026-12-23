// Your own gun, poking up from the bottom of the screen: it follows the sight,
// kicks when it fires and drops out of the way when you duck. Drawn a row at a
// time, sheared toward whatever it's pointing at, so its edges stay crisp.
import { R, P, AW, AH, clamp, lerp } from './pixel.js'

const LONG = 27
// Where it sits for a sight at (x, y): its foot, its lean per row, and its muzzle.
export function gunAt(x, y, { cover = 0, kick = 0 } = {}) {
  // It leans less for a target low down, and sinks so as not to cover it.
  const sink = Math.max(0, y - 118) * 0.45
  const fx = Math.round(AW / 2 + (x - AW / 2) * 0.42 + 24)
  const fy = Math.round(AH + 2 + sink + cover * 46 + kick)
  const lean = clamp((x - fx) / Math.max(30, fy - y), -1.1, 1.1)
  return { fx, fy, lean, mx: Math.round(fx + lean * LONG), my: fy - LONG }
}

const STEEL = ['#8e9ab0', '#4a5366', '#2b3140']
export function drawGun(g, at, flash = 0) {
  if (at.my > AH) return
  for (let j = 0; j <= LONG; j++) {
    const y = at.fy - j
    if (y >= AH) continue
    const x = at.fx + Math.round(at.lean * j)
    // The grip and glove, the body, then the barrel.
    const w = j < 13 ? 11 : j < 20 ? 7 : 5
    const l = x - (w >> 1)
    R(g, l - 1, y, w + 2, 1, '#07060d')
    if (j < 9) {
      R(g, l, y, w, 1, '#1f4a52')
      R(g, l, y, 2, 1, '#3a7d86')
      if (j % 3 === 1) R(g, l + 3, y, w - 5, 1, '#163840')
    } else {
      R(g, l, y, w, 1, STEEL[1])
      R(g, l, y, Math.ceil(w / 4), 1, STEEL[0])
      R(g, l + w - 2, y, 2, 1, STEEL[2])
      if (j === 12 || j === 19) R(g, l, y, w, 1, '#ffb02e')
    }
  }
  R(g, at.mx - 1, at.my - 2, 3, 2, '#07060d')
  P(g, at.mx, at.my - 2, '#ff5a4a')
  if (flash > 0) {
    const s = flash > 2 ? 6 : 4
    R(g, at.mx - s, at.my - 3, s * 2 + 1, 3, '#ffb347')
    R(g, at.mx - 1, at.my - 3 - s, 3, s * 2, '#ffb347')
    R(g, at.mx - s + 2, at.my - s, s * 2 - 3, s + 1, '#ffe9a0')
    R(g, at.mx - 2, at.my - 4, 5, 5, '#ffffff')
  }
}

// The streak a shot leaves, for the few ticks it's in the air.
export function streak(g, x0, y0, x1, y1, u, color) {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 3)
  for (let i = Math.floor(n * u); i <= Math.min(n, n * (u + 0.45)); i++) {
    const k = i / n
    R(g, lerp(x0, x1, k), lerp(y0, y1, k), 2, 2, color)
  }
}
