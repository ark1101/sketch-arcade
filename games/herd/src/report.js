// The results in words: where the time went, and what would have scored more.
import { TPS, LIMIT, PEN_POINTS, TIME_POINTS, BLACK_POINTS } from './flock.js'

export const mmss = (ticks) => {
  const s = Math.max(0, Math.ceil(ticks / TPS))
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}
const list = (names) => (names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1])

// The run cut up at each gate: [{ name, ticks, done }], first to last. The last
// one isn't done if the clock ran out on it. A flock that's through both gates in
// the same moment leaves a leg of no length, which is left out.
export function legs({ gates, herd, all }) {
  const names = ['Gate 1', 'Gate 2', 'Pen']
  const out = []
  let from = 0
  ;[...gates, herd.tick].forEach((at, i, ends) => {
    const last = i === ends.length - 1
    // `gates` has one entry for two gates passed at once.
    const name = last ? names[Math.min(2, herd.gate)] : names[herd.gate === 2 && gates.length === 1 ? 1 : i]
    if (at > from) out.push({ name, ticks: at - from, done: !last || all })
    from = at
  })
  return out
}

// One or two plain sentences on how to do better.
export function advice(field, res) {
  const out = res.herd.sheep.map((s, i) => (s.penned ? null : i)).filter((i) => i != null)
  if (!out.length) {
    const slow = legs(res).sort((a, b) => b.ticks - a.ticks)[0]
    const way = { 'Gate 1': 'getting to the first gate', 'Gate 2': 'getting to the second gate', Pen: 'getting them into the pen' }[slow.name]
    return `Most of the time went on ${way}: ${mmss(slow.ticks)}. Every ten seconds you save there is worth ${10 * TIME_POINTS}.`
  }
  const black = !!field.stubborn && !res.black
  const lost = out.length * PEN_POINTS + (black ? BLACK_POINTS : 0)
  if (out.length === 1 && black) return `Only the black sheep got away. She was worth ${lost} by herself, and with all ${res.of} in, every second left pays ${TIME_POINTS} more.`
  if (out.length <= 3) return `${list(out.map((i) => field.names[i]))} stayed out. That’s ${lost} points, and with all ${res.of} in, every second left pays ${TIME_POINTS} more.`
  if (res.herd.gate < field.fences.length)
    return `The clock beat you to the ${res.herd.gate ? 'second' : 'first'} gate. Keep behind them and go gently: a flock that stays together moves faster than one that scatters.`
  return `${out.length} stayed out, worth ${lost}. Bring them to the pen in one bunch: drive from behind, and lie down when they turn.`
}

// How much of the clock a leg took, for the strip on the results.
export const share = (ticks) => (ticks / LIMIT) * 100
