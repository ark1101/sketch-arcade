// The arcade floor: walk along the machines, pick one, drop a coin in and
// fall into its screen. Also a prize claw, a prize counter, a jukebox, free
// tokens and a cat.
import { ctx2d, clamp, lerp, easeIn, easeOut, easeInOut, h3, INK, R } from './pixel.js'
import { ATTRACTIONS, layout, cameraFor, legacyTarget, playable } from './games.js'
import { DAILIES, dayOf, readBook, raceTimes, doneOn, begunOn, dueOn, playedDays, fullDays, headTo } from './lib/today.js'
import { makeRound, roundOf, lights } from './round.js'
import { drawRoom, hitBox, screenRect, signPlace, PEG, WALL_DEPTH, PLUSH_KINDS } from './scene.js'
import { SHOP, ticketsFor, buy, toggle, preview, cleanState, TICKETS_PER_PUZZLE, TICKETS_PER_PLUSH, TICKETS_PER_FULL_DAY } from './prizes.js'
import { SW, SH } from './screens.js'
import { sfx, unlock, isEnabled, playSong, stopSong, SONGS } from './audio.js'
import { soundButton } from './lib/soundbutton.js'
import { makeBoard, fetchLeaders, fetchWeek, fmtScore, fmtWeek, place, LOWER_WINS, flagWatch, sentRun, playerId } from './board.js'
import { tidy } from './tidy.js'
import { SPECIALS, specialOn, specialsOn, START as SPECIALS_START, weekday } from './specials.js'
import { cardRoom, floorStrip, frameGap } from './scene.js'
import { onSale, backIn, seasonNews } from './prizes.js'

// Old Frame Job links pointed at the site root.
function followLegacy() {
  const legacy = legacyTarget(location.hash)
  if (legacy) location.replace(legacy)
}
followLegacy()
addEventListener('hashchange', followLegacy)

const $ = (s) => document.querySelector(s)
const canvas = $('#room')
const g = ctx2d(canvas)
const card = $('#card')
// Follows the setting while the page is open, too.
const calm = matchMedia('(prefers-reduced-motion: reduce)')
let reduced = calm.matches
calm.addEventListener('change', () => (reduced = calm.matches))

const store = {
  get(key, fallback) {
    try {
      const v = JSON.parse(localStorage.getItem('arcade:' + key))
      return v ?? fallback
    } catch {
      return fallback
    }
  },
  set(key, value) {
    try {
      localStorage.setItem('arcade:' + key, JSON.stringify(value))
    } catch {
      /* private mode: play on without saving */
    }
  },
}
const session = {
  get: (k) => {
    try {
      return sessionStorage.getItem('arcade:' + k)
    } catch {
      return null
    }
  },
  set: (k, v) => {
    try {
      sessionStorage.setItem('arcade:' + k, v)
    } catch {
      /* ignore */
    }
  },
}

// ---------- state ----------

const { items, width: worldWidth } = layout(ATTRACTIONS)
const indexOf = (id) => items.findIndex((it) => it.id === id)
// The day on the floor. It turns over at midnight, even with the page open.
let today = dayOf()
// Every daily finished, from the games' own saves: read once, then again
// whenever something could have changed them (see refresh).
let book = readBook()
// Today's top three for every game, from the shared hi-score board. Null until
// it answers (or if it can't be reached), and then the arcade simply shows less.
let leaders = null
let week = null // this week's boards, for the ticker

let AW = 320,
  AH = 200,
  floorY = 160,
  scale = 3
let t = 0,
  last = performance.now()
let sel = Math.max(0, indexOf(session.get('at') || 'frame-job'))
let hover = -1
let camC = items[sel].cx
let spot = items[sel].cx
let drag = null,
  wheelTimer = 0,
  wheeled = 0
let power = {}
let flicker = reduced ? 0 : 0.9
let intro = null,
  zoom = null,
  insert = null,
  shake = null
let particles = []
let floorTokens = [],
  nextToken = 14
let tokens = store.get('tokens', null)
if (tokens == null) {
  tokens = 3
  store.set('tokens', tokens)
}
let prizes = store.get('prizes', [])
let dailyDay = store.get('daily', null)
let music = { playing: false, song: 0 }
// The prize counter: what's been bought and what's in use.
let shop = cleanState(store.get('shop', null))
let browse = 0,
  bellAt = -9,
  print = null
let seenEarned = store.get('earned', null)

// The cat sleeps on top of one of the cabinets.
const cabinets = items.map((it, i) => (it.kind === 'cabinet' ? i : -1)).filter((i) => i >= 0)
let cat = null
// The weekend visitor, once bought, naps here on Saturdays and Sundays (and
// shows up whenever you look at it at the prize counter).
let visitor = null
const weekend = () => [0, 6].includes(weekday(today))

// Today's pile in the claw machine.
function makePile() {
  const saved = store.get('pile', null)
  const gone = saved?.day === today ? saved.gone : []
  const pile = []
  for (let k = 0; k < 9; k++) {
    const row = k < 5 ? 0 : 1
    pile.push({
      k,
      kind: PLUSH_KINDS[Math.floor(h3(k, today.length + parseInt(today.slice(-2), 10)) * PLUSH_KINDS.length)],
      x: row ? 9 + (k - 5) * 8 : 6 + k * 7,
      y: row ? 61 : 68,
      gone: gone.includes(k),
    })
  }
  return pile
}
const claw = { phase: 'idle', x: 10, drop: 0, open: 2, pile: makePile(), day: today, held: null, won: null, at: 0, slip: false }
// A new day's pile, once nobody's hanging from the claw.
function refillClaw() {
  if (claw.phase !== 'idle' || claw.day === today) return
  claw.day = today
  claw.pile = makePile()
}

// ---------- sizing ----------

function resize() {
  const W = window.innerWidth,
    H = window.innerHeight
  const cardH = Math.max(card.getBoundingClientRect().height + 16, cardRoom(W))
  scale = 2
  for (let s = 6; s >= 2; s--) {
    if ((H - cardH) / s >= 186 && W / s >= 150) {
      scale = s
      break
    }
  }
  if (W < 300) scale = 1
  AW = Math.ceil(W / scale)
  AH = Math.ceil(H / scale)
  floorY = clamp(AH - Math.ceil(cardH / scale), Math.min(150, AH - 14), AH - 14)
  floorY -= floorStrip(floorY)
  if (canvas.width !== AW || canvas.height !== AH) {
    canvas.width = AW
    canvas.height = AH
    g.imageSmoothingEnabled = false
  }
  canvas.style.width = AW * scale + 'px'
  canvas.style.height = AH * scale + 'px'
  placeCat()
}

function placeCat() {
  if (!cat) {
    const it = items[cabinets[3] ?? cabinets[0]]
    cat = { mode: 'sleep', on: cabinets[3] ?? cabinets[0], x: it.x + it.w - 9 }
  }
  if (!visitor) {
    const on = cabinets[1] ?? cabinets[0]
    visitor = { mode: 'sleep', on, x: items[on].x + 10 }
  }
  for (const c of [cat, visitor]) if (c.mode !== 'jump') c.y = floorY - items[c.on].h - 1
}

// Whether the visitor is in: bought and in use on a weekend, or being looked
// at on the prize counter.
function visitorIn(look) {
  if (look.visitor !== 'snowball') return false
  return weekend() || (items[sel].kind === 'counter' && SHOP[browse].id === 'snowball')
}

// ---------- the card under the room ----------

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// Looked up once for each reading of the book: the cabinets' screens ask often.
const raceBests = new WeakMap()
function raceBest(id, days) {
  if (!raceBests.has(days)) raceBests.set(days, Math.min(...raceTimes(id, days)))
  const best = raceBests.get(days)
  return Number.isFinite(best) ? best : 0
}
function gameStats(id) {
  const days = book[id] || {}
  const scores = Object.values(days)
  const timed = LOWER_WINS.has(id)
  const best = timed ? raceBest(id, days) : scores.reduce((a, b) => Math.max(a, b), 0)
  return { played: scores.length, best, today: days[today] ?? null, timed }
}
const secs = (v) => fmtScore('downhill', v)
const scoreText = (s, v, w) => (s.timed ? secs(v) + ' s' : w.suffix ? v + w.suffix : v + ' ' + (w.points || 'pts'))

