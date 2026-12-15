// Checks a daily score for the shared hi-score table: rebuilds the day's level,
// replays the run from its share code and returns the score it earns, or null.
// No DOM here, so the hi-score server can run it too.
import { makeTown } from './town.js'
import { simulate } from './plow.js'
import { decodeRoute } from './codec.js'

export function verify(day, code) {
  const route = decodeRoute(code)
  const res = route && simulate(makeTown(day), route)
  return res ? res.score : null
}
