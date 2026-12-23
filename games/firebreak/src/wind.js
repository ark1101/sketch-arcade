// What the wind is about to do, for the strip over the map. No page needed.
import { SHIFT, TPS } from './fire.js'
import { gustAt, nextGust } from './crew.js'
import { GUST_WARN } from './valley.js'

// The wind blowing at tick t, and the next change you'd want to know about:
// { now, gust, next }, where next is null or { kind, wind, secs, soon }. A
// 'turn' is the wind turning for good, a 'gust' one that's nearly here, and
// 'back' the end of the one that's blowing.
export function windNews(valley, t) {
  const gust = gustAt(valley, t)
  const steady = valley.wind[t < SHIFT ? 0 : 1]
  const coming = nextGust(valley, t)
  const change = gust
    ? { kind: 'back', wind: steady, at: gust.at + gust.len }
    : coming && coming.at - t <= GUST_WARN
      ? { kind: 'gust', wind: coming.wind, at: coming.at }
      : t < SHIFT
        ? { kind: 'turn', wind: valley.wind[1], at: SHIFT }
        : null
  if (!change) return { now: steady, gust: false, next: null }
  const secs = Math.max(1, Math.ceil((change.at - t) / TPS))
  return { now: gust?.wind ?? steady, gust: !!gust, next: { kind: change.kind, wind: change.wind, secs, soon: change.kind !== 'back' && secs <= 5 } }
}