const STATS_WORDS = {
  'frame-job': {
    none: 'No heists yet. Tonight’s museum is waiting.',
    today: 'Tonight',
    notYet: 'Tonight’s museum is still unrobbed',
    best: 'Best night',
    unit: ['night', 'nights'],
  },
  firebreak: {
    none: 'No fires fought yet. Today’s valley is waiting.',
    today: 'Today',
    notYet: 'Today’s valley is still burning',
    best: 'Best fire',
    unit: ['fire', 'fires'],
  },
  snowplow: {
    none: 'No roads plowed yet. Today’s town is snowed in.',
    today: 'Today',
    notYet: 'Today’s town is still snowed in',
    best: 'Best night',
    unit: ['night', 'nights'],
  },
  herd: {
    none: 'No sheep penned yet. Today’s flock is grazing.',
    today: 'Today',
    notYet: 'Today’s flock is still out in the field',
    best: 'Best day',
    unit: ['day', 'days'],
  },
  'ant-trail': {
    none: 'No trails laid yet. Today’s picnic is waiting.',
    today: 'Today',
    notYet: 'Today’s ants are still in the nest',
    best: 'Best haul',
    points: 'crumbs',
    unit: ['day', 'days'],
  },
  'tide-moat': {
    none: 'No castles saved yet. The tide’s on its way in.',
    today: 'Today',
    notYet: 'Today’s castle is waiting for the tide',
    best: 'Best castle',
    suffix: '% standing',
    unit: ['tide', 'tides'],
  },
  minnow: {
    none: 'No fish home yet. Today’s reef is waiting.',
    today: 'Today',
    notYet: 'Today’s school is still lost on the reef',
    best: 'Best swim',
    unit: ['swim', 'swims'],
  },
  lamplighter: {
    none: 'No lamps lit yet. Tonight’s town is waiting for dusk.',
    today: 'Tonight',
    notYet: 'Tonight’s town is still dark',
    best: 'Brightest night',
    points: 'glow',
    unit: ['night', 'nights'],
  },
  downhill: {
    none: 'No runs yet. Today’s course is freshly groomed.',
    today: 'Today',
    notYet: 'Today’s course is still waiting at the top',
    best: 'Fastest',
    unit: ['run', 'runs'],
  },
}

// Floodlight is a story, not a daily puzzle: its save is one object.
function floodlightSave() {
  try {
    const s = JSON.parse(localStorage.getItem('floodlight:1'))
    const missions = Array.isArray(s?.missions) ? s.missions : []
    return {
      cleared: missions.filter((m) => m?.cleared).length,
      best: missions.reduce((n, m) => Math.max(n, Number.isInteger(m?.best) ? m.best : 0), 0),
      credits: Number.isInteger(s?.credits) ? s.credits : 0,
      arcade: Number.isInteger(s?.arcade?.best) ? s.arcade.best : 0,
      stars: missions.reduce((n, m) => n + (Array.isArray(m?.stars) ? m.stars.reduce((a, b) => a + (Number.isInteger(b) ? b : 0), 0) : 0), 0),
      ending: s?.ending ?? null,
      started: !!s?.prologue,
    }
  } catch {
    return { cleared: 0, best: 0, credits: 0, arcade: 0, stars: 0, ending: null, started: false }
  }
}
function storyLine() {
  const f = floodlightSave()
  if (!f.started) return 'Nobody’s gone out under the floodlight yet. Saint Brine is waiting.'
  const parts = [f.ending ? 'Story finished' : 'Missions cleared: ' + f.cleared + ' of 5']
  if (f.best) parts.push('Best run: ' + f.best.toLocaleString('en-US'))
  if (f.arcade) parts.push('Arcade best: ' + f.arcade.toLocaleString('en-US'))
  if (f.stars) parts.push('★ ' + f.stars + ' of 45')
  parts.push('Credits: $' + f.credits.toLocaleString('en-US'))
  return parts.join(' · ')
}

function statsLine(it) {
  if (it.story) return storyLine()
  const w = STATS_WORDS[it.id]
  if (!w) return ''
  const s = gameStats(it.id)
  if (!s.played) return w.none
  const parts = [s.today != null ? w.today + ': ' + scoreText(s, s.today, w) : w.notYet]
  if (s.best || !s.timed) parts.push(w.best + ': ' + (s.timed || w.suffix ? scoreText(s, s.best, w) : s.best))
  parts.push(s.played + ' ' + w.unit[s.played === 1 ? 0 : 1] + ' played')
  return parts.join(' · ')
}

// Keeps each short fact on one line, so they wrap between dots.
const whole = (line) =>
  line
    .split(' · ')
    .map((bit) => (bit.length < 30 ? bit.replaceAll(' ', '\u00a0') : bit))
    .join(' · ')

