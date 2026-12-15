import { dayShift } from './rng.js'
import { validStep } from './swim.js'

// Saves keep only the paths. Results are rebuilt by swimming again, so a save
// can never disagree with the reef.
const PREFIX = 'minnow:1:'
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

export const validSave = (s) => !!s && Array.isArray(s.steps) && s.steps.length >= 1 && s.steps.length <= 3 && s.steps.every(validStep) && !!s.steps[0]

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
