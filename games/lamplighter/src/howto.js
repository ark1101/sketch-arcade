// The how-to-play in four pictures: a street at night, drawn with the game's own
// lamps, signs and lamplighter.
import { R, h3, dither, drawText, makeCanvas, ctx2d } from './pixel.js'
import { PAL, lampPost, signAt } from './paint.js'
import { danger, shield } from './render.js'
import { lamplighter } from './sprites.js'

const W = 96,
  H = 60,
  MID = 41 // the middle of the street
const at = (t, from, to) => Math.min(1, Math.max(0, (t - from) / (to - from)))
const mix = (a, b, k) => a + (b - a) * k

// The same street twice, by night and by lamplight.
let streets = null
function street() {
  if (streets) return streets
  return (streets = [
    { sky: '#0f1430', roof: '#2b2038', roofHi: '#3a2c48', wall: '#3c3f63', trim: '#24233f', pane: '#1a2044', stone: ['#2a2f55', '#2e345c', '#333a66'], joint: '#232848', pave: '#3b4270' },
    { sky: '#0f1430', roof: '#6a3a30', roofHi: '#8a4d3c', wall: '#d9a968', trim: '#7a4a2c', pane: '#ffd36b', stone: ['#b98a5c', '#c89866', '#d9a970'], joint: '#8f6846', pave: '#e2b87c' },
  ].map((c) => {
    const canvas = makeCanvas(W, H)
    const g = ctx2d(canvas)
    R(g, 0, 0, W, H, c.joint)
    R(g, 0, 0, W, 8, c.roof)
    for (let y = 0; y < 8; y += 3) for (let x = (y % 2) * 2; x < W; x += 4) R(g, x, y, 2, 1, c.roofHi)
    R(g, 0, 8, W, 10, c.wall)
    R(g, 0, 8, W, 1, c.trim)
    for (let x = 0; x < W; x += 24) {
      R(g, x, 8, 1, 10, c.trim)
      for (const k of [5, 15]) R(g, x + k - 1, 10, 7, 6, c.trim), R(g, x + k, 11, 5, 4, c.pane)
    }
    R(g, 0, 18, W, 4, c.pave)
    for (let y = 23; y < H; y += 4) for (let x = ((y >> 2) % 2) * 3 - 3; x < W; x += 6) R(g, x, y, 5, 3, c.stone[Math.floor(h3(x, y) * 3)])
    return canvas
  }))
}
function scene(g, lights) {
  const [dark, lit] = street()
  g.drawImage(dark, 0, 0)
  for (const [x, r] of lights)
    for (let y = 0; y < H; y++) {
      const w = Math.round(Math.sqrt(Math.max(0, r * r - (y - MID) ** 2)))
      const soft = dither(0, y) * 5
      if (w > soft) g.drawImage(lit, x - w + soft, y, (w - soft) * 2, 1, x - w + soft, y, (w - soft) * 2, 1)
    }
}
// A gust along the street from the left, its front at `x`.
function gust(g, x, stop = W) {
  if (x <= 0) return
  for (const [k, lane] of [-10, -4, 3, 9].entries())
    for (let i = Math.max(0, x - 34 - k * 4); i < Math.min(x - Math.abs(lane), stop); i++) if ((i + k * 3) % 11 < 9) R(g, i, MID + lane + Math.round(Math.sin(i * 0.2 + k)), 1, 1, i > x - 16 ? '#ffffff' : PAL.wind)
}
const plus = (g, x, u) => u > 0 && u < 1 && drawText(g, '+1', x, 18 - u * 9, '#ffd36b', { outline: PAL.ink, center: true })

export const steps = (touch) => [
  {
    text: `<b>${touch ? 'Tap a street or swipe' : 'Arrow keys or a click'}</b> to take a step. Her pole lights any lamp beside her.`,
    still: 2.4,
    draw(g, t) {
      t %= 4
      const on = at(t, 1.5, 1.8)
      scene(g, on ? [[66, 30 * on]] : [[Math.round(mix(12, 42, at(t, 0.4, 1.2))) + 4, 12]])
      lampPost(g, 66, MID, on > 0.4 ? 1 : 0, t)
      const go = at(t, 0.4, 1.2)
      lamplighter(g, mix(12, 42, go), MID, { way: 'e', step: go > 0 && go < 1 ? 1 + (Math.floor(t * 9) % 4) : 0, t, to: t > 1.25 && t < 1.9 ? [66, MID - 9] : null })
    },
  },
  {
    text: `<b>Then the wind blows.</b> Sign 1 shows where, and which lamps it’ll put out.`,
    still: 1,
    draw(g, t) {
      t %= 4
      const x = mix(0, W + 50, at(t, 1.8, 2.8))
      const out = x > 62
      scene(g, out ? [] : [[62, 30]])
      if (t < 1.8) signAt(g, 7, MID, [1, 0], 1, t)
      lampPost(g, 62, MID, out ? 0 : 1, t, t < 1.8 || !out ? [1, 0] : null)
      if (t < 1.8) danger(g, 62, MID, t)
      gust(g, x)
      if (out && t < 3.4) for (let k = 0; k < 6; k++) R(g, Math.round(62 + (t - 2.2) * 26 + h3(k, 2) * 12), Math.round(MID - 12 - (t - 2.2) * 8 + h3(k, 3) * 8), 2, 2, k % 2 ? '#a7aec8' : '#6f7794')
    },
  },
  {
    text: `<b>Stand in its way.</b> It stops at her, so the lamps behind her stay lit.`,
    still: 2.5,
    draw(g, t) {
      t %= 4
      scene(g, [[72, 30]])
      const x = mix(0, W, at(t, 1.6, 2.4))
      if (t < 1.6) signAt(g, 7, MID, [1, 0], 1, t)
      lampPost(g, 72, MID, 1, t)
      const braced = t > 1.9 && t < 3
      lamplighter(g, 44, MID, { way: 'e', t, brace: braced })
      gust(g, Math.min(x, 34) * (t < 3 ? 1 : 0), 34)
      if (t < 3) shield(g, [44, MID], [1, 0], t)
      if (t > 2.3 && t < 3.6) drawText(g, 'SAVED', 46, 18, '#bfe6ff', { outline: PAL.ink, center: true })
    },
  },
  {
    text: `<b>Every lamp still burning adds one</b> to your glow each turn. Keep the town lit till dawn.`,
    still: 1.1,
    draw(g, t) {
      t %= 4
      const n = Math.min(3, Math.floor(t))
      scene(g, [18, 48, 78].map((x) => [x, 24]))
      for (const x of [18, 48, 78]) lampPost(g, x, MID, 1, t), plus(g, x, (t % 1) * 1.5)
      R(g, 36, 49, 25, 11, PAL.ink)
      drawText(g, String((n + 1) * 3), 48, 52, '#ffd36b', { center: true })
    },
  },
]
