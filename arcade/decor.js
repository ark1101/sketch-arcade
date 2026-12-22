// What gives each cabinet its own character: a little figure on the roof, art
// down the sides of the coin door, and the neon shapes on the wall behind.
import { INK, R, P, makeCanvas, ctx2d, h3, dither, sprite, shade } from './pixel.js'

// ---------- roof toppers ----------

// One or more frames of up to 7 rows (the arrow and the ticker sit just above).
// `rate` is frames a second.
const TOPPERS = {
  'frame-job': {
    pal: { g: '#e2b44c', G: '#a87a24', s: '#4f7fb8', S: '#7fb0dc', m: '#fff2b0', h: '#4f9a55', H: '#2f6b46' },
    frames: [['ggggggggggggG', 'gssssssssssmG', 'gsssshssssssG', 'gSSShhhSShSSG', 'gSShhHhhhhhSG', 'ghhhHHHhhHHhG', 'GGGGGGGGGGGGG']],
  },
  firebreak: {
    rate: 6,
    pal: { r: '#ff5d3c', o: '#ff9a3c', y: '#ffe07a' },
    frames: [
      ['.....r.......', '.r...rr...r..', '.rr.rror..rr.', 'rror.rooor.or', 'royorooyoorro', 'rooyooyyyooyo', '.ooyyyyyyyyo.'],
      ['.......r.....', '..r...rr.r...', 'r.rr.roorr..r', 'rrooroooorr.r', 'orooyooyoorro', 'oyoyyyoyyooor', '.oyyyyyyyyoo.'],
      ['....r........', '...rr..r..r..', '.r.ror.rr.rr.', '.rrooorroor.r', 'rooyooooyorro', 'oyooyyyoyyoyo', '.oyyyyyyyyyo.'],
    ],
  },
  snowplow: {
    rate: 3,
    pal: { a: '#ff9a2c', A: '#b85c14', w: '#fff2c0', k: '#3a3f52', K: '#5a6078', l: 'rgba(255,200,90,0.55)' },
    frames: [
      ['.............', 'll..aaaaa....', '...awwaaaA...', 'll.awwaaaA...', '...awaaaaA...', '..KKKKKKKKK..', '.kkkkkkkkkkk.'],
      ['......l......', '....aaaaa....', '...aawwwaA...', '...aawwwaA...', '...aaawaaA...', '..KKKKKKKKK..', '.kkkkkkkkkkk.'],
      ['.............', '....aaaaa..ll', '...aaaawwA...', '...aaaawwA.ll', '...aaaaawA...', '..KKKKKKKKK..', '.kkkkkkkkkkk.'],
      ['.............', '....aaaaa....', '...aaaaaaA...', '...aAAAaaA...', '...aaaaaaA...', '..KKKKKKKKK..', '.kkkkkkkkkkk.'],
    ],
  },
  herd: {
    rate: 1.4,
    pal: { w: '#f6f3ea', W: '#cfc8b8', k: '#2a2433', e: '#ffffff', g: '#6fc45a' },
    frames: [
      ['...www.ww....', '.wwwwwwwww...', '.wwwwwwwkkkk.', 'wwwwwwwwkekk.', '.WwwWwwwWkk..', '..WWWWWWW....', '..k.k..k.k...'],
      ['...www.ww....', '.wwwwwwwww...', '.wwwwwwwwkkk.', 'wwwwwwwwkkkk.', '.WwwWwwwkekk.', '..WWWWWWWkk..', '..k.k..k.k.g.'],
    ],
  },
  downhill: {
    pal: { w: '#ffffff', b: '#8fb4e0', B: '#5f86bc', r: '#ff5d6c', k: '#3a4256' },
    frames: [['.....w...r...', '....www..rr..', '...wwwbw.k...', '..bwwbwwwk...', '..bbwbbwwbw..', '.bbbBbbbwbbB.', 'bbbBBbbbbbBBB']],
  },
  'ant-trail': {
    rate: 4,
    pal: { a: '#c8503c', A: '#8a2f2a', k: '#4a1a1c', e: '#ffffff', g: '#7fcf5a', G: '#5fae45' },
    frames: [
      ['.....ggg..k..', '....gggGgk...', '.aa.gGg..aa..', 'aaAaaaAaaaea.', 'AAAA.AA..aaa.', '..k.k.k.k....', '.k..k..k.k...'],
      ['.....ggg...k.', '....gggGg.k..', '.aa.gGg..aa..', 'aaAaaaAaaaea.', 'AAAA.AA..aaa.', '..k..k.kk....', '..k.k..k..k..'],
    ],
  },
  'tide-moat': {
    rate: 2,
    pal: { s: '#e8c98a', S: '#c49a58', d: '#7a5a34', r: '#ff5d6c', k: '#6b4426' },
    frames: [
      ['......krrr...', '......krr....', 's.s..sksk..s.', 'sSs..sssss.sS', 'sssssssSsssss', 'sSsssSddsssSs', 'sssSssddssSss'],
      ['......krr....', '......krrr...', 's.s..sksk..s.', 'sSs..sssss.sS', 'sssssssSsssss', 'sSsssSddsssSs', 'sssSssddssSss'],
    ],
  },
  minnow: {
    rate: 3,
    pal: { o: '#ff9a3c', O: '#d86a1c', w: '#fff2d8', k: INK, y: '#ffd36b' },
    frames: [
      ['.....yyy.....', 'o...ooooooo..', 'oo.oowoooooo.', '.ooOowooooko.', 'oo.OowooooooO', 'o...Ooooooo..', '......yy.....'],
      ['.....yyy.....', '.o..ooooooo..', '.oooowoooooo.', '.ooOowooooko.', '.ooOowooooooO', '.o..Ooooooo..', '.....yy......'],
    ],
  },
  lamplighter: {
    rate: 2,
    pal: { k: '#3a4160', K: '#59638a', y: '#ffd36b', w: '#fff6cf', o: '#f4a640', l: 'rgba(255,211,107,0.4)' },
    frames: [
      ['.....KKK.....', '....KkkkK....', '.l..kywyk..l.', 'l.l.kwwwk.l.l', '.l..kywyk..l.', '....KoooK....', '..KKkkkkkKK..'],
      ['.....KKK.....', '....KkkkK....', '....kywyk....', '.ll.kywyk.ll.', '....kywyk....', '....KoooK....', '..KKkkkkkKK..'],
    ],
  },
  floodlight: {
    rate: 1.2,
    pal: { k: '#4a5270', K: '#7480a4', w: '#fffbe0', y: '#ffe07a', l: 'rgba(255,248,200,0.45)' },
    frames: [
      ['l..l.........', '.lwwKkk......', '.wwwyKkk.....', 'l.wwyKkkk....', '....yKkk.....', '......kk.....', '...kkkkkkk...'],
      ['...l.l.l.....', '....wwww.....', '...wwwwww....', '...yyyyyy....', '...KKKKKK....', '.....kk......', '...kkkkkkk...'],
      ['.........l..l', '......kkKwwl.', '.....kkKywww.', '....kkkKyww.l', '.....kkKy....', '.....kk......', '...kkkkkkk...'],
      ['...l.l.l.....', '....wwww.....', '...wwwwww....', '...yyyyyy....', '...KKKKKK....', '.....kk......', '...kkkkkkk...'],
    ],
  },
}
export const TOPPER = { w: 13, h: 7 }
export const topperRows = (id) => TOPPERS[id]?.frames || []

