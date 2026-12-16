// Seeds, dates and links. Everyone who opens the same date gets the same garden.
import { hashString, rng, pick, int, dayOf, msToMidnight, prettyDay, dayShift, randomId } from '../../../arcade/lib/rng.js'
export { hashString, rng, pick, int, dayOf, msToMidnight, prettyDay, dayShift, randomId }

// #day/2026-12-15/183 opens that day’s garden with a score to beat, and a fourth
// part carries the trails so the afternoon can be watched. #practice opens a
// random garden; #practice/k3x9q2ab/150/... opens a shared one.
export function parseHash(hash, today) {
  const [name, day, target, code] = String(hash || '')
    .replace(/^#/, '')
    .split('/')
  const digs = /^[A-Za-z0-9_.~-]{1,3000}$/.test(code || '') ? code : null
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
