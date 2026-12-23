// The little things on the beach: the builder of the castle, the crab, gulls,
// flags, the bucket and spade, and the badges the plan puts up.
import { R, hashStr, makeCanvas, ctx2d } from './pixel.js'
import { PAL } from './paint.js'

// ---------- the builder ----------

// h hair, s skin, e eyes, t top, u its shade, p shorts, k a mouth.
const POSES = {
  stand: ['..hhh..', '.hhhhh.', '.hsssh.', '.sesse.', '..sss..', '.ttttu.', 'sttttus', 's.ttu.s', '..ppp..', '..p.p..', '..s.s..'],
  look: ['..hhh..', '.hhhhh.', '.hsssh.', '.sesse.', '..sss..', '.ttttu.', '.sttts.', '..ssu..', '..ppp..', '..p.p..', '..s.s..'],
  fret: ['..hhh..', 'shhhhhs', 'shsssht', 'tsesset', '.tsks..', '..tttu.', '..tttu.', '..ttu..', '..ppp..', '..p.p..', '..s.s..'],
  cheer: ['s.hhh.s', 'shhhhhs', 't.sss.t', 'tsesset', '.tsks..', '..tttu.', '..tttu.', '..ttu..', '..ppp..', '..p.p..', '..s.s..'],
  sad: ['.......', '.......', '.......', '.......', '..hhh..', '.hhhhh.', '.hhhhh.', '.tssst.', 'sttttus', 'spppps.', '.ss.ss.'],
}
const HAIR = ['#5b3420', '#2f2230', '#c9772e', '#8c5a2b', '#e8c25a'],
  SKIN = ['#f3c69a', '#c98d5c', '#8a5836', '#e0a876'],
  TOP = [
    ['#e4503f', '#a8322a'],
    ['#7a5cc7', '#523b94'],
    ['#2f9d6b', '#1f6d4a'],
    ['#f08a4b', '#c45f2a'],
    ['#d64f8a', '#9a3463'],
  ]
// Everyone keeps the same hair and top from day to day.
export function looks(name) {
  const h = hashStr('builder:' + name)
  const [t, u] = TOP[(h >>> 7) % TOP.length]
  return { h: HAIR[h % HAIR.length], s: SKIN[(h >>> 3) % SKIN.length], e: PAL.ink, k: '#7a2a24', t, u, p: '#3a4f86' }
}
const cast = new Map()
export function builder(name, pose) {
  const key = name + pose
  if (cast.has(key)) return cast.get(key)
  const dye = looks(name)
  const c = makeCanvas(9, 13)
  const g = ctx2d(c)
  const rows = POSES[pose]
  // A dark edge, so small people show up on pale sand.
  rows.forEach((row, y) => [...row].forEach((ch, x) => ch !== '.' && R(g, x, y, 3, 3, 'rgba(58, 36, 22, 0.85)')))
  rows.forEach((row, y) => [...row].forEach((ch, x) => ch !== '.' && R(g, x + 1, y + 1, 1, 1, dye[ch])))
  cast.set(key, c)
  return c
}

// ---------- flags ----------

// A pole at (x, y) and a pennant in two shades, its tail up or down with the wind.
export function flag(g, x, y, tall, [color, dark], flap, big) {
  R(g, x, y - tall, 1, tall + 1, PAL.fenceD)
  const w = big ? 7 : 4
  for (let k = 0; k < w; k++) {
    const h = big ? Math.max(1, 5 - Math.floor(k / 2)) : 3 - Math.floor(k / 1.5)
    const dy = k > w / 2 ? flap : 0
    R(g, x + 1 + k, y - tall + dy + (big ? Math.floor(k / 4) : Math.floor(k / 3)), 1, h, k > w - 3 ? dark : color)
  }
}

// ---------- animals ----------

// A crab going sideways, claws up.
export function crab(g, x, y, step) {
  R(g, x - 4, y + 2, 9, 1, 'rgba(60, 30, 20, 0.28)')
  for (const s of [-1, 1]) {
    R(g, x + s * 3, y + (step ? 0 : 1), 1, 1, '#b8402c')
    R(g, x + s * 4, y + (step ? 1 : 0), 1, 1, '#b8402c')
    R(g, x + s * 4 - (s < 0 ? 1 : 0), y - 3 - (step ? 1 : 0), 2, 2, '#e2563e')
    R(g, x + s * 3, y - 1, 1, 1, '#b8402c')
  }
  R(g, x - 2, y - 1, 5, 3, '#e2563e')
  R(g, x - 1, y - 2, 3, 1, '#f07a5c')
  R(g, x - 2, y + 1, 5, 1, '#b8402c')
  R(g, x - 1, y - 2, 1, 1, PAL.ink)
  R(g, x + 1, y - 2, 1, 1, PAL.ink)
}

// A gull from above, wings up or down.
export function gull(g, x, y, up) {
  R(g, x - 3, y + 14, 7, 1, 'rgba(60, 40, 20, 0.16)') // its shadow, a way below
  R(g, x - 1, y, 3, 2, '#ffffff')
  R(g, x + 2, y + 1, 1, 1, '#f08a4b')
  if (up) {
    for (const s of [-1, 1]) R(g, x + s * 2, y - 1, 1, 1, '#ffffff'), R(g, x + s * 3, y - 2, 1, 1, '#e9eef4'), R(g, x + s * 4, y - 3, 1, 1, '#5f6a7a')
  } else for (const s of [-1, 1]) R(g, x + s * 2, y, 1, 1, '#ffffff'), R(g, x + s * 3, y + 1, 1, 1, '#e9eef4'), R(g, x + s * 4, y + 1, 1, 1, '#5f6a7a')
}

// ---------- the plan's marks ----------

// A warning triangle: something is going to reach the castle here.
const WARN = ['....#....', '...#o#...', '...#o#...', '..#oko#..', '..#oko#..', '.#ookoo#.', '.#ooooo#.', '#oookooo#', '#########']
export function warn(g, x, y) {
  WARN.forEach((row, j) => [...row].forEach((ch, i) => ch !== '.' && R(g, x - 4 + i, y - 4 + j, 1, 1, ch === 'o' ? '#ffd23c' : PAL.ink)))
}

// The spade, stood in the sand with its blade at (x, y): the keyboard's cursor.
export function spadeAt(g, x, y) {
  for (const [dx, dy, w, h] of [[-3, -5, 7, 7], [-1, -14, 3, 10], [-3, -16, 7, 4]]) R(g, x + dx, y + dy, w, h, 'rgba(7, 6, 13, 0.75)')
  R(g, x, y - 13, 1, 9, '#d9a066')
  R(g, x - 2, y - 15, 5, 2, '#9a6a3f')
  R(g, x - 2, y - 4, 5, 3, '#5bb2ea')
  R(g, x - 1, y - 1, 3, 1, '#5bb2ea')
  R(g, x - 2, y - 4, 1, 3, '#2a6fa0')
  R(g, x, y, 1, 1, '#2a6fa0')
}
