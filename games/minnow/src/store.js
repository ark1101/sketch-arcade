import { dayShift } from './rng.js'
import { validLog } from './swim.js'
import { read, write, share } from '../../../arcade/lib/store.js'
export { read, write, share }

// Saves keep only what you told the minnow. Results are rebuilt by swimming
// again, so a save can never disagree with the reef.
const PREFIX = 'minnow:1:'
export const keyFor = (day) => PREFIX + day

// A save is today's input log (and how far it got), or a day finished on the
// old drawn-path Minnow, which keeps its score but can't be swum again.
export const validSave = (s) => !!s && (validLog(s.log) ? Number.isInteger(s.tick ?? 0) : !!s.done && Number.isFinite(s.score))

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
    if (save?.done) out.push({ day: key.slice(PREFIX.length), score: save.score ?? 0, home: save.home ?? 0 })
  }
  return out.sort((a, b) => (a.day < b.day ? 1 : -1))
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

// A fish for each one home, a bone for each one eaten, a dot for any left out.
export function fishLine(home, eaten, total) {
  return '🐟'.repeat(home) + '🦴'.repeat(eaten) + '·'.repeat(Math.max(0, total - home - eaten))
}

export function shareText({ title, score, home, eaten, total, url }) {
  return ['Minnow · ' + title, fishLine(home, eaten, total), home + ' of ' + total + ' home · ' + score + ' points', url].join('\n')
}

