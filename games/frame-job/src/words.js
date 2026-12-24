// The map in words, for anyone steering by keyboard or listening to it.
import { WALL, PLINTH, DISPLAY, LOCK, EXIT_Y, WALL_ROWS, ROOM_TOPS, tileAt, roomAt } from './grid.js'
import { sight } from './guards.js'
import { niceTitle } from './art.js'

const near = (a, b, r) => Math.hypot(a.x - b.x, a.y - b.y) < r

// What's at a point: `guards` are where everyone is, `mask` what's been lifted.
export function whatsAt(wing, p, { guards = [], mask = 0, key = false } = {}) {
  const { grid, lock } = wing
  const tile = tileAt(grid, Math.floor(p.x), Math.floor(p.y))
  const art = wing.paintings.find((a, k) => !(mask & (1 << k)) && near(a, p, 0.75))
  const room = wing.rooms[roomAt(p.y)]?.name || 'Gallery'
  const row = Math.floor(p.y)
  const place = art
    ? '“' + niceTitle(art.title) + '”, ' + art.value + ' points'
    : p.y < EXIT_Y && tile !== WALL
      ? 'The exit'
      : lock && !key && near(lock.key, p, 0.75)
        ? 'The gold key'
        : tile === LOCK
          ? 'The locked door'
          : tile === WALL
            ? 'Wall'
            : tile === PLINTH
              ? 'A plinth'
              : tile === DISPLAY
                ? 'A display wall'
                : WALL_ROWS.includes(row)
                  ? 'A doorway'
                  : room + ', ' + (Math.floor(p.x)) + ' across, ' + (row - ROOM_TOPS[roomAt(p.y)] + 1) + ' down'
  const lit = []
  guards.forEach((g, i) => {
    const def = wing.guards[i]
    const name = def.kind === 'camera' ? 'the camera' : def.name
    if (sight(g, def, grid, p) > 0) lit.push('in ' + (def.kind === 'camera' ? 'the camera’s view' : name + '’s light'))
    else if (def.kind !== 'camera' && near(g, p, 1)) lit.push('right by ' + name)
  })
  return [place, ...lit].join(', ')
}

// What a change to the route did.
export function whatChanged(before, after, plan) {
  const secs = plan?.samples?.length ? ' ' + (plan.samples.at(-1).t - plan.t0).toFixed(1) + ' seconds in all.' : ''
  const wall = plan && plan.blocked >= 0 ? ' It runs into a wall.' : ''
  const waits = (ks) => ks.reduce((n, k) => n + k.wait, 0)
  if (!after.length) return 'Route cleared.'
  if (after.length === before.length || waits(after) !== waits(before)) {
    const k = after.find((a, i) => a.wait !== before[i]?.wait)
    if (waits(after) !== waits(before) && k) return (k.wait ? 'Wait there ' + k.wait + ' second' + (k.wait === 1 ? '' : 's') + '.' : 'No wait there.') + secs
    return 'Point moved.' + secs + wall
  }
  return (after.length > before.length ? (plan?.escaped ? 'Route reaches the exit.' : 'Route goes there.') : 'Point removed.') + secs + wall
}
