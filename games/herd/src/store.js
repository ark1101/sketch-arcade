import { dayShift } from './rng.js'
import { AW, AH } from './field.js'

// Saves keep only the dog’s paths. Results are rebuilt by running them again, so a
// save can never disagree with the flock.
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

const point = (q) => Array.isArray(q) && Number.isInteger(q[0]) && Number.isInteger(q[1]) && q[0] >= 0 && q[0] <= AW && q[1] >= 0 && q[1] <= AH
const paths = (a) => Array.isArray(a) && a.length <= 60 && a.every((p) => Array.isArray(p) && p.length >= 1 && p.length <= 120 && p.every(point))
export const validSave = (s) => !!s && paths(s.paths)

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
