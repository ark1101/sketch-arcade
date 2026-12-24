// The flock and the dog, drawn from the side, the front and the back. Each
// picture is a few rows of letters; an outline is added round it so a white
// sheep and a black dog both stand out from the grass. Sprites are made once
// and kept.
import { makeCanvas, ctx2d } from './pixel.js'

// Ways to face. 'left' is 'right' in the mirror.
export const FACES = ['up', 'right', 'down', 'left'] // in the order of the dog's `dir`

const INKS = {
  // white wool
  W: '#fdfaf0',
  c: '#ffffff',
  w: '#dcd6c4',
  v: '#b9b29e',
  F: '#3b3039',
  E: '#64525c',
  L: '#3b3039',
  K: '#fdfaf0', // an eye
}
const BLACK = {
  // the black sheep: dark wool that still catches the light
  W: '#4a4352',
  c: '#5d5568',
  w: '#332d39',
  v: '#241f2a',
  F: '#241f2a',
  E: '#8b8098',
  L: '#241f2a',
  K: '#ffd25c',
}
const COLLIE = {
  B: '#2c2733',
  b: '#49424f',
  W: '#fdfaf0',
  w: '#d8d3cf',
  R: '#e2483d', // her collar
  T: '#f0838c', // tongue
  K: '#ffd25c', // eyes
  N: '#17131b',
}

const SIDE = {
  // Legs are added under the body: standing, then a stride in four parts.
  body: [
    '..WcWWcW.....',
    '.WcWWcWWWE...',
    'WWWWcWWcWFFF.',
    'WcWWWWWWWFKFF',
    'WWwWWwWWwFFF.',
    '.vwwwwwwv....',
  ],
  graze: [
    '..WcWWcW.....',
    '.WcWWcWWW....',
    'WWWWcWWcWW...',
    'WcWWWWWWWEF..',
    'WWwWWwWWwFFF.',
    '.vwwwwwwvFKF.',
  ],
  chew: [
    '..WcWWcW.....',
    '.WcWWcWWW....',
    'WWWWcWWcWW...',
    'WcWWWWWWWEF..',
    'WWwWWwWWwFKF.',
    '.vwwwwwwv.FFF',
  ],
  legs: [
    ['..L.L..L.L...', '..L.L..L.L...'],
    ['.L..L..L..L..', 'L...L..L...L.'],
    ['..L..LL..L...', '..L..LL..L...'],
    ['...LL...LL...', '...LL...LL...'],
    ['..L..LL..L...', '.L...L.L..L..'],
  ],
  lie: ['..WcWWcW.....', '.WcWWcWWWE...', 'WWWWcWWcWFFF.', 'WWwWWwWWwFKFF', 'vwwwwwwwwvF..'],
}
const DOWN = {
  body: ['..WWWWW..', '.WWWWWWW.', 'WWEFFFEWW', 'WWFKFKFWW', 'WWWFFFWWW', 'wWWFFFWWw', '.vwwwwwv.'],
  graze: ['..WWWWW..', '.WWWWWWW.', 'WWWWWWWWW', 'WWWWWWWWW', 'WWEFFFEWW', 'wWFKFKFWw', '.vwFFFwv.'],
  chew: ['..WWWWW..', '.WWWWWWW.', 'WWWWWWWWW', 'WWWWWWWWW', 'WWWWWWWWW', 'wWEFFFEWw', '.vFKFKFv.'],
  legs: [
    ['..L...L..', '..L...L..'],
    ['..L...L..', '..L......'],
    ['..L...L..', '.........'],
    ['..L...L..', '......L..'],
    ['..L...L..', '.........'],
  ],
  lie: ['..WWWWW..', '.WWWWWWW.', 'WWEFFFEWW', 'WWFKFKFWW', 'wWWFFFWWw', '.vwwwwwv.'],
}
const UP = {
  body: ['..EFFFE..', '.WcWWWcW.', 'WWWcWcWWW', 'WcWWWWWcW', 'WWWwWwWWW', 'wWWWwWWWw', '.vwwWwwv.'],
  graze: ['.........', '..WWcWW..', '.WcWWWcW.', 'WWWcWcWWW', 'WWWwWwWWW', 'wWWWwWWWw', '.vwwWwwv.'],
  legs: DOWN.legs,
  lie: ['..EFFFE..', '.WWWWWWW.', 'WWWWWWWWW', 'WWWwWwWWW', 'wWWWwWWWw', '.vwwWwwv.'],
}
UP.chew = UP.graze
const SHEEP = { right: SIDE, down: DOWN, up: UP }

