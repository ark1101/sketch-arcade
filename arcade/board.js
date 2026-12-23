// The shared hi-score table. Each game signs its counted daily run here, and
// the hub shows the leaders.
//
// Anyone can read the board straight from the database. Writing goes through
// the `submit` server function (supabase/functions/submit), which replays the
// run from its share code with the game's own rules before it accepts it, so
// the score on the board is always the score the run really earns.
import { cleanInitials, okInitials } from './initials.js'

export const API = 'https://kfttolqdsjzsqoffwfdc.supabase.co'
// A publishable key: it only lets visitors read the board, and is meant to be public.
const KEY = 'sb_publishable_UPpIVQFSWlYmbaj68kmsIQ_PF4WVPko'

// Downhill Line scores a time in hundredths of a second, so lower wins there.
export const LOWER_WINS = new Set(['downhill'])

const PLAYER = 'arcade:player'
const INITIALS = 'arcade:initials'
const WATCH = 'arcade:watch'
const sentKey = (game, day) => 'arcade:hs:' + game + ':' + day
// What this browser sent to a day's board, and the place it got.
export const sentRun = (game, day) => load(sentKey(game, day))

// Every board this browser has signed for one game, newest day first.
export function myBoards(game, store) {
  const out = []
  const head = 'arcade:hs:' + game + ':'
  try {
    if (store === undefined) store = globalThis.localStorage // asking can throw, where it's blocked
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i)
      if (!k?.startsWith(head)) continue
      const day = k.slice(head.length)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue
      let v
      try {
        v = JSON.parse(store.getItem(k))
      } catch {
        continue
      }
      if (v?.rank && Number.isFinite(v.score)) out.push({ day, rank: v.rank, score: v.score, initials: v.initials || '', code: v.code })
    }
  } catch {
    /* no storage: no history */
  }
  return out.sort((a, b) => (a.day < b.day ? 1 : -1))
}

// ---------- small helpers ----------

const pad = (n) => String(n).padStart(2, '0')
export const localDay = (now = new Date()) => now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate())
const shortDay = (day) =>
  new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })
export const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10)
// The Monday that starts a day's week: the weekly board runs Monday to Sunday.
export const weekStart = (day) => addDays(day, -((new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7))
// How many of a week's days count towards its board.
export const WEEK_DAYS = 5
// The board opened on December 15, 2026, and takes runs from a day either side.
export const FIRST_DAY = '2026-12-14'
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// Where the browser won't save (a private window, or storage that's full) an
// entry lasts as long as the page, so a run can still be signed.
const unsaved = new Map()
function load(key) {
  if (unsaved.has(key)) return unsaved.get(key)
  try {
    return JSON.parse(localStorage.getItem(key))
  } catch {
    return null
  }
}
function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    unsaved.delete(key)
  } catch {
    unsaved.set(key, value)
  }
}

// Scores as each game shows them.
export function fmtScore(game, v) {
  if (game === 'downhill') {
    const m = Math.floor(v / 6000),
      rest = v % 6000
    const s = Math.floor(rest / 100) + '.' + pad(rest % 100)
    return m ? m + ':' + s.padStart(5, '0') : s
  }
  if (game === 'tide-moat') return v + '%'
  if (game === 'floodlight') return v.toLocaleString('en-US')
  return String(v)
}

// A week's total: several days added up, so Tide Moat's is points, not a percentage.
export const fmtWeek = (game, v) => (game === 'tide-moat' ? String(v) : fmtScore(game, v))

// The link that loads a run in its game, ready to watch.
export function runHash(game, row) {
  // A Floodlight arcade run is fifteen fights long: there's no page to watch one on.
  if (!row.code || game === 'floodlight') return null
  return (game === 'frame-job' ? '#night/' : '#day/') + row.day + '/' + row.score + '/' + row.code
}

// How long ago a run was signed, short enough for a phone's row.
export function ago(iso, now = Date.now()) {
  const m = Math.floor((now - Date.parse(iso)) / 60000)
  if (!Number.isFinite(m)) return ''
  if (m < 1) return 'just now'
  if (m < 60) return m + 'm ago'
  if (m < 48 * 60) return Math.floor(m / 60) + 'h ago'
  return Math.floor(m / 1440) + 'd ago'
}

// ---------- who's playing ----------

export function playerId() {
  let id = load(PLAYER)
  if (typeof id === 'string' && /^[0-9a-f-]{36}$/.test(id)) return id
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  id = h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20)
  save(PLAYER, id)
  return id
}
export const myInitials = () => {
  const s = load(INITIALS)
  return okInitials(s) ? s : null
}
export const setInitials = (s) => save(INITIALS, s)

// ---------- talking to the board ----------

const headers = { apikey: KEY, 'Content-Type': 'application/json' }
// How long to wait for an answer. Signing takes longer: the server replays the
// whole run, and may have to wake up first.
const READ_MS = 8000
const SEND_MS = 25000

// What went wrong, as one word, so the page can say it plainly.
export class BoardError extends Error {
  constructor(why, status = 0) {
    super('board: ' + why)
    this.why = why
    this.status = status
  }
}
const WHY = {
  offline: 'You’re offline.',
  timeout: 'The board took too long to answer.',
  busy: 'Too many tries at once. Give it a minute.',
  down: 'The board is out of order just now.',
  unreachable: 'Couldn’t reach the board.',
}
// What an answer's status means. Only the server function's own refusals are
// final: anything else (a deploy, an outage, a full rate limit) may pass.
export function whyStatus(status) {
  if (status === 429) return 'busy'
  if (status === 408 || status === 504) return 'timeout'
  if ([400, 409, 413, 422].includes(status)) return 'refused'
  return 'down'
}