const topperArt = new Map()
export function drawTopper(g, id, x, y, t, still) {
  const top = TOPPERS[id]
  if (!top) return
  let art = topperArt.get(id)
  if (!art) topperArt.set(id, (art = top.frames.map((rows) => sprite(rows, top.pal))))
  g.drawImage(art[still || !top.rate ? 0 : Math.floor(t * top.rate) % art.length], x, y)
}

// ---------- side art ----------

// A pattern for the lower body: the colour at (x, y) in a w x h panel, or null
// to leave the cabinet showing. `lo` and `hi` are quiet versions of the
// cabinet's own colours.
const SIDE_ART = {
  // A gallery wall of little frames.
  'frame-job': (x, y, w, h, lo, hi) => (x % 8 < 6 && y % 9 < 7 ? (x % 8 === 0 || x % 8 === 5 || y % 9 === 0 || y % 9 === 6 ? hi : lo) : null),
  firebreak: (x, y, w, h, lo, hi) => {
    const top = h - 6 - Math.abs(Math.sin(x * 0.55)) * 9 - h3(x, 6) * 5
    return y > top + 6 ? hi : y > top ? lo : null
  },
  snowplow: (x, y, w, h, lo, hi) => ((x + y) % 10 < 5 ? lo : (x + y) % 10 === 5 ? hi : null),
  herd: (x, y, w, h, lo, hi) => {
    const hill = h * 0.5 + Math.sin(x * 0.22) * 4,
      near = h * 0.72 + Math.sin(x * 0.17 + 2) * 3
    return y > near ? hi : y > hill ? lo : null
  },
  downhill: (x, y, w, h, lo, hi) => {
    // Pines on a slope.
    const ground = h - 5 - x * 0.12
    if (y > ground) return hi
    const k = ((x + 3) % 9) - 4
    return y > ground - 11 && Math.abs(k) <= ((y - ground + 11) % 5) * 0.6 + 0.8 ? lo : null
  },
  'ant-trail': (x, y, w, h, lo, hi) => {
    const d = Math.abs(y - (h / 2 + Math.sin(x * 0.28) * 8))
    return d < 1 ? (x % 4 < 2 ? hi : null) : d < 4 ? lo : null
  },
  'tide-moat': (x, y, w, h, lo, hi) => {
    const v = (y + Math.round(Math.sin(x * 0.5) * 1.6) + 40) % 8
    return y < 5 ? null : v === 0 ? hi : v < 4 ? lo : null
  },
  minnow: (x, y, w, h, lo, hi) => {
    for (let k = 0; k < 13; k++) {
      const r = 1 + h3(k, 3) * 2.6,
        d = Math.hypot(x - h3(k, 1) * w, y - h3(k, 2) * h)
      if (Math.abs(d - r) < 0.55) return hi
      if (d < r) return lo
    }
    return null
  },
  lamplighter: (x, y, w, h, lo, hi) => {
    const px = x % 6 === 0 || (y % 5 === 0 && y > 3)
    if (y > h * 0.62) return px ? null : lo
    return h3(x, y, 7) < 0.05 ? hi : null
  },
  floodlight: (x, y, w, h, lo, hi) => {
    const b = Math.floor(x / 6),
      top = h - 6 - h3(b, 4) * 16
    if (y < top) return null
    return x % 3 === 1 && (h - y) % 4 === 2 && h3(x, y) < 0.6 ? hi : lo
  },
}
export function paintSideArt(g, item, x0, y0, w, h) {
  const art = SIDE_ART[item.id]
  if (!art) return
  const lo = shade(item.side, -0.05),
    hi = shade(item.color, -0.42)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = art(x, y, w, h, lo, hi)
      if (c) P(g, x0 + x, y0 + y, c)
    }
}

