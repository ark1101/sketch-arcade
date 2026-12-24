// The day as a picture: a wall of little cabinets, one for each daily, with the
// screens you finished lit up over their scores and the rest still dark. It goes
// in the same frame as the games' own share pictures.
import { drawText, textWidth, R, P, ctx2d, INK, shade, dither } from './pixel.js'
import { makeCanvas } from './lib/pixel.js'
import { drawScreen, SW, SH } from './screens.js'
import { makePicture } from './card.js'
import { place } from './board.js'
import { inARow } from './round.js'

// One cabinet: a marquee, the screen in its bezel, and the score underneath.
export const CELL = { w: 48, h: 58, gap: 4 }
const ACROSS = 3
// A good moment in each machine's demo.
const MOMENT = { 'frame-job': 4, firebreak: 5, snowplow: 6, herd: 5, downhill: 4, 'ant-trail': 6, 'tide-moat': 5, minnow: 5, lamplighter: 6 }

function star(g, x, y) {
  R(g, x + 2, y, 1, 5, '#ffd36b')
  R(g, x, y + 2, 5, 1, '#ffd36b')
  R(g, x + 1, y + 1, 3, 3, '#ffd36b')
  P(g, x + 2, y + 2, '#fff6cf')
}

function cabinet(g, x, y, r) {
  const { w, h } = CELL
  const c = r.done ? r.color : shade(r.color, -0.55)
  R(g, x, y, w, h, INK)
  R(g, x + 1, y + 1, w - 2, h - 2, r.done ? '#2a2244' : '#17122a')
  R(g, x + 1, y + 10, 1, h - 11, c)
  R(g, x + w - 2, y + 10, 1, h - 11, c)
  // The marquee.
  R(g, x + 1, y + 1, w - 2, 9, c)
  if (r.done) R(g, x + 1, y + 1, w - 2, 1, shade(r.color, 0.4))
  R(g, x + 1, y + 10, w - 2, 1, INK)
  drawText(g, r.short.toUpperCase(), x + w / 2, y + 3, r.done ? INK : '#07060d', { center: true })
  // The screen: its demo with scanlines, or switched off with a glint of glass.
  const sx = x + (w - SW) / 2,
    sy = y + 13
  R(g, sx - 1, sy - 1, SW + 2, SH + 2, INK)
  if (r.done) {
    const s = makeCanvas(SW, SH)
    drawScreen(ctx2d(s), r.id, MOMENT[r.id] ?? 5)
    g.drawImage(s, sx, sy)
    for (let k = 1; k < SH; k += 2) R(g, sx, sy + k, SW, 1, 'rgba(0,0,0,0.16)')
  } else {
    R(g, sx, sy, SW, SH, '#0b0918')
    for (let k = 0; k < 9; k++) P(g, sx + 4 + k, sy + 12 - k, '#241d3d'), P(g, sx + 7 + k, sy + 12 - k, '#1b1630')
  }
  // The score, with a star; or a coin slot still waiting.
  if (r.done) {
    const left = Math.round(x + (w - textWidth(r.score) - 7) / 2)
    star(g, left, y + 49)
    drawText(g, r.score, left + 7, y + 49, '#f6f3ea')
  } else R(g, x + w / 2 - 1, y + 49, 2, 5, '#352c55')
}

export function drawWall(r) {
  const down = Math.ceil(r.rows.length / ACROSS)
  const c = makeCanvas(CELL.gap + ACROSS * (CELL.w + CELL.gap), CELL.gap + down * (CELL.h + CELL.gap))
  const g = ctx2d(c)
  R(g, 0, 0, c.width, c.height, '#120c22')
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (dither(x, y) < 0.12 + 0.2 * (y / c.height)) P(g, x, y, '#1c1433')
  r.rows.forEach((row, i) => cabinet(g, CELL.gap + (i % ACROSS) * (CELL.w + CELL.gap), CELL.gap + Math.floor(i / ACROSS) * (CELL.h + CELL.gap), row))
  return c
}

export function dayPicture(r, text) {
  const top = r.rows.filter((x) => x.place && x.place <= 3).sort((a, b) => a.place - b.place)[0]
  const day = new Date(r.day + 'T12:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })
  return makePicture({
    source: drawWall(r),
    title: ['Sketch ', 'Arcade'],
    accent: '#ff8cc6',
    logo: 'arcade',
    heading: day,
    score: r.count + '/' + r.total,
    unit: 'DONE',
    detail: [r.streak.current > 1 ? inARow(r.streak.current) : '', top ? place(top.place) + ' on ' + top.short : ''].filter(Boolean),
    file: 'sketch-arcade-' + r.day + '.png',
    alt: 'A wall of ' + r.total + ' arcade machines, ' + r.count + ' of them lit up with today’s scores.',
    text,
  })
}
