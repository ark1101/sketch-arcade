// Checks a daily score for the shared hi-score table: rebuilds the day's level,
// replays the run from its share code and returns the score it earns, or null.
// No DOM here, so the hi-score server can run it too.
import { makeCourse } from './course.js'
import { play } from './ski.js'
import { decodeLog } from './codec.js'

// A race: the score is the time in hundredths, and lower wins.
export const LOWER_WINS = true
export function verify(day, code) {
  const log = decodeLog(code)
  const res = log && play(makeCourse(day), log)
  return res?.finished && res.used === log.length && res.score > 0 ? res.score : null
}
