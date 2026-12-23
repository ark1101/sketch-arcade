// What today holds for a player: which dailies are finished, with what score,
// how many days in a row, and which machine to walk to next. The hub and every
// game page use it. It only reads the games' own saves (localStorage), and
// touches no page or storage until one of its functions is called.
//
// `store` is always optional: anything with Storage's getItem, key and length.
import { GAMES } from '../games.js'
import { dayOf, dayShift, msToMidnight } from './rng.js'
export { dayOf, dayShift, msToMidnight }

// The daily games in floor order: { id, title, short, href, color, since, timed }.
// `short` is the title where room is tight, `since` the first day a later
// arrival counts towards a full day, `timed` a race, where the lower score wins.
export const DAILIES = GAMES.filter((g) => g.status === 'play' && !g.story).map((g) => ({
  id: g.id,
  title: g.title,
  short: g.short || g.title,
  href: g.href,
  color: g.color,
  since: g.since || null,
  timed: !!g.timed,
}))

// Every daily keeps a day's run under <id>:1:<day>.
export const saveKey = (id, day) => id + ':1:' + day
const KEY = /^([a-z-]+):1:(\d{4}-\d{2}-\d{2})$/
const byId = new Map(DAILIES.map((d) => [d.id, d]))

// Asking for localStorage can itself throw, when a browser blocks it.
function storage() {
  try {
    return globalThis.localStorage || null
  } catch {
    return null
  }
}
function load(store, key) {
  try {
    return JSON.parse(store.getItem(key))
  } catch {
    return null
  }
}

// A finished save's score, or null if it isn't finished. Frame Job calls its
// score a total, and a race without a time never counted as run.
function scoreOf(game, save) {
  if (!save?.done) return null
  const v = Number(game.id === 'frame-job' ? save.total : save.score) || 0
  return game.timed && !(v > 0) ? null : v
}

// Whether a day is on the calendar: a damaged key can match KEY and not be.
function real(day) {
  const at = Date.parse(day + 'T12:00:00Z')
  return !Number.isNaN(at) && new Date(at).toISOString().slice(0, 10) === day
}

// Every day finished in every daily, from one pass over the saves:
// { herd: { '2026-12-22': 1185, … }, … }. A save that can't be read is skipped
// on its own and never hides the others.
export function readBook(store = storage()) {
  const book = Object.fromEntries(DAILIES.map((d) => [d.id, {}]))
  let n = 0
  try {
    n = store?.length || 0
  } catch {
    /* no storage */
  }
  for (let i = 0; i < n; i++) {
    const m = KEY.exec(store.key(i) || '')
    const game = m && byId.get(m[1])
    if (!game || !real(m[2])) continue
    const score = scoreOf(game, load(store, m[0]))
    if (score != null) book[game.id][m[2]] = score
  }
  return book
}

// The days in a race's book ({ day: time }) whose times stand as records. The first
// Downhill Line had you draw the skier's way down: those saves hold `paths`, and
// they were quicker by a different game's rules.
export function raceTimes(id, days, store = storage()) {
  return Object.keys(days)
    .filter((day) => !load(store, saveKey(id, day))?.paths)
    .map((day) => days[day])
}

// The dailies finished on a day, in floor order, with their scores:
// { 'frame-job': 838, herd: 1185 }. A finished game can score 0, so test with
// `id in done`, not with the score.
export function doneOn(day, store = storage()) {
  const out = {}
  for (const d of DAILIES) {
    const score = store && scoreOf(d, load(store, saveKey(d.id, day)))
    if (score != null) out[d.id] = score
  }
  return out
}

// Dailies begun on a day but not finished yet, as ids in floor order.
export function begunOn(day, store = storage()) {
  return DAILIES.filter((d) => {
    const save = store && load(store, saveKey(d.id, day))
    return save && typeof save === 'object' && !save.done
  }).map((d) => d.id)
}

// Whether a daily counts towards a full day on `day`.
export const dueOn = (d, day) => !d.since || d.since <= day

// Days with at least one daily finished, oldest first.
export const playedDays = (book) => [...new Set(Object.values(book).flatMap((days) => Object.keys(days)))].sort()

// Days on which every daily that was on the floor got finished, oldest first.
export const fullDays = (book) => playedDays(book).filter((day) => DAILIES.every((d) => !dueOn(d, day) || day in book[d.id]))

// Days in a row: the run that's still alive (today counts once it's played, and
// until then yesterday keeps it going), and the longest there has been.
export function streakOf(days, today) {
  const set = new Set(days)
  let best = 0
  for (const day of set) {
    if (set.has(dayShift(day, -1))) continue
    let n = 1
    while (set.has(dayShift(day, n))) n++
    best = Math.max(best, n)
  }
  let current = 0
  let day = set.has(today) ? today : dayShift(today, -1)
  while (set.has(day)) {
    current++
    day = dayShift(day, -1)
  }
  return { current, best }
}

// The machine to play next: the first unfinished daily after `currentId` in
// floor order, going round past the end, as an entry of DAILIES. Null once
// every daily is done. If the one you're on is the only one left (after a
// practice round, say) you get that one back. Any other id, Floodlight's say,
// starts from the first machine.
export function nextUp(currentId, day = dayOf(), store = storage()) {
  const done = doneOn(day, store)
  const at = DAILIES.findIndex((d) => d.id === currentId)
  for (let k = 1; k <= DAILIES.length; k++) {
    const d = DAILIES[(at + k) % DAILIES.length]
    if (dueOn(d, day) && !(d.id in done)) return d
  }
  return null
}

// Notes who's walking where, for the pages at both ends: the game's screen
// powers on as it loads (see the script at the top of each game's page), and
// the arcade opens at that machine afterwards.
export function headTo(id) {
  try {
    sessionStorage.setItem('arcade:enter', id)
    sessionStorage.setItem('arcade:at', id)
  } catch {
    /* no storage: it simply loads */
  }
}

// Goes straight from any page of the arcade to a game, the way the hub does.
// `hash` can carry a link's own part (#day/…). Without one, it's today's puzzle.
export function goTo(id, hash = '') {
  const game = GAMES.find((g) => g.id === id && g.href)
  if (!game) return
  headTo(id)
  location.href = new URL('../../' + game.href + hash, import.meta.url).href
}
