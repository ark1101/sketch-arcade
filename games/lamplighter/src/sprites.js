// The ones who are up at night: the lamplighter, the cat on the roof and the
// birds at first light. Each frame is drawn once, from the maps below, and kept.
import { makeCanvas, ctx2d, R } from './pixel.js'

const COATS = {
  k: '#07060d',
  H: '#3a3354', // her hat
  h: '#6a6290',
  B: '#e2b44c', // its band, and her buttons
  F: '#f3cba4', // face
  f: '#d79f78',
  e: '#1a1226',
  R: '#7a4428', // hair
  S: '#f6efdc', // scarf
  s: '#cdbf9e',
  C: '#d9543f', // coat
  c: '#f0785a',
  D: '#96323a',
  L: '#38304f',
  b: '#1c1526',
}

const HAT = ['....kkkkk....', '....kHhHk....', '....kHHHk....', '....kBBBk....', '..kkkkkkkkk..']
const VIEWS = {
  side: [...HAT, '...kRFFFFk...', '...kRFFeFk...', '...kkfFFk....', '..kSSSSSSk...', '.kSsDCCCck...', '.kSkDCCBcckk.', '..kDDCCCCCFFk', '..kDCCCBckkk.', '..kDCCCCCck..', '..kDCCCBcck..', '.kDDCCCCCcck.', '.kkkkkkkkkkk.'],
  down: [...HAT, '...kFFFFFk...', '...kFeFeFk...', '...kkfFfkk...', '..kSSSSSSSk..', '.kCkDSSScCkk.', '.kCkDCBCcCFFk', '.kCkDCCCckkk.', '.kFkDCBCck...', '..kkDCCCck...', '...kDCBCck...', '..kDDCCCcck..', '..kkkkkkkkk..'],
  up: [...HAT, '...kRRRRRk...', '...kRRRRRk...', '...kkRRRkk...', '..kSSSSSSSk..', '.kCkDCsSCCkk.', '.kCkDCsSCCFFk', '.kCkDCsSCkkk.', '.kFkDCCCCk...', '..kkDCDCCk...', '...kDCDCCk...', '..kDDCDCCck..', '..kkkkkkkkk..'],
  // Arms out, back to the wind, coat streaming.
  brace: [...HAT, '...kFFFFFk...', '...kFeFeFk...', '...kkfFfkk...', 'kkkSSSSSSSkkk', 'kFCCDSSScCCFk', 'kkkkDCBCckkkk', '...kDCCCck...', '...kDCBCck...', '..kDDCCCcck..', '..kDCCBCCck..', '.kDDCCCCCcck.', '.kkkkkkkkkkk.'],
}
// Two steps and a stand, for whichever way she faces.
const LEGS = [
  ['...kLLkLLk...', '...kbbkbbk...'],
  ['..kLLk.kLLk..', '..kbbk.kbbk..'],
  ['....kLLLk....', '....kbbbk....'],
]
const W = 13,
  H = 19

const frames = new Map()
function frame(key, rows, colours, flip) {
  const id = key + (flip ? '<' : '')
  if (frames.has(id)) return frames.get(id)
  const c = makeCanvas(rows[0].length, rows.length)
  const g = ctx2d(c)
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) if (row[x] !== '.') R(g, flip ? row.length - 1 - x : x, y, 1, 1, colours[row[x]])
  })
  frames.set(id, c)
  return c
}

// Bresenham, for the pole.
function line(g, x0, y0, x1, y1, colour, w = 1) {
  const dx = Math.abs(x1 - x0),
    dy = -Math.abs(y1 - y0),
    sx = x0 < x1 ? 1 : -1,
    sy = y0 < y1 ? 1 : -1
  let e = dx + dy
  for (;;) {
    R(g, x0, y0, w, w, colour)
    if (x0 === x1 && y0 === y1) return
    const e2 = 2 * e
    if (e2 >= dy) e += dy, (x0 += sx)
    if (e2 <= dx) e += dx, (y0 += sy)
  }
}