// A cabinet's special day: today's, or which day of the week it comes round.
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
function specialLine(it) {
  const sp = SPECIALS.find((s) => s.game === it.id)
  if (!sp) return ''
  if (specialOn(it.id, today)) return `<p class="facts special"><b>Today only: ${esc(sp.name)}.</b> ${esc(sp.blurb)}</p>`
  // The next one: the first on or after today, never before the start.
  let next = today < SPECIALS_START ? SPECIALS_START : today
  while (!specialOn(it.id, next)) next = new Date(Date.parse(next + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10)
  const date = new Date(next + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
  return `<p class="facts quiet">Next special day: ${esc(sp.name)}, ${WEEKDAYS[sp.dow].slice(0, 3)} ${date}</p>`
}

// Games with a shared hi-score board: every daily puzzle, and Floodlight's arcade run.
const boarded = (id) => !!STATS_WORDS[id] || id === 'floodlight'

function tickerText() {
  const fj = gameStats('frame-job'),
    fb = gameStats('firebreak'),
    sp = gameStats('snowplow'),
    hd = gameStats('herd'),
    dh = gameStats('downhill'),
    at = gameStats('ant-trail'),
    tm = gameStats('tide-moat'),
    mn = gameStats('minnow'),
    ll = gameStats('lamplighter'),
    fl = floodlightSave()
  const bits = ['WELCOME TO SKETCH ARCADE', ...specialsOn(today).map((s) => 'TODAY ONLY: ' + s.name.toUpperCase() + ' IN ' + ATTRACTIONS.find((a) => a.id === s.game).title.toUpperCase()), ...seasonNews(today), 'NEW! LAMPLIGHTER: ONE STEP, THEN THE WIND', 'FLOODLIGHT: DUCK, SHOOT, GET OUT ALIVE', 'FRAME JOB: A NEW MUSEUM EVERY NIGHT', 'FIREBREAK: DIG THE LINE AND READ THE WIND', 'SNOWPLOW: BEAT THE SCHOOL BUS', 'HERD: YOU ONLY STEER THE DOG', 'DOWNHILL LINE: RACE A FRIEND\'S GHOST', 'ANT TRAIL: MIND THE TRAFFIC', 'TIDE MOAT: SAVE THE SANDCASTLE', 'MINNOW: BRING THE WHOLE FAMILY HOME', 'LAMPLIGHTER: STAND IN THE WIND']
  if (fj.best) bits.push('YOUR BEST HEIST: ' + fj.best + ' PTS')
  if (fb.best) bits.push('YOUR BEST FIRE: ' + fb.best + ' PTS')
  if (sp.best) bits.push('YOUR BEST PLOW: ' + sp.best + ' PTS')
  if (hd.best) bits.push('YOUR BEST FLOCK: ' + hd.best + ' PTS')
  if (dh.best) bits.push('YOUR FASTEST RUN: ' + secs(dh.best) + ' S')
  if (at.best) bits.push('YOUR BIGGEST HAUL: ' + at.best + ' CRUMBS')
  if (tm.best) bits.push('YOUR BEST CASTLE: ' + tm.best + '% STANDING')
  if (mn.best) bits.push('YOUR BEST SWIM: ' + mn.best + ' PTS')
  if (ll.best) bits.push('YOUR BRIGHTEST NIGHT: ' + ll.best + ' GLOW')
  if (fl.ending) bits.push(fl.ending === 'open' ? 'FLOODLIGHT: THE LOW CITY IS DRYING OUT' : 'FLOODLIGHT: THE WALL STAYS SHUT')
  else if (fl.cleared) bits.push('FLOODLIGHT: ' + fl.cleared + ' OF 5 MISSIONS CLEARED')
  const live = items.filter((it) => playable(it) && STATS_WORDS[it.id] && dueOn(it, today))
  const onBoard = items.filter((it) => playable(it) && boarded(it.id))
  const done = live.filter((it) => gameStats(it.id).today != null).length
  if (done) bits.push(done === live.length ? 'ALL ' + done + ' PUZZLES DONE TODAY. TAKE A BOW, AND ' + TICKETS_PER_FULL_DAY + ' BONUS TICKETS' : 'TODAY: ' + done + ' OF ' + live.length + ' PUZZLES DONE')
  if (done < live.length) bits.push('FINISH ALL ' + live.length + ' PUZZLES TODAY FOR ' + TICKETS_PER_FULL_DAY + ' BONUS TICKETS')
  for (const it of onBoard) {
    const top = leaders?.[it.id]?.[0]
    if (top && mineTop(it.id)) bits.push('YOU HOLD TODAY’S TOP SPOT ON ' + it.title.toUpperCase())
    else if (top) bits.push(it.title.toUpperCase() + ' CHAMP TODAY: ' + top.initials + ' ' + fmtScore(it.id, top.score) + (it.id === 'downhill' ? ' S' : ''))
  }
  const weekly = onBoard.filter((it) => week?.[it.id]?.[0]).map((it) => {
    const top = week[it.id][0]
    return (top.mine ? 'YOU' : top.initials) + ' IN ' + it.title.toUpperCase() + ' ' + fmtWeek(it.id, top.total) + (it.id === 'downhill' ? ' S' : '')
  })
  if (weekly.length) bits.push('LEADING THE WEEK: ' + weekly.join(', '))
  if (leaders) bits.push('FINISH A PUZZLE AND SIGN THE HI-SCORE BOARD', 'YOUR BEST 5 DAYS A WEEK MAKE THE WEEKLY BOARD')
  const machines = items.filter(playable).length
  const COUNT = ['NO', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN', 'ELEVEN', 'TWELVE']
  bits.push('ALL ' + (COUNT[machines] || machines) + ' MACHINES PLUGGED IN', 'PRIZE COUNTER: TICKETS FOR EVERY PUZZLE', 'LOOK FOR TOKENS ON THE CARPET', 'FREE PLAY ALL NIGHT')
  return bits.join('  *  ') + '  *  '
}
let ticker = tickerText()

// What each cabinet's screen shows on its high-score page: short enough for a
// 38-pixel screen.
function screenScores() {
  const out = {}
  const fl = floodlightSave()
  const flTop = leaders?.floodlight?.[0]
  if (fl.started || flTop)
    out.floodlight = {
      best: fl.started ? String(Math.max(fl.best, fl.arcade)) : null,
      // Your arcade run on today's board, if you've signed one.
      today: sentRun('floodlight', today)?.score != null ? String(sentRun('floodlight', today).score) : null,
      top: flTop ? { initials: flTop.initials, score: String(flTop.score), mine: mineTop('floodlight') } : null,
      note: fl.ending ? 'THE END' : fl.started ? fl.cleared + '/5 DONE' : null,
    }
  for (const it of items) {
    const w = STATS_WORDS[it.id]
    if (it.status !== 'play' || !w) continue
    const s = gameStats(it.id)
    const fmt = (v) => (s.timed ? secs(v) : w.suffix?.startsWith('%') ? v + '%' : String(v))
    const top = leaders?.[it.id]?.[0]
    out[it.id] = {
      best: s.played && (s.best || !s.timed) ? fmt(s.best) : null,
      today: s.today != null ? fmt(s.today) : null,
      top: top ? { initials: top.initials, score: fmt(top.score), mine: mineTop(it.id) } : null,
    }
  }
  return out
}

// ---------- the shared hi-score board ----------

// Whether the run this browser signed today is first on its board.
function mineTop(id) {
  const top = leaders?.[id]?.[0]
  const sent = top && sentRun(id, today)
  return !!(sent?.code && sent.rank && top.code === sent.code)
}
// Your place on today's board: where your run stands in the top three now, or
// else the place it took when you signed it. Null if it's been knocked out of
// the three since, because then there's no telling how far.
function placeOf(id) {
  const sent = sentRun(id, today)
  if (!sent?.code || !sent.rank) return null
  const at = (leaders?.[id] || []).findIndex((r) => r.code === sent.code)
  return at >= 0 ? at + 1 : leaders && sent.rank <= 3 ? null : sent.rank
}

let leadersAt = 0
async function loadLeaders() {
  leadersAt = Date.now()
  const day = today
  let got
  try {
    got = await Promise.all([fetchLeaders(day), fetchWeek(day, playerId()).catch(() => null)])
  } catch {
    return
  }
  // Midnight struck while they were on their way: these are yesterday's.
  if (day !== today) return
  leaders = got[0]
  week = got[1] || week
  ticker = tickerText()
  scores = screenScores()
  if (items[sel]?.kind === 'cabinet') renderCard()
  round.refresh()
}

// The board as a strip on a machine's card. Tapping it opens the full board.
function boardStrip(it) {
  if (!leaders || !boarded(it.id)) return ''
  const rows = leaders[it.id] || []
  const list = rows.length
    ? rows.map((r, i) => `<span><i>${place(i + 1)}</i>${esc(r.initials)} ${esc(fmtScore(it.id, r.score))}</span>`).join('')
    : '<span class="none">Nobody yet today</span>'
  return `<button type="button" class="hs-strip" data-act="board"><b>Hi-scores</b><span class="sr-only"> for ${esc(it.title)} today:</span>${list}<em aria-hidden="true">›</em></button>`
}

const board = makeBoard({
  game: 'frame-job',
  // Watching from the hub opens the game, which starts the replay.
  onWatch: (hash, who, game) => {
    const it = items[indexOf(game)]
    if (!it) return
    flagWatch(hash, who)
    go({ id: it.id, href: it.href + hash })
  },
  // No peeking at today's answers before playing today's puzzle.
  canWatch: (game, row) => row.day !== today || gameStats(game).today != null,
})
const sheet = $('#sheet')
sheet.addEventListener('click', (e) => {
  if (e.target === sheet) sheet.close()
})
let scores = screenScores()

// ---------- tickets ----------

// Daily puzzles finished, plus Floodlight missions cleared: each prints tickets.
function puzzlesDone() {
  return items.filter((it) => playable(it) && STATS_WORDS[it.id]).reduce((n, it) => n + gameStats(it.id).played, 0) + floodlightSave().cleared
}
const earnedNow = () => puzzlesDone() * TICKETS_PER_PUZZLE + prizes.length * TICKETS_PER_PLUSH + fullDays(book).length * TICKETS_PER_FULL_DAY
let ticketCount = 0

// Tickets earned since the last visit print out of the counter's dispenser.
function checkTickets({ delay = 0, quiet = false } = {}) {
  const earned = earnedNow()
  const gained = earned - (seenEarned ?? 0)
  seenEarned = earned
  store.set('earned', earned)
  const before = ticketCount
  ticketCount = ticketsFor({ puzzles: puzzlesDone(), plush: prizes.length, full: fullDays(book).length, spent: shop.spent })
  if (gained <= 0) return setTicketHud(false)
  print = { at: t + delay, from: Math.max(0, ticketCount - gained) }
  setTimeout(() => {
    sfx('print', Math.ceil(gained / 5))
    setTicketHud(true)
    if (!quiet) toast('+' + gained + ' tickets! They’re waiting at the prize counter.')
  }, delay * 1000)
  if (before === ticketCount) setTicketHud(false)
}
function setTicketHud(bump) {
  const el = $('#tickets')
  if (!el) return
  el.querySelector('b').textContent = ticketCount
  if (!bump) return
  el.classList.remove('bump')
  void el.offsetWidth
  el.classList.add('bump')
}

const songsInside = () => SONGS.map((_, i) => i).filter((i) => !SONGS[i].prize || shop.owned.includes(SONGS[i].prize))

const btn = (act, label, cls = '', extra = '') => `<button class="btn ${cls}" data-act="${act}" ${extra}>${label}</button>`

function renderCard() {
  const it = items[sel]
  let kicker = '',
    tag = '',
    body = '',
    actions = '',
    facts = ''
  if (it.kind === 'cabinet') {
    if (playable(it)) {
      kicker = `<span class="kicker mint">Free play · ${it.story ? 'Story mode' : it.daily || 'Daily puzzle'}</span>` + (mineTop(it.id) ? '<span class="kicker gold champ">You’re 1st today</span>' : '')
      actions = btn('play', '<i class="coin"></i>Insert coin', 'primary')
      const line = statsLine(it)
      if (line) facts = `<p class="facts">${esc(whole(line))}</p>`
      facts += specialLine(it)
      facts += boardStrip(it)
    } else {
      kicker = `<span class="kicker pink">Coming soon</span>`
      actions = btn('play', '<i class="coin"></i>Try the coin slot', '')
      facts = `<p class="facts"><b>You draw</b> ${esc(it.draw)}. <b>Twist</b> ${esc(it.twist)}.</p>`
    }
    tag = `<p class="tag">${esc(it.tagline)}</p>`
    body = `<p class="blurb">${esc(it.blurb)}</p>`
  } else if (it.kind === 'claw') {
    kicker = `<span class="kicker gold">Prize claw · 1 token</span>`
    body = `<p class="blurb">${esc(it.blurb)}</p>`
    if (claw.phase === 'idle') actions = btn('claw', tokens ? 'Play the claw' : 'No tokens left', 'primary', tokens ? '' : 'disabled')
    else if (claw.phase === 'aim') actions = btn('claw', 'Drop!', 'primary hot')
    else actions = btn('claw', 'Hold on…', 'primary', 'disabled')
    const left = claw.pile.filter((p) => !p.gone).length
    facts = `<p class="facts">${prizes.length ? 'Your prizes: ' + prizes.length : 'No prizes yet'} · ${left} left in the machine today</p>`
  } else if (it.kind === 'jukebox') {
    kicker = `<span class="kicker gold">Jukebox</span>`
    body = `<p class="blurb">${esc(it.blurb)}</p>`
    actions =
      btn('music', music.playing ? 'Stop the music' : 'Play a tune', 'primary') + btn('song', 'Next song', '', music.playing ? '' : 'disabled')
    const n = songsInside().length
    facts = `<p class="facts">${music.playing ? '♪ Now playing: ' + esc(SONGS[music.song].name) : 'Silent. ' + (n === 4 ? 'Four' : 'Three') + ' songs inside.'}</p>`
  } else if (it.kind === 'counter') {
    const p = SHOP[browse]
    const own = shop.owned.includes(p.id)
    const on = own && shop.look[p.group] === p.id
    kicker = `<span class="kicker gold">Prize counter · ${ticketCount} ticket${ticketCount === 1 ? '' : 's'}</span>`
    tag = `<p class="tag">${esc(it.tagline)}</p>`
    body = `<p class="blurb">${esc(it.blurb)}</p>`
    const state = own ? (on ? 'In use' : 'Yours') : p.price + ' tickets' + (p.group === 'song' ? '' : ', trying it on')
    facts = `<p class="facts"><b>${esc(p.name)}</b> · ${state}. ${esc(p.note)}</p>`
    let main
    if (!own && !onSale(p, today)) {
      // A seasonal prize, out of its month.
      facts = `<p class="facts"><b>${esc(p.name)}</b> · ${backIn(p)}, for ${p.price} tickets. ${esc(p.note)}</p>`
      main = btn('shopMain', backIn(p), 'primary', 'disabled')
    } else if (!own)
      main =
        ticketCount >= p.price
          ? btn('shopMain', 'Buy for ' + p.price + ' tickets', 'primary')
          : btn('shopMain', 'Need ' + (p.price - ticketCount) + ' more tickets', 'primary', 'disabled')
    else if (p.group === 'song') main = btn('shopMain', music.playing && music.song === songIndex(p.id) ? 'Playing now' : 'Play it', 'primary')
    else main = btn('shopMain', on ? 'Put it away' : 'Use it', 'primary')
    actions = btn('shopPrev', '◀', 'step', 'aria-label="Previous prize"') + main + btn('shopNext', '▶', 'step', 'aria-label="Next prize"')
  } else {
    kicker = `<span class="kicker gold">Change machine</span>`
    body = `<p class="blurb">${esc(it.blurb)}</p>`
    const ready = dailyDay !== today
    actions = btn('daily', ready ? 'Collect 3 free tokens' : 'Back tomorrow for more', 'primary', ready ? '' : 'disabled')
  }
  $$dots.forEach((el, i) => {
    const m = items[i]
    const fin = gameStats(m.id).today != null
    el.classList.toggle('on', i === sel)
    el.classList.toggle('done', fin)
    el.setAttribute('aria-label', m.title + (m.status === 'soon' ? ' (coming soon)' : fin ? ' (done today)' : ''))
    if (i === sel) el.setAttribute('aria-current', 'true')
    else el.removeAttribute('aria-current')
  })
  fill($('#card .head'), `${kicker}<h2>${esc(it.title)}</h2>${tag}`)
  fill($('#card .more'), body + facts)
  fill($('#card .actions'), actions)
  $('#tokens b').textContent = tokensShown()
  setTicketHud(false)
}

// The card's frame, dots and arrows are made once and its insides filled in,
// so a redraw never takes the focus from a button somebody is using.
card.innerHTML = `
  <div class="map" role="group" aria-label="Machines">${items
    .map((m, i) => `<button type="button" class="dot ${m.kind}${m.status === 'soon' ? ' soon' : ''}" data-go="${i}" style="--c:${m.color || '#9aa6bf'}"></button>`)
    .join('')}</div>
  <div class="info">
    <button type="button" class="arrow" data-act="prev" aria-label="Previous machine">◀</button>
    <div class="head"></div>
    <div class="more"></div>
    <button type="button" class="arrow" data-act="next" aria-label="Next machine">▶</button>
  </div>
  <div class="actions"></div>
  <p class="keys">Drag or ← → to browse · Enter to play · T for today’s round</p>`
const $$dots = [...card.querySelectorAll('.dot')]
let held = null // the button that had the focus when it was switched off
function fill(el, html) {
  if (el.html === html) return
  const act = el.contains(document.activeElement) ? document.activeElement.dataset.act : held?.el === el && document.activeElement === document.body ? held.act : null
  el.html = html
  el.innerHTML = html
  if (!act) return
  const to = el.querySelector(`[data-act="${act}"]`) || el.querySelector('.primary')
  to?.focus({ preventScroll: true })
  held = to?.disabled ? { el, act } : null
}

// Says one thing to a screen reader. The card itself stays quiet, or it would
// be read out whole every time a token or a hi-score came in.
function say(text) {
  $('#say').textContent = text
}

function toast(text) {
  const el = $('#toast')
  el.textContent = text
  el.hidden = false
  el.classList.remove('show')
  void el.offsetWidth
  el.classList.add('show')
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => (el.hidden = true), 2600)
}

// ---------- choosing ----------

function select(i, { quiet = false } = {}) {
  i = clamp(i, 0, items.length - 1)
  if (i === sel) return
  if (claw.phase === 'aim') {
    // Walking away mid-game: the claw gives the token back.
    claw.phase = 'return'
    setTokens(tokens + 1)
  }
  sel = i
  const it = items[i]
  session.set('at', it.id)
  if (!quiet) sfx('select', i)
  renderCard()
  card.classList.remove('in')
  void card.offsetWidth
  card.classList.add('in')
  say(it.title + '. ' + it.tagline + '. ' + (it.kind === 'cabinet' ? statsLine(it) : ''))
}

function activate() {
  if (zoom || insert) return
  const it = items[sel]
  unlock()
  if (it.kind === 'cabinet') return coinIn(it)
  if (it.kind === 'claw') return clawAction()
  if (it.kind === 'jukebox') return toggleMusic()
  if (it.kind === 'counter') return shopMain()
  return collectDaily()
}

// A coin arcs up into the slot. Playable machines start; the others spit it back.
function coinIn(it) {
  const slot = { x: it.x + 21.5, y: floorY - it.h + 92 }
  insert = { id: it.id, at: t, from: { x: camC + (it.cx - camC) * 0.3, y: AH + 8 }, slot, coin: { ...slot, spin: 0 }, ok: playable(it) }
}

function updateInsert(dt) {
  if (!insert) return
  const it = items[indexOf(insert.id)]
  const u = (t - insert.at) / 0.55
  if (u < 1) {
    const e = easeOut(u)
    insert.coin = {
      x: lerp(insert.from.x, insert.slot.x, e),
      y: lerp(insert.from.y, insert.slot.y, e) - Math.sin(u * Math.PI) * 40,
      spin: t * 14,
    }
    return
  }
  if (insert.coin) {
    insert.coin = null
    sfx('coin')
    burst(insert.slot.x, insert.slot.y, '#ffd36b', 6)
  }
  if (!insert.ok) {
    if (!insert.spat && t - insert.at > 0.85) {
      insert.spat = true
      sfx('reject')
      shake = { i: indexOf(insert.id), at: t }
      // The coin rolls back out of the return (it's only for show).
      floorTokens.push({ x: it.x + 26, roll: 1, born: t, refund: true })
      toast(it.title + ' is coming soon. Your coin rolled back out.')
    }
    if (t - insert.at > 1.4) insert = null
    return
  }
  if (!insert.started && t - insert.at > 0.85) {
    insert.started = true
    sfx('start')
  }
  if (!zoom && t - insert.at > (reduced ? 0.9 : 1.15)) startZoom(it)
}

function startZoom(it) {
  const r = screenRect(it, floorY)
  zoom = { id: it.id, at: t, dir: 1, rect: r, href: it.href }
  session.set('at', it.id)
  if (reduced) return go(zoom)
  sfx('zoom')
  stopSong()
}

let left = null
function go(z) {
  headTo(z.id)
  left = z.id
  location.href = z.href
}

function zoomTransform() {
  if (!zoom) {
    canvas.style.transform = ''
    $('#flash').style.opacity = 0
    return
  }
  const r = zoom.rect
  const ox = (r.x - camX() + r.w / 2) * scale,
    oy = (r.y + r.h / 2) * scale
  const full = Math.max(window.innerWidth / (r.w * scale), window.innerHeight / (r.h * scale)) * 1.08
  let u = clamp((t - zoom.at) / 0.95, 0, 1)
  if (zoom.dir < 0) u = 1 - u
  const e = zoom.dir > 0 ? easeIn(u) : easeInOut(u)
  const z = lerp(1, full, e)
  const dx = (window.innerWidth / 2 - ox) * easeInOut(u),
    dy = (window.innerHeight / 2 - oy) * easeInOut(u)
  canvas.style.transformOrigin = `${ox}px ${oy}px`
  canvas.style.transform = `translate(${dx}px, ${dy}px) scale(${z})`
  $('#flash').style.opacity = zoom.dir > 0 ? clamp((u - 0.82) / 0.18, 0, 1) : clamp(u * 1.4 - 0.2, 0, 1)
  if (zoom.dir > 0 && t - zoom.at >= 1.02 && !zoom.gone) {
    zoom.gone = true
    go(zoom)
  }
  if (zoom.dir < 0 && t - zoom.at >= 0.95) {
    zoom = null
    canvas.style.transform = ''
  }
}

// Back from a game: start inside its screen and pull back out.
function arriveFrom(id) {
  const i = indexOf(id)
  if (i < 0 || reduced) return
  sel = i
  camC = cameraFor(items[i].cx, AW, worldWidth)
  spot = items[i].cx
  zoom = { id, at: t, dir: -1, rect: screenRect(items[i], floorY) }
}

// ---------- the prize claw ----------

function clawAction() {
  if (claw.phase === 'idle') {
    if (tokens < 1) {
      toast('Out of tokens. Try the change machine by the door, or look on the carpet.')
      return
    }
    setTokens(tokens - 1)
    sfx('coin')
    claw.phase = 'aim'
    claw.slipped = false
    claw.at = t
  } else if (claw.phase === 'aim') {
    claw.phase = 'drop'
    claw.at = t
    sfx('motor')
  }
  renderCard()
}

function updateClaw(dt) {
  const it = items[indexOf('claw')]
  const top = (p) => p.y - 26
  switch (claw.phase) {
    case 'idle':
      claw.x += (10 - claw.x) * Math.min(1, dt * 3)
      claw.drop = Math.max(0, claw.drop - dt * 30)
      claw.open = 2
      break
    case 'aim': {
      const u = (t - claw.at) * 0.55
      claw.x = 8 + (1 - Math.abs((u % 2) - 1)) * 32
      if (Math.floor(t * 8) !== Math.floor((t - dt) * 8)) sfx('motor')
      break
    }
    case 'drop': {
      const under = claw.pile.filter((p) => !p.gone && Math.abs(p.x + 3 - claw.x) < 5)
      const floor = under.length ? Math.min(...under.map(top)) : 46
      claw.drop = Math.min(floor, claw.drop + dt * 34)
      if (claw.drop >= floor) {
        claw.phase = 'grab'
        claw.at = t
        sfx('grab')
      }
      break
    }
    case 'grab': {
      claw.open = Math.max(0, 2 - (t - claw.at) * 8)
      if (t - claw.at > 0.35) {
        const best = claw.pile
          .filter((p) => !p.gone)
          .map((p) => ({ p, d: Math.abs(p.x + 3 - claw.x) }))
          .sort((a, b) => a.d - b.d)[0]
        const chance = !best ? 0 : best.d <= 1.5 ? 0.85 : best.d <= 3.5 ? 0.45 : 0
        if (best && Math.random() < chance) {
          claw.held = best.p
          claw.slip = Math.random() < 0.28
        }
        claw.phase = 'lift'
        claw.at = t
      }
      break
    }
    case 'lift':
      claw.drop = Math.max(0, claw.drop - dt * 24)
      if (claw.held && claw.slip && claw.drop < 18) {
        sfx('slip')
        particles.push({ x: it.x + claw.x, y: floorY - it.h + 22 + claw.drop + 6, vx: 0, vy: 10, life: 0.5, max: 0.5, color: '#f6f3ea', size: 2 })
        claw.held = null
        claw.slip = false
        claw.slipped = true
        toast('So close! It slipped.')
      }
      if (claw.drop <= 0) {
        claw.phase = claw.held ? 'carry' : 'return'
        claw.at = t
        if (!claw.held && !claw.slipped) toast('The claw came up empty. One more go?')
      }
      break
    case 'carry':
      claw.x = Math.min(it.w - 11, claw.x + dt * 26)
      if (claw.x >= it.w - 11) {
        claw.phase = 'release'
        claw.at = t
      }
      break
    case 'release':
      claw.open = Math.min(2, (t - claw.at) * 8)
      if (t - claw.at > 0.3) {
        const won = claw.held
        claw.held = null
        won.gone = true
        claw.won = won
        claw.wonAt = t
        prizes.push(won.kind)
        store.set('prizes', prizes)
        store.set('pile', { day: claw.day, gone: claw.pile.filter((p) => p.gone).map((p) => p.k) })
        sfx('win')
        confetti(it.x + it.w - 10, floorY - it.h + 60)
        toast('You won a plush ' + won.kind + '! It’s on your shelf, and 5 tickets are at the counter.')
        checkTickets({ delay: 0.6, quiet: true })
        claw.phase = 'return'
        claw.at = t
      }
      break
    case 'return':
      claw.x += (10 - claw.x) * Math.min(1, dt * 2.5)
      claw.open = 2
      if (Math.abs(claw.x - 10) < 0.5) {
        claw.phase = 'idle'
        refillClaw()
        renderCard()
      }
      break
  }
  if (claw.won && t - claw.wonAt > 2.5) claw.won = null
}

// ---------- the prize counter ----------

const songIndex = (id) => SONGS.findIndex((s) => s.prize === id)

function browseTo(i) {
  browse = (i + SHOP.length) % SHOP.length
  sfx('select', browse)
  renderCard()
  say(SHOP[browse].name + ', ' + (shop.owned.includes(SHOP[browse].id) ? 'yours' : SHOP[browse].price + ' tickets') + '. ' + SHOP[browse].note)
}

function shopMain() {
  const p = SHOP[browse]
  const it = items[indexOf('counter')]
  if (!shop.owned.includes(p.id)) {
    const res = buy(shop, p.id, ticketCount, today)
    if (res.error) {
      sfx('reject')
      return toast(res.error)
    }
    shop = res
    store.set('shop', shop)
    ticketCount -= p.price
    setTicketHud(true)
    bellAt = t
    sfx('ding')
    confetti(it.cx, floorY - it.h + 34)
    particles.push({ x: it.x + it.w - 12, y: floorY - it.h + 40, vy: -14, life: 1.3, max: 1.3, text: '-' + p.price, color: '#ff8fb8' })
    if (p.group === 'song') {
      music.song = songIndex(p.id)
      music.playing = true
      playSong(music.song)
      toast(p.name + ' is in the jukebox now. ' + (isEnabled() ? 'Here it is!' : 'Turn the sound on to hear it.'))
    } else toast(p.name + ' is yours!')
  } else if (p.group === 'song') {
    music.song = songIndex(p.id)
    playTune()
  } else {
    shop = { ...shop, look: toggle(shop.look, p.id) }
    store.set('shop', shop)
    sfx('select', 7)
  }
  renderCard()
}

// What the floor wears right now: at the counter, a prize you don't own yet is
// tried on so you can see it.
function lookNow() {
  const it = items[sel]
  const p = SHOP[browse]
  if (it.kind === 'counter' && !shop.owned.includes(p.id)) return preview(shop.look, p.id)
  return shop.look
}
let wearing = null,
  wasVisiting = null
// A puff of smoke where a cat changes coat, or the visitor comes or goes.
function poof(c) {
  sfx('poof')
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2
    particles.push({ x: c.x + Math.cos(a) * 3, y: c.y - 5 + Math.sin(a) * 3, vx: Math.cos(a) * 18, vy: Math.sin(a) * 18, life: 0.45, max: 0.45, color: '#f6f3ea' })
  }
}
function noticeLook(look, visiting) {
  if (wearing && look.cat !== wearing.cat && cat) poof(cat)
  if (wasVisiting != null && visiting !== wasVisiting && visitor) poof(visitor)
  if (wearing && (look.neon !== wearing.neon || look.cabinet !== wearing.cabinet)) flicker = Math.max(flicker, 0.6)
  wearing = look
  wasVisiting = visiting
}

// ---------- today's round (see round.js) ----------

const lookToday = () => roundOf({ day: today, done: doneOn(today), begun: begunOn(today), days: playedDays(book), placeOf })
const round = makeRound({
  look: lookToday,
  from: () => items[sel].id,
  // The camera walks over, and the coin goes in on the way.
  play(id) {
    if (insert || zoom) return
    select(indexOf(id))
    activate()
  },
  blip: () => sfx('hover'),
})
function openRound() {
  if (zoom || insert) return
  sfx('select', 2)
  round.open()
}
// The button up top: a light for each daily, and how many are done.
function roundButton() {
  const r = lookToday()
  const el = $('#today')
  fill(el, `${lights(r)}<span class="word">Today</span> <b>${r.count}/${r.total}</b><span class="sr-only"> done</span>`)
  el.classList.toggle('all', !r.left)
}

// ---------- the day, kept live ----------

// Something on this device may have moved on without this page: a puzzle
// finished in another tab or before the back button, a prize bought elsewhere.
// Reads the saves again and redraws all that shows them.
let stale = false
function refresh() {
  stale = false
  book = readBook()
  tokens = store.get('tokens', tokens)
  prizes = store.get('prizes', prizes)
  dailyDay = store.get('daily', dailyDay)
  shop = cleanState(store.get('shop', shop))
  seenEarned = store.get('earned', seenEarned)
  ticker = tickerText()
  scores = screenScores()
  checkTickets({ delay: 0.8 })
  renderCard()
  roundButton()
  round.refresh()
}

// Midnight: new puzzles, specials, free tokens and a full claw, and yesterday's
// board comes down.
function newDay() {
  today = dayOf()
  leaders = null
  week = null
  refillClaw()
  refresh()
  loadLeaders()
  toast('It’s a new day! There’s a new puzzle in every machine.')
}

const BOARD_FRESH = 5 * 60e3
function wake({ board = true } = {}) {
  if (document.hidden) return
  if (dayOf() !== today) newDay()
  else if (stale) refresh()
  if (board && Date.now() - leadersAt > BOARD_FRESH) loadLeaders()
}
document.addEventListener('visibilitychange', () => {
  stale = true
  wake()
})
addEventListener('focus', () => wake())
addEventListener('online', () => leaders || loadLeaders())
setInterval(() => wake({ board: false }), 2000)
// Another tab of the arcade saved something. A live game saves as it's played,
// which changes nothing here until the run is done.
addEventListener('storage', (e) => {
  if (e.key && !/^(arcade|floodlight):/.test(e.key) && !(DAILIES.some((d) => e.key.startsWith(d.id + ':1:')) && /"done":true/.test(e.newValue))) return
  stale = true
  setTimeout(wake, 100, { board: false })
})

// ---------- jukebox, tokens ----------

// With the sound off a tune plays on in silence, and is heard from wherever it
// has got to once the sound's back.
function playTune() {
  music.playing = true
  playSong(music.song)
  if (!isEnabled()) toast('Sound is off. Turn it on to hear ' + SONGS[music.song].name + '.')
}
function toggleMusic() {
  if (music.playing) {
    music.playing = false
    stopSong()
  } else playTune()
  renderCard()
}
function nextSong() {
  const list = songsInside()
  music.song = list[(list.indexOf(music.song) + 1) % list.length]
  if (music.playing) playTune()
  renderCard()
}

// Coins on their way to the counter are saved as they set off, so leaving
// before they land loses nothing. Only the number on screen waits for them.
let flying = 0
const tokensShown = () => Math.max(0, tokens - flying)
function bankTokens(n) {
  flying += n
  tokens += n
  store.set('tokens', tokens)
}
function tokenLands() {
  flying--
  showTokens()
}

function setTokens(n) {
  tokens = n
  store.set('tokens', n)
  showTokens()
}
function showTokens() {
  const el = $('#tokens')
  el.querySelector('b').textContent = tokensShown()
  el.classList.remove('bump')
  void el.offsetWidth
  el.classList.add('bump')
}

function collectDaily() {
  if (dailyDay === today) return toast('Already collected today. The machine refills at midnight.')
  dailyDay = today
  store.set('daily', today)
  bankTokens(3)
  const it = items[indexOf('tokens')]
  sfx('daily')
  for (let k = 0; k < 3; k++) setTimeout(() => flyCoin(it.x + 12 + k * 6 - camX(), floorY - it.h + 82, tokenLands), k * 160)
  renderCard()
}

// A coin leaves the room and lands in the token counter.
function flyCoin(ax, ay, done) {
  const el = document.createElement('i')
  el.className = 'flycoin'
  el.style.left = ax * scale + 'px'
  el.style.top = ay * scale + 'px'
  document.body.append(el)
  const to = $('#tokens').getBoundingClientRect()
  requestAnimationFrame(() => {
    el.style.transform = `translate(${to.left + 12 - ax * scale}px, ${to.top + 10 - ay * scale}px) scale(0.6)`
    el.style.opacity = '0.2'
  })
  setTimeout(() => {
    el.remove()
    done()
  }, reduced ? 10 : 620)
}

// ---------- particles ----------

function burst(x, y, color, n) {
  for (let k = 0; k < n; k++) {
    const a = Math.random() * Math.PI * 2
    particles.push({ x, y, vx: Math.cos(a) * 30, vy: Math.sin(a) * 30 - 20, life: 0.4, max: 0.4, color, g: 80 })
  }
}
function confetti(x, y) {
  const cols = ['#ff4fa3', '#ffd36b', '#3fe0ff', '#7cf5c4']
  for (let k = 0; k < 24; k++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2
    particles.push({ x, y, vx: Math.cos(a) * 60, vy: Math.sin(a) * 70, life: 1.2, max: 1.2, color: cols[k % 4], g: 90 })
  }
}

function updateParticles(dt) {
  for (const p of particles) {
    p.life -= dt
    p.x += (p.vx || 0) * dt
    p.y += (p.vy || 0) * dt
    if (p.g) p.vy += p.g * dt
  }
  particles = particles.filter((p) => p.life > 0)
  // Notes rise from the jukebox while it plays.
  if (music.playing && Math.floor(t * 2.5) !== Math.floor((t - dt) * 2.5)) {
    const it = items[indexOf('jukebox')]
    const cols = ['#ff4fa3', '#ffd36b', '#3fe0ff', '#7cf5c4']
    particles.push({ x: it.x + 8 + Math.random() * (it.w - 16), y: floorY - it.h - 2, vx: (Math.random() - 0.5) * 8, vy: -14, life: 1.6, max: 1.6, color: cols[Math.floor(t * 3) % 4], note: true })
  }
  // Dust drifting in the spotlight.
  if (!reduced && Math.random() < dt * 3) {
    const y = 20 + Math.random() * (floorY - 30)
    particles.push({ x: spot + (Math.random() - 0.5) * (6 + (y - 14) * 0.5), y, vx: (Math.random() - 0.5) * 3, vy: 1.5, life: 2.5, max: 2.5, color: 'rgba(255,240,210,0.7)' })
  }
}

// ---------- floor tokens and the cat ----------

function updateFloor(dt) {
  if (t > nextToken && !floorTokens.some((f) => !f.refund) && !document.hidden) {
    const x = camX() + 24 + Math.random() * Math.max(10, AW - 48)
    floorTokens.push({ x, born: t })
    nextToken = t + 28 + Math.random() * 24
  }
  for (const f of floorTokens) if (f.roll) f.x += f.roll * dt * 22 * Math.max(0, 1 - (t - f.born) / 0.8)
  floorTokens = floorTokens.filter((f) => !f.refund || t - f.born < 1.6)
}

function pokeCat(c = cat) {
  if (c.mode !== 'sleep') return
  sfx('meow')
  c.mode = 'awake'
  c.at = t
}
// A poked cat jumps to a nearby machine the other cat isn't on.
function updateCat(cat, other) {
  if (cat.mode === 'awake' && t - cat.at > 1.1) {
    const k = cabinets.indexOf(cat.on)
    const options = [k - 2, k - 1, k + 1, k + 2].filter((j) => j >= 0 && j < cabinets.length && cabinets[j] !== other?.on)
    if (!options.length) return void (cat.mode = 'sleep')
    const to = cabinets[options[Math.floor(Math.random() * options.length)]]
    const it = items[to]
    cat.mode = 'jump'
    cat.from = { x: cat.x, y: cat.y }
    cat.to = { x: it.x + 8 + Math.random() * (it.w - 16), y: floorY - it.h - 1 }
    cat.on = to
    cat.at = t
  }
  if (cat.mode === 'jump') {
    const u = clamp((t - cat.at) / 0.7, 0, 1)
    cat.x = lerp(cat.from.x, cat.to.x, u)
    cat.y = lerp(cat.from.y, cat.to.y, u) - Math.sin(u * Math.PI) * 28
    if (u >= 1) {
      cat.mode = 'sleep'
      cat.x = cat.to.x
      cat.y = cat.to.y
    }
  }
}

// ---------- the loop ----------

const camX = () => Math.round(camC - AW / 2)

// Whether anything's on the move that needs every frame.
const moving = () =>
  !!(drag || zoom || insert || intro) ||
  flicker > 0 ||
  claw.phase !== 'idle' ||
  floorTokens.some((f) => f.refund) ||
  [cat, visitor].some((c) => c?.mode === 'jump') ||
  Math.abs(cameraFor(items[sel].cx, AW, worldWidth) - camC) > 0.3 ||
  Math.abs(items[sel].cx - spot) > 0.5

function frame(now) {
  // Asked for first, so an error while drawing costs one frame, not the room.
  requestAnimationFrame(frame)
  // Idling, the room needs fewer frames than the camera, claw or a coin does.
  if (now - last < frameGap(moving(), reduced)) return
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  t += dt
  if (!drag) {
    const target = cameraFor(items[sel].cx, AW, worldWidth)
    camC += (target - camC) * (1 - Math.exp(-dt * (reduced ? 30 : 6)))
  }
  spot += (items[sel].cx - spot) * (1 - Math.exp(-dt * 8))
  flicker = Math.max(0, flicker - dt)
  for (const it of items) if (power[it.id] != null && power[it.id] < 1) power[it.id] = Math.min(1, power[it.id] + dt * 2.2)
  updateInsert(dt)
  updateClaw(dt)
  updateParticles(dt)
  updateFloor(dt)
  const look = lookNow()
  const visiting = visitorIn(look)
  updateCat(cat, visiting ? visitor : null)
  if (visiting) updateCat(visitor, cat)

  const x = camX()
  noticeLook(look, visiting)
  const view = {
    AW,
    AH,
    floorY,
    camX: x,
    t,
    items,
    sel,
    hover,
    spot,
    power: Object.fromEntries(items.map((it) => [it.id, power[it.id] ?? 1])),
    flicker,
    floorTokens,
    cat,
    visitor: visiting ? visitor : null,
    claw,
    music,
    particles,
    prizes,
    ticker,
    scores,
    look,
    saved: shop.look,
    shop: { items: SHOP, owned: shop.owned, browse, tickets: ticketCount, bellAt, print },
    insert,
    daily: dailyDay !== today,
    specials: Object.fromEntries(specialsOn(today).map((s) => [s.game, s.tag])),
    worldWidth,
    day: today,
    calm: reduced,
  }
  g.save()
  if (shake && t - shake.at < 0.35) {
    // A rejected coin rattles the whole machine.
    const k = Math.round(Math.sin((t - shake.at) * 60) * 1.5)
    g.translate(k, 0)
  }
  drawRoom(g, view)
  g.restore()
  if (intro) {
    const u = clamp((t - intro.at) / 0.7, 0, 1)
    if (u < 1) R(g, 0, 0, AW, AH, `rgba(5,3,10,${(1 - easeOut(u)) * 0.92})`)
    else intro = null
  }
  zoomTransform()
}

// ---------- input ----------

function toArt(e) {
  const r = canvas.getBoundingClientRect()
  return { x: ((e.clientX - r.left) / r.width) * AW, y: ((e.clientY - r.top) / r.height) * AH }
}

function hitAt(p) {
  const wx = p.x + camX()
  for (const c of [cat, visitorIn(lookNow()) ? visitor : null])
    if (c && Math.abs(wx - c.x) < 8 && p.y > c.y - 12 && p.y < c.y + 2) return { kind: 'cat', cat: c }
  const tok = floorTokens.findIndex((f) => !f.refund && Math.abs(wx - f.x) < 6 && p.y > floorY - 2 && p.y < floorY + 12)
  if (tok >= 0) return { kind: 'token', i: tok }
  const wallX = p.x + camX() * WALL_DEPTH
  const sign = signPlace(floorY)
  if (wallX > sign.x && wallX < sign.x + sign.w && p.y > sign.y - 2 && p.y < sign.y + sign.h) return { kind: 'sign' }
  for (let i = 0; i < items.length; i++) {
    const b = hitBox(items[i], floorY)
    if (wx >= b.x && wx < b.x + b.w && p.y >= b.y && p.y < b.y + b.h) return { kind: 'item', i }
  }
  return null
}

function pickToken(i) {
  const f = floorTokens[i]
  floorTokens.splice(i, 1)
  sfx('token')
  bankTokens(1)
  flyCoin(f.x - camX(), floorY + 4, tokenLands)
}

canvas.addEventListener('pointerdown', (e) => {
  if (zoom || e.button !== 0) return
  unlock()
  drag = { id: e.pointerId, x0: e.clientX, cam0: camC, lastX: e.clientX, lastT: performance.now(), v: 0, moved: false }
  canvas.setPointerCapture(e.pointerId)
})
canvas.addEventListener('pointermove', (e) => {
  if (drag && e.pointerId === drag.id) {
    const dx = e.clientX - drag.x0
    if (Math.abs(dx) > 5) drag.moved = true
    if (drag.moved) {
      const lo = Math.min(AW / 2, worldWidth / 2) - 30,
        hi = Math.max(worldWidth - AW / 2, worldWidth / 2) + 30
      camC = clamp(drag.cam0 - dx / scale, lo, hi)
      const now = performance.now()
      drag.v = (e.clientX - drag.lastX) / Math.max(1, now - drag.lastT)
      drag.lastX = e.clientX
      drag.lastT = now
    }
    return
  }
  const h = hitAt(toArt(e))
  const next = h?.kind === 'item' ? h.i : -1
  canvas.style.cursor = h ? 'pointer' : 'grab'
  hover = next
})
canvas.addEventListener('pointerleave', () => (hover = -1))
function endDrag(e) {
  if (!drag || e.pointerId !== drag.id) return
  const d = drag
  drag = null
  if (!d.moved) {
    const h = hitAt(toArt(e))
    if (!h) return
    if (h.kind === 'cat') return pokeCat(h.cat)
    if (h.kind === 'token') return pickToken(h.i)
    if (h.kind === 'sign') {
      flicker = 0.8
      return sfx('buzz')
    }
    const hit = items[h.i]
    if (hit.kind === 'counter') {
      // A prize on the pegboard: look at that one.
      const px = toArt(e).x + camX() - hit.x,
        py = toArt(e).y - (floorY - hit.h)
      const col = Math.floor((px - PEG.x) / PEG.w),
        row = Math.floor((py - PEG.y) / PEG.h)
      const slot = row * PEG.cols + col
      if (col >= 0 && col < PEG.cols && row >= 0 && slot < SHOP.length) {
        if (h.i !== sel) select(h.i)
        if (slot !== browse) return browseTo(slot)
        return
      }
    }
    if (h.i === sel) return activate()
    return select(h.i)
  }
  // Fling: coast a little, then settle on the nearest machine.
  select(nearestTo(camC - (d.v * 260) / scale))
}
// The machine whose spot the camera is closest to. Near the ends of the room it
// stands still for several, so there the closest of those wins.
function nearestTo(aim) {
  let best = sel,
    bd = Infinity
  items.forEach((it, i) => {
    const dd = Math.abs(cameraFor(it.cx, AW, worldWidth) - aim) + Math.abs(it.cx - aim) * 0.01
    if (dd < bd) {
      bd = dd
      best = i
    }
  })
  return best
}
canvas.addEventListener('pointerup', endDrag)
// The system took the touch away (a notification, a swipe from the edge): that's
// no tap, so nothing gets pressed. The room settles back where it was.
canvas.addEventListener('pointercancel', (e) => {
  if (drag && e.pointerId === drag.id) drag = null
})
canvas.addEventListener(
  'wheel',
  (e) => {
    // Ctrl and the wheel, or a pinch on a trackpad, is the browser's own zoom.
    if (zoom || e.ctrlKey) return
    e.preventDefault()
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
    camC = clamp(camC + d / scale / 2, AW / 2 - 30, worldWidth - AW / 2 + 30)
    drag = drag || { wheel: true }
    wheeled += d
    clearTimeout(wheelTimer)
    wheelTimer = setTimeout(() => {
      drag = null
      const far = Math.abs(wheeled),
        step = sel + Math.sign(wheeled)
      wheeled = 0
      // One notch of a mouse wheel moves the camera less than halfway to the
      // next machine: walk there anyway, and only shrug off a stray nudge.
      if (far < 40) return
      const best = nearestTo(camC)
      select(far <= 130 || best === sel ? step : best)
    }, 160)
  },
  { passive: false },
)

document.addEventListener('keydown', (e) => {
  if (zoom || document.querySelector('dialog[open]') || e.altKey || e.ctrlKey || e.metaKey) return
  const k = e.key
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') select(sel - 1)
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') select(sel + 1)
  else if ((k === 'ArrowUp' || k === 'ArrowDown') && items[sel].kind === 'counter') browseTo(browse + (k === 'ArrowUp' ? -1 : 1))
  else if (k === 'Home') select(0)
  else if (k === 'End') select(items.length - 1)
  else if (k === 't' || k === 'T') openRound()
  // A button or a link with the focus gets its own Enter.
  else if ((k === 'Enter' || k === ' ') && !e.target.closest?.('button, a')) activate()
  else return
  unlock()
  e.preventDefault()
})

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act],[data-go]')
  if (!b || b.disabled || zoom) return
  unlock()
  if (b.dataset.go) {
    // The click that ends a slide along the dots has already been answered.
    const slid = scrubbed && e.detail
    scrubbed = false
    return slid ? null : select(Number(b.dataset.go))
  }
  const act = b.dataset.act
  if (act === 'prev') select(sel - 1)
  else if (act === 'next') select(sel + 1)
  else if (act === 'play') activate()
  else if (act === 'claw') clawAction()
  else if (act === 'music') toggleMusic()
  else if (act === 'song') nextSong()
  else if (act === 'daily') collectDaily()
  else if (act === 'shopPrev') browseTo(browse - 1)
  else if (act === 'shopNext') browseTo(browse + 1)
  else if (act === 'shopMain') shopMain()
  else if (act === 'tickets') select(indexOf('counter'))
  else if (act === 'round') openRound()
  else if (act === 'board') {
    const it = items[sel]
    const fl = it.id === 'floodlight'
    board.show(today, it.id, {
      title: it.title,
      empty: fl ? 'Nobody has run the wall today. Be the first.' : STATS_WORDS[it.id]?.notYet ? 'Nobody on the board yet. ' + STATS_WORDS[it.id].notYet + '.' : undefined,
      join: fl ? 'Finish an arcade run to get on the board: your best of the day stands.' : undefined,
    })
  }
  else if (act === 'sound') pressSound()
})
const pressSound = soundButton($('[data-act=sound]'), { cue: () => sfx('select', 4) })

