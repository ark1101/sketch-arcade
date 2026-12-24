// Bots for the tests and the balance checks. `solve` searches many nights at
// once (a beam search, keeping the most promising few hundred) and plays a
// strong one; `stroll` just walks to the nearest dark lamp and ignores the
// wind, like a first-time player might.
import { NIGHT, DIRS, idx, inside, distances } from './town.js'
import { newNight, step, canMove, MOVES, score } from './night.js'

const clone = (st) => ({ ...st, lit: st.lit.slice() })

// `from` is a night already under way, to see how well it could still end.
export function solve(town, { beam = 240, from = newNight(town) } = {}) {
  let states = [from]
  for (let t = from.t; t < NIGHT; t++) {
    const next = new Map()
    for (const st of states)
      for (const m of MOVES) {
        if (!canMove(town, st, m)) continue
        const s = clone(st)
        step(town, s, m)
        const key = s.x + ',' + s.y + ':' + s.lit.join('')
        const burning = s.lit.reduce((a, b) => a + b, 0)
        s.rank = s.glow + burning * (NIGHT - s.t) * 0.6
        const had = next.get(key)
        if (!had || had.rank < s.rank) next.set(key, s)
      }
    states = [...next.values()].sort((a, b) => b.rank - a.rank).slice(0, beam)
  }
  const best = states.sort((a, b) => b.glow - a.glow)[0]
  return { ...score(town, best), log: best.log }
}

export function stroll(town) {
  const st = newNight(town)
  while (st.t < NIGHT) {
    const dist = distances(town.grid, [st.x, st.y])
    let goal = null,
      bd = Infinity
    town.lamps.forEach(([x, y], i) => {
      if (st.lit[i]) return
      // Close enough to light from a neighbouring street counts.
      const d = Math.min(...[[0, 0], ...Object.values(DIRS)].map(([dx, dy]) => (inside(x + dx, y + dy) ? dist[idx(x + dx, y + dy)] : -1)).filter((v) => v >= 0))
      if (d < bd) {
        bd = d
        goal = [x, y]
      }
    })
    let move = 'z'
    if (goal && bd > 0) {
      const toGoal = distances(town.grid, goal)
      let bestD = Infinity
      for (const m of 'nesw') {
        if (!canMove(town, st, m)) continue
        const nx = st.x + DIRS[m][0],
          ny = st.y + DIRS[m][1]
        const d = toGoal[idx(nx, ny)]
        if (d >= 0 && d < bestD) {
          bestD = d
          move = m
        }
      }
    }
    step(town, st, move)
  }
  return { ...score(town, st), log: st.log }
}
