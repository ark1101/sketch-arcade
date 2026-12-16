// Shared by the arcade's games: seeded random numbers and dates that were
// word-for-word the same in each game's own rng.js. Each game imports what it
// uses from here and re-exports what its own modules read.

export function hashString(text) {
  // FNV-1a, 32 bit.
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

// mulberry32: tiny, fast and identical in every browser.
export function rng(seed) {
  let a = hashString(String(seed))
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const pick = (r, list) => list[Math.floor(r() * list.length)]

export const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1))

export const pad = (n) => String(n).padStart(2, '0')

// The daily puzzle follows the player's own calendar day.
export const dayOf = (now = new Date()) =>
  now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate())

export function msToMidnight(now = new Date()) {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  return next.getTime() - now.getTime()
}

export const prettyDay = (day) =>
  new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
  })

export function dayShift(day, n) {
  return new Date(Date.parse(day + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10)
}

export const randomId = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0')

// #day/2026-12-15/1290 opens that day's puzzle with a score to beat, and a
// fourth part carries the run so it can be watched. #practice opens a random
// one; #practice/k3x9q2ab/980/... opens a shared one. (Firebreak, Downhill Line
// and Minnow read their links this way; the others have their own.)
export function parseHash(hash, today) {
  const [name, day, target, code] = String(hash || '')
    .replace(/^#/, '')
    .split('/')
  const digs = /^[A-Za-z0-9_.~-]{1,8000}$/.test(code || '') ? code : null
  if (name === 'practice') {
    const shared = /^[a-z0-9]{4,12}$/.test(day || '')
    return {
      mode: 'practice',
      day: today,
      id: shared ? day : null,
      target: shared && /^\d{1,5}$/.test(target || '') ? Number(target) : null,
      digs: shared ? digs : null,
    }
  }
  const valid =
    name === 'day' &&
    /^\d{4}-\d{2}-\d{2}$/.test(day || '') &&
    dayShift(day, 0) === day &&
    day >= '2026-01-01' &&
    day <= today
  return {
    mode: 'daily',
    day: valid ? day : today,
    target: valid && /^\d{1,5}$/.test(target || '') ? Number(target) : null,
    digs: valid ? digs : null,
  }
}
