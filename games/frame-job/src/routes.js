// Whether the routes in a saved night or a friend's link are ones the game would
// have let you set off on: none of them, first or redrawn, runs into a wall. The
// hi-score server asks the same of every run it's sent.
import { simulate } from './sim.js'
import { buildPath, blockedAt } from './thief.js'

const fits = (grid, from, knots) => blockedAt(grid, buildPath(from, knots)) < 0

export function routesFit(wing, knots, adjustments) {
  if (!knots.length || !fits(wing.grid, wing.start, knots)) return false
  return (adjustments || []).every((route, k) => {
    if (!route?.length) return true // carried on as planned
    // Where the thief stood when this one was drawn.
    const at = simulate(wing, knots, { interactive: true, adjustments: adjustments.slice(0, k), film: false }).state?.thief
    return !at || fits(wing.grid, at, route)
  })
}

// How many of a saved night's wings can be used: all of them up to the first
// that doesn't fit.
export function wingsThatFit(night, wings) {
  const bad = wings.findIndex((w, i) => i >= night.length || !routesFit(night[i], w.knots, w.adjustments))
  return bad < 0 ? wings.length : bad
}
