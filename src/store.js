import { dayShift } from './rng.js'

// Saves keep only what the player chose (routes and cuts). Results are rebuilt
// by replaying them, so a save can never disagree with the simulation.
const PREFIX = 'frame-job:1:'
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

const isKnot = (k) => k && Number.isFinite(k.x) && Number.isFinite(k.y) && Number.isInteger(k.wait ?? 0)
const isRoute = (r) => Array.isArray(r) && r.length <= 40 && r.every(isKnot)
export function validSave(save) {
  if (!save || !Array.isArray(save.wings)) return false
  const plans = [...save.wings, ...(save.pending ? [save.pending] : [])]
  return plans.every(
    (p) => isRoute(p.knots) && Array.isArray(p.adjustments) && p.adjustments.every((a) => a === null || isRoute(a)),
  )
}

// Completed nights, newest first, for the stats sheet.
export function history() {
  const out = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key?.startsWith(PREFIX)) continue
    const save = read(key)
    if (save?.done) out.push({ day: key.slice(PREFIX.length), total: save.total ?? 0 })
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
