// The small pictures on the menus: icons, stars, and postcards of the places,
// cut from the same scenes the raids are fought in.
import { snapshot } from './render.js'
import { ctx2d } from './pixel.js'
import { MISSIONS } from './story.js'

// 9 x 9 pixel icons.
const ICONS = {
  help: ['..#####..', '.##...##.', '.....##..', '....##...', '...##....', '...##....', '.........', '...##....', '...##....'],
  stats: ['.........', '......##.', '......##.', '...##.##.', '...##.##.', '##.##.##.', '##.##.##.', '##.##.##.', '########.'],
  arcade: ['...###...', '...###...', '....#....', '....#....', '....#....', '.#######.', '##.....##', '#########', '.........'],
  pause: ['.........', '.##..##..', '.##..##..', '.##..##..', '.##..##..', '.##..##..', '.##..##..', '.##..##..', '.........'],
  play: ['..#......', '..##.....', '..###....', '..####...', '..#####..', '..####...', '..###....', '..##.....', '..#......'],
  back: ['.........', '...#.....', '..##.....', '.########', '#########', '.########', '..##.....', '...#.....', '.........'],
  star: ['....#....', '....#....', '...###...', '#########', '.#######.', '..#####..', '..#####..', '.###.###.', '.#.....#.'],
  lock: ['..#####..', '.##...##.', '.##...##.', '#########', '#########', '####.####', '####.####', '#########', '.#######.'],
  // What the stash sells.
  mag: ['.#######.', '.#.....#.', '.#.###.#.', '.#.....#.', '.#.###.#.', '.#.....#.', '.#.###.#.', '.#.....#.', '.#######.'],
  reload: ['..####...', '.##..##.#', '##....###', '##...####', '##.......', '##.....##', '.##...##.', '..#####..', '.........'],
  plates: ['#########', '##.....##', '#..###..#', '#..###..#', '#...#...#', '##..#..##', '.##...##.', '..##.##..', '...###...'],
  sight: ['....#....', '....#....', '..#####..', '..#...#..', '###.#.###', '..#...#..', '..#####..', '....#....', '....#....'],
  flash: ['...###...', '....#..#.', '..#####..', '..#...#..', '..#.#.#..', '..#.#.#..', '..#.#.#..', '..#...#..', '..#####..'],
}
const paths = {}
for (const [name, rows] of Object.entries(ICONS)) paths[name] = rows.flatMap((row, y) => [...row].map((c, x) => (c === '#' ? `M${x} ${y}h1v1h-1z` : ''))).join('')
export const icon = (name, size = 18, cls = 'ico') =>
  `<svg class="${cls}" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 9 9" shape-rendering="crispEdges"><path fill="currentColor" d="${paths[name]}"/></svg>`

// Stars won out of so many, as [won, of] groups of three.
export const stars = (list, size = 13) =>
  `<span class="stars" role="img" aria-label="${list.reduce((a, b) => a + b, 0)} of ${list.length * 3} stars">${list.map((n) => [0, 1, 2].map((i) => icon('star', size, i < n ? '' : 'off')).join('')).join('')}</span>`

// The best corner of each place: [camera, left, top], by area.
const CORNERS = {
  'm1-market': [0, 6, 0],
  'm2-platform': [0, 30, 8],
  'm3-jelly': [0, 26, 0],
  'm4-atrium': [120, 60, 0],
  'f-crown': [40, 20, 8],
}
export const postcard = (mission, area, w, h) => `<canvas data-place="${mission}-${area}" width="${w}" height="${h}" aria-hidden="true"></canvas>`

// Paints the postcards once they're on the page, one a frame, so a phone doesn't
// stop to paint five places at once.
export function paintPostcards(root, sceneFor) {
  const jobs = [...root.querySelectorAll('canvas[data-place]')]
  const next = () => {
    const c = jobs.shift()
    if (!c) return
    if (c.isConnected) {
      const [m, k] = c.dataset.place.split('-').map(Number)
      const area = MISSIONS[m].areas[k]
      const [cam, x, y] = CORNERS[area.id] || [0, Math.max(0, 160 - c.width / 2), Math.max(0, 70 - c.height / 2)]
      snapshot(ctx2d(c), sceneFor(area), cam, x, y)
    }
    if (jobs.length) requestAnimationFrame(next)
  }
  next()
}