// The dots are small for a finger, so it can also slide along them.
let scrubbed = false
$('#card .map').addEventListener('pointerdown', () => (scrubbed = false))
$('#card .map').addEventListener('pointermove', (e) => {
  if (!(e.buttons & 1) || zoom) return
  const r = $$dots[0].getBoundingClientRect()
  const go = document.elementFromPoint(e.clientX, r.top + r.height / 2)?.closest?.('.dot')?.dataset.go
  if (go == null || (Number(go) === sel && !scrubbed)) return
  scrubbed = true
  select(Number(go))
})

// ---------- start ----------

checkTickets({ delay: 1.6 })
renderCard()
roundButton()
loadLeaders()
resize()
window.addEventListener('resize', resize)
// The floor sits on top of the card, so it moves when the card grows: another
// machine's words, or the fonts arriving.
new ResizeObserver(resize).observe(card)

const from = (() => {
  const m = /\/games\/([a-z0-9-]+)\//.exec(document.referrer || '')
  return m && document.referrer.startsWith(location.origin) ? m[1] : null
})()
if (from && indexOf(from) >= 0) arriveFrom(from)
else if (!reduced) {
  // Lights up, machines warm up one by one, and the camera strolls in.
  intro = { at: 0 }
  items.forEach((it, i) => (power[it.id] = -0.25 - i * 0.12))
  if (!session.get('seen')) camC = AW / 2
  session.set('seen', '1')
}

