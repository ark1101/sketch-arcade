// Checks a daily score for the shared hi-score table: rebuilds the day's level,
// replays the run from its share code and returns the score it earns, or null.
// No DOM here, so the hi-score server can run it too.
import { makeNight } from './level.js'
import { simulate, scoreRun } from './sim.js'
import { buildPath, blockedAt } from './thief.js'
import { decodeRuns } from './codec.js'

// The night's total over its three wings, as the share link checks it.
export function verify(day, code) {
  const night = makeNight(day)
  const plans = decodeRuns(night, code)
  if (!plans || plans.length !== night.length) return null
  let total = 0
  for (const [i, plan] of plans.entries()) {
    const w = night[i]
    if (!plan.knots.length || blockedAt(w.grid, buildPath(w.start, plan.knots)) >= 0) return null
    const r = simulate(w, plan.knots, { adjustments: plan.adjustments, film: false })
    total += scoreRun(w, r).points
  }
  return total
}