async function ask(path, { ms = READ_MS, ...opts } = {}) {
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), ms)
  try {
    const r = await fetch(API + path, { ...opts, headers: { ...headers, ...opts.headers }, signal: stop.signal })
    const text = await r.text()
    let body = null
    try {
      body = JSON.parse(text)
    } catch {
      /* not JSON */
    }
    return { ok: r.ok, status: r.status, body, total: Number((r.headers.get('content-range') || '').split('/')[1] || NaN) }
  } catch {
    throw new BoardError(stop.signal.aborted ? 'timeout' : globalThis.navigator?.onLine === false ? 'offline' : 'unreachable')
  } finally {
    clearTimeout(timer)
  }
}
async function read(path, opts) {
  const r = await ask(path, opts)
  if (!r.ok || (r.body == null && opts?.method !== 'HEAD')) throw new BoardError(r.ok ? 'down' : whyStatus(r.status), r.status)
  return r
}

const scoresOf = (game, day) => '&game=eq.' + encodeURIComponent(game) + (day ? '&day=eq.' + day : '')
const bestFirst = (game) => '&order=score.' + (LOWER_WINS.has(game) ? 'asc' : 'desc') + ',created_at.asc'

// One game's best runs: a single day's, or of all time.
export async function fetchBoard(game, day = null, limit = 10) {
  const q = '/rest/v1/scores?select=initials,score,code,day,created_at' + scoresOf(game, day) + bestFirst(game) + '&limit=' + limit
  const { body: rows, total } = await read(q, { headers: { Prefer: 'count=exact' } })
  return { rows, total: Number.isFinite(total) ? total : rows.length }
}

// Just the scores on a day's board, best first (the first thousand), for your
// own place, the gap to the next one and how the day's scores spread.
export async function fetchScores(game, day) {
  const { body } = await read('/rest/v1/scores?select=score' + scoresOf(game, day) + bestFirst(game) + '&limit=1000')
  return body.map((r) => r.score)
}

// The place a score holds among all of a game's runs.
export async function fetchPlace(game, score) {
  const q = '/rest/v1/scores?select=id' + scoresOf(game) + '&score=' + (LOWER_WINS.has(game) ? 'lt.' : 'gt.') + score
  const { total } = await read(q, { method: 'HEAD', headers: { Prefer: 'count=exact' } })
  return Number.isFinite(total) ? total + 1 : null
}

const byGame = (rows, extra = {}) => {
  const out = {}
  for (const row of rows) (out[row.game] ||= []).push({ ...row, ...extra })
  return out
}

// Every game's top three for one day, for the hub.
export async function fetchLeaders(day) {
  const { body } = await read('/rest/v1/rpc/leaders', { method: 'POST', body: JSON.stringify({ p_day: day }) })
  return byGame(body, { day })
}

// Every game's weekly board for the week a day falls in: the top ten, each
// player's best five days added up, plus this player's own row if they're
// further down. The server adds up by player, so ids never leave it.
export async function fetchWeek(day, player = null) {
  const { body } = await read('/rest/v1/rpc/weekly', { method: 'POST', body: JSON.stringify({ p_day: weekStart(day), p_player: player }) })
  return byGame(body)
}

// Sends a finished run. The server replays it and decides the score. Always
// answers: { ok: true, rank, score, initials } or { ok: false, why, error }.
export async function submitRun({ game, day, code, initials, player }) {
  try {
    const r = await ask('/functions/v1/submit', { method: 'POST', ms: SEND_MS, body: JSON.stringify({ game, day, code, initials, player }) })
    if (r.ok && r.body?.rank) return { status: r.status, ...r.body, ok: true }
    return { status: r.status, error: r.body?.error, ok: false, why: r.ok ? 'down' : whyStatus(r.status) }
  } catch (e) {
    return { ok: false, status: 0, why: e.why || 'unreachable' }
  }
}

// ---------- working out places ----------

// Equal scores share a place, as the server counts them: 1ST, 2ND, 2ND, 4TH.
export const sharedPlaces = (rows) => rows.map((r) => rows.findIndex((o) => o.score === r.score) + 1)

// Where a score stands among a day's: its place, how many it ties with, the
// share of the other players it beats, the gap to the next place up, and from
// first place, the lead over second.
// Null if the score isn't there (an entry can be pulled off the board).
export function standing(scores, mine, lower = false, total = scores.length) {
  if (!scores.includes(mine)) return null
  const better = scores.filter((s) => (lower ? s < mine : s > mine))
  const ties = scores.filter((s) => s === mine).length - 1
  const others = Math.max(total, scores.length) - 1
  const worse = others - better.length - ties
  const behind = scores.filter((s) => (lower ? s > mine : s < mine))
  const near = better.length ? (lower ? Math.max(...better) : Math.min(...better)) : null
  return {
    place: better.length + 1,
    total: others + 1,
    ties,
    beat: others ? Math.floor((worse * 100) / others) : 0,
    next: near == null ? null : { place: better.filter((s) => s !== near).length + 1, gap: Math.abs(near - mine) },
    lead: near == null && !ties && behind.length ? Math.abs(mine - (lower ? Math.min(...behind) : Math.max(...behind))) : null,
  }
}

// How a day's scores spread, as so many columns from worst to best, plus the
// column a score falls in. The slowest few share the first column, so one bad
// run doesn't squash everybody else into the last.
export function spread(scores, mine = null, lower = false, columns = 12) {
  const s = [...scores].sort((a, b) => (lower ? b - a : a - b))
  const from = s[Math.floor(s.length * 0.05)],
    to = s.at(-1)
  if (from === to) return null
  const at = (v) => Math.max(0, Math.min(columns - 1, Math.floor(((v - from) / (to - from)) * columns)))
  const counts = Array(columns).fill(0)
  for (const v of s) counts[at(v)]++
  return { counts, mine: mine == null ? -1 : at(mine) }
}

