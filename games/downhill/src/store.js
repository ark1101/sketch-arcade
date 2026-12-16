import { dayShift } from './rng.js'
import { MISS, validLog } from './ski.js'

// Saves keep only what you told the skier. Results are rebuilt by skiing it
// again, so a save can never disagree with the mountain.
const PREFIX = 'downhill:1:'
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
// old drawn-line Downhill, which keeps its time but can't be skied again.
export const validSave = (s) => !!s && (validLog(s.log) ? Number.isInteger(s.tick ?? 0) : !!s.done && Number.isFinite(s.score))

// Finished days, newest first, for the stats sheet.
export function history() {
  const out = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key?.startsWith(PREFIX)) continue
    const save = read(key)
    if (save?.done && save.score > 0) out.push({ day: key.slice(PREFIX.length), score: save.score, misses: save.misses ?? 0, crashes: save.crashes ?? 0 })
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

// Times in hundredths of a second, as 18.42 or 1:03.10.
export function fmt(h) {
  h = Math.max(0, Math.round(h))
  const m = Math.floor(h / 6000),
    rest = h % 6000
  const sec = (Math.floor(rest / 100) + '.' + String(rest % 100).padStart(2, '0'))
  return m ? m + ':' + sec.padStart(5, '0') : sec
}

// The gates as they went: a flag for each one made, a white square for a miss.
export function gateLine(gates, colors) {
  return gates.map((g, i) => (g === 'ok' ? (colors[i] === 'red' ? '🟥' : '🟦') : '⬜')).join('')
}

export function shareText({ title, gates, colors, time, misses, crashes, score, dnf, url }) {
  const notes = [dnf ? 'DNF' : fmt(time) + ' s']
  if (misses) notes.push(misses + ' missed +' + fmt(misses * MISS))
  if (crashes) notes.push(crashes + (crashes === 1 ? ' fall' : ' falls'))
  return ['Downhill Line · ' + title, '⛷️ ' + gateLine(gates, colors) + ' 🏁', notes.join(' · ') + (misses ? ' = ' + fmt(score) : ''), url].join('\n')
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
