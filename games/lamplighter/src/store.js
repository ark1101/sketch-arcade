import { dayShift } from './rng.js'
import { validLog } from './night.js'
import { read, write, share } from '../../../arcade/lib/store.js'
export { read, write, share }

// Saves keep only the moves. Results are rebuilt by playing them again, so a
// save can never disagree with the town.
const PREFIX = 'lamplighter:1:'
export const keyFor = (day) => PREFIX + day
export const validSave = (s) => !!s && validLog(s.log)

// The day's finished save, if there is one. Another tab may have finished it
// since this one loaded, and that's the one that counts.
export const finishedSave = (day) => {
  const s = read(keyFor(day))
  return s?.done && validSave(s) ? s : null
}

// Finished nights, newest first, for the stats sheet.
export function history() {
  const out = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key?.startsWith(PREFIX)) continue
    const save = read(key)
    if (save?.done) out.push({ day: key.slice(PREFIX.length), score: save.score ?? 0, burning: save.burning ?? 0, of: save.of ?? 8 })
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

// The town at dawn: a light for each lamp still burning, a dark one for each out.
export const lampLine = (burning, of) => '💡'.repeat(burning) + '⚫'.repeat(of - burning)

export function shareText({ title, score, burning, of, url }) {
  return ['Lamplighter · ' + title, lampLine(burning, of), score + ' glow · ' + burning + '/' + of + ' burning at dawn', url].join('\n')
}