// ---------- signing ----------
//
// Each day this browser signs keeps one entry, arcade:hs:<game>:<day>:
//   { code }                          finished, waiting to be signed
//   { code, rank, score, initials }   on the board
//   { code, refused }                 turned down, for good
// and either of the first two may also have
//   next: [codes]   more runs to send (Floodlight takes the day's best)
//   queued: 1       a send was tried, so it's sent again by itself: when the
//                   browser is back online, or on the next visit to any page.
// The server takes a run once per player per day and hands back the same entry
// if it's sent again, so sending twice does no harm.

// The server's own rule: a day either side of today, for time zones.
export const stillAccepted = (day, now = Date.now()) => Math.abs(Date.parse(day + 'T12:00:00Z') - now) < 30 * 3600e3
// The days this page signs: today's, and yesterday's if you finished it just
// after midnight.
const signable = (day, now = Date.now()) => day === localDay(new Date(now)) || day === localDay(new Date(now - 3 * 3600e3))

const KEEP_RUNS = 4
// The codes an entry still has to send, oldest first.
export const unsent = (rec) => [...(typeof rec?.code === 'string' && !rec.rank && !rec.refused ? [rec.code] : []), ...(Array.isArray(rec?.next) ? rec.next : [])]

// The entry once a run is finished.
export function withRun(rec, code) {
  if (!rec || rec.refused) return rec?.code === code ? rec : { code }
  if (rec.code === code || rec.next?.includes(code)) return rec
  return { ...rec, next: [...(rec.next || []), code].slice(-KEEP_RUNS) }
}

