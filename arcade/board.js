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
export function myBoards(game, store = globalThis.localStorage) {
  const out = []
  const head = 'arcade:hs:' + game + ':'
  try {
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
const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10)
// The Monday that starts a day's week: the weekly board runs Monday to Sunday.
export const weekStart = (day) => addDays(day, -((new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7))
// How many of a week's days count towards its board.
export const WEEK_DAYS = 5
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

function load(key) {
  try {
    return JSON.parse(localStorage.getItem(key))
  } catch {
    return null
  }
}
function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* private mode: the board still works, it just won't remember */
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

function order(game) {
  return 'score.' + (LOWER_WINS.has(game) ? 'asc' : 'desc') + ',created_at.asc'
}

// One game's best runs: a single day's, or of all time.
export async function fetchBoard(game, day = null, limit = 10) {
  const q =
    '/rest/v1/scores?select=initials,score,code,day,created_at&game=eq.' +
    encodeURIComponent(game) +
    (day ? '&day=eq.' + day : '') +
    '&order=' +
    order(game) +
    '&limit=' +
    limit
  const r = await fetch(API + q, { headers: { ...headers, Prefer: 'count=exact' } })
  if (!r.ok) throw new Error('board ' + r.status)
  const rows = await r.json()
  const total = Number((r.headers.get('content-range') || '').split('/')[1])
  return { rows, total: Number.isFinite(total) ? total : rows.length }
}

// Every game's top three for one day, for the hub.
export async function fetchLeaders(day) {
  const r = await fetch(API + '/rest/v1/rpc/leaders', { method: 'POST', headers, body: JSON.stringify({ p_day: day }) })
  if (!r.ok) throw new Error('leaders ' + r.status)
  const out = {}
  for (const row of await r.json()) (out[row.game] ||= []).push({ ...row, day })
  return out
}

// Every game's weekly board for the week a day falls in: the top ten, each
// player's best five days added up, plus this player's own row if they're
// further down. The server adds up by player, so ids never leave it.
export async function fetchWeek(day, player = null) {
  const r = await fetch(API + '/rest/v1/rpc/weekly', {
    method: 'POST',
    headers,
    body: JSON.stringify({ p_day: weekStart(day), p_player: player }),
  })
  if (!r.ok) throw new Error('weekly ' + r.status)
  const out = {}
  for (const row of await r.json()) (out[row.game] ||= []).push(row)
  return out
}

// Sends a finished run. The server replays it and decides the score.
export async function submitRun({ game, day, code, initials, player }) {
  const r = await fetch(API + '/functions/v1/submit', {
    method: 'POST',
    headers,
    body: JSON.stringify({ game, day, code, initials, player }),
  })
  let body = {}
  try {
    body = await r.json()
  } catch {
    /* not JSON */
  }
  return { ok: r.ok, status: r.status, ...body }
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

const STYLE = `
.hs-line{display:flex;justify-content:space-between;align-items:center;gap:10px;width:100%;margin:10px 0 2px;padding:9px 12px;
  border:0;border-image:var(--frame-well) 4 fill/8px/0 stretch;image-rendering:pixelated;color:var(--text);
  font:inherit;font-size:13px;text-align:left;cursor:pointer}
.hs-line>span:first-child{font-family:var(--label);font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.hs-line b{font-family:var(--label);font-weight:400;color:var(--gold);letter-spacing:.08em}
.hs-line.hs-sign{border-image-source:var(--frame-gold);color:var(--ink)}
.hs-line.hs-sign>span:first-child,.hs-line.hs-sign b{color:var(--ink)}
.hs-line:disabled{cursor:default}
.hs-dim{color:var(--muted)}
.hs-tabs{display:flex;gap:6px;margin:4px 0 10px}
.hs-tabs .btn{flex:1}
.hs-list{list-style:none;margin:0;padding:0;font-family:var(--label);font-size:13px}
.hs-row{display:grid;grid-template-columns:3.2em 3.4em 1fr auto 34px;align-items:center;gap:6px;min-height:34px;padding:0 6px;color:var(--soft)}
.hs-row:nth-child(odd){background:rgba(255,255,255,.04)}
.hs-row:first-child{color:var(--gold)}
.hs-row.me{background:rgba(124,245,196,.13);color:var(--mint)}
.hs-gap{min-height:14px;padding:0 6px;color:var(--muted);text-align:center;letter-spacing:.3em}
.hs-rank{opacity:.75}
.hs-ini{letter-spacing:.14em}
.hs-day{font-size:10px;color:var(--muted);text-align:right}
.hs-score{text-align:right}
.hs-watch{width:30px;height:28px;padding:0;border:0;background:none;color:inherit;cursor:pointer;font:inherit}
.hs-watch svg{width:14px;height:14px;fill:currentColor;vertical-align:middle}
.hs-watch:hover,.hs-watch:focus-visible{color:var(--text)}
.hs-empty{margin:14px 0;color:var(--muted);text-align:center}
.hs-note{margin:10px 0 0;font-size:13px;color:var(--muted)}
.hs-note button{padding:0;border:0;background:none;color:var(--gold);font:inherit;text-decoration:underline;cursor:pointer}
.hs-entry{display:block;margin:14px auto 6px;width:max-content}
.hs-entry input{width:4.6em;padding:10px 0 10px .5em;border:0;border-image:var(--frame-well) 4 fill/8px/0 stretch;
  background:none;color:var(--gold);font:400 34px/1 var(--label);letter-spacing:.5em;text-transform:uppercase;text-align:left;caret-color:var(--gold)}
.hs-entry input:focus{outline:2px solid var(--gold);outline-offset:3px}
.hs-msg{min-height:1.3em;margin:4px 0 0;text-align:center;color:var(--red);font-size:13px}
`
// Arcade ranks: 1ST, 2ND, 3RD, 4TH…
const TAB_NAMES = { today: 'Today', week: 'Week', all: 'All time', mine: 'Yours' }
const TABS = ['today', 'week', 'all', 'mine']
export const place = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'TH' : ['TH', 'ST', 'ND', 'RD'][n % 10] || 'TH')

const PLAY_ICON = '<svg viewBox="0 0 7 7" shape-rendering="crispEdges" aria-hidden="true"><path d="M1 0h2v1h1v1h1v1h1v1h-1v1h-1v1h-1v1h-2z"/></svg>'

function injectStyle() {
  if (document.getElementById('hs-style')) return
  const s = document.createElement('style')
  s.id = 'hs-style'
  s.textContent = STYLE
  document.head.appendChild(s)
}

// One game's board (the hub switches it between games with `show`).
// `onChange` is called when the panel line needs redrawing, `empty` fills an
// empty board, `onWatch(hash, who, game)` plays a run (by default here, in this
// page), `canWatch(game, row)` keeps today's runs hidden from anyone who
// hasn't played today's puzzle yet, and `join` says how to get on the board.
const JOIN = 'Finish today’s puzzle on your first try to get on the board.'
export function makeBoard({
  game,
  onChange = () => {},
  empty = 'Nobody is on today’s board yet.',
  onWatch = watchRun,
  canWatch = () => true,
  join = JOIN,
}) {
  const sheet = document.getElementById('sheet')
  const body = document.getElementById('sheet-body')
  injectStyle()
  const sending = new Set()
  const failed = new Map()
  let title = null
  let view = null // the board sheet when it's open: { day, tab, data, error }

  const sent = (day) => load(sentKey(game, day))

  // A counted daily run is finished (or was, before a reload). Signs it if the
  // player has initials; otherwise the panel offers to.
  function finished(day, code) {
    if (day !== localDay() || typeof code !== 'string') return
    const st = sent(day)
    if (st && st.code === code && (st.rank || st.refused)) return
    if (!st || st.code !== code) save(sentKey(game, day), { code })
    if (myInitials() && !sending.has(day)) send(day)
    // The game drew its results before this; draw them again with the board line.
    else queueMicrotask(onChange)
  }

  async function send(day) {
    const st = sent(day)
    const initials = myInitials()
    if (!st || !initials) return
    sending.add(day)
    failed.delete(day)
    // Called from inside the game's own update, so redraw once that's done.
    queueMicrotask(onChange)
    try {
      const r = await submitRun({ game, day, code: st.code, initials, player: playerId() })
      if (r.ok) save(sentKey(game, day), { code: st.code, rank: r.rank, score: r.score, initials: r.initials })
      else if (r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429)
        save(sentKey(game, day), { code: st.code, refused: r.error || 'The board turned this run down.' })
      else failed.set(day, r.error || 'The board is out of order.')
    } catch {
      failed.set(day, 'Couldn’t reach the board.')
    }
    sending.delete(day)
    onChange()
    if (view && view.day === day && sheet.open) showBoard(day, view.tab, true)
  }

  // The line under the results, for a counted daily run.
  function line(day) {
    if (day !== localDay()) return ''
    const st = sent(day)
    if (!st) return ''
    if (sending.has(day)) return `<button type="button" class="hs-line" disabled><span>Today’s board</span><span class="hs-dim">Signing…</span></button>`
    if (st.rank) return `<button type="button" class="hs-line" data-board="open"><span>Today’s board</span><span><b>${place(st.rank)}</b> · ${esc(st.initials)} ›</span></button>`
    if (st.refused) return `<button type="button" class="hs-line" data-board="open"><span>Today’s board</span><span class="hs-dim">Not signed ›</span></button>`
    if (failed.has(day)) return `<button type="button" class="hs-line" data-board="resend"><span>Today’s board</span><span class="hs-dim">Offline · try again</span></button>`
    if (!myInitials()) return `<button type="button" class="hs-line hs-sign" data-board="sign"><span>Today’s board</span><span><b>Sign your score ›</b></span></button>`
    return `<button type="button" class="hs-line" data-board="resend"><span>Today’s board</span><span class="hs-dim">Sign it ›</span></button>`
  }

  function openSheet(html, buttons) {
    body.innerHTML = html + '<div class="row" style="margin-top:14px">' + buttons + '</div>'
    if (!sheet.open) sheet.showModal()
    sheet.scrollTop = 0
  }

  // ---- signing ----

  function askInitials(day, renaming = false) {
    view = null
    const now = myInitials() || ''
    openSheet(
      `<h2 id="sheet-title">${renaming ? 'Your initials' : 'Sign the board'}</h2>
<p>Three letters, arcade style. They go next to your score ${renaming ? 'from your next puzzle on' : 'on today’s board, and on every board after'}.</p>
<label class="hs-entry"><input id="hs-initials" maxlength="3" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done" aria-label="Your three initials" value="${esc(now)}"></label>
<p class="hs-msg" id="hs-msg" aria-live="polite"></p>`,
      `<button type="button" class="btn primary" data-board="save" data-day="${day}"${renaming ? ' data-renaming="1"' : ''}>${renaming ? 'Save' : 'Sign'}</button><button type="button" class="btn" data-board="close">Not now</button>`,
    )
    const input = document.getElementById('hs-initials')
    input.addEventListener('input', () => {
      input.value = cleanInitials(input.value)
      document.getElementById('hs-msg').textContent = ''
    })
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        body.querySelector('[data-board=save]').click()
      }
    })
    setTimeout(() => input.focus(), 30)
  }

  function saveInitials(btn) {
    const input = document.getElementById('hs-initials')
    const s = cleanInitials(input.value)
    const msg = document.getElementById('hs-msg')
    if (s.length < 3) return (msg.textContent = 'Three letters, please.')
    if (!okInitials(s)) return (msg.textContent = 'Pick other initials.')
    setInitials(s)
    const day = btn.dataset.day
    if (btn.dataset.renaming) return showBoard(day, 'today')
    const st = sent(day)
    if (st && !st.rank && !st.refused) send(day)
    showBoard(day, 'today')
  }

  // ---- the board ----

  async function showBoard(day, tab = 'today', quiet = false) {
    view = { day, tab, data: quiet && view?.tab === tab ? view.data : null, error: null }
    if (tab === 'mine') {
      const rows = myBoards(game)
      view.data = { rows, total: rows.length }
      return render()
    }
    render()
    const v = view
    try {
      if (tab === 'week') {
        const rows = (await fetchWeek(day, playerId()))[game] || []
        v.data = { rows, total: rows.length }
      } else v.data = await fetchBoard(game, tab === 'today' ? day : null, 10)
    } catch {
      v.error = true
    }
    if (view === v && sheet.open) render()
  }

  function render() {
    const { day, tab, data, error } = view
    const st = sent(day)
    const signing = sending.has(day)
    const tabs = `<div class="hs-tabs" role="group" aria-label="Which board">${TABS
      .map((t) => `<button type="button" class="btn small" data-board="tab" data-tab="${t}" aria-pressed="${t === tab}">${TAB_NAMES[t]}</button>`)
      .join('')}</div>`
    let list
    if (tab === 'mine') return renderMine(tabs)
    if (tab === 'week') return renderWeek(tabs)
    if (error) list = `<p class="hs-empty">Couldn’t reach the board. Try again in a bit.</p>`
    else if (!data) list = `<p class="hs-empty">Loading…</p>`
    else if (!data.rows.length) list = `<p class="hs-empty">${tab === 'today' ? esc(empty) : 'Nobody is on the board yet.'}</p>`
    else
      list =
        '<ol class="hs-list">' +
        data.rows
          .map((row, i) => {
            const me = st?.rank && row.day === day && row.code === st.code
            const hash = canWatch(game, row) ? runHash(game, row) : null
            const when = tab === 'all' ? `<span class="hs-day">${shortDay(row.day)}</span>` : '<span></span>'
            const watch = hash
              ? `<button type="button" class="hs-watch" data-board="watch" data-hash="${esc(hash)}" data-who="${esc(row.initials)}" aria-label="Watch ${esc(row.initials)}’s run" title="Watch this run">${PLAY_ICON}</button>`
              : '<span></span>'
            return `<li class="hs-row${me ? ' me' : ''}"><span class="hs-rank">${place(i + 1)}</span><span class="hs-ini">${esc(row.initials)}</span>${when}<span class="hs-score">${esc(fmtScore(game, row.score))}</span>${watch}</li>`
          })
          .join('') +
        '</ol>'
    let note = ''
    if (tab === 'today') {
      if (st?.rank && data && !data.rows.some((r) => r.code === st.code))
        note = `You’re <b>${place(st.rank)}</b> of ${data.total} today with ${esc(fmtScore(game, st.score))}.`
      else if (st?.rank && data) note = `${data.total} ${data.total === 1 ? 'player' : 'players'} on today’s board.`
      else if (st?.refused) note = 'Your score wasn’t signed. ' + esc(st.refused)
      else if (signing) note = 'Signing your score…'
      else if (st && !myInitials()) note = `<button type="button" data-board="sign" data-day="${day}">Sign your score</button> to join the board.`
      else if (!st && day === localDay()) note = join
    } else if (data?.total) note = 'The best single days since the board opened.'
    const who = myInitials()
    const sig = who ? ` Signed as ${esc(who)} · <button type="button" data-board="rename">change</button>` : ''
    openSheet(
      `<h2 id="sheet-title">${title ? esc(title) : 'Hi-scores'} <span class="hs-dim">· ${tab === 'today' ? shortDay(day) : 'all time'}</span></h2>${tabs}${list}<p class="hs-note">${note}${sig}</p>`,
      `<button type="button" class="btn primary" data-board="close">Close</button>`,
    )
  }

  // This week: each player's best five days added up.
  function renderWeek(tabs) {
    const { day, data, error } = view
    const from = weekStart(day)
    let list
    if (error) list = `<p class="hs-empty">Couldn’t reach the board. Try again in a bit.</p>`
    else if (!data) list = `<p class="hs-empty">Loading…</p>`
    else if (!data.rows.length) list = `<p class="hs-empty">Nobody is on this week’s board yet.</p>`
    else
      list =
        '<ol class="hs-list">' +
        data.rows
          .map((row, i) => {
            const gap = i && row.place > data.rows[i - 1].place + 1 ? '<li class="hs-gap" aria-hidden="true">· · ·</li>' : ''
            const days = row.days + (row.days === 1 ? ' day' : ' days')
            return `${gap}<li class="hs-row${row.mine ? ' me' : ''}"><span class="hs-rank">${place(row.place)}</span><span class="hs-ini">${esc(row.initials)}</span><span class="hs-day">${days}</span><span class="hs-score">${esc(fmtWeek(game, row.total))}</span><span></span></li>`
          })
          .join('') +
        '</ol>'
    const rule = LOWER_WINS.has(game) ? 'More days finished first, then the lowest total time.' : 'Your best ' + WEEK_DAYS + ' days count.'
    const mine = data?.rows.find((r) => r.mine)
    const you = mine ? ` You’re <b>${place(mine.place)}</b> with ${mine.days} ${mine.days === 1 ? 'day' : 'days'} in.` : ''
    openSheet(
      `<h2 id="sheet-title">${title ? esc(title) : 'Hi-scores'} <span class="hs-dim">· week of ${shortDay(from)}</span></h2>${tabs}${list}<p class="hs-note">Monday to Sunday. ${rule}${you}</p>`,
      `<button type="button" class="btn primary" data-board="close">Close</button>`,
    )
  }

  // The days this browser signed, with the place each run took.
  function renderMine(tabs) {
    const rows = view.data.rows
    const lower = LOWER_WINS.has(game)
    let list, note
    if (!rows.length) {
      list = `<p class="hs-empty">You haven’t signed a board for this game yet.</p>`
      note = join + ' Sign it to start your history.'
    } else {
      const best = rows.reduce((a, r) => (lower ? r.score < a.score : r.score > a.score) ? r : a)
      const firsts = rows.filter((r) => r.rank === 1).length
      list =
        '<ol class="hs-list">' +
        rows
          .slice(0, 30)
          .map((row) => {
            const hash = runHash(game, row)
            const watch = hash
              ? `<button type="button" class="hs-watch" data-board="watch" data-hash="${esc(hash)}" data-who="${esc(row.initials)}" aria-label="Watch your run from ${shortDay(row.day)}" title="Watch this run">${PLAY_ICON}</button>`
              : '<span></span>'
            return `<li class="hs-row${row === best ? ' me' : ''}"><span class="hs-rank">${place(row.rank)}</span><span class="hs-ini">${esc(row.initials)}</span><span class="hs-day">${shortDay(row.day)}</span><span class="hs-score">${esc(fmtScore(game, row.score))}</span>${watch}</li>`
          })
          .join('') +
        '</ol>'
      note = `${rows.length} ${rows.length === 1 ? 'day' : 'days'} signed · best ${esc(fmtScore(game, best.score))} on ${shortDay(best.day)}${firsts ? ` · ${firsts} × 1st` : ''}. Places are where each run landed when you signed it.`
    }
    openSheet(
      `<h2 id="sheet-title">${title ? esc(title) : 'Hi-scores'} <span class="hs-dim">· your boards</span></h2>${tabs}${list}<p class="hs-note">${note}</p>`,
      `<button type="button" class="btn primary" data-board="close">Close</button>`,
    )
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-board]')
    if (!b || b.disabled) return
    const day = b.dataset.day || view?.day || localDay()
    switch (b.dataset.board) {
      case 'open':
        return showBoard(day, 'today')
      case 'tab':
        return showBoard(day, b.dataset.tab)
      case 'sign':
        return askInitials(day)
      case 'rename':
        return askInitials(day, true)
      case 'save':
        return saveInitials(b)
      case 'resend':
        return myInitials() ? send(day) : askInitials(day)
      case 'watch':
        view = null
        sheet.close()
        return onWatch(b.dataset.hash, b.dataset.who, game)
      case 'close':
        view = null
        return sheet.close()
    }
  })
  // The close event comes a moment after close(): if the sheet opened again
  // since (on another board, say), it isn't this board's to clear.
  sheet.addEventListener('close', () => {
    if (!sheet.open) view = null
  })

  return {
    finished,
    line,
    open: (day) => showBoard(day, 'today'),
    // The hub's way in: any game's board, titled with the game's name.
    show(day, g, opts = {}) {
      game = g
      empty = opts.empty || 'Nobody is on today’s board yet.'
      join = opts.join || JOIN
      title = opts.title || null
      return showBoard(day, 'today')
    },
  }
}
