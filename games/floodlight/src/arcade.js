// The arcade run's rules, in one place for the page and the hi-score server:
// all fifteen areas in order, a failed area played again for a continue (three
// of them, each costing points), and a score that only counts cleared areas.
//
// Arcade runs seed the fight's small chances (where a gunman drifts, where a
// rocket lands) with the day, so a run's inputs only replay to the same
// score on the day they were played.
import { MISSIONS_AREAS } from './levels.js'
import { loadout, replay } from './sim.js'
import { UPGRADES, ARCADE_CONTINUES, CONTINUE_COST } from './store.js'

export const ARCADE_AREAS = MISSIONS_AREAS.flatMap((areas, mission) => areas.map((_, area) => ({ mission, area })))

// Whether a set of upgrades is one the stash sells.
export const okUpgrades = (up) => UPGRADES.every((u) => Number.isInteger(up[u.key]) && up[u.key] >= 0 && up[u.key] <= u.levels.length)

// Replays a whole arcade run: { score, reached, finished }, or null if it
// isn't a run the page could have played (more continues than allowed, an
// attempt after the last area, a cleared area the run stopped after).
export function playArcade(day, { mode, up, attempts }) {
  if (!['normal', 'hard'].includes(mode) || !okUpgrades(up) || !attempts.length) return null
  const gear = loadout(up)
  let index = 0,
    continues = ARCADE_CONTINUES,
    score = 0,
    last = null
  for (let k = 0; k < attempts.length; k++) {
    if (index >= ARCADE_AREAS.length) return null
    const { mission, area } = ARCADE_AREAS[index]
    const raid = replay(MISSIONS_AREAS[mission][area], attempts[k], { areaIndex: area, gear, mode, seed: day })
    last = raid.result
    if (!last) return null
    if (last.how === 'clear') {
      score += last.score
      index++
    } else if (k < attempts.length - 1) {
      // Another attempt follows, so this one was continued.
      if (continues <= 0) return null
      continues--
      score = Math.max(0, score - CONTINUE_COST)
    }
  }
  // A run ends at a failure (out of continues, or ended there) or after the last area.
  if (last.how === 'clear' && index < ARCADE_AREAS.length) return null
  return { score, reached: Math.min(index, ARCADE_AREAS.length - 1), finished: index === ARCADE_AREAS.length }
}
