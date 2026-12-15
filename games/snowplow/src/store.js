import { dayShift } from './rng.js'
import { BX, BY, blockEdges } from './town.js'

// Saves keep only the route. Results are rebuilt by driving it again, so a
// save can never disagree with the town.
const PREFIX = 'snowplow:1:'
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

const dirs = (a) => Array.isArray(a) && a.length <= 200 && a.every((d) => d === 0 || d === 1 || d === 2 || d === 3)
export const validSave = (s) => !!s && (s.route == null || dirs(s.route)) && (s.draft == null || dirs(s.draft))

// Finished days, newest first, for the stats sheet.
export function history() {
  const out = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key?.startsWith(PREFIX)) continue
    const save = read(key)
    if (save?.done) out.push({ day: key.slice(PREFIX.length), score: save.score ?? 0, homes: save.homes ?? 0, of: save.of ?? 1, bus: !!save.bus })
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

// The town as a 6 x 4 grid of squares: green where most streets were plowed,
// yellow where some were, white where the snow is untouched. The school is 🏫.
export function emojiMap(town, run) {
  const rows = []
  for (let cy = 0; cy < BY / 2; cy++) {
    let row = ''
    for (let cx = 0; cx < BX; cx++) {
      const blocks = [cy * 2 * BX + cx, (cy * 2 + 1) * BX + cx]
      if (blocks.some((b) => town.specials[b] === 'school')) {
        row += '🏫'
        continue
      }
      const streets = new Set(blocks.flatMap((b) => blockEdges(b)).filter((e) => town.open[e]))
      let done = 0
      for (const e of streets) if (run.firstAt[e] >= 0) done++
      const share = streets.size ? done / streets.size : 0
      row += share >= 0.6 ? '🟩' : share >= 0.2 ? '🟨' : '⬜'
    }
    rows.push(row)
  }
  return rows.join('\n')
}

export function shareText({ title, homes, of, bus, early, score, map, url }) {
  return ['Snowplow · ' + title, map, homes + '/' + of + ' homes · ' + early + '/3 early · ' + (bus ? '🚌 on time' : '🚌 stuck') + ' · ' + score, url].join('\n')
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
