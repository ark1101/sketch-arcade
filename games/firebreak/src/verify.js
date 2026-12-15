// Checks a daily score for the shared hi-score table: rebuilds the day's level,
// replays the run from its share code and returns the score it earns, or null.
// No DOM here, so the hi-score server can run it too.
import { makeValley } from './valley.js'
import { simulate } from './fire.js'
import { decodeDigs } from './codec.js'

export function verify(day, code) {
  const digs = decodeDigs(code)
  const res = digs && simulate(makeValley(day), digs[0], digs[1])
  return res ? res.score : null
}
