// Firebreak: game flow, panels, input, saving and sharing. The fight is live:
// you mark cells, your crew digs them while the fire burns, and twice a fire
// you can call in a water drop. Every order is logged against the tick it
// lands on, so a fight replays exactly and its log is the share code.
import { makeValley } from './valley.js'
import { arrive, HEAD, SHIFT, LIMIT, TPS, CABIN_POINTS, FUEL, landPoints } from './fire.js'
import { COLS, ROWS, N, BURNS, DIRS, DIR_NAMES, LAND_NAMES, STRENGTH_NAMES, idx, line4, digCost, diggable } from './land.js'
import { newRun, step, stepLog, apply, recorder, play, resultOf, cloneRun, hotAt, gustAt, DIG_T, DROPS, QUEUE_MAX } from './crew.js'
import { windNews } from './wind.js'
import { review, advice } from './review.js'
import { STEPS } from './howto.js'
import { encodeLog, decodeLog, MAX_CODE } from './codec.js'
import { WIND_ROWS } from './paint.js'
import { makeScene, draw, updateEffects, resetEffects, splashDown, splashCells, squall, cheer } from './render.js'
import { AW, AH, T, ctx2d, clamp } from './pixel.js'
import { dayOf, parseHash, prettyDay, msToMidnight, randomId } from './rng.js'
import { read, write, keyFor, validSave, finishedSave, history as pastFires, streak, emojiMap, shareText, share } from './store.js'
import { sound, unlock, dig as digSound, whoosh, thunder, crackle, splash, engines } from './audio.js'
import { soundButton } from '../../../arcade/lib/soundbutton.js'
import { makeBoard, takeWatch } from '../../../arcade/board.js'
import { tidy } from '../../../arcade/tidy.js'
import { makePicture } from '../../../arcade/card.js'
import { nextMachine, listenForNext, howTo, playSteps } from '../../../arcade/lib/parts.js'
import { fighting } from './solver.js'
import { specialOn } from '../../../arcade/specials.js'

const $ = (s) => document.querySelector(s)
const canvas = $('#map')
const g = ctx2d(canvas)
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const coarse = matchMedia('(pointer: coarse)').matches

