// Checks a daily score for the shared hi-score table: rebuilds the day's town,
// replays the night from its share code and returns the glow it earns, or null.
// No DOM here, so the hi-score server can run it too.
import { makeTown } from './town.js'
import { play } from './night.js'
import { decodeLog } from './codec.js'

export function verify(day, code) {
  const log = decodeLog(code)
  const res = log != null && play(makeTown(day), log)
  return res?.finished && res.used === log.length ? res.score : null
}
