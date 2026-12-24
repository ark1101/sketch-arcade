// What a step would do, for the marks on the map: nothing here decides
// anything, it only asks the rules (night.js) and says what they'd say.
import { DIRS, idx, inside, distances } from './town.js'
import { canMove, inReach, threat } from './night.js'

const NOBODY = [-9, -9]

// Every step open to her this turn, staying put included: where it takes her,
// the lamps it lights that will still burn once the wind has had its turn, and
// the burning lamps that are only safe because she'll be standing there.
export function stepHints(town, st) {
  const out = []
  for (const m of 'znesw') {
    if (!canMove(town, st, m)) continue
    const [dx, dy] = DIRS[m] || [0, 0]
    const x = st.x + dx,
      y = st.y + dy
    const lit = st.lit.slice()
    const fresh = inReach(town, x, y).filter((i) => !lit[i])
    for (const i of fresh) lit[i] = 1
    const lost = threat(town, st, x, y, lit).out
    const alone = threat(town, st, ...NOBODY, lit).out
    out.push({ m, x, y, lights: fresh.filter((i) => !lost.includes(i)), saves: alone.filter((i) => !lost.includes(i)) })
  }
  return out
}

// The way to the nearest dark lamp, for someone who has yet to light one: the
// tiles from where she stands to the first she can light it from.
export function wayToDark(town, st) {
  const from = distances(town.grid, [st.x, st.y])
  let best = null
  town.lamps.forEach(([lx, ly], lamp) => {
    if (st.lit[lamp]) return
    for (const [dx, dy] of [[0, 0], ...Object.values(DIRS)]) {
      const x = lx + dx,
        y = ly + dy
      const d = inside(x, y) ? from[idx(x, y)] : -1
      if (d >= 0 && (!best || d < best.d)) best = { lamp, d, x, y }
    }
  })
  if (!best) return null
  const back = distances(town.grid, [best.x, best.y])
  const path = [[st.x, st.y]]
  while (path.length <= best.d) {
    const [x, y] = path[path.length - 1]
    path.push(Object.values(DIRS).map(([dx, dy]) => [x + dx, y + dy]).find(([nx, ny]) => inside(nx, ny) && back[idx(nx, ny)] === back[idx(x, y)] - 1))
  }
  return { lamp: best.lamp, path }
}
