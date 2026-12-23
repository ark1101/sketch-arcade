// Who's who, and how the day went for each of them: names for the lost fish,
// what became of everyone, and what there was still to score. All of it is read
// off the swim afterwards, so none of it can change one.
import { SIBLINGS, RIDGES, MORAY_R, ridgeY } from './reef.js'
import { newSwim, stepLog, scoreOf, LIMIT } from './swim.js'
import { hashStr } from './pixel.js'

const NAMES = ['Pip', 'Dot', 'Flick', 'Minnie', 'Zip', 'Scoot', 'Tiddler', 'Squirt', 'Nib', 'Fin', 'Wisp', 'Speck']

// You first, then the five lost ones, the same all day.
export function familyNames(f) {
  const rest = NAMES.filter((n) => n !== f.hero)
  const from = hashStr('family:' + f.seed) % rest.length
  return [f.hero, ...Array.from({ length: SIBLINGS }, (_, i) => rest[(from + i) % rest.length])]
}

// Close calls. Take `before` ahead of a step, then ask what the step did.
export const before = (s) => ({ cudas: s.cudas.map((c) => c.state), morays: s.morays.map((e) => e.state) })
export function closeCalls(was, f, s) {
  const out = []
  const swimming = s.fish.filter((m) => m.state === 'swim' || m.state === 'join')
  s.cudas.forEach((c, i) => {
    if (was.cudas[i] !== 'lunge' || c.state !== 'rest') return
    if (s.events.some((e) => e.type === 'eaten' && e.by === 'cuda' && Math.hypot(e.x - c.x, e.y - c.y) < 7)) return
    const m = swimming.find((q) => q.id === c.prey)
    if (m) out.push({ by: 'cuda', x: m.x, y: m.y })
  })
  s.morays.forEach((e, i) => {
    if (was.morays[i] !== 'windup' || e.state !== 'strike' || e.prey >= 0) return
    const hole = f.morays[i]
    const m = swimming.find((q) => Math.hypot(q.x - hole.x, q.y - hole.y) < MORAY_R + 14)
    if (m) out.push({ by: 'moray', x: m.x, y: m.y })
  })
  return out
}

// The whole swim again, for the results: { fish, dodged, score }. Everyone's
// fate is 'home', 'cuda', 'moray', 'late' (still swimming when time ran out) or
// 'lost' (never found).
export function story(f, log) {
  const s = newSwim(f)
  const names = familyNames(f)
  const fate = names.map(() => 'lost')
  let i = 0,
    why = null,
    dodged = 0
  while (why !== 'done' && s.tick < LIMIT) {
    const was = before(s)
    ;[i, why] = stepLog(f, s, log, i)
    dodged += closeCalls(was, f, s).length
    for (const e of s.events) if (e.type === 'eaten') fate[e.id] = e.by
    s.events.length = 0
  }
  for (const m of s.fish) if (m.state !== 'eaten') fate[m.id] = m.state === 'home' ? 'home' : 'late'
  return { fish: names.map((name, id) => ({ id, name, fate: fate[id] })), dodged, score: scoreOf(s) }
}

const list = (names) => (names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1))

// Whereabouts on the reef, for next time.
export function whereabouts(f, { x, y }) {
  let k = 0
  while (k < RIDGES && y < ridgeY(f, k, x)) k++
  const deep = k === 0 ? 'before the first ridge' : k < RIDGES ? 'between the ridges' : 'past the last ridge'
  return deep + (x < 80 ? ', on the left' : x > 160 ? ', on the right' : ', in the middle')
}

// What would have scored more, in a line or two, best first.
export function tips(f, st) {
  const by = (...fates) => st.fish.filter((m) => fates.includes(m.fate))
  const out = []
  const lost = by('lost'),
    eaten = by('cuda', 'moray'),
    late = by('late')
  if (lost.length === SIBLINGS) out.push('The other five were never found: a hundred points each.')
  else if (lost.length === 1) out.push(`${lost[0].name} was ${whereabouts(f, f.siblings[lost[0].id - 1])}.`)
  else if (lost.length) out.push(`${list(lost.map((m) => m.name))} were never found: a hundred points each.`)
  if (eaten.some((m) => m.fate === 'cuda')) out.push('A barracuda can’t see into kelp or a silver shoal, and misses a fish that darts.')
  else if (eaten.length) out.push('A moray needs a moment to get over a strike: dart the line past while its stripes are gone.')
  if (late.length) out.push(`${list(late.map((m) => m.name))} ran out of time on the way.`)
  if (!out.length) out.push('Everyone home. Only a quicker swim would beat it, by a point a second.')
  return out.slice(0, 2)
}
