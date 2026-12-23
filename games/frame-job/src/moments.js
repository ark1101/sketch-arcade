// Who saw the thief, where, when, and how near they came to being sure. Read
// off the frames a run was filmed in, so it can't disagree with what happened.
import { roomAt } from './grid.js'

const GAP = 0.5 // glimpses closer together than this are one and the same
const WORTH_SAYING = 0.05

// In order of time: [{ guard, name, camera, room, from, t, frame, x, y, peak, caught }].
// `peak` is how sure the guard got, 1 being caught; `t`, `frame`, `x` and `y` say
// when and where that was.
export function sightings(wing, run) {
  const out = []
  wing.guards.forEach((def, i) => {
    let now = null,
      before = 0,
      last = -9
    run.frames.forEach((f, k) => {
      const sus = f.guards[i].sus
      if (sus > before) {
        if (!now || f.t - last > GAP) {
          now = { guard: i, name: def.kind === 'camera' ? 'Camera' : def.name, camera: def.kind === 'camera', from: f.t, peak: 0, caught: false }
          out.push(now)
        }
        last = f.t
        if (sus > now.peak) Object.assign(now, { peak: sus, t: f.t, frame: k, x: f.thief.x, y: f.thief.y, room: roomAt(f.thief.y) })
      }
      before = sus
    })
  })
  if (run.reason === 'caught') {
    const by = out.filter((s) => s.guard === run.caught.guard).at(-1)
    if (by) Object.assign(by, { caught: true, touch: run.caught.touch, peak: 1 })
  }
  return out.filter((s) => s.caught || s.peak >= WORTH_SAYING).sort((a, b) => a.t - b.t)
}

// The part of the list worth showing: the catch, and the closest of the rest.
export function closest(list, n = 4) {
  const keep = new Set([...list].sort((a, b) => b.caught - a.caught || b.peak - a.peak).slice(0, n))
  return list.filter((s) => keep.has(s))
}

// ---------- the score ----------

// What the run would have been worth with every painting, at the same pace.
export function leftBehind(wing, run) {
  const missed = wing.paintings.filter((_, i) => !run.taken[i])
  return { missed, value: missed.reduce((n, p) => n + p.value, 0) }
}

// A whole night added up by what earned it.
export function nightSum(scores) {
  const out = { escapes: 0, art: 0, time: 0 }
  for (const s of scores)
    if (s.escaped) {
      out.escapes += s.points - s.lootValue - s.bonus
      out.art += s.lootValue
      out.time += s.bonus
    }
  return out
}
