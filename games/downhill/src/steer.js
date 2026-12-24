// What a held finger or mouse button asks of the skier. You hold where you want
// to go, and they point that way. Once they get there, or slip past while your
// hand's still, they carry on as they were: nobody wants to be sent sideways
// across the hill for holding on a gate. Hold behind them on purpose, further up
// the hill, and they come round across it and plough.
import { headingToward } from './ski.js'

const REACHED = 3 // this near level with the pointer counts as getting there
const BEHIND = 12 // this far behind means stop, not just across
const STIR = 8 // a finger that's been passed can tremble this much
export const FAR = 80 // a finger held this far ahead tucks

// A new pointer, or one that's moved, at [x, y].
export function hold(p, xy, run) {
  if (p?.passed && Math.hypot(xy[0] - p.at[0], xy[1] - p.at[1]) < STIR) return { ...p, xy }
  const dy = xy[1] - run.y
  return { ...p, xy, at: xy, passed: false, onward: dy >= REACHED, stop: dy < -BEHIND }
}

// What it asks for now: { h } a heading, or null to carry on, with `brake` and
// `far` to go by. Marks the pointer as passed when the skier gets there.
export function ask(p, run) {
  const dx = p.xy[0] - run.x,
    dy = p.xy[1] - run.y
  if (p.onward && dy < REACHED) {
    p.passed = true
    p.onward = false
    p.at = p.xy
  }
  if (p.passed) return { h: null, brake: false, far: false }
  return { h: headingToward(dx, dy), brake: p.stop, far: p.onward && dx * dx + dy * dy > FAR * FAR }
}
