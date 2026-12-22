// The speaker button every page has: full, quiet, off, and round again. It
// draws itself and keeps up with the setting, wherever that's changed from.
import { getLevel, cycleLevel, onLevel, honour } from './mixer.js'

// 9 x 9 pixel icons: two waves, one wave, a cross.
export const ICONS = {
  full: ['...#.....', '..##...#.', '####.#..#', '####..#.#', '####..#.#', '####..#.#', '####.#..#', '..##...#.', '...#.....'],
  quiet: ['...#.....', '..##.....', '####.#...', '####..#..', '####..#..', '####..#..', '####.#...', '..##.....', '...#.....'],
  off: ['...#.....', '..##.....', '####..#.#', '####..#.#', '####...#.', '####..#.#', '####..#.#', '..##.....', '...#.....'],
}
const path = (rows) => rows.flatMap((row, y) => [...row].map((c, x) => (c === '#' ? `M${x} ${y}h1v1h-1z` : ''))).join('')

// Sets the button up and returns what to do when it's pressed. `cue` plays a
// sample of the new level; `old` is the game's own switch from long ago.
export function soundButton(button, { size = 20, cue, old } = {}) {
  if (old) honour(old)
  const paint = () => {
    const level = getLevel()
    button.innerHTML = `<svg class="ico" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 9 9" shape-rendering="crispEdges"><path fill="currentColor" d="${path(ICONS[level])}"/></svg>`
    button.setAttribute('aria-label', 'Sound: ' + level)
    button.title = 'Sound: ' + level
    button.classList.toggle('off', level === 'off')
  }
  onLevel(paint)
  paint()
  return () => {
    cycleLevel()
    if (getLevel() !== 'off') cue?.()
  }
}