// 9 x 9 pixel icons.
const ICONS = {
  play: ['..#......', '..##.....', '..###....', '..####...', '..#####..', '..####...', '..###....', '..##.....', '..#......'],
  ff: ['.........', '#...#....', '##..##...', '###.###..', '########.', '###.###..', '##..##...', '#...#....', '.........'],
  undo: ['..#......', '.##......', '#######..', '.##....#.', '..#....#.', '.......#.', '......#..', '..####...', '.........'],
  trash: ['...###...', '#########', '.........', '.#######.', '.#.#.#.#.', '.#.#.#.#.', '.#.#.#.#.', '.#######.', '.........'],
  eye: ['.........', '..#####..', '.#.....#.', '#...#...#', '#..###..#', '#...#...#', '.#.....#.', '..#####..', '.........'],
  help: ['..#####..', '.##...##.', '.....##..', '....##...', '...##....', '...##....', '.........', '...##....', '...##....'],
  stats: ['.........', '......##.', '......##.', '...##.##.', '...##.##.', '##.##.##.', '##.##.##.', '##.##.##.', '########.'],
  replay: ['...####..', '#.#....#.', '##......#', '###.....#', '........#', '#.......#', '#......#.', '.#....#..', '..####...'],
  share: ['....#....', '...###...', '..#.#.#..', '....#....', '....#....', '#...#...#', '#.......#', '#.......#', '#########'],
  next: ['.........', '.....#...', '.....##..', '########.', '#########', '########.', '.....##..', '.....#...', '.........'],
  arcade: ['...###...', '...###...', '....#....', '....#....', '....#....', '.#######.', '##.....##', '#########', '.........'],
  flame: ['....#....', '...##....', '...###...', '..####.#.', '.######..', '.###.###.', '##.#..###', '##.....##', '.#######.'],
  shovel: ['......###', '......###', '.....#.##', '....#....', '...#.....', '.##......', '###......', '###......', '.#.......'],
  stop: ['.........', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.........'],
  pause: ['.........', '.##...##.', '.##...##.', '.##...##.', '.##...##.', '.##...##.', '.##...##.', '.##...##.', '.........'],
  drop: ['....#....', '...###...', '...###...', '..#####..', '.###.###.', '.##.####.', '.##.####.', '..#####..', '...###...'],
}
WIND_ROWS.forEach((rows, dir) => (ICONS['wind' + dir] = rows))
ICONS.retry = ICONS.replay.map((row) => [...row].reverse().join(''))
ICONS.star = ['....#....', '....#....', '...###...', '#########', '.#######.', '..#####..', '..#####..', '.###.###.', '.#.....#.']
ICONS.image = ['.........', '#########', '#.......#', '#.....#.#', '#...#...#', '#..###..#', '#.#####.#', '#########', '.........']
const iconPaths = {}
for (const [name, rows] of Object.entries(ICONS))
  iconPaths[name] = rows.flatMap((row, y) => [...row].map((c, x) => (c === '#' ? `M${x} ${y}h1v1h-1z` : ''))).join('')
const icon = (name, size = 18) =>
  `<svg class="ico" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 9 9" shape-rendering="crispEdges"><path fill="currentColor" d="${iconPaths[name]}"/></svg>`
const btn = (act, label, cls = '', ico = '', attrs = '') =>
  `<button type="button" class="btn ${cls}" data-act="${act}" ${attrs}>${ico ? icon(ico) : ''}${label}</button>`
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// ---------- state ----------

let mode = 'daily',
  today = dayOf(),
  day = today,
  seedId = null,
  target = null,
  shared = null // a friend's fight from the link: { log, result }
let valley = null,
  scene = null
let phase = 'intro' // intro · ready · run · paused · done · watch
let s0 = null, // the fire as you arrive, for the opening
  run = null, // the fight
  rec = null, // its order log
  codeLength = 2, // of its share code
  result = null // the finished fight
let introT = 0,
  acc = 0,
  speed = 1
let hint = null, // the crew boss's own fight of this valley, once asked for
  bossAt = 0 // which go the boss is planning now, or 0
let counted = null, // daily: the save of this day's counted fight
  retry = false,
  watching = null, // { run, log, i, back, label }
  savedAt = 0,
  turnAnim = 0,
  flash = 0,
  intro = null
let cursor = null,
  cursorBad = false,
  drawing = null,
  dropMode = false,
  aiming = null, // the finger or button that's placing a water drop
  strokes = [] // what each stroke did, for undo: { add } or { gone }, cells
let forecast = null, // the fight 15 seconds on: { fire, doomed, cabins }
  forecastAge = 1,
  forecastT = -1, // the tick it was made at; -1 when there are new orders
  hot = new Uint8Array(N),
  hotT = -1
let fresh = new Float32Array(N),
  marks = [], // short-lived map marks: { c, kind, age }
  warned = new Set(),
  driver = null
let lastFrame = performance.now()

const live = () => phase === 'ready' || phase === 'run' || phase === 'paused'
const canOrder = () => phase === 'ready' || phase === 'run'
const dirName = (w) => DIR_NAMES[w.dir]
const marked = () => run.queue.reduce((n, c) => n + digCost(valley.land[c]), 0)
const free = () => run.budget - run.spent - marked()
const clock = (ticks) => {
  const s = Math.max(0, Math.floor(ticks / TPS))
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}

// ---------- the valley ----------

function load() {
  today = dayOf()
  const h = parseHash(location.hash, today)
  mode = h.mode
  day = h.day
  target = h.target
  seedId = h.mode === 'practice' ? h.id || randomId() : null
  if (h.mode === 'practice' && !h.id) history.replaceState(null, '', '#practice/' + seedId)
  valley = makeValley(mode === 'daily' ? day : 'practice:' + seedId)
  scene = makeScene(valley)
  s0 = arrive(valley)
  resetEffects()
  shared = null
  hint = null
  bossAt = 0
  if (h.digs) {
    const log = decodeLog(h.digs)
    const res = log && play(valley, log)
    const ok = res?.finished && res.used === log.length
    if (ok && (target == null || res.score === target)) shared = { log, result: res }
    if (ok && target == null) target = res.score
  }
  retry = false
  watching = null
  counted = mode === 'daily' ? read(keyFor(day)) : null
  if (counted && !validSave(counted)) counted = null
  reset()
  if (counted?.done && !counted.log) {
    // Finished on the old two-phase Firebreak: that score stands, and this one's for fun.
    retry = true
  } else if (counted?.log) {
    const r = replay(counted.log, counted.done ? LIMIT : (counted.tick ?? HEAD))
    if (r && (!counted.done || r.done)) {
      run = r
      rec = recorder(counted.log)
      codeLength = encodeLog(rec.log).length
      savedAt = run.t
      for (const c of valley.cabins) if (run.fire.start[c] >= 0) warned.add(c)
      if (counted.done) return showDone({ quiet: true })
      // A fight that was cut short picks up where it stopped.
      toReady()
      if (run.t > HEAD) toast('Your fight is paused where you left it.')
      return
    }
    counted = null
    reset()
  }
  startIntro()
}

// Plays a saved log up to `until`, plus any orders already given for the next
// tick. Null if the log doesn't fit this valley.
function replay(log, until) {
  const res = play(valley, log, until)
  if (!res) return null
  const r = res.run
  let i = res.used
  while (!r.done && i < log.length && log[i][0] === r.t + 1) apply(r, log[i++])
  r.events.length = 0
  return i === log.length ? r : null
}

function reset() {
  run = newRun(valley)
  rec = recorder()
  codeLength = 2
  result = null
  acc = 0
  savedAt = 0
  fresh = new Float32Array(N)
  marks = []
  warned = new Set()
  strokes = []
  dropMode = false
  aiming = null
  drawing = null
  forecast = null
  forecastT = -1
  hotT = -1
  said = 99
}

function startIntro() {
  phase = 'intro'
  introT = 0
  flash = 1
  intro = { bolt: 0.35 }
  thunder()
  if (reduced) return toReady()
  render()
}

function toReady() {
  phase = 'ready'
  intro = null
  refreshHot()
  updateForecast()
  render()
}

// Send the crew in, or carry on after a pause.
function begin() {
  unlock()
  if (phase === 'ready') {
    sound('go')
    whoosh()
    phase = 'run'
    acc = 0
    render()
  } else if (phase === 'paused') pauseRun(false)
}

function pauseRun(on) {
  if (on && phase === 'run') {
    endStroke() // half a line is still one to undo
    phase = 'paused'
    render()
  } else if (!on && phase === 'paused') {
    phase = 'run'
    acc = 0
    render()
  }
}

function saveRun() {
  if (mode !== 'daily' || retry || counted?.done || (run.t === HEAD && !rec.log.length) || finishedSave(day)) return
  savedAt = run.t
  write(keyFor(day), { log: rec.log, tick: run.t })
}

// One tick of the live fight.
function advance() {
  if (driver) {
    const cmd = driver(run)
    if (cmd) order(cmd)
  }
  const why = step(run)
  events(run, false)
  if (why === 'turn') windTurns(false)
  const gust = gustAt(valley, run.t)
  if (gust && gust.at === run.t - 1) {
    whoosh()
    if (!reduced) squall()
    toast('Gust! The wind swings ' + dirName(gust.wind) + '.')
  }
  if (mode === 'daily' && run.t - savedAt >= 60) saveRun()
  if (why === 'done') showDone()
}

// What happened this tick, as marks, sounds and toasts.
let lastDig = 0,
  lastSkipToast = -999
function events(r, quiet) {
  for (const e of r.events) {
    if (e.type === 'dug') {
      fresh[e.c] = 1
      r.crewAt = e.c
      const now = performance.now()
      if (now - lastDig > 60) {
        digSound()
        lastDig = now
      }
    } else if (e.type === 'skip') {
      marks.push({ c: e.c, kind: 'skip', age: 0 })
      if (!quiet && r.t - lastSkipToast > TPS * 3) {
        lastSkipToast = r.t
        toast(e.why === 'hot' ? 'Too hot! The crew passed over a marked cell.' : e.why === 'shovel' ? 'Out of shovel.' : 'Already dug.')
        if (e.why !== 'dug') sound('nope')
      }
    } else if (e.type === 'call') {
      engines()
    } else if (e.type === 'drop') {
      const f = r.fire
      splashDown(e.c, splashCells(e.c).filter((i) => f.out[i] >= 0 && f.out[i] === r.t - 1 && f.out[i] - f.start[i] < FUEL[valley.land[i]].D), reduced)
      splash()
    }
  }
  r.events.length = 0
  for (const c of valley.cabins) {
    if (r.fire.start[c] >= 0 && !warned.has(c)) {
      warned.add(c)
      sound('cabin')
      if (!quiet) toast('A cabin caught fire!')
    }
  }
}

function windTurns(quiet) {
  turnAnim = reduced ? 0 : 1
  if (!reduced) squall()
  sound('turn')
  whoosh()
  if (!quiet) toast('The wind turns ' + dirName(valley.wind[1]) + '!')
  if (!quiet) render()
}

// Whether this fight is the one that counts. If another tab got there first,
// that fight stands and this one was for fun.
function firstToFinish() {
  if (mode !== 'daily' || retry || counted?.done) return false
  const first = finishedSave(day)
  if (!first) return true
  counted = first
  retry = true
  return false
}

function showDone({ quiet = false } = {}) {
  result = { ...resultOf(run), log: rec.log }
  phase = 'done'
  drawing = null
  dropMode = false
  forecast = null
  if (firstToFinish()) {
    counted = { log: rec.log, tick: run.t, done: true, score: result.score, saved: result.saved, cabins: result.cabinsSaved }
    write(keyFor(day), counted)
  }
  if (!quiet) {
    const of = valley.cabins.length
    const best = isBest()
    sound(best ? 'best' : result.cabinsSaved === of && result.saved > 0.7 ? 'good' : result.cabinsSaved === 0 ? 'bad' : 'okay')
    if (best && !reduced) cheer(valley.cabins.filter((c) => run.fire.start[c] < 0))
  }
  result.review = review(valley, result.log)
  render()
  if (mode === 'daily' && counted?.done && counted.log) board.finished(day, encodeLog(counted.log))
}

// Whether today's counted fight beat every one before it. Not the very first:
// there's nothing to beat.
function oldBest() {
  return pastFires().reduce((n, p) => (p.day === day ? n : Math.max(n, p.score)), 0)
}
const isBest = () => mode === 'daily' && !retry && day === today && oldBest() > 0 && result.score > oldBest()

// The fight 15 seconds on if you give no more orders: where the fire will
// be, which marked cells the crew won't reach in time, which cabins burn.
function updateForecast() {
  forecastAge = 0
  forecastT = run.t
  redraw()
  if (!live()) return
  const r = cloneRun(run)
  const end = Math.min(LIMIT, r.t + 450)
  const doomed = new Set()
  while (!r.done && r.t < end) {
    step(r)
    for (const e of r.events) if (e.type === 'skip' && e.why === 'hot') doomed.add(e.c)
    r.events.length = 0
  }
  const fire = new Uint8Array(N)
  for (let i = 0; i < N; i++) if (r.fire.start[i] >= 0) fire[i] = 1
  forecast = { fire, doomed, cabins: new Map(valley.cabins.filter((c) => fire[c]).map((c) => [c, (r.fire.start[c] - run.t) / TPS])) }
}

function refreshHot() {
  if (hotT === run.t) return
  hotT = run.t
  const s = run.fire
  for (let i = 0; i < N; i++) hot[i] = BURNS[valley.land[i]] && !s.dug[i] && s.start[i] < 0 && hotAt(s, i) ? 1 : 0
}

// ---------- orders ----------

// Orders land at the start of the next tick, and go in the log for that tick.
// No order can take more than six characters of share code, and the code has
// to fit on the hi-score board.
function order(cmd) {
  const n = (cmd.plan?.length || 0) + (cmd.unplan?.length || 0) + (cmd.drop != null ? 1 : 0)
  if (codeLength + 6 * n > MAX_CODE - 20 || rec.log.length + n > 3990) {
    toast('The crew can’t take any more orders.')
    return false
  }
  rec.give(run, cmd)
  codeLength = encodeLog(rec.log).length
  forecastAge = 1
  forecastT = -1
  redraw()
  return true
}

function cellFrom(e) {
  const r = canvas.getBoundingClientRect()
  const x = Math.floor(((e.clientX - r.left) / r.width) * COLS),
    y = Math.floor(((e.clientY - r.top) / r.height) * ROWS)
  return x >= 0 && y >= 0 && x < COLS && y < ROWS ? idx(x, y) : null
}

// Why a cell can't be marked, or null if it can.
function markProblem(i) {
  const land = valley.land[i]
  if (!diggable(land) || run.fire.dug[i] || run.queue.includes(i)) return 'skip'
  if (run.fire.start[i] >= 0) return 'skip'
  if (hot[i]) return 'Too close to the flames to dig there.'
  if (digCost(land) > free()) return 'Out of shovel. Unmark cells to dig elsewhere.'
  if (run.queue.length >= QUEUE_MAX) return 'That’s as many cells as the crew can keep track of.'
  return null
}

let lastMarkSound = 0
function applyCell(i, stroke) {
  if (stroke.erase) {
    if (run.queue.includes(i) && order({ unplan: [i] })) stroke.gone.push(i)
    return
  }
  const why = markProblem(i)
  if (why === 'skip') return
  if (why) {
    if (!stroke.warned) {
      stroke.warned = true
      sound('nope')
      toast(why)
    }
    return
  }
  if (!order({ plan: [i] })) return
  stroke.add.push(i)
  const now = performance.now()
  if (now - lastMarkSound > 50) {
    sound('tick')
    lastMarkSound = now
  }
}

function endStroke() {
  if (!drawing) return
  if (drawing.add.length) strokes.push({ add: drawing.add })
  if (drawing.gone.length) strokes.push({ gone: drawing.gone })
  drawing = null
  updateForecast()
  liveBits()
}

function undo() {
  if (!canOrder()) return
  // Strokes the crew has already dug through have nothing left to take back.
  for (let last; (last = strokes.pop()); ) {
    const off = (last.add || []).filter((c) => run.queue.includes(c))
    if (off.length) order({ unplan: off })
    let back = 0
    for (const c of last.gone || []) if (!markProblem(c) && order({ plan: [c] })) back++
    if (off.length || back) break
  }
  sound('undo')
  updateForecast()
  liveBits()
}

function clearOrders() {
  if (!canOrder() || !run.queue.length) return
  const gone = run.queue.slice()
  if (order({ unplan: gone })) strokes.push({ gone })
  sound('undo')
  updateForecast()
  liveBits()
}

function callDrop(i) {
  if (!canOrder() || i == null) return
  dropMode = false
  if (run.drops <= 0) {
    sound('nope')
    toast('No water drops left.')
  } else if (order({ drop: i })) {
    sound('go')
    toast('Water drop on its way!')
  }
  updateForecast()
  liveBits()
}

function toggleDrop() {
  if (!canOrder() || run.drops <= 0) return
  dropMode = !dropMode
  aiming = null
  if (dropMode) toast(coarse ? 'Slide on the map to aim, let go to drop.' : 'Click the map where the water should fall.')
  else if (coarse) toast('Tip: touch the map with a second finger to call a drop there.')
  liveBits()
}

canvas.addEventListener('contextmenu', (e) => e.preventDefault())
canvas.addEventListener('pointerdown', (e) => {
  unlock()
  if (!canOrder()) return
  const i = cellFrom(e)
  if (i == null) return
  e.preventDefault()
  // Right-click, drop mode, or a second finger on a phone: water there.
  if (e.button === 2) return callDrop(i)
  if (dropMode) {
    canvas.setPointerCapture(e.pointerId)
    aiming = e.pointerId
    cursor = i
    redraw()
    return
  }
  if (drawing && e.pointerType === 'touch' && e.pointerId !== drawing.id) {
    endStroke()
    return callDrop(i)
  }
  if (e.button !== 0) return
  canvas.setPointerCapture(e.pointerId)
  drawing = { id: e.pointerId, last: i, erase: run.queue.includes(i), add: [], gone: [] }
  applyCell(i, drawing)
  liveBits()
})
function followPointer(e) {
  const i = cellFrom(e)
  const was = cursor
  cursor = canOrder() && (e.pointerType === 'mouse' || aiming === e.pointerId) ? i : null
  cursorBad = i != null && !dropMode && !run.queue.includes(i) && markProblem(i) != null
  if (cursor !== was) redraw()
  if (!drawing || e.pointerId !== drawing.id || i == null || i === drawing.last || !canOrder()) return
  const a = drawing.last
  for (const [x, y] of line4(a % COLS, (a / COLS) | 0, i % COLS, (i / COLS) | 0).slice(1)) applyCell(idx(x, y), drawing)
  drawing.last = i
  liveBits()
}
canvas.addEventListener('pointermove', followPointer)
function liftPointer(e) {
  if (aiming === e.pointerId) {
    aiming = null
    const i = cellFrom(e)
    if (e.pointerType !== 'mouse') cursor = null
    if (dropMode && i != null) callDrop(i) // let go off the map to think again
    return
  }
  endStroke()
}
canvas.addEventListener('pointerup', liftPointer)
canvas.addEventListener('pointercancel', () => {
  aiming = null
  endStroke()
})
// Chrome drops the map's hold on the mouse once the right button's been pressed
// too. Follow it wherever it goes, or letting go off the map is never heard.
const mine = (e) => e.target !== canvas && (drawing?.id === e.pointerId || aiming === e.pointerId)
window.addEventListener('pointermove', (e) => mine(e) && followPointer(e))
window.addEventListener('pointerup', (e) => mine(e) && liftPointer(e))
canvas.addEventListener('pointerleave', () => {
  cursor = null
  redraw()
})

// Keyboard: arrows move a cursor, Space marks or unmarks, Shift+arrows mark
// as you go, W calls a water drop on the cursor, U takes the last stroke back.
// The cursor starts just ahead of the flames, on the nearest ground there that
// the crew could dig.
function startCell() {
  const [dx, dy] = DIRS[windNews(valley, run.t).now.dir]
  let x = valley.strike % COLS,
    y = (valley.strike / COLS) | 0
  while (x + dx >= 0 && y + dy >= 0 && x + dx < COLS && y + dy < ROWS && (run.fire.start[idx(x, y)] >= 0 || hot[idx(x, y)])) {
    x += dx
    y += dy
  }
  let best = idx(x, y),
    bd = Infinity
  for (let i = 0; i < N; i++) {
    const d = ((i % COLS) - x) ** 2 + (((i / COLS) | 0) - y) ** 2 + (forecast?.fire[i] ? 0 : 60)
    if (d < bd && !markProblem(i)) {
      bd = d
      best = i
    }
  }
  return best
}
function moveCursor(to) {
  cursor = to
  cursorBad = !run.queue.includes(to) && markProblem(to) != null
  redraw()
  say(LAND_NAMES[valley.land[to]] + (run.queue.includes(to) ? ', marked' : run.fire.dug[to] ? ', dug' : run.fire.start[to] >= 0 ? ', burnt' : hot[to] ? ', too hot' : ''))
}
canvas.addEventListener('focus', () => canOrder() && cursor == null && canvas.matches(':focus-visible') && moveCursor(startCell()))
canvas.addEventListener('blur', () => {
  cursor = null
  redraw()
})
function mapKey(e) {
  const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
  const stroke = { add: [], gone: [], erase: false }
  if (cursor == null && (moves[e.key] || e.key === ' ' || e.code === 'KeyW')) moveCursor(startCell())
  if (moves[e.key]) {
    const [dx, dy] = moves[e.key]
    const to = idx(clamp((cursor % COLS) + dx, 0, COLS - 1), clamp(((cursor / COLS) | 0) + dy, 0, ROWS - 1))
    if (e.shiftKey) applyCell(to, stroke)
    moveCursor(to)
  } else if (e.key === ' ') {
    stroke.erase = run.queue.includes(cursor)
    applyCell(cursor, stroke)
    moveCursor(cursor)
  } else if (e.code === 'KeyW') callDrop(cursor)
  else return
  e.preventDefault()
  if (stroke.add.length) strokes.push({ add: stroke.add })
  if (stroke.gone.length) strokes.push({ gone: stroke.gone })
  if (stroke.add.length || stroke.gone.length) {
    updateForecast()
    liveBits()
  }
}

// ---------- the loop ----------

function burningAt(fire, at) {
  const out = []
  for (let i = 0; i < N; i++) {
    const a = fire.start[i]
    if (a >= 0 && a <= at && (fire.out[i] < 0 || fire.out[i] > at)) out.push(i)
  }
  return out
}

const shownRun = () => (phase === 'watch' ? watching.run : phase === 'intro' ? null : run)

// How often each phase is worth drawing. Paused stands still, so it's drawn
// only when something's changed, as is everything under an open sheet or
// scrolled out of sight. The crew's fight goes on either way.
const FPS = { intro: 30, ready: 10, run: 30, watch: 30, done: 8, paused: 0 }
let dirty = true, // draw the next frame, whatever the rate
  inSight = true,
  undrawn = 0, // seconds since the last drawing
  nap = 0, // a timer, while the loop sleeps
  boardTimer = 0
if ('IntersectionObserver' in window)
  new IntersectionObserver((seen) => {
    inSight = seen[seen.length - 1].isIntersecting
    redraw()
  }).observe(canvas)

// Draw at once, even in the middle of a nap.
function redraw() {
  dirty = true
  if (!nap) return
  clearTimeout(nap)
  nap = 0
  requestAnimationFrame(frame)
}
// Nothing moves fast until the crew goes in, or once the fire's out, so the
// loop sleeps between drawings instead of waking the browser 60 times a second.
function next() {
  if (dirty || !['ready', 'paused', 'done'].includes(phase)) return requestAnimationFrame(frame)
  nap = setTimeout(() => {
    nap = 0
    requestAnimationFrame(frame)
  }, 80)
}

function frame(now) {
  moveOn(now)
  next()
}

function moveOn(now) {
  const dt = Math.min(0.1, (now - lastFrame) / 1000)
  lastFrame = now
  if (phase === 'intro' && !sheet.open) {
    if (intro.bolt > 0) intro.bolt -= dt
    else introT += dt * TPS * 6
    if (introT >= HEAD) toReady()
  } else if (phase === 'run') {
    acc = Math.min(acc + dt * TPS * speed, 12)
    while (acc >= 1 && phase === 'run') {
      acc -= 1
      advance()
    }
  } else if (phase === 'watch') {
    acc = Math.min(acc + dt * TPS * speed, 12)
    while (acc >= 1 && phase === 'watch') {
      acc -= 1
      watchStep()
    }
  }
  if (live()) {
    refreshHot()
    forecastAge += dt
    if (forecastAge > 0.5 && forecastT !== run.t) updateForecast()
  }
  if (phase === 'run' || phase === 'watch') crackle(shownRun().fire.burning.length, dt)
  boardTimer -= dt
  if (boardTimer <= 0) {
    boardTimer = 0.25
    renderBoard()
    renderRibbon()
    if (phase === 'run') liveBits()
  }
  undrawn = Math.min(0.2, undrawn + dt)
  const still = phase === 'paused' || !inSight || sheet.open
  if (!dirty && (still || undrawn < 1 / FPS[phase] - 0.004)) return
  dirty = false
  paint(now, still ? 0 : undrawn)
  undrawn = 0
}

function paint(now, dt) {
  flash = Math.max(0, flash - dt * 3)
  turnAnim = Math.max(0, turnAnim - dt * 0.8)
  for (let i = 0; i < N; i++) if (fresh[i] > 0) fresh[i] = Math.max(0, fresh[i] - dt * 3)
  for (const m of marks) m.age += dt
  marks = marks.filter((m) => m.age < 1.2)

  const r = shownRun()
  const fire = r ? r.fire : s0
  const t = r ? r.t : Math.floor(introT)
  const news = windNews(valley, t)
  let windAngle = null
  if (turnAnim > 0) {
    const a0 = (valley.wind[0].dir * Math.PI) / 4,
      a1 = (valley.wind[1].dir * Math.PI) / 4
    let d = a1 - a0
    if (d > Math.PI) d -= Math.PI * 2
    if (d < -Math.PI) d += Math.PI * 2
    const k = 1 - turnAnim
    windAngle = a0 + d * (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2)
  }
  const planning = live()
  const view = {
    valley,
    scene,
    fire,
    t,
    now: now / 1000,
    calm: reduced,
    wind: news.now,
    windAngle,
    next: phase === 'done' ? null : news.next?.wind,
    soon: news.next?.soon,
    burningNow: r ? r.fire.burning : burningAt(s0, t),
    playing: phase === 'run' || phase === 'watch',
    over: phase === 'done',
    dug: fire.dug,
    fresh,
    wet: r ? r.fire.wet : null,
    forecast: planning ? forecast?.fire : null,
    threatened: planning ? forecast?.cabins : null,
    doomed: planning ? forecast?.doomed : null,
    hot: planning ? hot : null,
    cursor: canOrder() ? cursor : null,
    cursorBad,
    dropMode: canOrder() && dropMode,
    crew: r && phase !== 'done' ? crewView(r) : null,
    flying: r && phase !== 'done' ? r.flying : null,
    marks,
  }
  if (dt) updateEffects(dt, view)
  draw(g, view)
  if (phase === 'intro' && intro.bolt > 0) bolt()
  if (flash > 0) {
    g.fillStyle = `rgba(246, 243, 234, ${(flash * 0.6).toFixed(3)})`
    g.fillRect(0, 0, AW, AH)
  }
}

// Where the crew is and how far into the cell they're digging.
function crewView(r) {
  const c = r.queue[0]
  const at = c ?? r.crewAt
  const need = c != null ? DIG_T * digCost(valley.land[c]) : 1
  return {
    queue: r.queue,
    at: at ?? null,
    work: c != null ? r.work / need : 0,
    busy: c != null && phase !== 'ready',
    idle: phase === 'run' && c == null && free() > 0,
  }
}

function bolt() {
  const sx = (valley.strike % COLS) * T + 4,
    sy = ((valley.strike / COLS) | 0) * T + 4
  let x = sx + Math.round(Math.sin(sy) * 10),
    y = 0
  while (y < sy) {
    const ny = Math.min(sy, y + 4 + Math.floor(Math.random() * 5))
    const nx = ny === sy ? sx : x + Math.round((Math.random() - 0.5) * 8) + Math.sign(sx - x)
    for (const [px, py] of line4(x, y, nx, ny)) {
      g.fillStyle = 'rgba(140, 200, 255, 0.5)'
      g.fillRect(px - 1, py, 4, 1)
      g.fillStyle = '#fff8d0'
      g.fillRect(px, py, 2, 1)
    }
    x = nx
    y = ny
  }
}

// ---------- watching a fight ----------

function watch(log, label) {
  watching = { run: newRun(valley), log, i: 0, back: phase, label }
  warned = new Set()
  marks = []
  fresh = new Float32Array(N)
  resetEffects()
  phase = 'watch'
  acc = 0
  speed = 2
  render()
  showMap()
}
// On a phone the button for this may be a long way below the map.
const showMap = () => canvas.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' })

function watchStep() {
  const w = watching
  let why
  ;[w.i, why] = stepLog(w.run, w.log, w.i)
  events(w.run, true)
  if (why === 'turn') windTurns(true)
  if (why === 'done' || w.run.t >= LIMIT) stopWatching()
}

// A hint: the crew boss fights the same valley, and you watch how. The boss's
// first plan isn't always a good one, so there are up to four goes at it, until
// one clearly beats yours. Each takes a few seconds on a phone, so it's worked
// out a bit at a time, the page still answers, and the button keeps count.
const BOSS = ['bot', 'b2', 'b3', 'b4']
const bossLabel = () => (bossAt ? `The boss is planning… ${bossAt} of ${BOSS.length}` : 'Watch the crew boss do it')
function showHint() {
  if (phase !== 'done' || bossAt) return
  const go = hint?.tries ?? 0
  if (go >= BOSS.length || hint?.score >= result.score + 150) {
    if (hint.score >= result.score) return watch(hint.log, 'The boss’s fight')
    return toast('You beat the crew boss’s best fight (' + hint.score + '). Nothing to teach you here.')
  }
  bossAt = go + 1
  bossButton()
  const v = valley
  const work = fighting(v, { seed: BOSS[go] })
  const piece = () => {
    if (v !== valley) return
    if (phase !== 'done' || sheet.open) return void setTimeout(piece, 500) // whatever you're doing comes first
    const until = performance.now() + 16
    let r
    do r = work.next()
    while (!r.done && performance.now() < until)
    if (!r.done) return void setTimeout(piece, 0)
    const f = r.value
    hint = { ...(hint?.score >= f.score ? hint : { log: f.log, score: f.score }), tries: go + 1 }
    bossAt = 0
    bossButton()
    showHint()
  }
  setTimeout(piece, 40)
}
function bossButton() {
  const b = $('#panel [data-act="hint"]')
  if (!b) return
  b.setAttribute('aria-disabled', String(!!bossAt))
  b.lastChild.textContent = bossLabel()
}

function stopWatching() {
  const back = watching.back
  watching = null
  phase = back
  acc = 0
  speed = 1
  marks = []
  warned = new Set(valley.cabins.filter((c) => run.fire.start[c] >= 0))
  render()
}

// ---------- panels ----------

function render() {
  renderBar()
  renderRibbon()
  renderBoard()
  renderPanel()
  canvas.classList.toggle('locked', !canOrder())
  redraw()
  canvas.classList.toggle('dropping', canOrder() && dropMode)
}

function renderBar() {
  $('#day').innerHTML = icon('flame', 15) + (mode === 'daily' ? 'Fire of ' + prettyDay(day) : 'Practice valley')
  $('#challenge').textContent = target != null ? 'Beat ' + target + (result && phase === 'done' && result.score > target ? ' · done' : '') : ''
  $('#modes').innerHTML = mode === 'daily' ? btn('practice', 'Practice', 'small') : btn('daily', 'Today', 'small') + btn('newpractice', 'New valley', 'small')
}

// Only touch the page when what it says has changed: these run four times a second.
const shown = new Map()
function put(sel, html) {
  if (shown.get(sel) === html) return
  shown.set(sel, html)
  $(sel).innerHTML = html
}
// A direction in full, and in letters for where there's no room.
const dirHtml = (w) => `<b><span class="long">${dirName(w)[0].toUpperCase() + dirName(w).slice(1)}</span><span class="short">${dirName(w).replace(/(north|south)?(east|west)?/, (_, a, b) => (a?.[0] ?? '') + (b?.[0] ?? '')).toUpperCase()}</span></b>`

// Over the map: which way the wind blows now, and a fuse burning down to its
// next change, with the seconds left and the way it will blow then.
let said = 99 // the last second counted aloud
function renderRibbon() {
  const r = shownRun()
  const t = r ? r.t : introT
  const news = windNews(valley, t)
  const w = news.now
  const busy = phase !== 'done'
  $('#stage').classList.toggle('windy', busy)
  put('#place', esc(valley.name) + ' · ' + clock(t))
  put('#clock', busy ? '' : 'Wind ' + dirName(w) + ' · ' + STRENGTH_NAMES[w.strength])
  if (!busy) return put('#wind', '')
  const { next } = news
  const just = !next && t < SHIFT + TPS * 4
  $('#wind').className = next?.soon ? 'soon' : just ? 'just' : ''
  const then = next
    ? `<span class="w-next"><span><small>${{ turn: 'Turns', gust: 'Gust', back: 'Then back' }[next.kind]}</small>${dirHtml(next.wind)}</span>${icon('wind' + next.wind.dir, 27)}<strong>${next.secs}</strong></span>`
    : `<span class="w-next past"><small>${just ? 'The wind has turned!' : 'It won’t turn again'}</small></span>`
  const fuse = next?.kind === 'turn' ? `<span class="w-fuse"><i style="width:${Math.round(clamp((SHIFT - t) / (SHIFT - HEAD), 0, 1) * 50) * 2}%"></i></span>` : '<span class="w-fuse"></span>'
  put('#wind', `<span class="w-now">${icon('wind' + w.dir, 27)}<span><small>${news.gust ? 'Gust' : 'Wind'} · ${STRENGTH_NAMES[w.strength]}</small>${dirHtml(w)}</span></span>${fuse}${then}`)
  // Said aloud once for a screen reader, and ticked off over the last three seconds.
  if (phase !== 'run' || !next || next.kind === 'back') return void (said = 99)
  if (next.secs < said && (next.secs === 5 || next.secs <= 3)) {
    if (next.secs === 5) say(turnLine())
    else if (speed === 1) sound('tick')
  }
  said = next.secs
}

function renderBoard() {
  const r = shownRun()
  const fire = r ? r.fire : null
  let total = 0,
    burnt = 0
  for (let i = 0; i < N; i++) {
    if (!BURNS[valley.land[i]]) continue
    total++
    if (fire && fire.start[i] >= 0) burnt++
  }
  const pct = Math.round(((total - burnt) / total) * 100)
  const of = valley.cabins.length
  const is = { safe: 0, danger: 0, lost: 0 }
  const cab = valley.cabins
    .map((c) => {
      const st = fire && fire.start[c] >= 0 ? 'lost' : live() && forecast?.cabins.has(c) ? 'danger' : 'safe'
      is[st]++
      return `<i class="cab ${st}"></i>`
    })
    .join('')
  const words = `${is.safe} safe${is.danger ? `, ${is.danger} in the fire’s path` : ''}${is.lost ? `, ${is.lost} burnt` : ''}`
  const rr = r || run
  put(
    '#board',
    `<div class="board-head"><span>${esc(valley.name)}</span>${phase === 'done' ? `<strong>${result.score}<small>pts</small></strong>` : ''}</div>
<ul>
<li><span class="lbl">Land green</span><span class="bar"><i style="width:${pct}%"></i></span><b>${pct}%</b></li>
<li><span class="lbl">Cabins</span><span class="cabs" role="img" aria-label="${words}" title="${words}">${cab}</span><b>${of - is.lost}/${of}</b></li>
<li><span class="lbl">Dug</span><span class="phases">${icon('shovel', 14)} <span class="shovel">${rr.spent}/${rr.budget}</span> ${icon('drop', 14)} <span class="shovel">${rr.drops}/${DROPS}</span></span></li>
</ul>`,
  )
}

function meterHtml() {
  const total = run.budget,
    mk = marked(),
    open = Math.max(0, free())
  const blocks = Math.min(48, total)
  const lit = Math.round((open / total) * blocks),
    dim = Math.min(blocks - lit, Math.round((mk / total) * blocks))
  return `<div class="meter" aria-label="Shovel: ${open} of ${total} free, ${mk} marked"><span>${icon('shovel', 14)} Shovel</span><span class="blocks">${'<i class="on"></i>'.repeat(lit)}${'<i class="mk"></i>'.repeat(dim)}${'<i></i>'.repeat(blocks - lit - dim)}</span><b>${open}</b></div>`
}

function crewLine() {
  if (run.queue.length) {
    const doomed = forecast ? run.queue.filter((c) => forecast.doomed.has(c)).length : 0
    return `Crew digging · ${run.queue.length} marked` + (doomed ? ` · ${doomed} won’t be reached in time` : '')
  }
  return free() > 0 ? 'Crew waiting for orders' : 'Shovel all used'
}
function turnLine() {
  const w2 = valley.wind[1]
  const { now, gust: gusting, next } = windNews(valley, run.t)
  const gust = gusting && now
  if (gust) return `Gust! The wind swings ${dirName(gust)} for a moment.`
  if (next) {
    const s = `${next.secs} second${next.secs === 1 ? '' : 's'}`
    return next.kind === 'gust' ? `A gust is coming in ${s}: it will blow ${dirName(next.wind)}.` : `The wind turns ${dirName(next.wind)} in ${s}.`
  }
  return `The wind has turned ${dirName(w2)}.`
}
// Today's special, if it's a special day.
function specialTip() {
  const sp = mode === 'daily' && valley.gusts ? specialOn('firebreak', day) : null
  return sp ? `<p class="tip special"><b>${sp.name}.</b> ${sp.blurb} You get a few seconds’ warning.</p>` : ''
}
const dropLabel = () => (dropMode ? '<span>Aim…</span>' : `<span>Water</span><span class="n">${run.drops}</span>`)

// The bits of the panel that change while the fire burns, updated in place.
function liveBits() {
  if (!live()) return
  const m = $('#call .meter')
  if (m) m.outerHTML = meterHtml()
  const c = $('#crewline')
  if (c) c.textContent = crewLine()
  const tl = $('#turnline')
  if (tl) tl.textContent = turnLine()
  const d = $('#drop-btn')
  if (d) {
    const label = icon('drop') + dropLabel()
    if (d.innerHTML !== label) d.innerHTML = label
    d.disabled = run.drops <= 0 || phase === 'paused'
    d.setAttribute('aria-pressed', String(dropMode))
  }
  canvas.classList.toggle('dropping', canOrder() && dropMode)
}

const speedRow = (end) =>
  `<div class="row speeds" role="group" aria-label="Speed">${[1, 2, 4]
    .map((v) => btn('speed', v + '×', 'small', '', `data-v="${v}" aria-pressed="${speed === v}"`))
    .join('')}${end ? btn('skip', 'End', 'small', 'ff') : ''}</div>`

function renderPanel() {
  const w1 = valley.wind[0],
    w2 = valley.wind[1]
  let html = '',
    controls = '',
    why = '',
    note = ''
  const legend = `<div class="legend"><span><i class="mk"></i>Marked</span><span><i class="dug"></i>Dug</span><span><i class="fc"></i>Fire in 15 s</span><span><i class="hot"></i>Too hot</span></div>`
  const off = phase === 'paused' ? 'disabled' : ''
  const dropBtn = btn('drop', dropLabel(), '', 'drop', `id="drop-btn" aria-pressed="${dropMode}" ${run.drops <= 0 || off ? 'disabled' : ''}`)
  const edits = btn('undo', 'Undo', '', 'undo', off) + btn('clear', 'Clear', '', 'trash', off)
  const keys = `<p class="keys"><b>Keys</b> <kbd>Arrows</kbd> aim <kbd>Space</kbd> mark <kbd>Shift</kbd>+<kbd>Arrows</kbd> mark a line <kbd>U</kbd> undo <kbd>W</kbd> water ${phase === 'ready' ? '<kbd>Enter</kbd> go' : '<kbd>P</kbd> pause'}</p>`
  if (phase === 'intro') {
    html = `<p class="kicker bad">Lightning strike</p><h2>Fire in ${esc(valley.name)}</h2><p class="lede">Lightning has hit the valley. The wind is ${STRENGTH_NAMES[w1.strength]}, blowing ${dirName(w1)}.</p>${specialTip()}`
    controls = btn('skipintro', 'Skip', '', 'ff')
  } else if (phase === 'ready') {
    const w = run.t >= SHIFT ? w2 : w1
    const ember = w.strength >= 3 ? `<p class="tip"><b>Strong wind.</b> Burning pines throw embers over a one-cell break. Dig two wide downwind of trees.</p>` : ''
    const challenge = shared ? `<p class="tip"><b>Beat ${shared.result.score}.</b> A friend saved ${Math.round(shared.result.saved * 100)}% here.</p>` : ''
    const fresh0 = run.t === HEAD
    html = `<p class="kicker">Wind ${dirName(w)} · ${STRENGTH_NAMES[w.strength]}</p><h2>${fresh0 ? 'Mark the first breaks' : 'Paused'}</h2><p class="lede">${
      fresh0
        ? `Drag across the valley to mark a firebreak. Your crew digs marked cells in order, a few a second, while the fire burns. The wind turns ${dirName(w2)} 15 seconds in.`
        : 'Your fight is paused where you left it. Mark more breaks or carry on.'
    }</p>${fresh0 ? specialTip() : ''}${ember}${challenge}${meterHtml()}<p class="crew" id="crewline">${crewLine()}</p>`
    controls = btn('go', fresh0 ? '<span class="long">Send in the crew</span><span class="short">Send crew</span>' : 'Carry on', 'primary', 'play') + `<div class="row">${dropBtn}${edits}</div>`
    if (shared && fresh0) controls += btn('watchshared', 'Watch their fight', '', 'eye')
    note = legend + keys
  } else if (phase === 'run' || phase === 'paused') {
    const w = run.t >= SHIFT ? w2 : w1
    html = `<p class="kicker ${phase === 'paused' ? 'gold' : 'bad'}">${phase === 'paused' ? 'Paused' : 'Burning · wind ' + dirName(w)}</p><h2>Hold the line</h2><p class="lede" id="turnline">${turnLine()}</p>${meterHtml()}<p class="crew" id="crewline">${crewLine()}</p>`
    controls =
      (phase === 'paused' ? btn('resume', 'Resume', 'primary', 'play') + `<div class="row">${dropBtn}${edits}</div>` : `<div class="row">${dropBtn}${btn('pause', 'Pause', '', 'pause')}</div><div class="row">${edits}</div>`) + speedRow(false)
    note = legend + keys
  } else if (phase === 'watch') {
    const lede = watching.label === 'The boss’s fight' ? `The crew boss fights this valley for ${hint.score}. Watch where the marks go, and when.` : 'Every mark and water drop lands when it did in the fight.'
    html = `<p class="kicker">Replay</p><h2>${esc(watching.label)}</h2><p class="lede">${lede}</p>`
    controls = speedRow(true) + btn('stopwatch', 'Stop watching', '', 'stop')
  } else if (phase === 'done') {
    const r = result,
      of = valley.cabins.length
    const pct = Math.round(r.saved * 100)
    const kick = retry ? 'Fire’s out · just for fun' : mode === 'practice' ? 'Fire’s out · practice' : 'Fire’s out · ' + clock(r.end)
    const share = r.score / (1000 + of * CABIN_POINTS)
    const verdict =
      r.cabinsSaved === of && pct >= 70 ? 'Valley saved' : r.cabinsSaved === 0 ? 'The cabins are gone' : r.cabinsSaved === of ? 'Every cabin stands' : share >= 0.55 ? 'Held the line' : share >= 0.4 ? 'Hard won' : 'A hard day'
    const best = isBest()
    html = `<p class="kicker ${r.cabinsSaved === of ? '' : 'gold'}">${kick}</p><h2>${verdict}</h2>
${best ? `<p class="best">${icon('star', 18)}<span><b>Your best yet!</b> It was ${oldBest()}.</span></p>` : ''}
<div class="ledger"><div><span>Land saved · ${pct}%</span><span>${landPoints(r.saved)}</span></div><div><span>Cabins · ${r.cabinsSaved} of ${of} × ${CABIN_POINTS}</span><span>${r.cabinsSaved * CABIN_POINTS}</span></div><div class="sum"><span>Total</span><span>${r.score}</span></div>${
      retry && counted?.done ? `<div><span>Your counted fight</span><span>${counted.score}</span></div>` : ''
    }${target != null ? `<div><span>To beat</span><span>${target}</span></div>` : ''}</div>${mode === 'daily' ? board.line(day) + (counted?.done ? `<div class="onward">${nextMachine('firebreak', day, { today })}</div>` : '') : ''}`
    if (!r.paused) html += `<p class="tip"><b>Boxed in.</b> The fire burnt out before the wind even turned.</p>`
    why = costsHtml(r.review, of - r.cabinsSaved)
    controls = `<div class="row">${btn('share', 'Share', 'primary', 'share')}${btn('picture', 'Picture', '', 'image')}</div><div class="row">${btn('watchmine', 'Watch', '', 'eye')}${btn('retry', 'Try again', '', 'retry')}</div>`
    if (mode === 'practice') controls += btn('newpractice', 'New valley', '', 'next')
    else if (shared) controls += btn('watchshared', 'Watch their fight', '', 'eye')
    note = mode === 'daily' ? `<span>A new valley burns at midnight. ${retry ? 'Only your first fight counts.' : ''}</span>` : ''
  }
  // Whoever's on the keyboard keeps their place: the same button if it's still
  // there, or the map once the fight's on.
  const from = document.activeElement?.closest?.('#controls, #call') && document.activeElement.dataset
  $('#call').innerHTML = html
  $('#controls').innerHTML = controls
  $('#why').innerHTML = why
  $('#why').hidden = !why
  $('#note').innerHTML = note
  $('#note').hidden = !note
  if (from?.act) {
    const same = $(`#panel [data-act="${from.act}"]${from.v ? `[data-v="${from.v}"]` : ''}:not(:disabled)`)
    ;(same || (canOrder() ? canvas : $('#controls .btn:not(:disabled)')))?.focus({ preventScroll: true })
  }
}

// What the fire cost and when, dearest first to catch the eye, then one thing
// that would have scored more, and the crew boss to show how.
function costsHtml(r, lost) {
  if (!r) return ''
  const row = (key, label) => {
    const n = r.costs[key]
    if (!n) return ''
    const worst = r.worst === key
    return `<div class="${worst ? 'worst' : ''}"><span>${label}${worst ? ' <em>Cost the most</em>' : ''}</span><span>−${n}</span></div>`
  }
  return `<h3>Where the rest went</h3>
<div class="ledger costs">${row('head', 'Burnt before you came')}${row('before', 'Burnt before the wind turned')}${row('after', `Burnt after it turned ${dirName(valley.wind[1])}`)}${row('cabins', `${lost} cabin${lost === 1 ? '' : 's'} lost${r.firstCabin != null && lost > 1 ? `, the first at ${clock(r.firstCabin * TPS)}` : ''}`)}</div>
<p class="next-time"><b>Next time.</b> ${advice(r, dirName(valley.wind[1]))}</p>
${mode === 'practice' || counted?.done ? btn('hint', bossLabel(), 'small', 'eye', `aria-disabled="${!!bossAt}"`) : ''}`
}

// ---------- sharing, sheets, toasts ----------

// The run as a picture, to save or share: the map as it ended, framed.
let picturing = false
async function showPicture() {
  if (picturing || !result) return
  picturing = true
  const pic = await makePicture({
    source: canvas,
    title: ['Fire', 'break'],
    accent: '#ff7a3c',
    logo: 'firebreak',
    heading: (mode === 'daily' ? 'Fire of ' + prettyDay(day) : 'Practice valley') + ' · ' + valley.name,
    score: result.score,
    unit: 'PTS',
    detail: [Math.round(result.saved * 100) + '% of the valley green', result.cabinsSaved + ' of ' + valley.cabins.length + ' cabins saved'],
    file: 'firebreak-' + (mode === 'daily' ? day : 'practice-' + seedId) + '.png',
    alt: 'The burnt valley with your firebreaks, and ' + result.score + ' points.',
    text: 'Firebreak · ' + (mode === 'daily' ? prettyDay(day) : 'Practice'),
  }).catch(() => null)
  picturing = false
  if (!pic) return toast('Could not draw the picture.')
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>The valley, framed</h2>${pic.img}`, pic.buttons(btn('close', 'Close')))
}

function shareRun() {
  const base = location.origin + location.pathname
  const code = encodeLog(result.log)
  const check = play(valley, decodeLog(code))
  const ok = check?.finished && check.score === result.score
  const url = base + (mode === 'daily' ? '#day/' + day : '#practice/' + seedId) + '/' + result.score + (ok ? '/' + code : '')
  const text = shareText({
    title: mode === 'daily' ? prettyDay(day) : 'Practice',
    saved: result.saved,
    cabins: result.cabinsSaved,
    of: valley.cabins.length,
    score: result.score,
    map: emojiMap(valley, result.fire),
    url,
  })
  share(text).then((how) => {
    if (how === 'copied') toast('Copied! Paste it to a friend.')
    else if (how === 'failed') open(`<h2 id="sheet-title" tabindex="-1" autofocus>Share</h2><p>Copy this:</p><textarea class="copy" readonly rows="9">${esc(text)}</textarea>`)
  })
}

const sheet = $('#sheet')
function open(html, buttons = btn('close', 'Got it', 'primary')) {
  pauseRun(true)
  $('#sheet-body').innerHTML = html + (buttons ? '<div class="row" style="margin-top:14px">' + buttons + '</div>' : '')
  if (!sheet.open) sheet.showModal()
  sheet.scrollTop = 0
}
sheet.addEventListener('click', (e) => {
  if (e.target === sheet) sheet.close()
})
sheet.addEventListener('close', redraw)

function help() {
  write('firebreak:seen-help', true)
  const rules = `<p><b>Lightning has started a fire.</b> Lead the crew that fights it. Save as much of the valley as you can, and the cabins most of all.</p>
<p><b>Mark the breaks.</b> Drag across the map to mark cells for your crew. They dig them one after another, in the order you marked them, while the fire keeps burning. Fire can’t cross a dug trench. Start a drag on a marked cell to unmark it.</p>
<p><b>Shovel.</b> You have one shovel’s worth of digging for the whole fire. Pines cost twice as much as meadow or scrub, and take twice as long. A cell that’s next to the flames by the time the crew reaches it is too hot to dig, and they pass it by.</p>
<p><b>Water drops.</b> Twice a fire you can call in a water drop. It lands a moment later, puts out what’s burning under it and soaks the ground around it so it can’t catch for half a minute.</p>
<p><b>Read the wind.</b> The bar over the map shows which way the wind blows, and counts down to its next change. Fire races downwind, creeps sideways and barely moves against the wind. The dotted orange line shows where the fire will be 15 seconds from now if you give no more orders. A cabin in its path gets a warning sign, and a bar that runs out as the fire closes in.</p>
<p><b>Fuel.</b> Meadow catches fast and burns out fast. Scrub is slower. Pines are slow to catch but burn long and hot. Rock, water and dirt tracks don’t burn. In a strong wind, burning pines throw embers over a one-cell gap.</p>
<p><b>The wind turns</b> 15 seconds after you arrive, every time. Have breaks ready on the new downwind side.</p>
<p><b>Scoring.</b> Up to 1000 points for the share of the valley still green, plus ${CABIN_POINTS} for each cabin saved. Speed scores nothing in itself. Everyone gets the same valley each day, and only your first fight counts. Practice valleys never run out.</p>
<p><b>Keys.</b> Arrows move a cursor on the map, Space marks a cell, Shift with an arrow marks as you go, U takes your last stroke back, W calls a water drop on the cursor. Enter sends the crew in, 1, 2 and 4 set the speed, Esc or P pauses. Right-click calls a drop where you click.</p>
<p><b>On a phone,</b> drag to mark, and while one finger is down, touch the map with a second to call a drop there. Or press Water, touch the map, slide to aim, and let go.</p>`
  open(howTo(STEPS, rules))
  playSteps($('#sheet-body'), STEPS)
}

function stats() {
  const past = pastFires()
  const best = past.reduce((n, p) => Math.max(n, p.score), 0)
  const avg = past.length ? Math.round((past.reduce((n, p) => n + p.saved, 0) / past.length) * 100) : 0
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>Your record</h2>
<div class="stats"><div><strong>${past.length}</strong><span>Fires</span></div><div><strong>${streak(
    past.map((p) => p.day),
    today,
  )}</strong><span>Streak</span></div><div><strong>${best}</strong><span>Best</span></div></div>
${
  past.length
    ? `<p>On average you've kept <b>${avg}%</b> of each valley green.</p><div class="ledger">` +
      past
        .slice(0, 7)
        .map((p) => `<div><span>${prettyDay(p.day)} · ${Math.round(p.saved * 100)}%</span><span>${p.score}</span></div>`)
        .join('') +
      '</div>'
    : '<p>Finish a day’s fire to start your record.</p>'
}`)
}

// For a screen reader only.
const say = (text) => ($('#say').textContent = text)

function toast(text) {
  const el = $('#toast')
  el.textContent = text
  el.hidden = false
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => (el.hidden = true), 2400)
}

const pressSound = soundButton($('nav [data-act=sound]'), { cue: () => sound('tick'), old: 'firebreak:sound' })

// ---------- actions ----------

function setSpeed(v) {
  speed = v
  document.querySelectorAll('[data-act=speed]').forEach((x) => x.setAttribute('aria-pressed', String(Number(x.dataset.v) === v)))
}
listenForNext()

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]')
  if (!b) return
  unlock()
  switch (b.dataset.act) {
    case 'go':
      return begin()
    case 'resume':
      return pauseRun(false)
    case 'pause':
      return pauseRun(true)
    case 'drop':
      return toggleDrop()
    case 'undo':
      return undo()
    case 'clear':
      return clearOrders()
    case 'speed':
      return setSpeed(Number(b.dataset.v))
    case 'skip':
      if (phase === 'watch') {
        while (phase === 'watch') watchStep()
      }
      return
    case 'skipintro':
      return toReady()
    case 'picture':
      return showPicture()
    case 'share':
      return shareRun()
    case 'watchmine':
      return result?.log && watch(result.log, 'Your fight')
    case 'hint':
      return showHint()
    case 'watchshared':
      return shared && watch(shared.log, 'Their fight')
    case 'stopwatch':
      return stopWatching()
    case 'retry':
      retry = mode === 'daily'
      resetEffects()
      reset()
      toReady()
      return showMap()
    case 'practice':
      location.hash = '#practice'
      return
    case 'newpractice':
      location.hash = '#practice/' + randomId()
      return
    case 'daily':
      location.hash = ''
      return
    case 'help':
      return help()
    case 'stats':
      return stats()
    case 'close':
      return sheet.close()
    case 'sound':
      return pressSound()
  }
})

const held = new Set() // keys the run has taken, until they're let go
document.addEventListener('keydown', (e) => {
  if (sheet.open || e.target.closest?.('input, textarea')) return
  // Still held from the run: it mustn't scroll the score away.
  if (e.repeat && held.has(e.code) && !canOrder()) return e.preventDefault()
  const key = e.key.toLowerCase()
  if (e.ctrlKey || e.metaKey || e.altKey) {
    if (key === 'z' && !e.altKey && canOrder()) {
      e.preventDefault()
      undo()
    }
    return
  }
  const onButton = e.target.closest?.('button, a, summary')
  if (e.key === 'Enter' && (phase === 'ready' || phase === 'paused') && !onButton) {
    e.preventDefault()
    begin()
  } else if (e.code === 'Escape' && dropMode) {
    toggleDrop()
  } else if ((e.code === 'Escape' || e.code === 'KeyP') && (phase === 'run' || phase === 'paused')) {
    e.preventDefault()
    pauseRun(phase === 'run')
  } else if (key === 'u' && canOrder()) undo()
  else if ((phase === 'run' || phase === 'watch') && ['1', '2', '4'].includes(key)) setSpeed(Number(key))
  else if (canOrder()) {
    // The arrows find the map from anywhere, once it's your turn.
    if (e.target !== canvas) {
      if (!e.key.startsWith('Arrow')) return
      canvas.focus({ preventScroll: true })
    }
    held.add(e.code)
    mapKey(e)
  }
})
document.addEventListener('keyup', (e) => held.delete(e.code))
window.addEventListener('blur', () => {
  held.clear()
  endStroke()
  pauseRun(true)
})
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return
  pauseRun(true)
  if (live()) saveRun()
})
window.addEventListener('pagehide', () => live() && saveRun())

function tick() {
  const ms = msToMidnight()
  const h = Math.floor(ms / 3600000),
    m = Math.floor((ms % 3600000) / 60000)
  $('#reset').textContent = 'New valley in ' + (h ? h + 'h ' : '') + m + 'm'
  if (dayOf() !== today && mode === 'daily' && day === today && !live()) load()
}

// A fight picked on the hi-score board loads like a friend's link, then plays.
function loadAndWatch() {
  load()
  const who = takeWatch()
  if (who && shared) watch(shared.log, who + "'s fight")
}
const board = makeBoard({ game: 'firebreak', onChange: () => phase === 'done' && renderPanel(), empty: 'Nobody has fought today’s fire yet.' })

window.addEventListener('hashchange', () => {
  saveRun() // off to practise: today's waits where it stood
  loadAndWatch()
})
$('#to-arcade').innerHTML = icon('arcade', 20)
$('nav [data-act=help]').innerHTML = icon('help', 20)
$('nav [data-act=stats]').innerHTML = icon('stats', 20)
loadAndWatch()
tick()
setInterval(tick, 30000)
requestAnimationFrame(frame)

const poweringOn = document.documentElement.classList.contains('crt-on') && !reduced
if (!read('firebreak:seen-help')) {
  if (poweringOn) setTimeout(() => sheet.open || help(), 1150)
  else help()
}

// For tests and the curious. `drive` hands a function the fight before each
// tick; whatever order it returns is given then, as if by the player.
window.__firebreak = {
  state: () => ({
    phase,
    t: run?.t,
    mode,
    day,
    queue: run?.queue.length,
    spent: run?.spent,
    budget: run?.budget,
    drops: run?.drops,
    orders: rec?.log.length,
    score: result?.score ?? null,
    strike: valley.strike,
  }),
  valley: () => valley,
  run: () => run,
  drive: (fn) => (driver = fn),
  order: (cmd) => order(cmd),
  go: () => begin(),
}

// Shrink saves from long ago (see arcade/tidy.js).
setTimeout(() => tidy(), 5000)
