// Getting a finger, a stick or the arrow keys onto a target. None of this is
// in the rules: it only decides which pixel a shot is fired at, and that pixel
// is what goes in the run's log.
import { hitTest, hitBox, hostile, KIND } from './sim.js'
import { locked, partBox } from './bosses.js'
import { AW, AH, clamp } from './pixel.js'

// How far a box is from a point, and the point just inside its nearest edge.
const gapTo = (b, x, y) => Math.hypot(Math.max(b[0] - x, 0, x - (b[0] + b[2])), Math.max(b[1] - y, 0, y - (b[1] + b[3])))
const inside = (v, lo, len) => clamp(Math.round(v), Math.ceil(lo + 1), Math.max(Math.ceil(lo + 1), Math.floor(lo + len - 1)))
const onScreen = (b) => b[0] + b[2] > 0 && b[0] < AW && b[1] + b[3] > 0 && b[1] < AH

// Everything worth shooting right now, as { e, part?, box }.
export function targets(raid, { crates = true } = {}) {
  const out = []
  for (const e of raid.enemies) {
    if (e.dead || e.gone) continue
    if (KIND[e.kind].how === 'boss') {
      if (e.entering > 0) continue
      for (const part of e.parts) if (!part.dead && !locked(e, part)) out.push({ e, part, box: partBox(raid, e, part) })
    } else if (hostile(e) || e.kind === 'rocket' || (crates && e.kind === 'crate')) {
      const box = hitBox(raid, e)
      if (box && onScreen(box)) out.push({ e, box })
    }
  }
  return out
}

// A fingertip covers what it's aiming at, so a tap that lands just beside
// something (within `reach` art pixels) counts as a tap on it. A tap on a picker
// is left alone, and so is one that's nearer to a picker than to a target.
export function snapTap(raid, x, y, reach) {
  // On a boss, armour round a weak spot doesn't count as something hit.
  const under = hitTest(raid, x, y)
  if (under && !(under.part && locked(under.e, under.part))) return [x, y]
  let best = null,
    far = reach
  for (const t of targets(raid)) {
    const d = gapTo(t.box, x, y) + (t.e.kind === 'crate' ? 2 : 0)
    if (d <= far) {
      far = d
      best = t
    }
  }
  if (!best) return [x, y]
  for (const e of raid.enemies) {
    if (e.kind !== 'scav' || e.dead || e.gone) continue
    const b = hitBox(raid, e)
    if (b && gapTo(b, x, y) <= far) return [x, y]
  }
  const b = best.box
  const at = [inside(x, b[0], b[2]), inside(y, b[1], b[3])]
  // Something else may stand in front of that point: then the tap stays put.
  const got = hitTest(raid, ...at)
  return got?.e === best.e && got.part === best.part ? at : [x, y]
}
