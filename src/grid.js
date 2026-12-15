// The museum floor: a 15 x 19 tile grid. Three galleries are stacked from the
// entrance (bottom) to the exit (top), separated by walls with one doorway each.
export const TILE = 32
export const COLS = 15
export const ROWS = 19
export const WIDTH = COLS * TILE
export const HEIGHT = ROWS * TILE
export const FLOOR = 0,
  WALL = 1,
  PLINTH = 2,
  DISPLAY = 3,
  LOCK = 4 // a locked shortcut door: walkable with the key, never see-through
// Wall rows from the bottom: entrance, door into gallery 2, door into gallery 3, exit.
export const WALL_ROWS = [18, 12, 6, 0]
export const ROOM_TOPS = [13, 7, 1]
export const ROOM_H = 5
// Crossing these lines enters a new gallery. That is when the run pauses.
export const ENTER_Y = [Infinity, 11.85, 5.85]
export const EXIT_Y = 0.9
// In the entrance doorway the thief is still outside, so no one can see them.
export const OUTSIDE_Y = 18

export function tileAt(grid, i, j) {
  if (i < 0 || j < 0 || i >= COLS || j >= ROWS) return WALL
  return grid[j * COLS + i]
}
export const solidAt = (grid, x, y) => tileAt(grid, Math.floor(x), Math.floor(y)) !== FLOOR
export const roomAt = (y) => (y < 6 ? 2 : y < 12 ? 1 : 0)

export function lineOfSight(grid, a, b) {
  const dx = b.x - a.x,
    dy = b.y - a.y
  const n = Math.ceil(Math.hypot(dx, dy) / 0.1)
  for (let k = 1; k < n; k++) {
    if (solidAt(grid, a.x + (dx * k) / n, a.y + (dy * k) / n)) return false
  }
  return true
}

// True when a circle of radius r at p touches no wall, plinth or display wall.
// With doors, a locked door counts as open (routes may plan through it).
export function clearOf(grid, p, r, doors = false) {
  for (let i = Math.floor(p.x - r); i <= Math.floor(p.x + r); i++)
    for (let j = Math.floor(p.y - r); j <= Math.floor(p.y + r); j++) {
      const t = tileAt(grid, i, j)
      if (t === FLOOR || (doors && t === LOCK)) continue
      const cx = Math.max(i, Math.min(p.x, i + 1)),
        cy = Math.max(j, Math.min(p.y, j + 1))
      if (Math.hypot(p.x - cx, p.y - cy) < r) return false
    }
  return true
}