// The entry once the server has answered about one of its runs.
export function settled(rec, code, answer) {
  const rest = unsent(rec).filter((c) => c !== code)
  let out
  if (answer.ok) {
    // `already`: the run that was there stands, so its own code stays with it.
    const old = answer.already && rec.rank ? rec.code : code
    out = { code: old, rank: answer.rank, score: answer.score, initials: answer.initials }
  } else if (rec.rank) out = { code: rec.code, rank: rec.rank, score: rec.score, initials: rec.initials }
  else if (rest.length) out = { code: rest.shift() }
  else out = { code, refused: (answer.error || 'The board turned this run down.').replace(/'/g, '’') }
  if (rest.length) out.next = rest
  if (unsent(out).length) out.queued = 1
  return out
}

// Runs waiting to be sent again, from every game. One whose day the server
// no longer takes is dropped (with nothing else in it, its entry goes too).
export function queuedRuns(store, now = Date.now()) {
  const out = []
  try {
    if (store === undefined) store = globalThis.localStorage
    const keys = []
    for (let i = 0; i < store.length; i++) keys.push(store.key(i))
    for (const key of keys) {
      const m = key?.match(/^arcade:hs:([a-z-]+):(\d{4}-\d{2}-\d{2})$/)
      if (!m) continue
      let rec
      try {
        rec = JSON.parse(store.getItem(key))
      } catch {
        continue
      }
      if (!rec?.queued) continue
      if (stillAccepted(m[2], now)) out.push({ game: m[1], day: m[2] })
      else if (rec.rank) {
        const { next, queued, ...kept } = rec
        store.setItem(key, JSON.stringify(kept))
      } else store.removeItem(key)
    }
  } catch {
    /* no storage: nothing waits */
  }
  return out
}

const sending = new Set() // entries being sent right now
const failed = new Map() // and why the last try didn't work
const hearers = new Set() // told when either changes
const tell = (key) => hearers.forEach((f) => f(key))

// Two pages (the hub and a game, say) never send the same entry at once.
const alone = (name, fn) => (globalThis.navigator?.locks ? navigator.locks.request(name, fn) : fn())

// Sends an entry's runs, one after the other. True if they all got through.
export async function sendRuns(game, day) {
  const key = sentKey(game, day)
  const initials = myInitials()
  if (!initials || sending.has(key)) return true
  sending.add(key)
  failed.delete(key)
  tell(key)
  try {
    await alone(key, async () => {
      // Read again each time: another page may have sent it, or added to it.
      for (let rec = load(key), code; (code = unsent(rec)[0]) != null; rec = load(key)) {
        // Marked first, so it's still sent if this page closes halfway.
        save(key, { ...rec, queued: 1 })
        const r = await submitRun({ game, day, code, initials, player: playerId() })
        if (!r.ok && r.why !== 'refused') return failed.set(key, r.why)
        // The server's list of initials can be stricter than this page's.
        if (r.status === 400 && /initials/i.test(r.error || '')) {
          save(key, { ...rec, queued: undefined })
          return failed.set(key, 'initials')
        }
        save(key, settled(load(key) || rec, code, r))
      }
    })
  } catch {
    failed.set(key, 'unreachable')
  } finally {
    sending.delete(key)
  }
  tell(key)
  const why = failed.get(key)
  if (!why) tries = 0
  else if (why !== 'initials') tryLater()
  return !why
}

// While the page is open, a run that didn't get through is tried a few more
// times, further and further apart.
let tries = 0
let timer = 0
function tryLater() {
  clearTimeout(timer)
  if (tries < 3) timer = setTimeout(flushRuns, 65000 * 2 ** tries++ + Math.random() * 10000)
}

let flushing = false
// Sends everything that's waiting, one run at a time, and stops once there's no
// getting through. A server that answers badly, or not in time, may only be
// choking on that one run, so the ones behind it still get their turn.
export async function flushRuns() {
  if (flushing) return
  flushing = true
  try {
    for (const { game, day } of queuedRuns()) {
      if (!(await sendRuns(game, day)) && !['down', 'timeout'].includes(failed.get(sentKey(game, day)))) break
    }
  } finally {
    flushing = false
  }
}
let watchingQueue = false
function watchQueue() {
  if (watchingQueue) return
  watchingQueue = true
  setTimeout(flushRuns, 2500)
  addEventListener('online', () => {
    tries = 0
    flushRuns()
  })
}

// ---------- watching a run from the board ----------

// Flags a run's link so the game that loads it starts the replay.
export function flagWatch(hash, who) {
  try {
    sessionStorage.setItem(WATCH, JSON.stringify({ hash, who }))
  } catch {
    /* no storage: the link still loads, ready to watch */
  }
}

// Loads a run's link in this page, flagged so the game starts the replay.
export function watchRun(hash, who) {
  flagWatch(hash, who)
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'))
  else location.hash = hash
}

// After a load: whose run the board asked to watch, if this is it. Once only.
export function takeWatch() {
  let w = null
  try {
    w = JSON.parse(sessionStorage.getItem(WATCH))
    sessionStorage.removeItem(WATCH)
  } catch {
    return null
  }
  return w && w.hash === location.hash ? w.who || 'THEIR' : null
}

// ---------- the board inside a game ----------

const TAB_NAMES = { today: 'Day', week: 'Week', all: 'All time', mine: 'Yours' }
const TABS = ['today', 'week', 'all', 'mine']
// Arcade ranks: 1ST, 2ND, 3RD, 4TH…
export const place = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'TH' : ['TH', 'ST', 'ND', 'RD'][n % 10] || 'TH')
const many = (n, one, more = one + 's') => n.toLocaleString('en-US') + ' ' + (n === 1 ? one : more)

const PLAY_ICON = '<svg viewBox="0 0 7 7" shape-rendering="crispEdges" aria-hidden="true"><path d="M1 0h2v1h1v1h1v1h1v1h-1v1h-1v1h-1v1h-2z"/></svg>'
const BACK_ICON = '<svg viewBox="0 0 7 7" shape-rendering="crispEdges" aria-hidden="true"><path d="M6 0h-2v1h-1v1h-1v1h-1v1h1v1h1v1h1v1h2z"/></svg>'

// The page links the board's styles; this is for one that doesn't yet.
function needStyle() {
  if (document.querySelector('link[href*="lib/board.css"]')) return
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = new URL('./lib/board.css', import.meta.url).href
  document.head.appendChild(link)
}

// The day's scores as small columns, worst on the left, with yours lit up.
function columnsSvg(sp) {
  const top = Math.max(...sp.counts)
  const bars = sp.counts
    .map((n, i) => {
      const h = n ? Math.max(1, Math.round((n / top) * 12)) : 0
      return h ? `<rect class="${i === sp.mine ? 'you' : ''}" x="${i * 4}" y="${12 - h}" width="3" height="${h}"/>` : ''
    })
    .join('')
  return `<svg class="hs-spread" viewBox="0 0 48 14" width="96" height="28" shape-rendering="crispEdges" aria-hidden="true">${bars}<rect class="floor" y="13" width="47" height="1"/></svg>`
}

// Whether a row on a board is the run this browser signed that day. (Old
// entries lose their code when they're tidied away.)
function isMine(rec, row) {
  if (!rec?.rank) return false
  return rec.code ? rec.code === row.code : rec.score === row.score && rec.initials === row.initials
}

// One game's board (the hub switches it between games with `show`).
// `onChange` is called when the panel line needs redrawing, `empty` fills an
// empty board, `onWatch(hash, who, game)` plays a run (by default here, in this
// page), `canWatch(game, row)` keeps today's runs hidden from anyone who
// hasn't played today's puzzle yet, and `join` says how to get on the board.
const JOIN = 'Finish today’s puzzle on your first try to get on the board.'
const EMPTY = 'Nobody is on today’s board yet.'
export function makeBoard({ game, onChange = () => {}, empty = EMPTY, onWatch = watchRun, canWatch = () => true, join = JOIN }) {
  const sheet = document.getElementById('sheet')
  const body = document.getElementById('sheet-body')
  needStyle()
  let title = null
  let view = null // the board sheet when it's open: { day, tab, data, why }
  const seen = new Map() // boards already read this visit, shown while they're read again

  const lower = () => LOWER_WINS.has(game)
  const sent = (day) => load(sentKey(game, day))
  const isSending = (day) => sending.has(sentKey(game, day))
  const trouble = (day) => failed.get(sentKey(game, day))
  // Tomorrow's puzzle can already be on the board, from further east.
  const watchLink = (row) => (row.day <= localDay() && canWatch(game, row) ? runHash(game, row) : null)

  // A counted daily run is finished (or was, before a reload). Signs it if the
  // player has initials; otherwise the panel offers to.
  function finished(day, code) {
    if (!signable(day) || typeof code !== 'string') return
    const rec = sent(day)
    const next = withRun(rec, code)
    if (next !== rec) save(sentKey(game, day), next)
    if (!unsent(next).length) return
    // Called from inside the game's own update, so its panel gets redrawn with
    // the board line once that's done.
    if (myInitials()) queueMicrotask(() => sendRuns(game, day))
    else queueMicrotask(redrawLine)
  }

  // The panel is drawn again from scratch: don't lose the keyboard's place.
  function redrawLine() {
    const had = document.activeElement?.closest?.('.hs-line')
    onChange()
    if (had && !had.isConnected) document.querySelector('.hs-line')?.focus()
  }

  hearers.add((key) => {
    const [, , g, day] = key.split(':')
    if (g !== game) return
    redrawLine()
    if (!view || !isOpen()) return
    if (sending.has(key)) paint()
    else {
      seen.clear()
      readView(true)
    }
  })

  // The line under the results, for a counted daily run.
  function line(day) {
    if (!signable(day)) return ''
    const rec = sent(day)
    if (!rec) return ''
    const row = (act, right, cls = '') =>
      `<button type="button" class="hs-line${cls}" ${act ? `data-board="${act}" data-day="${day}"` : 'aria-disabled="true"'}><span>${day === localDay() ? 'Today’s board' : shortDay(day) + ' board'}</span><span>${right}</span></button>`
    const dim = (text) => `<span class="hs-dim">${text}</span>`
    if (isSending(day)) return row('', dim('Signing…'))
    const why = trouble(day)
    if (why === 'initials') return row('sign', '<b>Pick other initials ›</b>', ' hs-sign')
    if (why && !rec.rank) return row('resend', dim({ offline: 'Offline', busy: 'Busy', timeout: 'Too slow', down: 'Out of order' }[why] || 'No answer') + ' · try again')
    if (rec.rank) return row('open', `<b>${place(rec.now || rec.rank)}</b> · ${esc(rec.initials)} ›`)
    if (rec.refused) return row('open', dim('Not signed ›'))
    if (!myInitials()) return row('sign', '<b>Sign your score ›</b>', ' hs-sign')
    return row('resend', dim('Sign it ›'))
  }

  // ---- the sheet ----

  const at = (sel) => body.querySelector(sel)
  // Another sheet (a game's help, say) may have taken the board's place.
  const isOpen = () => sheet.open && !!at('.hs-board')

  function openSheet(html) {
    body.innerHTML = html
    if (!sheet.open) sheet.showModal()
    else at('[autofocus]')?.focus()
    sheet.scrollTop = 0
  }

  // ---- signing ----

  function askInitials(day, renaming = null) {
    view = null
    const now = myInitials() || ''
    openSheet(`<div class="hs-signing"><h2 id="sheet-title" tabindex="-1">${renaming ? 'Your initials' : 'Sign the board'}</h2>
<p id="hs-help">Three letters, arcade style. They go next to your score ${renaming ? 'from your next puzzle on' : 'on this board, and on every board after'}.</p>
<div class="hs-entry"><input id="hs-initials" autofocus autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done" aria-label="Your three initials" aria-describedby="hs-help hs-msg" value="${esc(now)}"><span class="hs-slots" aria-hidden="true"></span></div>
<p class="hs-msg" id="hs-msg" role="alert">${trouble(day) === 'initials' && !renaming ? 'The board won’t take those. Pick other initials.' : ''}</p>
<div class="row"><button type="button" class="btn primary" data-board="save" data-day="${day}"${renaming ? ` data-back="${renaming}"` : ''}>${renaming ? 'Save' : 'Sign'}</button><button type="button" class="btn" ${renaming ? `data-board="back" data-day="${day}" data-back="${renaming}"` : 'data-board="close"'}>${renaming ? 'Never mind' : 'Not now'}</button></div></div>`)
    const input = at('#hs-initials')
    // The letters show in three slots over the (see-through) text box, with the
    // caret's slot lit, so it's clear how many it takes.
    const draw = () => {
      const a = input.selectionStart,
        z = input.selectionEnd
      at('.hs-slots').innerHTML = [0, 1, 2].map((i) => `<i class="${a === z ? (i === Math.min(a, 2) ? 'at' : '') : i >= a && i < z ? 'picked' : ''}">${input.value[i] || ''}</i>`).join('')
    }
    input.addEventListener('input', () => {
      const letters = cleanInitials(input.value)
      if (letters !== input.value) input.value = letters
      complain('')
      draw()
    })
    for (const e of ['keyup', 'click', 'select', 'focus']) input.addEventListener(e, draw)
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return
      e.preventDefault()
      at('[data-board=save]').click()
    })
    input.select()
    draw()
  }

  function complain(text) {
    const input = at('#hs-initials')
    at('#hs-msg').textContent = text
    if (text) input.setAttribute('aria-invalid', 'true')
    else input.removeAttribute('aria-invalid')
    if (text) input.focus()
  }

  function saveInitials(btn) {
    const letters = cleanInitials(at('#hs-initials').value)
    if (letters.length < 3) return complain(letters.length ? 'Three letters, please: ' + (letters.length === 2 ? 'one more' : 'two more') + '.' : 'Three letters, please.')
    if (!okInitials(letters)) return complain('Not those ones. Pick other initials.')
    setInitials(letters)
    const { day, back } = btn.dataset
    if (back) return backTo(day, back)
    if (unsent(sent(day)).length) sendRuns(game, day)
    showBoard(day)
  }

  // From the initials back to the board they were opened from.
  function backTo(day, tab) {
    showBoard(day, tab)
    at('[data-board=rename]')?.focus()
  }

  // ---- the board ----

  function showBoard(day, tab = 'today') {
    view = { day, tab, data: null, why: null }
    if (!isOpen()) {
      openSheet(`<div class="hs-board">
<h2 id="sheet-title" tabindex="-1" autofocus>${esc(title || 'Hi-scores')}</h2>
<div class="hs-tabs" role="tablist" aria-label="Which board">${TABS.map((t) => `<button type="button" class="btn small" role="tab" id="hs-tab-${t}" aria-controls="hs-panel" data-board="tab" data-tab="${t}">${TAB_NAMES[t]}</button>`).join('')}</div>
<div id="hs-panel" role="tabpanel">
<div class="hs-when"><button type="button" class="btn small" data-board="older">${BACK_ICON}</button><span id="hs-when" aria-live="polite"></span><button type="button" class="btn small hs-newer" data-board="newer">${BACK_ICON}</button></div>
<div class="hs-you"></div>
<div class="hs-scroll" id="hs-list" tabindex="0" role="group"></div>
</div>
<p class="hs-foot"></p>
<p class="hs-sr" id="hs-status" role="status"></p>
<div class="row"><button type="button" class="btn primary" data-board="close">Close</button></div>
</div>`)
    }
    at('#hs-list').scrollTop = 0
    return readView()
  }

  // Reads the board on show. `quiet` keeps what's there until the news comes.
  async function readView(quiet = false) {
    const v = view
    const { day, tab } = v
    if (tab === 'mine') {
      v.data = { rows: myBoards(game) }
      return paint()
    }
    const key = [game, tab, tab === 'all' ? '' : day].join('|')
    v.data = seen.get(key) || (quiet ? v.data : null)
    v.why = null
    paint()
    try {
      v.data = await readBoard(day, tab)
      seen.set(key, v.data)
    } catch (e) {
      v.why = e.why || 'unreachable'
    }
    if (view === v && isOpen()) paint()
  }

  async function readBoard(day, tab) {
    if (tab === 'week') return { rows: (await fetchWeek(day, playerId()))[game] || [] }
    if (tab === 'all') {
      const data = await fetchBoard(game)
      const best = bestOf(myBoards(game))
      // Your best day's place, if it isn't up there.
      if (best && !data.rows.some((r) => isMine(sentRun(game, r.day), r))) {
        const at = await fetchPlace(game, best.score).catch(() => null)
        // A place among the ones shown would mean it's been taken off the board.
        if (at >= sharedPlaces(data.rows).at(-1)) data.mine = { ...best, place: at }
      }
      return data
    }
    // The spread of scores is a nicety: the board shows without it.
    const [data, scores] = await Promise.all([fetchBoard(game, day), fetchScores(game, day).catch(() => null)])
    const rec = sent(day)
    if (scores && rec?.rank) {
      data.you = standing(scores, rec.score, lower(), data.total)
      // The panel's line keeps up with the place you hold now.
      if (data.you && data.you.place !== (rec.now || rec.rank)) {
        save(sentKey(game, day), { ...rec, now: data.you.place })
        queueMicrotask(redrawLine)
      }
    }
    if (scores?.length >= 5) data.spread = spread(scores, rec?.rank ? rec.score : null, lower())
    return data
  }

  const bestOf = (rows) => (rows.length ? rows.reduce((a, r) => ((lower() ? r.score < a.score : r.score > a.score) ? r : a)) : null)

  // ---- drawing it ----

  function paint() {
    const { day, tab, data, why } = view
    const today = localDay()
    const held = body.contains(document.activeElement) ? document.activeElement : null
    for (const t of TABS) {
      const b = at('#hs-tab-' + t)
      b.setAttribute('aria-selected', String(t === tab))
      b.tabIndex = t === tab ? 0 : -1
    }
    at('#hs-panel').setAttribute('aria-labelledby', 'hs-tab-' + tab)

    // Which day or week it is, and the way to the ones around it.
    const from = weekStart(day),
      thisWeek = weekStart(today)
    const steps = tab === 'today' || tab === 'week'
    at('#hs-when').innerHTML =
      tab === 'today' ? `<b>${dayName(day, today)}</b> ${shortDay(day)}` : tab === 'week' ? `<b>${from === thisWeek ? 'This week' : from === addDays(thisWeek, -7) ? 'Last week' : 'Week of'}</b> ${from < addDays(thisWeek, -7) ? shortDay(from) : weekDays(from)}` : tab === 'all' ? 'The best single days ever' : 'Signed on this device'
    for (const [act, word, stop] of [
      ['older', 'before', tab === 'week' ? from <= weekStart(FIRST_DAY) : day <= FIRST_DAY],
      ['newer', 'after', tab === 'week' ? from >= thisWeek : day >= today],
    ]) {
      const b = at(`[data-board=${act}]`)
      b.hidden = !steps
      b.setAttribute('aria-disabled', String(stop))
      b.setAttribute('aria-label', `The ${tab === 'week' ? 'week' : 'day'} ${word}`)
    }

    const you = yourPlace()
    at('.hs-you').innerHTML = `<p>${you.html}</p>${tab === 'today' && data?.spread ? columnsSvg(data.spread) : ''}`
    const list = at('#hs-list')
    list.setAttribute('aria-label', 'Scores')
    list.setAttribute('aria-busy', String(!data && !why))
    if (data) list.innerHTML = data.rows.length ? (tab === 'week' ? weekRows(data) : tab === 'mine' ? myRows(data) : dayRows(data)) : openPlaces(tab === 'mine' ? 'You haven’t signed a board for this game yet.' : tab === 'week' ? (day >= weekStart(today) ? 'Nobody is on this week’s board yet.' : 'Nobody signed the board that week.') : tab === 'all' ? 'Nobody is on the board yet.' : day === today ? esc(empty) : 'Nobody signed the board that day.')
    else if (why) list.innerHTML = `<div class="hs-empty"><p>${WHY[why] || WHY.down}</p><button type="button" class="btn small" data-board="retry">Try again</button></div>`
    else list.innerHTML = openPlaces('', true)

    const who = myInitials()
    at('.hs-foot').innerHTML = [
      footnote(),
      why && data && 'Couldn’t check for news.',
      who && `Signed as ${esc(who)} · <button type="button" data-board="rename">change</button>`,
    ]
      .filter(Boolean)
      .map((s) => `<span>${s}</span>`)
      .join(' ')
    at('#hs-status').textContent = !data ? (why ? WHY[why] || WHY.down : 'Loading…') : tab === 'mine' ? '' : data.rows.length ? `${TAB_NAMES[tab]} board, ${many(data.rows.length, 'place')} listed.` : 'Nobody is on this board yet.'

    // A button that had the keyboard may just have been drawn again.
    if (held && !held.isConnected) (at(`[data-board="${held.dataset?.board}"]${held.dataset?.hash ? `[data-hash="${CSS.escape(held.dataset.hash)}"]` : ''}`) || list).focus()
  }

  const dayName = (day, today) => (day === today ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long' }))
  const weekDays = (from) => shortDay(from) + '–' + (addDays(from, 6).slice(5, 7) === from.slice(5, 7) ? Number(addDays(from, 6).slice(8)) : shortDay(addDays(from, 6)))

  // How you're doing on the board on show, above its rows.
  function yourPlace() {
    const { day, tab, data } = view
    const say = (html) => ({ html })
    if (tab === 'mine') {
      const best = bestOf(data.rows)
      if (!best) return say(join + ' Sign it to start your history.')
      const firsts = data.rows.filter((r) => r.rank === 1).length
      return say(`Your best is <b>${esc(fmtScore(game, best.score))}</b> on ${shortDay(best.day)}. ${many(data.rows.length, 'day')} signed${firsts ? `, ${firsts} × ${place(1)}` : ''}.`)
    }
    if (tab === 'all') {
      const best = bestOf(myBoards(game))
      return say(!best ? 'Every day’s runs, side by side.' : `Your best is <b>${esc(fmtScore(game, best.score))}</b> on ${shortDay(best.day)}${data?.mine?.place ? `, ${place(data.mine.place)} of ${data.total.toLocaleString('en-US')} ever` : ''}.`)
    }
    if (tab === 'week') {
      const rule = lower() ? 'More days finished first, then the lowest total time.' : `Your best ${WEEK_DAYS} days count.`
      const i = data ? data.rows.findIndex((r) => r.mine) : -1
      if (i < 0) return say(rule)
      const me = data.rows[i],
        above = data.rows[i - 1]
      const gap = above && above.days === me.days && above.total !== me.total ? `, ${esc(fmtWeek(game, Math.abs(above.total - me.total)))} behind ${place(above.place)}` : ''
      return say(`You’re <b>${place(me.place)}</b> with ${many(me.days, 'day')} in${gap}. ${rule}`)
    }
    const rec = sent(day)
    const why = trouble(day)
    if (isSending(day)) return say('Signing your score…')
    if (why === 'initials') return say(`The board won’t take those initials. <button type="button" data-board="sign" data-day="${day}">Pick others</button>`)
    if (why) return say(`${WHY[why] || WHY.down} Your run is safe, and will sign itself later. <button type="button" data-board="resend" data-day="${day}">Try now</button>`)
    if (rec?.rank) {
      const s = data?.you
      if (!s) return say(`You took <b>${place(rec.rank)}</b> with ${esc(fmtScore(game, rec.score))} when you signed.`)
      const now = day === localDay()
      const beat = s.beat && s.total >= 5 ? `, ahead of ${s.beat}%` : ''
      const tied = s.ties ? `, level with ${s.ties === 1 ? 'one other' : many(s.ties, 'other')}` : ''
      const next = s.next ? ` ${esc(fmtScore(game, s.next.gap))} behind ${place(s.next.place)}.` : ''
      const how = s.total === 1 ? (now ? ', and the only one so far' : ', and the only one') : ` of ${s.total.toLocaleString('en-US')}${s.lead != null ? `, ${esc(fmtScore(game, s.lead))} clear of second` : beat || tied}`
      return say(`${now ? 'You’re' : 'You came'} <b>${place(s.place)}</b>${how}.${next}`)
    }
    if (rec?.refused) return say('Your score wasn’t signed. ' + esc(rec.refused))
    if (unsent(rec).length && signable(day)) return say(`<button type="button" data-board="${myInitials() ? 'resend' : 'sign'}" data-day="${day}">Sign your score</button> to join the board.`)
    if (day === localDay()) return say(join)
    return say('You didn’t sign this one.')
  }

  // The line under the list.
  function footnote() {
    const { day, tab, data } = view
    if (tab === 'mine') return data.rows.length ? 'Places as they were when you signed.' : ''
    if (tab === 'week') return 'Monday to Sunday.'
    if (!data?.total) return ''
    if (tab === 'all') return many(data.total, 'run') + ' so far.'
    const hidden = game !== 'floodlight' && data.rows.some((r) => r.code && !watchLink(r))
    return `${many(data.total, 'player')}.${hidden && day === localDay() ? ' Play first to watch their runs.' : ''}`
  }

  // One row of a list. `mid` is what goes between the initials and the score.
  function rowHtml({ rank, initials, mid = '', score, hash, who, watch, mine = false, best = false }) {
    const button = hash ? `<button type="button" class="hs-watch" data-board="watch" data-hash="${esc(hash)}" data-who="${esc(who)}" aria-label="${esc(watch)}" title="Watch this run">${PLAY_ICON}</button>` : ''
    return `<li class="hs-row${mine ? ' me' : best ? ' me best' : ''}${rank <= 3 ? ' p' + rank : ''}"><span class="hs-rank">${rank ? place(rank) : '—'}</span><span class="hs-ini">${esc(initials)}</span><span class="hs-day">${mine ? '<b>You</b> ' : ''}${mid}</span><span class="hs-score">${esc(score)}</span>${button}</li>`
  }
  const GAP = '<li class="hs-gap" aria-hidden="true">· · ·</li>'
  const listHtml = (rows, watch) => `<ol class="hs-list${watch ? ' can-watch' : ''}">${rows.join('')}</ol>`

  function dayRows(data) {
    const { day, tab } = view
    const all = tab === 'all'
    const places = sharedPlaces(data.rows)
    const line = (row, rank) => {
      const hash = watchLink(row)
      const mine = isMine(sentRun(game, row.day), row)
      const mid = all ? shortDay(row.day) : day === localDay() && row.created_at ? ago(row.created_at) : ''
      return rowHtml({ rank, initials: row.initials, mid, score: fmtScore(game, row.score), hash, who: row.initials, watch: `Watch ${mine ? 'your' : row.initials + '’s'} run`, mine })
    }
    const rows = data.rows.map((row, i) => line(row, places[i]))
    // Your own row, if it's further down.
    const rec = all ? data.mine : sent(day)
    if (rec?.rank && !data.rows.some((r) => isMine(sentRun(game, r.day), r))) {
      const rank = all ? rec.place : data.you?.place
      if (rank >= places.at(-1)) rows.push(...(rank > data.rows.length + 1 ? [GAP] : []), line({ day: all ? rec.day : day, score: rec.score, initials: rec.initials, code: rec.code }, rank))
    }
    return listHtml(rows, data.rows.some(watchLink))
  }

  // This week: each player's best five days added up.
  const weekRows = ({ rows }) =>
    listHtml(
      rows.map((row, i) => (i && row.place > rows[i - 1].place + 1 ? GAP : '') + rowHtml({ rank: row.place, initials: row.initials, mid: many(row.days, 'day'), score: fmtWeek(game, row.total), mine: row.mine })),
    )

  // The days this browser signed, with the place each run took.
  function myRows({ rows }) {
    const best = bestOf(rows)
    return listHtml(
      rows.slice(0, 60).map((row) => {
        const day = shortDay(row.day)
        const mid = `${row === best ? 'Best ' : ''}<button type="button" class="hs-goto" data-board="goto" data-day="${row.day}" aria-label="See the board for ${day}">${day}</button>`
        return rowHtml({ rank: row.rank, initials: row.initials, mid, score: fmtScore(game, row.score), hash: runHash(game, row), who: row.initials, watch: `Watch your run from ${day}`, best: row === best })
      }),
      rows.some((r) => runHash(game, r)),
    )
  }

  // Places nobody has taken yet, or that are still being read.
  const openPlaces = (words, loading = false) =>
    (words ? `<p class="hs-empty">${words}</p>` : '') +
    `<ol class="hs-list hs-open${loading ? ' loading' : ''}" aria-hidden="true">${Array.from({ length: loading ? 10 : 3 }, (_, i) => `<li class="hs-row"><span class="hs-rank">${place(i + 1)}</span><span class="hs-ini">···</span><span></span><span class="hs-score">···</span></li>`).join('')}</ol>`

  // The day or week before or after the one on show.
  function step(by) {
    const today = localDay()
    if (view.tab !== 'week') return showBoard(addDays(view.day, by), 'today')
    // Back in this week, the day is today again.
    const day = addDays(weekStart(view.day), by * 7)
    showBoard(day === weekStart(today) ? today : day < FIRST_DAY ? FIRST_DAY : day, 'week')
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-board]')
    if (!b || b.disabled || b.getAttribute('aria-disabled') === 'true') return
    const day = b.dataset.day || view?.day || localDay()
    switch (b.dataset.board) {
      case 'open':
        return showBoard(day)
      case 'tab':
        return showBoard(day, b.dataset.tab)
      case 'goto':
        showBoard(day)
        return at('#hs-tab-today').focus()
      case 'older':
        return step(-1)
      case 'newer':
        return step(1)
      case 'retry':
        return showBoard(day, view.tab)
      case 'sign':
        return askInitials(day)
      case 'rename':
        return askInitials(day, view.tab)
      case 'save':
        return saveInitials(b)
      case 'back':
        return backTo(day, b.dataset.back)
      case 'resend':
        return myInitials() ? sendRuns(game, day) : askInitials(day)
      case 'watch':
        view = null
        sheet.close()
        return onWatch(b.dataset.hash, b.dataset.who, game)
      case 'close':
        view = null
        return sheet.close()
    }
  })
  // The arrows move along the tabs, as in any set of tabs.
  sheet.addEventListener('keydown', (e) => {
    const tab = view && e.target.closest?.('[role=tab]')
    if (!tab || e.altKey || e.ctrlKey || e.metaKey) return
    const i = TABS.indexOf(tab.dataset.tab)
    const to = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: TABS.length - 1 }[e.key]
    if (to == null) return
    e.preventDefault()
    const t = TABS[(to + TABS.length) % TABS.length]
    showBoard(view.day, t)
    at('#hs-tab-' + t).focus()
  })
  // The close event comes a moment after close(): if the sheet opened again
  // since (on another board, say), it isn't this board's to clear.
  sheet.addEventListener('close', () => {
    if (sheet.open) return
    // The button that opened it may have been drawn again since, and then the
    // keyboard has nowhere to go back to.
    const on = document.activeElement
    if (at('.hs-board, .hs-signing') && (on === document.body || sheet.contains(on)))
      document.querySelector('.hs-line, [data-act=board]')?.focus({ preventScroll: true })
    view = null
  })
  // Back online: read the board again if it couldn't be before.
  addEventListener('online', () => view?.why && isOpen() && readView(true))
  watchQueue()

  return {
    finished,
    line,
    open: (day) => showBoard(day),
    // The hub's way in: any game's board, titled with the game's name.
    show(day, g, opts = {}) {
      game = g
      empty = opts.empty || EMPTY
      join = opts.join || JOIN
      title = opts.title || null
      return showBoard(day)
    },
  }
}
