// How a pointer becomes somewhere to swim. Nothing here is a rule of the game:
// it only decides which point the swim is told about.
import { AW, AH } from './reef.js'

// A finger covers what it's pointing at. Held down, the mark slides out to just
// above it, so you can see the minnow and what's round it.
export const LIFT = 44 // screen pixels
const HOLD = 160, // ms before it starts to slide
  SLIDE = 180

export const lift = (ms) => LIFT * Math.min(1, Math.max(0, (ms - HOLD) / SLIDE))

const inside = (v, hi) => Math.min(hi, Math.max(0, v))
// From the screen to the art. `box` is where the map sits on the screen.
export function aim({ x, y, touch, since }, now, box) {
  const up = touch ? lift(now - since) : 0
  return [inside(((x - box.left) / box.width) * AW, AW), inside(((y - up - box.top) / box.height) * AH, AH)]
}

// A quick tap or click means "go there", not "go there for as long as I'm
// holding", which would be no time at all.
export const isTap = (ms, moved) => ms < 220 && moved < 12

// A dart asked for a moment too soon waits for its turn (in ticks).
export const DART_PATIENCE = 9

// With nowhere to go, a dart goes the way the minnow is facing.
export function ahead(s, far = 27) {
  const n = s.trail.length
  const b = Math.max(0, n - 10)
  let dx = s.x - s.trail[b],
    dy = s.y - s.trail[b + 1]
  const d = Math.sqrt(dx * dx + dy * dy)
  if (d < 0.5) [dx, dy] = [0, -1]
  else [dx, dy] = [dx / d, dy / d]
  return [Math.min(AW - 2, Math.max(2, s.x + dx * far)), Math.min(AH - 2, Math.max(2, s.y + dy * far))]
}