// ---------- neon on the wall ----------

// Tubes in the sign's two colours (a and b), so re-gassing the sign changes
// these as well.
const NEON_ART = [
  // A joystick.
  ['....aaaaa....', '...a.....a...', '...a.....a...', '...a.....a...', '....aaaaa....', '......b......', '......b......', '......b......', '..bbbbbbbbb..', '.b.........b.', '.b.........b.', '.bbbbbbbbbbb.'],
  // Something from space.
  ['..b.......b..', '...b.....b...', '..aaaaaaaaa..', '.a.........a.', 'a..bb...bb..a', 'a..bb...bb..a', 'a...........a', 'a.aaaaaaaaa.a', 'a.a.......a.a', '...aaa.aaa...'],
  // A token.
  ['....aaaaa....', '..aa.....aa..', '.a....b....a.', '.a...bb....a.', 'a.....b.....a', 'a.....b.....a', 'a.....b.....a', '.a....b....a.', '.a...bbb...a.', '..aa.....aa..', '....aaaaa....'],
  // A heart, for one more go.
  ['..aaa...aaa..', '.a...a.a...a.', 'a.....a.....a', 'a..bb.......a', 'a..b........a', 'a...........a', '.a.........a.', '..a.......a..', '...a.....a...', '....a...a....', '.....a.a.....', '......a......'],
]
export const WALL_NEON = { every: 192, first: 288, count: NEON_ART.length, size: 34 }
const tubes = new Map()
// One shape at double size with its halo baked in, or switched off.
function neonShape(k, a, b, on) {
  const key = k + a + b + on
  let c = tubes.get(key)
  if (c) return c
  const rows = NEON_ART[k]
  const w = rows[0].length * 2 + 8,
    h = rows.length * 2 + 8
  c = makeCanvas(w, h)
  const g = ctx2d(c)
  const plot = (pal, dx, dy) => g.drawImage(sprite(rows, pal), 4 + dx, 4 + dy, w - 8, h - 8)
  if (on) {
    g.globalAlpha = 0.16
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-3, 0], [3, 0], [0, -3], [0, 3]]) plot({ a, b }, dx, dy)
    g.globalAlpha = 1
    plot({ a, b }, 0, 0)
    g.globalAlpha = 0.45
    g.drawImage(sprite(rows, { a: '#ffffff', b: '#ffffff' }), 0, 0, rows[0].length, rows.length, 4, 4, w - 8, h - 8)
    g.globalAlpha = 0.6
    plot({ a, b }, 0, 0)
    g.globalAlpha = 1
  } else plot({ a: '#3a2340', b: '#3a2340' }, 0, 0)
  tubes.set(key, c)
  return c
}
// Between the track lights, over the ticker, when there's wall to spare.
export function drawWallNeon(g, [a, b], wallX, AW, bottom, t, flick, still) {
  if (bottom < 58) return
  const cy = Math.round((25 + bottom) / 2)
  for (let k = Math.max(0, Math.floor((wallX - WALL_NEON.first - 30) / WALL_NEON.every)); WALL_NEON.first + k * WALL_NEON.every - wallX < AW + 30; k++) {
    // A tube stutters now and then.
    const n = Math.floor(t * 9)
    const off = (flick > 0 && h3(k, n) < 0.4) || (!still && h3(k, Math.floor(t / 7), 5) < 0.2 && t % 7 < 0.5 && n % 2 === 0)
    const c = neonShape(k % NEON_ART.length, k % 2 ? b : a, k % 2 ? a : b, !off)
    g.drawImage(c, Math.round(WALL_NEON.first + k * WALL_NEON.every - wallX - c.width / 2), cy - (c.height >> 1))
  }
}

