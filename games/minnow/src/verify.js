// Checks a daily score for the shared hi-score table: rebuilds the day's level,
// replays the run from its share code and returns the score it earns, or null.
// No DOM here, so the hi-score server can run it too.
import { makeReef } from './reef.js'
import { play } from './swim.js'
import { decodeLog } from './codec.js'

export function verify(day, code) {
  const log = decodeLog(code)
  const res = log && play(makeReef(day), log)
  return res?.finished && res.used === log.length ? res.score : null
}
