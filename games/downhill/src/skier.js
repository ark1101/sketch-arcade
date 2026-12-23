// The skier: a racer in a helmet and goggles, drawn from small pixel maps in the
// pose the run calls for (standing, tucked, ploughing, wobbling, in the air, down
// in the snow or cheering), leaning into the turn over a pair of skis that point
// the way they're going. The ghosts are the same racer in blue.
import { makeCanvas, ctx2d, R, shade } from './pixel.js'

// 9 across, feet on the bottom row. H helmet, h its shine, G goggles, C their
// glint, S face, J jacket, j jacket in shade, W bib, g gloves, P trousers, B boots.
const MAPS = {
  stand: ['...HHH...', '..HhHHH..', '..GGCGG..', '...SSS...', '..JJJJJ..', '.JJWWWjj.', '.gJWWWjg.', '...JJj...', '...PPP...', '..PP.PP..', '..BB.BB..'],
  tuck: ['...HHH...', '..HhHHH..', '..GGCGG..', '..JJJjj..', '.gJWWWjg.', '..PPPPP..', '..PP.PP..', '..BB.BB..'],
  plough: ['...HHH...', '..HhHHH..', '..GGCGG..', '...SSS...', '.JJJJJjj.', 'gJ.WWW.jg', '...WWW...', '...PPP...', '..PPPPP..', '.PP...PP.', '.BB...BB.'],
  air: ['g..HHH..g', 'J.HhHHH.j', 'JJGGCGGjj', '.JJSSSjj.', '...WWW...', '...WWW...', '..PPPPP..', '..PP.PP..', '..BB.BB..'],
  wobble: ['g..HHH...', 'JJHhHHH..', '.JGGCGG..', '..JSSS...', '...WWWjj.', '...WWW.jg', '...JJj...', '..PPPP...', '..PP.PP..', '..B...PP.', '..B...BB.'],
  cheer: ['g..HHH..g', 'J.HhHHH.j', 'J.GGCGG.j', '.J.SSS.j.', '.JJJJJjj.', '..JWWWj..', '...WWW...', '...JJj...', '...PPP...', '..PP.PP..', '..BB.BB..'],
  // Side on, going right; turned round to go left.
  sideStand: ['...HHH...', '..HhHGG..', '..HHHGC..', '...HSS...', '...JJJ...', '..JJWWjg.', '..JJWWj..', '..jJJJ...', '...PPP...', '..PP.PP..', '..BB.BB..'],
  sideTuck: ['....HHH..', '...HhHGG.', '..JHHHGC.', '.JJJWWjgg', '.jJJJj...', '..PPPPP..', '...PPPP..', '..BB.BB..'],
  sideWobble: ['g..HHH...', 'JJHhHGG..', '.JHHHGC..', '..JHSS...', '...WWWjjg', '..JWWW...', '..jJJJ...', '..PPPP...', '..PP.PP..', '..B...PP.', '..B...BB.'],
  // Sat in the snow, facing you.
  sat: ['...HHH...', '..HhHHH..', '..GGCGG..', '..JJJjj..', '.JJWWWjj.', '.gPPPPPg.', '..BB.BB..'],
}
// Head over heels: a ball of racer, turning a quarter each time.
const TUMBLE = ['..JJj..', '.JWWjP.', 'HHWWPPB', 'GHJjPPB', '.GHjP..', '..HHg..']

function paletteOf(jacket) {
  return { H: jacket, h: '#ffffff', G: '#1a1430', C: '#8ff0ff', S: '#f1c9a0', J: jacket, j: shade(jacket, -0.28), W: '#ffffff', g: '#2a2030', P: '#2c3568', B: '#14101f' }
}

const OUTLINE = '#17132b'
const made = new Map()
// The body on its own, outlined, bent `lean` pixels to the side at the top. Its
// feet are at (cx, bottom row - 1).
function body(rows, jacket, lean, flip = false) {
  const key = rows.join() + jacket + lean + flip
  if (made.has(key)) return made.get(key)
  const h = rows.length,
    w = rows[0].length,
    pad = 5
  const c = makeCanvas(w + pad * 2, h + 2)
  const g = ctx2d(c)
  const pal = paletteOf(jacket)
  const dots = []
  rows.forEach((row, y) => {
    const shift = Math.round((lean * (h - 1 - y)) / (h - 1))
    ;[...(flip ? [...row].reverse() : row)].forEach((ch, x) => ch !== '.' && dots.push([x + pad + shift, y + 1, pal[ch]]))
  })
  for (const [x, y] of dots) R(g, x - 1, y, 3, 1, OUTLINE), R(g, x, y - 1, 1, 3, OUTLINE)
  for (const [x, y, col] of dots) R(g, x, y, 1, 1, col)
  c.cx = pad + (w >> 1)
  if (made.size > 400) made.clear()
  made.set(key, c)
  return c
}
// The same body, lying across the snow as a shadow.
const shades = new Map()
function shadeOf(sprite) {
  if (shades.has(sprite)) return shades.get(sprite)
  const src = ctx2d(sprite).getImageData(0, 0, sprite.width, sprite.height).data
  const c = makeCanvas(sprite.width + sprite.height, sprite.height)
  const g = ctx2d(c)
  const seen = new Set()
  for (let y = 0; y < sprite.height; y++)
    for (let x = 0; x < sprite.width; x++) {
      if (!src[(y * sprite.width + x) * 4 + 3]) continue
      const up = sprite.height - 2 - y
      const sx = Math.round(x + up * 0.95),
        sy = Math.max(0, Math.round(up * 0.38))
      if (seen.has(sx + ',' + sy)) continue
      seen.add(sx + ',' + sy)
      R(g, sx, sy, 1, 1, 'rgba(52, 74, 140, 0.4)')
    }
  if (shades.size > 400) shades.clear()
  shades.set(sprite, c)
  return c
}