// ---------- light ----------

const glows = new Map()
// Light from a machine, dithered: a pool on the carpet in front of it (`deep`
// px down from the wall) or a halo on the wall behind its marquee.
export function pool(color, w, deep) {
  const key = 'p' + color + w + ':' + deep
  let c = glows.get(key)
  if (c) return c
  c = makeCanvas(w, deep)
  const g = ctx2d(c)
  for (let y = 0; y < deep; y++)
    for (let x = 0; x < w; x++) {
      const d = Math.hypot((x - w / 2 + 0.5) / (w / 2 - y * 0.25), (y + 1) / deep)
      if (d >= 1) continue
      const k = (1 - d) * 0.95
      if (dither(x, y) < k) P(g, x, y, color + '4a')
      if (dither(x + 2, y + 1) < k - 0.45) P(g, x, y, color + '38')
    }
  glows.set(key, c)
  return c
}
export function halo(color, w, h) {
  const key = 'h' + color + w + ':' + h
  let c = glows.get(key)
  if (c) return c
  c = makeCanvas(w, h)
  const g = ctx2d(c)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const d = Math.hypot((x - w / 2 + 0.5) / (w / 2), (y - h * 0.4) / (h * (y < h * 0.4 ? 0.4 : 0.6)))
      if (d < 1 && dither(x, y) < (1 - d) * 0.9) P(g, x, y, color + '2e')
    }
  glows.set(key, c)
  return c
}
