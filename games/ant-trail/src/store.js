import { dayShift } from './rng.js'
import { validStep } from './colony.js'

// Saves keep only the trails. Results are rebuilt by running the afternoon again,
// so a save can never disagree with the ants.
const PREFIX = 'ant-trail:1:'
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

export const validSave = (s) => !!s && Array.isArray(s.steps) && s.steps.length <= 6 && s.steps.every(validStep)

// Finished days, newest first, for the stats sheet.
export function history() {
  const out = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key?.startsWith(PREFIX)) continue
    const save = read(key)
    if (save?.done) out.push({ day: key.slice(PREFIX.length), score: save.score ?? 0, lost: save.lost ?? 0 })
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

const EMOJI = { cookie: '🍪', strawberry: '🍓', sugar: '🧁', apple: '🍎', bread: '🍞', candy: '🍬' }

// One of the food for every 20 crumbs carried home, up to ten.
export function crumbLine(crumbs, kind) {
  const n = Math.min(10, Math.floor(crumbs / 20))
  return (EMOJI[kind] || '🍪').repeat(n) || '·'
}

export function shareText({ title, crumbs, lost, kind, url }) {
  return ['Ant Trail · ' + title, '🐜 ' + crumbLine(crumbs, kind), crumbs + ' crumbs home' + (lost ? ' · 🪲 ' + lost + ' lost to the beetle' : ''), url].join('\n')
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
