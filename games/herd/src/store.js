import { dayShift } from './rng.js'
import { validLog } from './flock.js'

// Saves keep only what you told the dog. Results are rebuilt by running it
// again, so a save can never disagree with the flock.
const PREFIX = 'herd:1:'
export const keyFor = (day) => PREFIX + day

export function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key))
  } catch {
    return null
  }
}
export function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* private mode or full storage: play on without saving */
  }
}

// A save is today's input log (and how far it got), or a day finished on the
// old drawn-path Herd, which keeps its score but can't be replayed.
export const validSave = (s) => !!s && (validLog(s.log) ? Number.isInteger(s.tick ?? 0) : !!s.done && Number.isFinite(s.score))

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

export async function share(text) {
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ text })
      return 'shared'
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled'
    }
  }
  try {
    await navigator.clipboard.writeText(text)
    return 'copied'
  } catch {
    return 'failed'
  }
}
