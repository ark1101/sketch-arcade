// Keeps the browser's storage from filling up over the months.
//
// The live games save every input of every day's run, and each board this
// browser signs keeps its share code. A daily player would fill a good part of
// the browser's ~5 MB in a year, and then saves would start to fail. So once a
// day is KEEP_DAYS old it shrinks to what the stats need: the score and its
// summary stay (it still counts everywhere), only the replay goes.
export const KEEP_DAYS = 60
const LIVE = /^(firebreak|herd|downhill|minnow):1:(\d{4}-\d{2}-\d{2})$/
const SIGNED = /^arcade:hs:[a-z-]+:(\d{4}-\d{2}-\d{2})$/

const dayNumber = (day) => Math.floor(Date.parse(day + 'T12:00:00Z') / 864e5)

// Returns how many entries it shrank or removed.
export function tidy(store, today = new Date().toISOString().slice(0, 10), keep = KEEP_DAYS) {
  let n = 0
  try {
    if (store === undefined) store = globalThis.localStorage // asking can throw, where it's blocked
    const cutoff = dayNumber(today) - keep
    const keys = []
    for (let i = 0; i < store.length; i++) keys.push(store.key(i))
    for (const key of keys) {
      const m = key?.match(LIVE) || key?.match(SIGNED)
      if (!m) continue
      const day = m[m.length - 1]
      if (!(dayNumber(day) < cutoff)) continue
      let v
      try {
        v = JSON.parse(store.getItem(key))
      } catch {
        continue
      }
      if (!v || typeof v !== 'object') continue
      if (LIVE.test(key)) {
        if (!v.done) {
          // A fight left unfinished long ago can never be finished.
          store.removeItem(key)
          n++
        } else if (v.log) {
          delete v.log
          delete v.tick
          store.setItem(key, JSON.stringify(v))
          n++
        }
      } else if (!v.rank) {
        // Sent but never placed: nothing to show for it.
        store.removeItem(key)
        n++
      } else if (v.code || v.next) {
        // `next` and `queued` are runs that were still waiting to be sent, far
        // too late now (see board.js). The place it took stays.
        delete v.code
        delete v.next
        delete v.queued
        store.setItem(key, JSON.stringify(v))
        n++
      }
    }
  } catch {
    /* no storage, or it's locked: try again next visit */
  }
  return n
}
