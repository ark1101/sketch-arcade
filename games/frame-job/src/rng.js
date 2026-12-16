// Seeds, dates and links. Everyone who opens the same date robs the same museum.
import { hashString, rng, pick, int, dayOf, msToMidnight, prettyDay, dayShift } from '../../../arcade/lib/rng.js'
export { hashString, rng, pick, int, dayOf, msToMidnight, prettyDay, dayShift }

export function shuffle(r, list) {
  const out = list.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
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
