import { dayShift } from './rng.js'
import { COLS, ROWS, BURNS, WATER, idx } from './land.js'
import { validLog } from './crew.js'

// Saves keep only your orders to the crew and how far the fight got. Results
// are rebuilt by replaying them, so a save can never disagree with the fire.
// Saves from the old two-phase game keep their finished score but no orders.
const PREFIX = 'firebreak:1:'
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

export const validSave = (s) =>
  !!s && (validLog(s.log) ? Number.isInteger(s.tick ?? 0) : !!s.done && Number.isFinite(s.score))

// Finished days, newest first, for the stats sheet.
export function history() {
  const out = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key?.startsWith(PREFIX)) continue
    const save = read(key)
    if (save?.done) out.push({ day: key.slice(PREFIX.length), score: save.score ?? 0, saved: save.saved ?? 0 })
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

// The valley as a 5 x 6 grid of squares: green where it was saved, yellow
// where it was partly burnt, red where it burnt, blue for open water.
export function emojiMap(valley, fire) {
  const rows = []
  for (let by = 0; by < 6; by++) {
    let row = ''
    for (let bx = 0; bx < 5; bx++) {
      let land = 0,
        burnt = 0,
        water = 0
      for (let y = Math.floor((by * ROWS) / 6); y < Math.floor(((by + 1) * ROWS) / 6); y++)
        for (let x = bx * 6; x < bx * 6 + 6; x++) {
          const i = idx(x, y)
          if (valley.land[i] === WATER) water++
          if (!BURNS[valley.land[i]]) continue
          land++
          if (fire.start[i] >= 0) burnt++
        }
      const share = land ? burnt / land : 0
      row += water > land ? '🟦' : share < 0.15 ? '🟩' : share < 0.5 ? '🟨' : '🟥'
    }
    rows.push(row)
  }
  return rows.join('\n')
}

export function shareText({ title, saved, cabins, of, score, map, url }) {
  return ['Firebreak · ' + title, map, Math.round(saved * 100) + '% saved · ' + cabins + '/' + of + ' cabins · ' + score, url].join('\n')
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