// The dog. She runs in four parts, lies down to hold the flock with her eye,
// and barks sitting up.
const DOG = {
  right: {
    stand: [
      '...........B.B..',
      'W.........BBBB..',
      'WB........BBKWW.',
      '.BBBBBBBBRRWWWN.',
      '..BBBBBBBWWW....',
      '..BBbbbBBWW.....',
      '..B.W....W.W....',
      '..W.W....W.W....',
    ],
    run: [
      ['...........B.B..', '..........BBBB..', 'WW........BBKWW.', '.WBBBBBBBRRWWWN.', '..BBBBBBBWWW....', '.BBbbbbBBWWW....', '.B.........WW...', 'WW...........W..'],
      ['...........B.B..', 'W.........BBBB..', 'WB........BBKWW.', '.BBBBBBBBRRWWWN.', '..BBBBBBBWWW....', '..BBbbbBBWW.....', '..BB.....WW.....', '...WW...WW......'],
      ['................', '...........B.B..', '.........BBBB...', 'WWBBBBBBBBBKWW..', '..BBBBBBRRWWWN..', '..BBbbbBWWW.....', '...BB..WW.......', '....WWWW........'],
      ['...........B.B..', 'W.........BBBB..', 'WB........BBKWW.', '.BBBBBBBBRRWWWN.', '..BBBBBBBWWW....', '..BBbbbBBWW.....', '..B.B....W.W....', '.W...W..W...W...'],
    ],
    lie: ['................', '...........B.B..', '..........BBBB..', '..BBBBB...BBKWW.', '.BBBBBBBBRRWWWN.', 'BBbbbBBBBWWWW...', 'WW.WW....WWWWW..'],
    pant: ['................', '...........B.B..', '..........BBBB..', '..BBBBB...BBKWW.', '.BBBBBBBBRRWWWN.', 'BBbbbBBBBWWWT...', 'WW.WW....WWWWW..'],
    bark: ['..........B.B..N', '.........BBBBWW.', '.........BBKWW..', '........RRWWTT..', '......BBBWWW.WW.', 'W...BBBBBWWW....', '.WBBBBBBB.WW....', '..BBbbBB..W.W...', '..WW.WW...W.W...'],
  },
  down: {
    stand: ['..B...B..', '..BBWBB..', '.BBKWKBB.', '..BWWWB..', '...WNW...', '.BRRRRRB.', '.BWWWWWB.', '.BBWWWBB.', '..B...B..', '..W...W..'],
    run: [
      ['..B...B..', '..BBWBB..', '.BBKWKBB.', '..BWWWB..', '...WNW...', '.BRRRRRB.', '.BWWWWWB.', '.BBWWWBB.', '..W...B..', '..W......'],
      ['..B...B..', '..BBWBB..', '.BBKWKBB.', '..BWWWB..', '...WNW...', '.BRRRRRB.', '.BWWWWWB.', '.BBWWWBB.', '..W...W..', '.........'],
      ['..B...B..', '..BBWBB..', '.BBKWKBB.', '..BWWWB..', '...WNW...', '.BRRRRRB.', '.BWWWWWB.', '.BBWWWBB.', '..B...W..', '......W..'],
      ['..B...B..', '..BBWBB..', '.BBKWKBB.', '..BWWWB..', '...WNW...', '.BRRRRRB.', '.BWWWWWB.', '.BBWWWBB.', '..W...W..', '.........'],
    ],
    lie: ['..BBBBBB..', '.BBBbbBBB.', '..B....B..', '..BBWWBB..', '.BBKWWKBB.', '.W.WNNW.W.', '.WW....WW.'],
    pant: ['..BBBBBB..', '.BBBbbBBB.', '..B....B..', '..BBWWBB..', '.BBKWWKBB.', '.W.WNNW.W.', '.WW.TT.WW.'],
    bark: ['..B...B..', '..BBWBB..', '.BBKWKBB.', '..BWWWB..', '...WNW...', '...TTT...', '.BRRRRRB.', '.BWWWWWB.', '.BBWWWBB.', '..W...W..'],
  },
  up: {
    stand: ['..B...B..', '..BBBBB..', '..BBBBB..', '.WRRRRRW.', '.WBBBBBW.', '.BBBBBBB.', '.BBbbbBB.', '.BBBbBBB.', '..B.B.B..', '..W.B.W..', '....W....'],
    run: [
      ['..B...B..', '..BBBBB..', '..BBBBB..', '.WRRRRRW.', '.WBBBBBW.', '.BBBBBBB.', '.BBbbbBB.', '.BBBbBBB.', '..W.B.B..', '..W.B....', '....W....'],
      ['..B...B..', '..BBBBB..', '..BBBBB..', '.WRRRRRW.', '.WBBBBBW.', '.BBBBBBB.', '.BBbbbBB.', '.BBBbBBB.', '..W.B.W..', '...B.....', '...W.....'],
      ['..B...B..', '..BBBBB..', '..BBBBB..', '.WRRRRRW.', '.WBBBBBW.', '.BBBBBBB.', '.BBbbbBB.', '.BBBbBBB.', '..B.B.W..', '....B.W..', '....W....'],
      ['..B...B..', '..BBBBB..', '..BBBBB..', '.WRRRRRW.', '.WBBBBBW.', '.BBBBBBB.', '.BBbbbBB.', '.BBBbBBB.', '..W.B.W..', '.....B...', '.....W...'],
    ],
    lie: ['..B...B..', '..BBBBB..', '..RRRRR..', 'W.BBBBB.W', 'WBBBBBBBW', '.BBBbBBB.', '..BBBBB..', '....B....', '....W....'],
    bark: ['..B...B..', '..BBBBB..', '..BBBBB..', '..BBBBB..', '.WRRRRRW.', '.WBBBBBW.', '.BBbbbBB.', '.BBBbBBB.', '..B.B.B..', '..W.W.W..'],
  },
}
DOG.up.pant = DOG.up.lie

