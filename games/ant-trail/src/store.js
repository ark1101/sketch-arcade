import { dayShift } from './rng.js'
import { validStep } from './colony.js'
import { read, write, share } from '../../../arcade/lib/store.js'
export { read, write, share }

// Saves keep only the trails. Results are rebuilt by running the afternoon again,
// so a save can never disagree with the ants.
const PREFIX = 'ant-trail:1:'
export const keyFor = (day) => PREFIX + day

export const validSave = (s) => !!s && Array.isArray(s.steps) && s.steps.length <= 6 && s.steps.every(validStep)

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

