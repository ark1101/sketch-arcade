// The share card: tonight's three wings side by side, each with the route the
// thief walked, under the night's score. Drawn on a canvas and saved as a PNG.
import { drawScene } from './render.js'
import { AW, AH, INK, makeCanvas, h3 } from './pixel.js'

const S = 2 // screen pixels per art pixel
const M = 40,
  GAP = 24,
  HEAD = 128,
  FOOT = 76
const MAP_W = AW * S,
  MAP_H = AH * S
const CARD_H = M + HEAD + MAP_H + FOOT + M

const COLORS = { night: '#0b0d1a', panel: '#151b31', edge: '#26304f', text: '#eef0f6', soft: '#c9cfe0', muted: '#8f9abb', gold: '#e2b44c' }
const MARK = { clean: '#47d98a', partial: '#ffd36b', empty: '#d9dde8', caught: '#ff5d6c', todo: '#2a3354' }
const TITLE = '"Pixelify Sans", sans-serif',
  LABEL = 'Silkscreen, "Pixelify Sans", monospace'

const box = (g, x, y, w, h, c) => {
  g.fillStyle = c
  g.fillRect(x, y, w, h)
}

// A chunky pixel frame like the page's panels: ink, an edge line, a bevel.
function frame(g, x, y, w, h, edge = COLORS.edge) {
  box(g, x - 8, y - 8, w + 16, h + 16, INK)
  box(g, x - 6, y - 6, w + 12, h + 12, edge)
  box(g, x - 4, y - 4, w + 8, h + 8, INK)
}

function square(g, x, y, size, color) {
  box(g, x, y + 2, size, size - 4, color)
  box(g, x + 2, y, size - 4, size, color)
  box(g, x + 2, y + 2, size - 4, 2, 'rgba(255,255,255,0.3)')
  box(g, x + 2, y + size - 4, size - 4, 2, 'rgba(0,0,0,0.35)')
}

function text(g, s, x, y, font, color, align = 'left') {
  g.font = font
  g.textAlign = align
  g.textBaseline = 'alphabetic'
  g.fillStyle = INK
  g.fillText(s, x + 3, y + 3)
  g.fillStyle = color
  g.fillText(s, x, y)
  return g.measureText(s).width
}

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

// wings: [{ wing, run, score }] for every wing of the night (run null if unplayed).
// Room for at least two, so the heading fits; fewer sit in the middle.
export async function drawCard({ wings, heading, detail, total }) {
  const cols = Math.max(2, wings.length)
  const CARD_W = M * 2 + MAP_W * cols + GAP * (cols - 1)
  const inset = ((cols - wings.length) * (MAP_W + GAP)) / 2
  // Name the characters: the digits and the redrawn letters (F, S, T, e) come in
  // files of their own, which only load for text that uses them.
  const sample = 'Frame Job 0123456789 PTS'
  if (document.fonts)
    await Promise.all([`700 48px ${TITLE}`, `600 24px ${TITLE}`, `20px ${LABEL}`].map((f) => document.fonts.load(f, sample).catch(() => null)))
  const logo = await loadImage(new URL('../../../assets/icon.svg', import.meta.url).href)
  const c = makeCanvas(CARD_W, CARD_H)
  const g = c.getContext('2d')
  g.imageSmoothingEnabled = false

  // Night sky with a scatter of pixel stars.
  box(g, 0, 0, CARD_W, CARD_H, COLORS.night)
  box(g, 0, CARD_H - 180, CARD_W, 180, '#0d1020')
  for (let i = 0; i < 160; i++) {
    const x = Math.floor(h3(i, 1) * CARD_W / 4) * 4,
      y = Math.floor(h3(i, 2) * CARD_H / 4) * 4
    box(g, x, y, 4, 4, h3(i, 3) < 0.2 ? '#8f9abb' : '#2c3557')
  }

  // Heading.
  let x = M
  if (logo) {
    g.drawImage(logo, x, M, 64, 64)
    x += 84
  }
  const fw = text(g, 'Frame', x, M + 50, `700 48px ${TITLE}`, COLORS.text)
  text(g, 'Job', x + fw + 14, M + 50, `700 48px ${TITLE}`, COLORS.gold)
  text(g, heading.toUpperCase(), M, M + 104, `20px ${LABEL}`, COLORS.soft)
  const pts = text(g, 'PTS', CARD_W - M, M + 56, `20px ${LABEL}`, COLORS.muted, 'right')
  text(g, String(total), CARD_W - M - pts - 12, M + 56, `700 64px ${TITLE}`, COLORS.text, 'right')
  text(g, detail.toUpperCase(), CARD_W - M, M + 104, `20px ${LABEL}`, COLORS.gold, 'right')

  // The three wings.
  const top = M + HEAD
  wings.forEach(({ wing, run, score }, i) => {
    const left = M + inset + i * (MAP_W + GAP)
    frame(g, left, top, MAP_W, MAP_H)
    const map = makeCanvas(MAP_W, MAP_H)
    const mg = map.getContext('2d')
    if (run?.frames.length) {
      const last = run.frames.at(-1)
      const walked = []
      for (let k = 0; k < run.frames.length; k += 3) walked.push(run.frames[k].thief)
      walked.push(last.thief)
      drawScene(mg, { wing, frame: last, time: last.t, now: null, walked, caught: run.reason === 'caught' })
      g.drawImage(map, left, top)
    } else {
      box(g, left, top, MAP_W, MAP_H, COLORS.panel)
      text(g, 'NOT PLAYED', left + MAP_W / 2, top + MAP_H / 2, `20px ${LABEL}`, COLORS.muted, 'center')
    }
    const fy = top + MAP_H + 24
    square(g, left - 4, fy, 28, MARK[score?.mark || 'todo'])
    text(g, wing.name, left + 36, fy + 22, `600 26px ${TITLE}`, COLORS.text)
    text(g, score ? String(score.points) : '–', left + MAP_W + 4, fy + 24, `700 30px ${TITLE}`, COLORS.text, 'right')
    if (score) text(g, score.loot.length + '/' + wing.paintings.length + ' ART', left + 36, fy + 48, `16px ${LABEL}`, COLORS.muted)
  })
  return c
}

export const toBlob = (canvas) => new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
