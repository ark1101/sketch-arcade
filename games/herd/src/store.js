import { dayShift } from './rng.js'
import { validLog } from './flock.js'
import { read, write, share } from '../../../arcade/lib/store.js'
export { read, write, share }

// Saves keep only what you told the dog. Results are rebuilt by running it
// again, so a save can never disagree with the flock.
const PREFIX = 'herd:1:'
export const keyFor = (day) => PREFIX + day

// A save is today's input log (and how far it got), or a day finished on the
// old drawn-path Herd, which keeps its score but can't be replayed.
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
    if (save?.done) out.push({ day: key.slice(PREFIX.length), score: save.score ?? 0, penned: save.penned ?? 0, seconds: save.seconds ?? 0 })
  }
  return out.sort((a, b) => (a.day < b.day ? 1 : -1))
}
// The best score from any day before this one, or null if this is the first.
export function bestBefore(day) {
  const past = history().filter((p) => p.day < day)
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

// The flock as it ended: a sheep for each one penned, a cloud for each one
// left out, then the time.
export function flockLine(penned, of) {
  return '🐑'.repeat(penned) + '☁️'.repeat(of - penned)
}

export function shareText({ title, penned, of, time, score, url }) {
  return ['Herd · ' + title, flockLine(penned, of), penned + '/' + of + ' penned' + (time ? ' in ' + time : '') + ' · ' + score, url].join('\n')
}

