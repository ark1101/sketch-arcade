// Seeds, dates and links. Everyone who opens the same date robs the same museum.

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
export function shuffle(r, list) {
  const out = list.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

const pad = (n) => String(n).padStart(2, '0')
// The daily museum follows the player's own calendar day.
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

// #night/2026-12-15/1240 opens that night with a score to beat, and a fourth
// part carries the routes so the run can be watched. #practice opens a random
// practice museum; #practice/k3x9q2ab/980/... opens a shared one.
export function parseHash(hash, today) {
  const [name, day, target, code] = String(hash || '')
    .replace(/^#/, '')
    .split('/')
  const runs = /^[A-Za-z0-9_-]{2,1200}$/.test(code || '') ? code : null
  // Practice and endless runs carry their own seed: #practice/k3x9ab12/640/…
  if (name === 'practice' || name === 'endless') {
    const shared = /^[a-z0-9]{4,12}$/.test(day || '')
    return {
      mode: name,
      day: today,
      id: shared ? day : null,
      target: shared && /^\d{1,6}$/.test(target || '') ? Number(target) : null,
      runs: shared && name === 'practice' ? runs : null,
    }
  }
  const valid =
    name === 'night' &&
    /^\d{4}-\d{2}-\d{2}$/.test(day || '') &&
    dayShift(day, 0) === day &&
    day >= '2026-01-01' &&
    day <= today
  const score = Number(target)
  return {
    mode: 'daily',
    day: valid ? day : today,
    target: valid && /^\d{1,5}$/.test(target || '') ? score : null,
    runs: valid ? runs : null,
  }
}
