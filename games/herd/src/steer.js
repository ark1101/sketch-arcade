// Turning a pointer into orders for the dog. Nothing here changes a rule: it
// only decides where you meant. The run's log keeps the answer.
import { AW, AH } from './field.js'
import { TPS } from './flock.js'

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)

// A finger hides whatever is under it, so a touch sends the dog a little above
// the fingertip. The gap closes towards the bottom of the field, or she could
// never get down there. `lift` is the gap in art pixels; 0 for a mouse.
export function aim(x, y, lift = 0) {
  const gap = lift * clamp((AH - y) / (lift * 2 || 1), 0, 1)
  return [clamp(x, 0, AW), clamp(y - gap, 0, AH)]
}

// A bark asked for just before she's got her breath back waits for it, so a
// tap a moment early isn't lost. Any earlier than that and she can't.
export const EARLY = TPS / 2
export const barkNow = (cool) => cool === 0
export const barkSoon = (cool) => cool <= EARLY
