// Checks a daily score for the shared hi-score table: rebuilds the day's level,
// replays the run from its share code and returns the score it earns, or null.
// No DOM here, so the hi-score server can run it too.
import { makeReef } from './reef.js'
import { play } from './swim.js'
import { decodeSteps } from './codec.js'

export function verify(day, code) {
  const steps = decodeSteps(code)
  const res = steps && play(makeReef(day), steps)
  return res?.finished ? res.score : null
}