function line(g, x0, y0, x1, y1, color) {
  const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))))
  for (let i = 0; i <= n; i++) R(g, Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), 1, 1, color)
}
function skis(g, x, y, hx, hy, spread, tips, jacket) {
  const px = -hy,
    py = hx
  for (const side of [-1, 1]) {
    const bx = x - hx * 5 + px * side * spread,
      by = y - hy * 5 + py * side * spread,
      fx = x + hx * 7 + px * side * tips,
      fy = y + hy * 7 + py * side * tips
    line(g, bx, by, fx, fy, OUTLINE)
    line(g, fx - hx * 1.5, fy - hy * 1.5, fx, fy, jacket)
  }
}

// How they look at this moment. `sk` is a run, or anything with its x, y, hx, hy,
// lean, s, stance, down, air and airT. `doing` is 'wobble' or 'cheer' when that's
// what the moment calls for.
export function drawSkier(g, sk, jacket, now, { doing = null, still = false } = {}) {
  const x = Math.round(sk.x),
    y = Math.round(sk.y)
  if (sk.down > 0) return drawDown(g, sk, x, y, jacket, now, still)
  const up = sk.air > 0 ? Math.round(Math.sin(Math.PI * (1 - sk.air / sk.airT)) * sk.airT * 0.4) + 1 : 0
  const plough = sk.stance === 2,
    tuck = sk.stance === 1
  const side = Math.abs(sk.hx) > 0.62
  // Hard on the edges, they lean right over. In a skid they lean back from it.
  const hard = Math.min(3, Math.round(Math.abs(sk.lean) * 34 * Math.min(1.2, sk.s)))
  let lean = (sk.lean > 0 ? -1 : 1) * hard
  let pose = up ? 'air' : plough ? 'plough' : tuck ? (side ? 'sideTuck' : 'tuck') : side ? 'sideStand' : 'stand'
  let flip = side && sk.hx < 0
  if (doing === 'cheer') pose = 'cheer'
  if (doing === 'wobble') {
    const beat = still ? 0 : Math.floor(now * 14) % 2
    pose = side ? 'sideWobble' : 'wobble'
    lean = beat ? 3 : -3
    flip = side ? flip : !!beat
  }
  const b = body(MAPS[pose], jacket, lean, flip)
  // In the air the shadow stays on the snow, out to one side.
  g.drawImage(shadeOf(b), x - b.cx + up, y + (up >> 1))
  if (doing === 'cheer') skis(g, x, y + 1, 1, 0, 1, 1, jacket)
  else skis(g, x, y - up, sk.hx, sk.hy, plough ? 4 : 1.7, plough ? 0.6 : 1.7, jacket)
  g.drawImage(b, x - b.cx, y - up - b.height + 2)
  if (tuck && !up && !doing) {
    // Poles tucked under the arms, pointing back.
    const px = -sk.hy,
      py = sk.hx
    for (const s of [-1, 1]) line(g, x + px * s * 4, y - 3 + py * s * 4, x + px * s * 5 - sk.hx * 4, y - 3 + py * s * 5 - sk.hy * 4, '#5e6878')
  }
}

// A fall, start to finish: tumble, sit there a moment, get up. `down` counts the
// ticks left, from 45.
function drawDown(g, sk, x, y, jacket, now, still) {
  const left = sk.down
  if (left > 32 && !still) {
    const turn = Math.floor((45 - left) / 3) % 4
    const b = body(TUMBLE, jacket, 0)
    g.drawImage(shadeOf(b), x - b.cx, y - 1)
    g.save()
    g.translate(x, y - 4)
    g.rotate((turn * Math.PI) / 2)
    g.drawImage(b, -b.cx, -(b.height >> 1))
    g.restore()
    line(g, x - 8, y - 3 - turn, x - 3, y + 2 - turn, OUTLINE)
    line(g, x + 4, y + turn - 3, x + 9, y - 5 + turn, OUTLINE)
    return
  }
  const rising = left <= 9
  const b = body(MAPS[rising ? 'plough' : 'sat'], jacket, 0)
  g.drawImage(shadeOf(b), x - b.cx, y)
  if (rising) skis(g, x, y, 0, 1, 1.2, 1.2, jacket)
  else {
    // A ski each way.
    line(g, x - 7, y + 2, x - 1, y - 1, OUTLINE)
    line(g, x + 2, y + 1, x + 8, y - 2, OUTLINE)
  }
  g.drawImage(b, x - b.cx, y - b.height + 2)
  if (rising) return
  // Seeing stars.
  for (let k = 0; k < 3; k++) {
    const a = (still ? 0.6 : now * 5) + (k * Math.PI * 2) / 3
    const sx = Math.round(x + Math.cos(a) * 6),
      sy = Math.round(y - 9 + Math.sin(a) * 2)
    R(g, sx - 1, sy, 3, 1, '#ffb800')
    R(g, sx, sy - 1, 1, 3, '#ffb800')
    R(g, sx, sy, 1, 1, '#fff6c8')
  }
}