// Coming back with the browser's back button restores the page as it was left.
window.addEventListener('pageshow', (e) => {
  if (!e.persisted) return
  insert = null
  zoom = null
  canvas.style.transform = ''
  $('#flash').style.opacity = 0
  if (left) arriveFrom(left)
  left = null
  // Leaving stopped the song, but the jukebox still says it's playing.
  if (music.playing) playSong(music.song)
  stale = true
  leadersAt = 0
  wake()
})
window.addEventListener('pagehide', () => stopSong())

requestAnimationFrame((now) => {
  last = now
  frame(now)
})

// A game whose day is all played out sends its player here (lib/parts.js).
if (location.hash === '#today') {
  history.replaceState(null, '', location.pathname + location.search)
  // Right away, over the pull back out of that game's screen.
  round.open()
}

// For the browser checks.
window.__arcade = { items: () => items, ticker: () => ticker, state: () => ({ sel, camC, AW, AH, floorY, scale, tokens, claw: claw.phase, tickets: ticketCount, shop, browse, look: lookNow(), zoom: !!zoom, music: music.playing, cat: cat?.mode, catAt: cat && [cat.x, cat.y], visitor: visitorIn(lookNow()) ? visitor.mode : null, visitorAt: visitor && [visitor.x, visitor.y], camX: camX(), floor: floorTokens.filter((f) => !f.refund).map((f) => f.x) }) }

// Shrink saves from long ago once the floor is up (see tidy.js).
setTimeout(() => tidy(), 4000)
