// Share pictures for the daily games: the game's map as the run ended, in a
// pixel frame under the game's name, the day and the score, saved as a PNG.
// Each game hands over its own canvas, so the picture is exactly what the
// player saw. The sheet shows the picture with Share (where the browser can
// share files) and Download.

const INK = '#07060d'
const TITLE = '"Pixelify Sans", sans-serif',
  LABEL = 'Silkscreen, "Pixelify Sans", monospace'
const M = 40,
  HEAD = 128,
  FOOT = 112

const hash = (a, b) => {
  let h = (a * 374761393 + b * 668265263) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
const box = (g, x, y, w, h, c) => {
  g.fillStyle = c
  g.fillRect(x, y, w, h)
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

// source: the game's canvas. title: the name in two parts, the second in
// the accent colour. heading: the day or mode. score and unit: the big number.
// detail: up to two short lines under it. logo: the game's icon, from assets/.
export async function drawCard({ source, title, accent, heading, score, unit = 'PTS', detail = [], logo, sky = '#120c1c' }) {
  const S = Math.max(1, Math.floor(480 / source.width))
  const MW = source.width * S,
    MH = source.height * S
  const W = MW + M * 2,
    H = M + HEAD + MH + FOOT + M
  const sample = title.join('') + ' ' + heading + ' ' + score + ' ' + unit + ' ' + detail.join(' ') + ' 0123456789 SKETCH ARCADE'
  if (document.fonts)
    await Promise.all([`700 44px ${TITLE}`, `700 60px ${TITLE}`, `18px ${LABEL}`].map((f) => document.fonts.load(f, sample).catch(() => null)))
  const icon = logo ? await loadImage(new URL('../assets/' + logo + '.svg', import.meta.url).href) : null
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')
  g.imageSmoothingEnabled = false

  // Night sky, a scatter of pixel stars, the floor darker.
  box(g, 0, 0, W, H, sky)
  box(g, 0, H - 160, W, 160, 'rgba(0,0,0,0.25)')
  for (let i = 0; i < 90; i++) {
    const x = Math.floor((hash(i, 1) * W) / 4) * 4,
      y = Math.floor((hash(i, 2) * H) / 4) * 4
    box(g, x, y, 4, 4, hash(i, 3) < 0.2 ? '#8f9abb' : '#2c3557')
  }

  // Heading: the icon, the name, the day.
  let x = M
  if (icon) {
    g.drawImage(icon, x, M, 60, 60)
    x += 78
  }
  const fw = text(g, title[0], x, M + 46, `700 44px ${TITLE}`, '#f6f3ea')
  text(g, title[1] || '', x + fw, M + 46, `700 44px ${TITLE}`, accent)
  text(g, heading.toUpperCase(), M, M + 98, `18px ${LABEL}`, '#c9cfe0')

  // The map in a chunky frame.
  const top = M + HEAD
  box(g, M - 8, top - 8, MW + 16, MH + 16, INK)
  box(g, M - 6, top - 6, MW + 12, MH + 12, '#3a4466')
  box(g, M - 4, top - 4, MW + 8, MH + 8, INK)
  g.drawImage(source, 0, 0, source.width, source.height, M, top, MW, MH)

  // The score, what it was made of, and where it's from.
  const fy = top + MH + 64
  const sw = text(g, String(score), M, fy, `700 60px ${TITLE}`, '#f6f3ea')
  text(g, unit, M + sw + 12, fy, `18px ${LABEL}`, '#8f9abb')
  detail.slice(0, 2).forEach((d, k) => text(g, d.toUpperCase(), W - M, fy - 26 + k * 28, `18px ${LABEL}`, k ? '#c9cfe0' : accent, 'right'))
  text(g, 'SKETCH ARCADE', W - M, H - 22, `14px ${LABEL}`, '#5c6688', 'right')
  return c
}

export const toBlob = (canvas) => new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))

// 9 x 9 pixel icons for the sheet's buttons, in the games' style.
const ICONS = {
  share: ['....#....', '...###...', '..#.#.#..', '....#....', '....#....', '#...#...#', '#.......#', '#.......#', '#########'],
  save: ['....#....', '....#....', '....#....', '..#.#.#..', '...###...', '....#....', '#.......#', '#.......#', '#########'],
}
const icon = (name) =>
  `<svg class="ico" aria-hidden="true" width="18" height="18" viewBox="0 0 9 9" shape-rendering="crispEdges"><path fill="currentColor" d="${ICONS[name]
    .flatMap((row, y) => [...row].map((c, x) => (c === '#' ? `M${x} ${y}h1v1h-1z` : '')))
    .join('')}"/></svg>`

let last = null
let styled = false
// Draws the card and returns the sheet's picture and buttons. `text` goes
// with the picture when it's shared.
export async function makePicture({ file, alt, text: words, ...card }) {
  if (!styled) {
    styled = true
    const st = document.createElement('style')
    st.textContent =
      'img.share-card{display:block;width:100%;height:auto;margin:10px 0 4px;image-rendering:pixelated;box-shadow:0 0 0 2px #07060d}'
    document.head.append(st)
  }
  const canvas = await drawCard(card)
  const blob = await toBlob(canvas)
  if (!blob) return null
  if (last) URL.revokeObjectURL(last.url)
  const url = URL.createObjectURL(blob)
  const f = new File([blob], file, { type: 'image/png' })
  last = { url, file: f, text: words }
  const can = !!navigator.canShare?.({ files: [f] })
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  return {
    img: `<img class="share-card" src="${url}" alt="${esc(alt)}">`,
    buttons: (more = '') =>
      (can ? `<button type="button" class="btn primary" data-card-share>${icon('share')}Share</button>` : '') +
      `<a class="btn${can ? '' : ' primary'}" href="${url}" download="${esc(file)}">${icon('save')}Download</a>` +
      more,
  }
}

document.addEventListener('click', async (e) => {
  if (!e.target.closest?.('[data-card-share]') || !last) return
  try {
    await navigator.share({ files: [last.file], text: last.text })
  } catch {
    /* cancelled, or the browser said no: Download still works */
  }
})
