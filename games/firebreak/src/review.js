// How a finished fight went: what the fire cost and when, and what was left
// unused. Worked out by playing its orders over again, so it's the same for a
// fight just finished and one loaded from a save. No page needed.
import { N, BURNS } from './land.js'
import { HEAD, SHIFT, TPS, CABIN_POINTS, landPoints } from './fire.js'
import { play } from './crew.js'

// { land, cabins, costs, worst, late, shovel, drops }: `costs` are the points
// lost to each part of the fire, and with `land` and `cabins` they add up to
// every point there was. `worst` is the dearest one you could do something about.
export function review(valley, log) {
  const res = play(valley, log)
  if (!res) return null
  const { start } = res.run.fire
  const when = [0, 0, 0] // cells burnt: before you came, before the wind turned, after
  for (let i = 0; i < N; i++) if (BURNS[valley.land[i]] && start[i] >= 0) when[start[i] <= HEAD ? 0 : start[i] <= SHIFT ? 1 : 2]++
  // Points as the cells burnt, rounded so that they add up.
  const after = (n) => landPoints((res.total - n) / res.total)
  const a = after(when[0]),
    b = after(when[0] + when[1]),
    land = after(res.burnt)
  const lost = valley.cabins.filter((c) => start[c] >= 0)
  const costs = { head: 1000 - a, before: a - b, after: b - land, cabins: lost.length * CABIN_POINTS }
  const worst = ['cabins', 'after', 'before'].reduce((w, k) => (costs[k] > costs[w] ? k : w))
  return {
    land,
    cabins: res.cabinsSaved * CABIN_POINTS,
    costs,
    worst: costs[worst] > 0 ? worst : null,
    // Marks the fire got to before the crew did.
    late: res.run.events.filter((e) => e.type === 'skip' && e.why === 'hot').length,
    shovel: res.run.budget - res.run.spent,
    budget: res.run.budget,
    drops: res.run.drops,
    firstCabin: lost.length ? Math.floor(Math.min(...lost.map((c) => start[c])) / TPS) : null,
  }
}

// One line on what would have scored more, from the plainest thing left undone.
export function advice(r, turned) {
  const away = r.costs.before + r.costs.after + r.costs.cabins
  if (away <= 100) return away ? `Only ${away} points got away after you came. That’s about as good as it gets.` : 'Nothing burnt that you could have saved.'
  if (r.shovel === r.budget) return 'Your crew never dug. Drag across the map ahead of the fire, on the dotted line, and they’ll start a break.'
  const spare = r.shovel >= r.budget * 0.3
  const water = r.drops === 1 ? 'a water drop' : r.drops + ' water drops'
  if (r.drops && spare) return `You still had ${water} and ${r.shovel} of your ${r.budget} shovel left. Spend it all: there’s only one fire.`
  if (r.drops) return `You still had ${water} left. One on the flames nearest a cabin buys it half a minute.`
  if (spare) return `You had ${r.shovel} of your ${r.budget} shovel left. Longer breaks would have held more.`
  if (r.late >= 5) return `The fire beat your crew to ${r.late} marked cells. Mark farther ahead of it, on the dotted line.`
  if (r.worst === 'after') return `Most went after the wind turned. Have the ${turned} side dug before it does.`
  if (r.worst === 'cabins') return `One cabin is worth ${CABIN_POINTS / 10}% of the valley. Ring the ones in the fire’s path first.`
  return 'Most went before the wind turned. Get the first break down sooner, and anchor it on water or rock.'
}