// Rows of letters to a canvas, with an outline all round. The result knows
// where its feet are: draw it with `at` pixels up and to the left of them.
function build(rows, inks, outline, flip) {
  const w = Math.max(...rows.map((r) => r.length)),
    h = rows.length
  const c = makeCanvas(w + 2, h + 2)
  const g = ctx2d(c)
  const at = (x, y) => rows[y]?.[flip ? w - 1 - x : x] || '.'
  const on = (x, y) => at(x, y) !== '.'
  const lined = (x, y) => on(x, y) && at(x, y) !== 'L' // thin legs would drown in it
  g.fillStyle = outline
  for (let y = -1; y <= h; y++)
    for (let x = -1; x <= w; x++) if (!on(x, y) && (lined(x - 1, y) || lined(x + 1, y) || lined(x, y - 1) || lined(x, y + 1))) g.fillRect(x + 1, y + 1, 1, 1)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!on(x, y)) continue
      g.fillStyle = inks[at(x, y)]
      g.fillRect(x + 1, y + 1, 1, 1)
    }
  return { img: c, ox: Math.floor(w / 2) + 1, oy: h + 1 }
}

const EDGE = '#24401d', // round the flock
  HALO = '#fff0c4' // round the dog, so she's the one you look for
const cache = new Map()
const keep = (key, make) => cache.get(key) || (cache.set(key, make()), cache.get(key))

// pose: 'up' (head up), 'graze', 'chew' or 'lie'. step: 0 stands, 1-4 a stride.
export function sheep(face, pose, step = 0, black = false) {
  const key = 's' + face + pose + step + black
  return keep(key, () => {
    const from = SHEEP[face === 'left' ? 'right' : face]
    const rows = pose === 'lie' ? from.lie : [...(from[pose] || from.body), ...from.legs[step]]
    return build(rows, black ? BLACK : INKS, black ? '#f4e9cf' : EDGE, face === 'left')
  })
}

// pose: 'stand', 'run' (with step 0-3), 'lie', 'pant' or 'bark'.
export function dog(face, pose, step = 0) {
  const key = 'd' + face + pose + step
  return keep(key, () => {
    const from = DOG[face === 'left' ? 'right' : face]
    return build(pose === 'run' ? from.run[step] : from[pose], COLLIE, HALO, face === 'left')
  })
}

// Puts a sprite's feet at (x, y).
export const place = (g, s, x, y) => g.drawImage(s.img, x - s.ox, y - s.oy)
