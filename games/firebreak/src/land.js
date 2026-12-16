// The valley's grid and what each kind of land is.

export const COLS = 30
export const ROWS = 38
export const N = COLS * ROWS

export const GRASS = 0
export const BRUSH = 1
export const FOREST = 2
export const CABIN = 3
export const ROCK = 4
export const WATER = 5
export const ROAD = 6
export const BURNS = [true, true, true, true, false, false, false]
export const LAND_NAMES = ['Meadow', 'Scrub', 'Pines', 'Cabin', 'Rock', 'Water', 'Track']

// The eight neighbours, clockwise from north. Wind directions use the same
// order and name where the wind blows *toward*.
export const DIRS = [
  [0, -1],
  [1, -1],
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
]
export const DIR_NAMES = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest']
export const STRENGTH_NAMES = ['', 'light', 'steady', 'strong', 'a gale']

export const idx = (x, y) => y * COLS + x
export const inside = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS

// Shovel costs: trees take twice the digging.
export const digCost = (land) => (land === FOREST ? 2 : land === GRASS || land === BRUSH ? 1 : 0)
export const diggable = (land) => land === GRASS || land === BRUSH || land === FOREST

// Walk a 4-connected line, so a strip of cells along it seals off fire.
export function line4(x0, y0, x1, y1) {
  const out = [[x0, y0]]
  const dx = Math.abs(x1 - x0),
    dy = Math.abs(y1 - y0)
  const sx = Math.sign(x1 - x0),
    sy = Math.sign(y1 - y0)
  let x = x0,
    y = y0,
    ix = 0,
    iy = 0
  while (ix < dx || iy < dy) {
    if ((0.5 + ix) / dx < (0.5 + iy) / dy) {
      x += sx
      ix++
    } else {
      y += sy
      iy++
    }
    out.push([x, y])
  }
  return out
}
