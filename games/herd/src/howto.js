// The how-to-play in four pictures, drawn with the game's own sheep and dog.
import { R, h3, drawText } from './pixel.js'
import { PAL, hurdle } from './paint.js'
import { sheep, dog, place } from './sprites.js'

const W = 96,
  H = 60
const at = (t, from, to) => Math.min(1, Math.max(0, (t - from) / (to - from)))
const mix = (a, b, k) => a + (b - a) * k

function grass(g) {
  R(g, 0, 0, W, H, PAL.grass[1])
  for (let x = 0; x < W; x += 24) R(g, x, 0, 12, H, PAL.grassLight[1])
  for (let k = 0; k < 40; k++) R(g, Math.floor(h3(k, 1) * W), Math.floor(h3(k, 2) * H), 1, 2, PAL.grassDark[1])
}
function dots(g, cx, cy, r, color, on = 3, off = 3) {
  g.fillStyle = color
  const n = Math.round(r * 6.28)
  for (let k = 0; k < n; k++) if (k % (on + off) < on) g.fillRect(Math.round(cx + Math.cos((k / n) * 6.283) * r), Math.round(cy + Math.sin((k / n) * 6.283) * r), 1, 1)
}
// A pointing hand, its fingertip at (x, y). Pressed, it sits a pixel lower.
const HAND = ['..WW....', '..WW....', '..WW....', '..WWWWW.', 'WWWWWWWW', 'WWWWWWWW', '.WWWWWWW', '..WWWWW.']
function hand(g, x, y, down) {
  const top = y + (down ? 1 : 0)
  if (down) dots(g, x + 1, y + 1, 5, '#fff4c8', 2, 1)
  HAND.forEach((row, j) => {
    for (let i = 0; i < 8; i++) {
      if (row[i] !== 'W') continue
      R(g, x - 3 + i, top + j - 1, 3, 3, '#1a2414')
    }
  })
  HAND.forEach((row, j) => {
    for (let i = 0; i < 8; i++) if (row[i] === 'W') R(g, x - 2 + i, top + j, 1, 1, '#ffffff')
  })
}
const runs = (t, rate = 9) => Math.floor(t * rate) % 4
const walks = (t, k = 0) => 1 + (Math.floor(t * 8 + k) % 4)
const FLOCK = [[0, 0], [11, -6], [10, 7], [21, 1]]

export const steps = (name, touch) => [
  {
    text: `<b>Hold</b> the field and ${name} runs to your ${touch ? 'finger' : 'pointer'}. Let go and she lies down.`,
    still: 1.2,
    draw(g, t) {
      grass(g)
      t %= 4
      const go = at(t, 0.5, 1.7)
      const x = Math.round(mix(18, 68, go))
      const held = t > 0.4 && t < 2.4
      if (held && go < 1) for (let k = x + 10; k < 66; k += 5) R(g, k, 29, 3, 1, '#fff4c8')
      place(g, go > 0 && go < 1 ? dog('right', 'run', runs(t)) : dog('right', held ? 'stand' : 'lie'), x, 33)
      hand(g, 68, touch ? 42 : 34, held)
    },
  },
  {
    text: `<b>Sheep run from her.</b> Come from behind to drive them on.`,
    still: 1.6,
    draw(g, t) {
      grass(g)
      t %= 4
      const dx = Math.round(mix(-14, 34, at(t, 0, 3.2)))
      const push = Math.max(0, dx + 27 - 36)
      dots(g, dx, 31, 27, 'rgba(255,255,255,0.75)')
      FLOCK.forEach(([x, y], k) => place(g, sheep('right', push && t < 3.2 ? 'up' : k % 2 ? 'graze' : 'chew', push && t < 3.2 ? walks(t, k) : 0), 42 + x + push, 33 + y))
      place(g, t < 3.2 ? dog('right', 'run', runs(t)) : dog('right', 'lie'), dx, 34)
    },
  },
  {
    text: `<b>Bark</b> (${touch ? 'the button, or a second finger' : 'Space, or the right mouse button'}) to scatter them.`,
    still: 0.75,
    draw(g, t) {
      grass(g)
      t %= 3
      const since = t - 0.6
      const off = since > 0 ? Math.min(20, since * 26) : 0
      for (const [x, y, face, vx, vy] of [[24, 24, 'left', -1, -0.3], [72, 26, 'right', 1, -0.2], [62, 50, 'right', 0.8, 0.6], [32, 52, 'left', -0.8, 0.6]]) {
        const hop = since > 0.05 && since < 0.3 ? 3 : 0
        place(g, sheep(face, since > 0 ? 'up' : 'graze', since > 0 && off < 20 ? walks(t) : 0), Math.round(x + vx * off), Math.round(y + vy * off) - hop)
      }
      if (since > 0 && since < 0.7) {
        dots(g, 48, 32, Math.min(30, 6 + since * 100), '#fff4c8', 1, 0)
        drawText(g, 'WOOF!', 48, 14, '#ffe9a8', { outline: '#1a2414', center: true })
      }
      place(g, dog('right', since > 0 && since < 0.45 ? 'bark' : 'lie'), 47, 38)
    },
  },
  {
    text: `Through <b>both gates</b> and into <b>the pen</b>. The sooner, the better.`,
    still: 2.4,
    draw(g, t) {
      grass(g)
      t %= 5
      R(g, 22, 6, 52, 27, PAL.straw)
      for (let k = 0; k < 40; k++) R(g, 23 + Math.floor(h3(k, 3) * 49), 7 + Math.floor(h3(k, 4) * 25), 2, 1, k % 2 ? PAL.strawDark : PAL.strawLight)
      const rail = (x, y, w) => {
        for (const d of [-5, -2]) R(g, x, y + d, w, 1, PAL.woodLight), R(g, x, y + d + 1, w, 1, PAL.wood)
        for (let k = 0; k <= w; k += 8) R(g, x + Math.min(k, w - 2), y - 6, 2, 7, PAL.woodDark)
      }
      rail(22, 7, 52)
      const spots = [[34, 21], [48, 18], [62, 22], [48, 29]]
      let inside = 0
      const late = []
      spots.forEach(([x, y], k) => {
        const go = at(t, k * 0.6, 1.5 + k * 0.6)
        const up = go < 0.55
        const px = Math.round(up ? 48 : mix(48, x, (go - 0.55) / 0.45)),
          py = Math.round(up ? mix(72, 34, go / 0.55) : mix(34, y, (go - 0.55) / 0.45))
        const s = sheep(up ? 'up' : x < 48 ? 'left' : 'right', go < 1 ? 'up' : 'lie', go < 1 ? walks(t, k) : 0)
        if (go > 0.55) inside++
        if (py > 34) late.push([s, px, py])
        else place(g, s, px, py)
      })
      R(g, 22, 1, 2, 33, PAL.woodDark)
      R(g, 72, 1, 2, 33, PAL.woodDark)
      rail(22, 34, 16)
      rail(58, 34, 16)
      if (inside === 4 && t > 3.6) g.drawImage(gate(), 38, 26)
      for (const [s, x, y] of late) place(g, s, x, y)
      place(g, t < 3 ? dog('up', 'run', runs(t)) : dog('up', 'lie'), 48, Math.round(mix(90, 52, at(t, 0.6, 3))))
      if (inside) drawText(g, '+' + inside * 100, 84, 26, '#fff4c8', { outline: '#1a2414', center: true })
    },
  },
]
let shut = null
const gate = () => (shut ??= hurdle({ gx0: 37, gx1: 59 }))
