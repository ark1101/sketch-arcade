// A wing's run as an animated GIF, sped up, with a title at the start and the
// outcome at the end.
import { drawScene } from './render.js'
import { AW, AH, INK, R, makeCanvas, textImage, textWidth } from './pixel.js'
import { GifWriter, palette, mapper } from './gif.js'

const SPEED = 2 // run time per second of clip
const DELAY = 7 // hundredths of a second per frame
const STEP = Math.round((60 * SPEED * DELAY) / 100) // sim frames per clip frame
const HOLD = 160 // the last frame stays up this long

const pause = () => new Promise((resolve) => setTimeout(resolve, 0))

// A label in the pixel font at twice its size, on a dark strip.
function label(g, text, y, color) {
  const w = textWidth(text) * 2
  const x = Math.round((AW - w) / 2)
  R(g, x - 6, y - 4, w + 12, 18, INK)
  R(g, x - 5, y - 3, w + 10, 16, '#151b31')
  g.drawImage(textImage(text, color), x, y, w, 10)
}

export async function makeClip({ wing, run, score, title, onProgress }) {
  const canvas = makeCanvas(AW, AH)
  const g = canvas.getContext('2d', { willReadFrequently: true })
  const picks = []
  for (let i = 0; i < run.frames.length; i += STEP) picks.push(i)
  if (picks.at(-1) !== run.frames.length - 1) picks.push(run.frames.length - 1)
  const steps = run.events.filter((e) => e.type === 'step')
  const grabs = run.events.filter((e) => e.type === 'grab')
  const outcome =
    run.reason === 'escaped' ? ['ESCAPED  +' + score.points, '#7cf5c4'] : run.reason === 'caught' ? ['CAUGHT', '#ff5d6c'] : ['OUT OF TIME', '#ffd36b']

  function render(k) {
    const i = picks[k],
      f = run.frames[i],
      t = f.t,
      last = k === picks.length - 1
    const trail = []
    if (i > 0) {
      for (let j = 0; j <= i; j += 3) trail.push(run.frames[j].thief)
      trail.push(f.thief)
    }
    drawScene(g, {
      wing,
      frame: f,
      prev: run.frames[Math.max(0, i - 3)],
      time: t,
      now: t,
      trail,
      rings: steps.filter((e) => e.t <= t && t - e.t < 0.6 * SPEED).map((e) => ({ x: e.x, y: e.y, age: (t - e.t) / SPEED })),
      pops: grabs
        .filter((e) => e.t <= t && t - e.t < 1.2 * SPEED)
        .map((e) => ({ x: e.x, y: e.y, text: '+' + wing.paintings[e.i].value, age: (t - e.t) / SPEED / 1.2 })),
      running: !last,
      caught: last && run.reason === 'caught',
    })
    if (k < 18) label(g, title, 6, '#f6f3ea')
    if (last) label(g, outcome[0], AH / 2 - 5, outcome[1])
    return g.getImageData(0, 0, AW, AH).data
  }

  // Colours from a sample of frames, then every frame against that palette.
  const counts = new Map()
  const sample = [...picks.keys()].filter((k) => k % 6 === 0).concat(picks.length - 1)
  for (const k of sample) {
    const data = render(k)
    for (let p = 0; p < data.length; p += 4) {
      const c = (data[p] << 16) | (data[p + 1] << 8) | data[p + 2]
      counts.set(c, (counts.get(c) || 0) + 1)
    }
    await pause()
  }
  const colors = palette(counts, 255)
  const toIndex = mapper(colors)
  const gif = new GifWriter(AW, AH, colors, 2)
  for (let k = 0; k < picks.length; k++) {
    gif.frame(toIndex(render(k)), k === picks.length - 1 ? HOLD : DELAY)
    if (k % 3 === 2) {
      onProgress?.((k + 1) / picks.length)
      await pause()
    }
  }
  return new Blob([gif.finish()], { type: 'image/gif' })
}
