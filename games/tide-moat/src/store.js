import { dayShift } from './rng.js'
import { validStep } from './tide.js'
import { read, write, share } from '../../../arcade/lib/store.js'
export { read, write, share }

// Saves keep only the trenches. Results are rebuilt by running the tide again,
// so a save can never disagree with the sea.
const PREFIX = 'tide-moat:1:'
export const keyFor = (day) => PREFIX + day

export const validSave = (s) => !!s && Array.isArray(s.steps) && s.steps.length <= 4 && s.steps.every(validStep)

// The day's finished save, if there is one. Another tab may have finished it
// since this one loaded, and that's the one that counts.
export const finishedSave = (day) => {
  const s = read(keyFor(day))
  return s?.done && validSave(s) ? s : null
}

// Finished days, newest first, for the stats sheet.
export function history() {
  const out = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key?.startsWith(PREFIX)) continue
    const save = read(key)
    if (save?.done) out.push({ day: key.slice(PREFIX.length), score: save.score ?? 0, towers: save.towers ?? null })
  }
  return out.sort((a, b) => (a.day < b.day ? 1 : -1))
}
// The best of the other days, or null if this is the first. Later ones too: a
// friend's link can bring back a day from before your best.
export function bestOther(day) {
  const past = history().filter((p) => p.day !== day)
  return past.length ? past.reduce((a, b) => (b.score > a.score ? b : a)) : null
}
export function streak(days, today) {
  const set = new Set(days)
  let day = set.has(today) ? today : dayShift(today, -1),
    n = 0
  while (set.has(day)) {
    n++
    day = dayShift(day, -1)
  }
  return n
}

// The four towers and the keep: standing, slumped or washed away.
export function partLine(parts) {
  return parts
    .slice(0, 5)
    .map((p) => (p >= 0.8 ? '🟨' : p >= 0.35 ? '🟧' : '🌊'))
    .join('')
}

export function shareText({ title, score, parts, url }) {
  return ['Tide Moat · ' + title, '🏰 ' + partLine(parts), score + '% of the castle still standing', url].join('\n')
}

