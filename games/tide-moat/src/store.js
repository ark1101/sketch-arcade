import { dayShift } from './rng.js'
import { validStep } from './tide.js'

// Saves keep only the trenches. Results are rebuilt by running the tide again,
// so a save can never disagree with the sea.
const PREFIX = 'tide-moat:1:'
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

export const validSave = (s) => !!s && Array.isArray(s.steps) && s.steps.length <= 4 && s.steps.every(validStep)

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