// Her, standing on (x, y), the middle of her tile. `way` is n, e, s or w; `step`
// is 0 standing or 1 to 4 through a stride. `to` is where the pole is reaching,
// or null to hold it up. Returns where its flame is.
export function lamplighter(g, x, y, { way = 's', step = 0, t = 0, brace = false, to = null } = {}) {
  x = Math.round(x)
  y = Math.round(y)
  const view = brace ? 'brace' : way === 'n' ? 'up' : way === 's' ? 'down' : 'side'
  const flip = way === 'w'
  const legs = step ? [1, 2, 1, 2][(step - 1) % 4] : 0
  const lift = step && legs === 2 ? 1 : 0
  const left = x - 6,
    top = y + 11 - H - lift
  R(g, x - 6, y + 10, 13, 2, 'rgba(7,6,13,0.5)')
  R(g, x - 4, y + 9, 9, 4, 'rgba(7,6,13,0.4)')
  const hand = [x + (flip ? -5 : 5), top + 11]
  const rest = [x + (flip ? -9 : 9), top - 1 - (step ? legs % 2 : 0)]
  const tip = to ? [Math.round(to[0]), Math.round(to[1])] : rest
  const pole = () => {
    line(g, hand[0] - 1, hand[1] - 1, tip[0] - 1, tip[1] - 1, COATS.k, 3)
    line(g, hand[0], hand[1], tip[0], tip[1], '#d3a566')
  }
  if (view === 'up' && !to) pole()
  g.drawImage(frame(view + legs, [...VIEWS[view], ...LEGS[legs]], COATS, flip), left, top)
  if (view !== 'up' || to) pole()
  // The flame at the end of it.
  const f = Math.floor(t * 9) % 3
  R(g, tip[0] - 2, tip[1] - 3, 5, 5, COATS.k)
  R(g, tip[0] - 1, tip[1] - 2, 3, 3, '#ff9a3c')
  R(g, tip[0] - (f === 1 ? 1 : 0), tip[1] - 3 - (f === 2 ? 1 : 0), 1 + (f % 2), 3, '#ffe28a')
  R(g, tip[0], tip[1] - 1, 1, 1, '#ffffff')
  return tip
}
export const SHE = { w: W, h: H }

// ---------- the cat ----------

const FUR = { k: '#07060d', o: '#e8a25a', O: '#ffc988', w: '#fff1d8', e: '#7cf5c4' }
const CAT = {
  asleep: ['..........', '.kk.......', 'kokkkkkk..', 'kooOOOook.', 'kwoOooOok.', '.kkkkkkkk.'],
  sit: ['..k.k.....', '.kokok....', '.koook....', '.kekek....', '.kwwok....', '..kOook...', '..kwook...', '..kkkkk...'],
}
// Curled up in the dark, and up to look when the street below it is lit.
export function cat(g, x, y, awake, t) {
  const rows = awake ? CAT.sit : CAT.asleep
  const blink = awake && Math.floor(t * 4) % 17 === 0
  g.drawImage(frame(awake ? (blink ? 'cat-blink' : 'cat-up') : 'cat', rows, blink ? { ...FUR, e: FUR.k } : awake ? FUR : { ...FUR, o: '#7a5238', O: '#966a48', w: '#a08468' }), x - 4, y - rows.length)
  if (!awake) return
  const s = [0, 1, 2, 1][Math.floor(t * 2.5) % 4]
  R(g, x + 3, y - 2, 3, 2, FUR.k)
  R(g, x + 5, y - 5 - s, 3, 5 + s, FUR.k)
  R(g, x + 3, y - 2, 3, 1, FUR.o)
  R(g, x + 6, y - 4 - s, 1, 3 + s, FUR.o)
}

const WINGS = [['k...k', '.k.k.', '..k..'], ['.....', 'kk.kk', '..k..']]
export function bird(g, x, y, t) {
  g.drawImage(frame('bird' + (Math.floor(t * 7) % 2), WINGS[Math.floor(t * 7) % 2], { k: '#2a1c3a' }, false), Math.round(x), Math.round(y))
}
