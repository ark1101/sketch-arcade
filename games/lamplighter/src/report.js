// The night in words and numbers, for the results: how many lamps burned each
// turn, what put them out, and what would have scored more. Replays the moves
// through the rules, so it can't disagree with the score.
import { SIDE_NAMES } from './town.js'
import { newNight, step, canMove, clockAt, MOVES } from './night.js'

const WAYS = { n: 'north', e: 'east', s: 'south', w: 'west' }
const copy = (st) => ({ ...st, lit: st.lit.slice() })

// The move that would have left most lamps burning that turn, if any beats `glow`.
function better(town, st, glow) {
  let best = null
  for (const m of MOVES) {
    if (!canMove(town, st, m)) continue
    const n = step(town, copy(st), m).glow
    if (n > glow) (glow = n), (best = m)
  }
  return best
}

// { glow: lamps burning after each turn, lamps: turns each one burned, blows }.
// A blow is one gust or shower that put lamps out: when, from where (null for
// rain), which lamps, for how many turns between them they stayed dark, and the
// step that would have saved some.
export function storyOf(town, log) {
  const st = newNight(town)
  const story = { glow: [], lamps: town.lamps.map(() => 0), blows: [] }
  const out = town.lamps.map(() => null)
  for (const m of log) {
    const was = copy(st)
    const res = step(town, st, m)
    if (!res) break
    for (const i of res.lit) out[i] = null
    const add = (from, lamps) => {
      if (!lamps.length) return
      const blow = { t: st.t, from, lamps, dark: 0, dodge: better(town, was, res.glow) }
      story.blows.push(blow)
      for (const i of lamps) out[i] = blow
    }
    const seen = new Set()
    for (const gst of res.gusts) {
      add(gst.from, gst.hits.filter((i) => !seen.has(i)))
      gst.hits.forEach((i) => seen.add(i))
    }
    add(null, res.out.filter((i) => !seen.has(i)))
    st.lit.forEach((on, i) => {
      if (on) story.lamps[i]++
      else if (out[i]) out[i].dark++
    })
    story.glow.push(res.glow)
  }
  return story
}

export const lostTo = (story) => ({
  wind: story.blows.reduce((n, b) => n + (b.from ? b.lamps.length : 0), 0),
  rain: story.blows.reduce((n, b) => n + (b.from ? 0 : b.lamps.length), 0),
})

// One or two plain sentences on what would have scored more. `par` is what a
// careful night in this town makes (solver.js).
export function advice(town, story, score, par) {
  if (!story.glow.some((n) => n)) return 'Not a lamp was lit. Her pole lights the one she’s at and any right beside her.'
  if (score >= par) return `Hardly a night in ${town.name} could go better.`
  const worst = story.blows.reduce((a, b) => (b.dark > (a?.dark ?? 2) ? b : a), null)
  const third = story.glow.findIndex((n) => n >= 3) + 1
  const good = `A careful night here makes about ${par}.`
  if (!third) return `There were never three lamps burning at once. ${good}`
  if (third > 14) return `It took until ${clockAt(third)} to get three lamps burning. The calm hours after dusk are the time for it. ${good}`
  if (!worst) return good
  const many = worst.lamps.length > 1
  const what = worst.from ? `The ${SIDE_NAMES[worst.from]} wind` : 'The rain'
  const step = worst.dodge === 'z' ? 'Standing still' : `One step ${WAYS[worst.dodge]}`
  return `${what} at ${clockAt(worst.t)} took ${many ? worst.lamps.length + ' lamps' : 'a lamp'}, and that cost ${worst.dark} glow before ${many ? 'they were' : 'it was'} lit again. ${worst.dodge ? step + ' just then would have been better. ' : ''}${good}`
}
