import { dayShift } from './rng.js'
import { MISS, validLog } from './ski.js'
import { read, write, share } from '../../../arcade/lib/store.js'
export { read, write, share }

// Saves keep only what you told the skier. Results are rebuilt by skiing it
// again, so a save can never disagree with the mountain.
const PREFIX = 'downhill:1:'
export const keyFor = (day) => PREFIX + day

// A save is today's input log (and how far it got), or a day finished on the
// old drawn-line Downhill, which keeps its time but can't be skied again.
export const validSave = (s) => !!s && (validLog(s.log) ? Number.isInteger(s.tick ?? 0) : !!s.done && Number.isFinite(s.score))

// The day's finished save, if there is one. Another tab may have finished it
// since this one loaded, and that's the one that counts.
export const finishedSave = (day) => {
  const s = read(keyFor(day))
  return s?.done && validSave(s) ? s : null
}

// Finished days, newest first, for the stats sheet. Times from the old drawn-line
// Downhill are marked `drawn`: those saves hold `paths`, and tidying never takes
// them away. It was a different race, so they don't count as anyone's fastest.
export function history() {
  const out = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key?.startsWith(PREFIX)) continue
    const save = read(key)
    if (save?.done && save.score > 0) out.push({ day: key.slice(PREFIX.length), score: save.score, misses: save.misses ?? 0, crashes: save.crashes ?? 0, drawn: !!save.paths })
  }
  return out.sort((a, b) => (a.day < b.day ? 1 : -1))
}
// The quickest of these days, leaving one out if you like, or null if there are none.
export function quickest(days, but = null) {
  const times = days.filter((p) => !p.drawn && p.day !== but).map((p) => p.score)
  return times.length ? Math.min(...times) : null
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

