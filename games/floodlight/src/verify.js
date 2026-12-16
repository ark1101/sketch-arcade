// The hi-score server's check for a Floodlight arcade run: replays every
// attempt from the code with the game's own rules and returns the score the
// run really earns, or null if the code isn't a run the page could have made.
// `day` is the day the run was played, which seeds its fights.
import { decodeRun } from './code.js'
import { playArcade } from './arcade.js'

export function verify(day, code) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null
  const run = decodeRun(code)
  if (!run) return null
  return playArcade(day, run)?.score ?? null
}
