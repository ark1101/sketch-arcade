// Herd: game flow, working the dog live, panels, saving and sharing.
import { makeField, fenceY, AW, AH } from './field.js'
import { newHerd, step, stepLog, progress, play, scoreOf, recorder, TPS, BARK_COOL, LIMIT, PEN_POINTS, TIME_POINTS, BLACK_POINTS } from './flock.js'
import { encodeLog, decodeLog } from './codec.js'
import { aim, barkNow, barkSoon } from './steer.js'
import { paintGround, paintFences } from './paint.js'
import { draw, updateEffects, resetEffects, busy, floatText, callout, sparkle, confetti } from './render.js'
import { strays, through } from './strays.js'
import { ctx2d, clamp } from './pixel.js'
import { dayOf, parseHash, prettyDay, msToMidnight, randomId } from './rng.js'
import { read, write, keyFor, validSave, finishedSave, history as pastDays, bestBefore, streak, shareText, share } from './store.js'
import { sound, unlock } from './audio.js'
import { mmss, legs, advice, share as slice } from './report.js'
import { steps } from './howto.js'
import { soundButton } from '../../../arcade/lib/soundbutton.js'
import { makeBoard, takeWatch } from '../../../arcade/board.js'
import { specialOn } from '../../../arcade/specials.js'
import { tidy } from '../../../arcade/tidy.js'
import { howTo, playSteps, nextMachine, listenForNext } from '../../../arcade/lib/parts.js'
import { makePicture } from '../../../arcade/card.js'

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
  stop: ['.........', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.........'],
  sheep: ['.........', '..#.#.#..', '.#######.', '#########', '#######.#', '.#######.', '..#...#..', '..#...#..', '.........'],
  clock: ['..#####..', '.#..#..#.', '#...#...#', '#...#...#', '#...###.#', '#.......#', '#.......#', '.#.....#.', '..#####..'],
  paw: ['.#...#...', '.#...#...', '.........', '#..#..#..', '.........', '..###....', '.#####...', '.#####...', '..#.#....'],
}
ICONS.star = ['....#....', '....#....', '...###...', '#########', '.#######.', '..#####..', '..#####..', '.##...##.', '.#.....#.']
ICONS.retry = ICONS.replay.map((row) => [...row].reverse().join(''))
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
  shared = null // a friend's run from the link: { log, result }
let field = null,
  ground = null,
  layers = null
let phase = 'intro' // intro · ready · run · paused · done · watch
let herd = null,
  rec = null,
  result = null
let acc = 0,
  speed = 1,
  introLeft = 0
let watching = null // { herd, log, i, label, back }
let counted = null,
  retry = false
let hover = null
let lastFrame = performance.now(),
  lastDraw = 0,
  cheerLeft = 0, // seconds of celebrating left, once they're all in
  doneAt = 0,
  isBest = false
let lastBaa = 0,
  savedAt = 0

// Input: where you're pointing while you hold the pointer down, or the arrow
// keys held; a bark waiting for the next tick.
let pointer = null // { id, xy }
const keys = new Set()
let barkQueued = false
let wantedHook = null // tests can drive the dog: (herd) => { to: [x, y] or null, bark }

// ---------- the field ----------

function load() {
  today = dayOf()
  const h = parseHash(location.hash, today)
  mode = h.mode
  day = h.day
  target = h.target
  seedId = h.mode === 'practice' ? h.id || randomId() : null
  if (h.mode === 'practice' && !h.id) history.replaceState(null, '', '#practice/' + seedId)
  field = makeField(mode === 'daily' ? day : 'practice:' + seedId)
  ground = paintGround(field)
  layers = paintFences(field)
  resetEffects()
  shared = null
  if (h.digs) {
    const log = decodeLog(h.digs)
    const res = log && play(field, log)
    if (res?.finished && (target == null || res.score === target)) shared = { log, result: res }
    if (res?.finished && target == null) target = res.score
  }
  retry = false
  watching = null
  pointer = null
  counted = mode === 'daily' ? read(keyFor(day)) : null
  if (counted && !validSave(counted)) counted = null
  reset()
  if (counted?.done && !counted.log) {
    // Finished on the old drawn-path Herd: that score stands, and this one's for fun.
    retry = true
  } else if (counted?.log) {
    const res = play(field, counted.log, counted.done ? LIMIT : counted.tick || 0)
    if (res) {
      herd = res.herd
      rec = recorder(counted.log)
      if (counted.done) return finish({ ...res, log: counted.log }, { quiet: true })
      // A run that was cut short picks up where it stopped.
      phase = 'ready'
      render()
      if (herd.tick > 0) toast('Your run is paused where you left it.')
      return
    }
    counted = null
    reset()
  }
  startIntro()
}

function reset() {
  herd = newHerd(field)
  rec = recorder()
  barkQueued = false
  barkRing = null
  cheerLeft = 0
  was = null
  lost = []
  result = null
  acc = 0
  savedAt = 0
}

function startIntro() {
  phase = 'intro'
  introLeft = reduced ? 0 : special() ? 2.4 : 1.6
  if (!introLeft) return toReady()
  sound('bark')
  render()
}

function toReady() {
  phase = 'ready'
  introLeft = 0
  render()
}

// ---------- input ----------

const LIFT = 38 // how far above a finger she runs, in CSS pixels
function artXY(e) {
  const r = canvas.getBoundingClientRect()
  const k = AW / r.width
  return aim((e.clientX - r.left) * k, (e.clientY - r.top) * k, e.pointerType === 'touch' ? LIFT * k : 0)
}

// Anything you'd do to steer her also starts the clock, or ends a pause.
const live = () => phase === 'ready' || phase === 'run' || phase === 'paused'
function begin() {
  if (phase === 'paused') return pauseRun(false)
  if (phase !== 'ready') return
  unlock()
  phase = 'run'
  acc = 0
  sound('whistle')
  render()
}

canvas.addEventListener('pointerdown', (e) => {
  unlock()
  if (!live()) return
  // The right button, or a second finger while one's down, barks.
  if (e.button === 2 || (pointer && e.pointerId !== pointer.id)) {
    bark()
    return
  }
  if (e.button === 0) steer(e)
})
function steer(e) {
  if (!live()) return
  try {
    canvas.setPointerCapture(e.pointerId)
  } catch {
    /* a synthetic pointer */
  }
  pointer = { id: e.pointerId, xy: artXY(e) }
  begin()
  e.preventDefault()
}
function followPointer(e) {
  // While one mouse button is held, the others arrive as moves.
  if (e.button === 2 && e.buttons & 2) bark()
  if (e.button === 0) e.buttons & 1 ? steer(e) : endPointer(e)
  const xy = artXY(e)
  if (pointer && e.pointerId === pointer.id) pointer.xy = xy
  else hover = e.pointerType === 'mouse' && phase !== 'run' ? sheepAt(xy) : null
}
canvas.addEventListener('pointermove', followPointer)
function endPointer(e) {
  if (pointer && e.pointerId === pointer.id) pointer = null
}
canvas.addEventListener('pointerup', endPointer)
canvas.addEventListener('pointercancel', endPointer)
// Chrome drops the map's hold on the mouse once the right button's been pressed
// too. Follow it wherever it goes, or letting go off the map is never heard.
window.addEventListener('pointermove', (e) => pointer?.id === e.pointerId && e.target !== canvas && followPointer(e))
window.addEventListener('pointerup', (e) => e.target !== canvas && endPointer(e))
canvas.addEventListener('pointerleave', () => (hover = null))
canvas.addEventListener('contextmenu', (e) => e.preventDefault())

function sheepAt([x, y]) {
  let best = null,
    bd = 36
  herd.sheep.forEach((s, i) => {
    const d = (s.x - x) ** 2 + (s.y - y) ** 2
    if (d < bd) {
      bd = d
      best = i
    }
  })
  return best
}

// Where the dog should be running this tick, or null for "lie down".
const KEY_DIRS = { ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] }
function wanted() {
  if (wantedHook) {
    const w = wantedHook(herd)
    if (w.bark) bark()
    return w.to
  }
  if (pointer) return pointer.xy
  let kx = 0,
    ky = 0
  for (const k of keys) {
    const d = KEY_DIRS[k]
    if (d) {
      kx += d[0]
      ky += d[1]
    }
  }
  if (!kx && !ky) return null
  return [clamp(herd.dog.x + kx * 24, 2, AW - 2), clamp(herd.dog.y + ky * 24, 2, AH - 2)]
}

function bark() {
  if (!live()) return
  if (phase !== 'paused' && barkSoon(herd.dog.cool)) barkQueued = true
  begin()
}

function pauseRun(on) {
  if (on && phase === 'run') {
    phase = 'paused'
    pointer = null
    barkQueued = false
    keys.clear()
  } else if (!on && phase === 'paused') phase = 'run'
  else return
  render()
}

// ---------- running ----------

let barkRing = null // the bark being heard: { x, y, age }
let was = null // where everyone stood a tick ago, to glide between ticks
let lost = [], // sheep to point at, and for how long each has been off alone
  alone = []

function tickRun() {
  const to = wanted()
  const now = barkQueued && barkNow(herd.dog.cool)
  if (now) barkQueued = false
  const cmd = rec.note(herd.tick + 1, to, now)
  const why = tell(herd, () => step(field, herd, cmd))
  // Keep today's run safe from a reload.
  if (herd.tick - savedAt >= 60) saveRun()
  if (why === 'done' || why === 'time') {
    finish({ ...play(field, rec.log, herd.tick), log: rec.log })
    return true
  }
  return false
}

// Moves a run on by a tick and shows what came of it, live or played back.
function tell(h, move) {
  const before = h.sheep.map((s) => [s.alarm, s.penned])
  was = [...h.sheep, h.dog].map((o) => [o.x, o.y])
  const gate = h.gate,
    past = through(field, h)
  move()
  if (h.dog.barked === h.tick - 1) {
    sound('bark')
    floatText(h.dog.x, h.dog.y - 18, 'WOOF!', '#ffe9a8')
    barkRing = { x: h.dog.x, y: h.dog.y, age: 0 }
  }
  h.sheep.forEach((s, i) => {
    if (s.penned && !before[i][1]) penned(h, s)
    else if (s.alarm >= 1 && before[i][0] < 0.3) {
      const now = performance.now()
      if (now - lastBaa > 700) {
        lastBaa = now
        floatText(s.x, s.y - 14, 'BAA', '#ffffff')
        sound('baa')
      }
    }
  })
  const why = progress(field, h)
  if (why === 'gate') {
    const f = field.fences[h.gate - 1]
    sound('gate')
    callout(h.gate >= field.fences.length ? 'NOW THE PEN!' : 'ALL THROUGH!', Math.round(fenceY(f, AW / 2)) + 12)
    if (!reduced) for (const side of [-15, 15]) sparkle(f.gx + side, fenceY(f, f.gx + side) - 8, 10)
    const kicker = $('#call .kicker')
    if (kicker && phase === 'run') kicker.textContent = heading(h)
  } else if (h.gate === gate && gate < field.fences.length && through(field, h) > past) {
    sound('step')
  }
  // A tick for each of the last ten seconds.
  const left = LIMIT - h.tick
  if (left > 0 && left <= 10 * TPS && left % TPS === 0 && why !== 'done') sound(left <= 3 * TPS ? 'last' : 'clock')
  spotStrays(h)
  return why
}

function penned(h, s) {
  const n = h.sheep.filter((o) => o.penned).length
  const worth = PEN_POINTS + (s.stubborn ? BLACK_POINTS : 0)
  floatText(s.x, s.y - 14, '+' + worth, s.stubborn ? '#7fe0ff' : '#fff4c8')
  if (!reduced) sparkle(s.x, s.y - 4, s.stubborn ? 16 : 7, s.stubborn ? ['#7fe0ff', '#ffffff'] : undefined)
  sound('pen' + n)
}

// A sheep counts as lost once she's been off alone a second and a half.
function spotStrays(h) {
  const off = new Set(strays(field, h))
  h.sheep.forEach((_, i) => (alone[i] = off.has(i) ? (alone[i] || 0) + 1 : 0))
  lost = [...off].filter((i) => alone[i] > TPS * 1.5)
}

// What to do next, in a few words.
const heading = (h) => (h.gate >= field.fences.length ? 'Into the pen' : h.gate ? 'Through the second gate' : 'Through the first gate')

function saveRun() {
  if (mode !== 'daily' || retry || counted?.done || !herd.tick || finishedSave(day)) return
  savedAt = herd.tick
  write(keyFor(day), { log: rec.log, tick: herd.tick })
}

// Whether this run is the one that counts. If another tab got there first,
// that run stands and this one was for fun.
function firstToFinish() {
  if (mode !== 'daily' || retry || counted?.done) return false
  const first = finishedSave(day)
  if (!first) return true
  counted = first
  retry = true
  return false
}

function finish(res, { quiet = false } = {}) {
  result = res
  herd = res.herd
  phase = 'done'
  pointer = null
  if (firstToFinish()) {
    counted = { log: res.log, tick: herd.tick, done: true, score: res.score, penned: res.penned, seconds: res.seconds }
    write(keyFor(day), counted)
  }
  isBest = !!beaten()
  lost = []
  was = null
  doneAt = quiet ? -1e6 : lastFrame
  if (!quiet) {
    toast(null)
    sound(isBest ? 'best' : res.all ? 'good' : res.penned >= res.of / 2 ? 'okay' : 'bad')
    if (res.all) cheerLeft = 3.2
    if ((res.all || isBest) && !reduced) confetti(field.pen.x + field.pen.w / 2, field.pen.y + 10)
  }
  render()
  if (mode === 'daily' && counted?.done && counted.log) board.finished(day, encodeLog(counted.log))
}

// The best day before this one, if today's counted run has beaten it.
function beaten() {
  if (mode !== 'daily' || retry || !counted?.done) return null
  const old = bestBefore(day)
  return old && counted.score > old.score ? old : null
}

// ---------- watching a run ----------

function watch(run, label) {
  watching = { herd: newHerd(field), log: run.log, i: 0, label, back: phase }
  resetEffects()
  was = null
  lost = []
  alone = []
  acc = 0
  phase = 'watch'
  speed = 1
  render()
}
function tickWatch() {
  const w = watching
  const why = tell(w.herd, () => (w.i = stepLog(field, w.herd, w.log, w.i)))
  if (why === 'done' || why === 'time') {
    stopWatching()
    return true
  }
  return false
}
function stopWatching() {
  const back = watching.back
  watching = null
  was = null
  lost = []
  resetEffects()
  phase = back
  render()
}

// ---------- the loop ----------

let panelTimer = 0
function frame(now) {
  requestAnimationFrame(frame)
  const dt = Math.min(0.1, (now - lastFrame) / 1000)
  lastFrame = now
  const moving = phase === 'run' || phase === 'watch'
  if (phase === 'intro') {
    introLeft -= dt
    if (introLeft <= 0) toReady()
  } else if (moving) {
    acc += dt * TPS * (phase === 'watch' ? speed : 1)
    let n = Math.floor(acc)
    acc -= n
    while (n-- > 0) if (phase === 'run' ? tickRun() : tickWatch()) break
    panelTimer -= dt
    if (panelTimer <= 0) {
      panelTimer = 0.25
      renderBoard()
      renderRibbon()
      if (phase === 'run') renderBarkButton()
    }
  }
  if (barkRing && (barkRing.age += dt) > 0.75) barkRing = null
  if (cheerLeft > 0) cheerLeft -= dt
  // A field where nothing's happening is still alive, but twelve pictures a
  // second are plenty for grass in the wind. Behind a sheet, none are needed.
  if (!moving && now !== lastDraw) {
    if (sheet.open && lastDraw) return
    if (now - lastDraw < (busy() || cheerLeft > 0 || (phase === 'done' && now - doneAt < 5000) ? 30 : 80)) return
  }
  paint(now, moving)
}

function paint(now, moving) {
  const shown = phase === 'watch' ? watching.herd : herd
  // The rules move everyone 30 times a second; in between they glide.
  const mix = moving && was ? Math.min(1, acc) : 1
  const view = {
    field,
    ground,
    layers,
    herd: shown,
    now: now / 1000,
    at: (i, o) => {
      const [x, y] = mix < 1 ? was[i < 0 ? was.length - 1 : i] : [o.x, o.y]
      return [Math.round(x + (o.x - x) * mix), Math.round(y + (o.y - y) * mix)]
    },
    moving,
    live: phase === 'ready' || phase === 'run' || phase === 'paused' || phase === 'watch',
    waiting: phase === 'ready',
    over: phase === 'done',
    went: (now - doneAt) / 1000,
    cheer: cheerLeft > 0,
    shut: phase === 'done' && result.all,
    bark: barkRing,
    strays: lost,
    hover: phase !== 'run' ? hover : null,
    reduced,
    label: labelNow(shown),
  }
  updateEffects(Math.min(0.1, (now - lastDraw) / 1000), view)
  lastDraw = now
  draw(g, view)
}

function labelNow(h) {
  if (phase === 'intro') return { text: field.name.toUpperCase(), sub: special()?.name.toUpperCase() }
  if (phase === 'paused') return { text: 'PAUSED' }
  if (phase === 'done') {
    const sub = isBest ? 'YOUR BEST YET!' : null
    return result.all ? { text: 'ALL PENNED!', color: '#fff4c8', bg: '#3f6b2a', sub } : { text: "TIME'S UP", color: '#ffd6d0', bg: '#6b2a2a', sub }
  }
  if (phase === 'watch') return { text: watching.label.toUpperCase(), small: true }
  return null
}

// ---------- panels ----------

function render() {
  renderBar()
  renderRibbon()
  renderBoard()
  renderPanel()
  canvas.classList.toggle('locked', !live())
}

function renderBar() {
  $('#day').innerHTML = icon('sheep', 15) + (mode === 'daily' ? 'Flock of ' + prettyDay(day) : 'Practice field')
  $('#challenge').textContent = target != null ? 'Beat ' + target + (result && phase === 'done' && result.score > target ? ' · done' : '') : ''
  $('#modes').innerHTML = mode === 'daily' ? btn('practice', 'Practice', 'small') : btn('daily', 'Today', 'small') + btn('newpractice', 'New field', 'small')
}

function renderRibbon() {
  const h = phase === 'watch' ? watching.herd : herd
  // On a phone this line is all there is to go by while she works.
  const n = through(field, h)
  $('#place').textContent =
    phase === 'ready' && !h.tick
      ? 'Hold to send ' + field.dogName
      : phase === 'intro' || phase === 'done'
        ? field.name
        : h.gate < field.fences.length
          ? `${n}/${h.sheep.length} past gate ${h.gate + 1}`
          : `${n}/${h.sheep.length} penned`
  const left = LIMIT - h.tick
  const clock = $('#clock')
  clock.textContent = phase === 'done' ? mmss(h.tick) + ' / ' + mmss(LIMIT) : mmss(left) + ' left'
  clock.classList.toggle('late', phase !== 'done' && left <= 10 * TPS)
}

function renderBoard() {
  const h = phase === 'watch' ? watching.herd : herd
  const s = scoreOf(h)
  const pct = Math.round((s.penned / s.of) * 100)
  const steps = [...field.fences.map((_, i) => 'Gate ' + (i + 1)), 'Pen']
  const marks = steps
    .map((name, i) => {
      const done = i < h.gate || (i === field.fences.length && s.all)
      const now = i === h.gate && !s.all
      return `<i class="stage ${done ? 'ok' : now ? 'now' : ''}">${name}</i>`
    })
    .join('')
  const left = LIMIT - h.tick
  if (phase === 'done') {
    $('#board').innerHTML = `<div class="board-head"><span>${esc(field.name)}</span><strong>${result.score}<small>pts</small></strong></div>${timeStrip(result)}`
    return
  }
  $('#board').innerHTML = `<div class="board-head"><span>${esc(field.name)}</span></div>
<ul>
<li><span class="lbl">Penned</span><span class="bar"><i style="width:${pct}%"></i></span><b>${s.penned}<small>/${s.of}</small></b></li>
<li><span class="lbl">Progress</span><span class="stages">${marks}</span></li>
<li><span class="lbl">Time left</span><span class="bar time"><i style="width:${Math.round((left / LIMIT) * 100)}%"></i></span><b>${mmss(left)}</b></li>
</ul>`
}

// Today's special, if it's a special day.
const special = () => (mode === 'daily' && field.stubborn ? specialOn('herd', day) : null)
function specialTip() {
  const sp = special()
  return sp ? `<p class="tip special"><b>${sp.name}.</b> ${sp.blurb} Pen her for ${BLACK_POINTS} extra.</p>` : ''
}

function renderPanel() {
  let html = '',
    controls = '',
    note = ''
  const dogName = esc(field.dogName)
  if (phase === 'intro') {
    html = `<p class="kicker">${esc(field.name)}</p><h2>Bring them in</h2><p class="lede">Twelve sheep, two gates and a pen, and ${dogName} is ready to work.</p>${specialTip()}`
    controls = btn('skipintro', 'Skip', '', 'ff')
  } else if (phase === 'ready' || phase === 'run' || phase === 'paused') {
    const where = heading(herd)
    const fresh = herd.tick === 0
    const challenge = shared && fresh ? `<p class="tip"><b>Beat ${shared.result.score}.</b> A friend penned ${shared.result.penned} in ${mmss(shared.result.herd.tick)}.</p>` : ''
    if (phase === 'ready')
      html = `<p class="kicker">${fresh ? 'Twelve sheep, two gates, one pen' : where}</p><h2>${fresh ? 'Work the dog' : 'Pick up where you left off'}</h2><p class="lede">${
        coarse
          ? `Touch the field and hold: ${dogName} runs to just above your finger, where you can see her, and lies down when you let go. Tap with a second finger, or <b>Bark</b>, to put the wind up every sheep near her.`
          : `Hold the mouse button on the field and ${dogName} runs to the pointer; let go and she lies down. Arrow keys work too. <b>Bark</b> with Space or the right button.`
      } The clock starts when she does.</p>${fresh ? specialTip() : ''}${challenge}`
    else if (phase === 'run') html = `<p class="kicker">${where}</p><h2>Away, ${dogName}!</h2><p class="lede">Sheep run from her and stick together. Come at them from behind to drive them on, from the side to turn them.</p>`
    else html = `<p class="kicker">${where}</p><h2>Paused</h2><p class="lede">${dogName} waits for you. ${coarse ? 'Touch' : 'Press'} the field, or Resume, to carry on.</p>`
    controls =
      phase === 'paused'
        ? btn('resume', 'Resume', 'primary', 'play')
        : `<div class="row">${btn('bark', 'Bark', 'primary', 'paw', 'id="bark-btn"')}${btn('pause', 'Pause', '', 'stop', phase === 'run' ? '' : 'disabled')}</div>`
    if (shared && fresh && phase === 'ready') controls += btn('watchshared', 'Watch their run', '', 'eye')
    note = `<div class="legend"><span><i class="reach"></i>Sheep run from inside this</span>${field.stubborn ? '<span><i class="reach ewe"></i>The black sheep, from inside hers</span>' : `<span><i class="path"></i>Where ${dogName}’s heading</span>`}</div>`
  } else if (phase === 'watch') {
    html = `<p class="kicker">Replay</p><h2>${esc(watching.label)}</h2><p class="lede">The whole run, as it happened.</p>`
    controls = `<div class="row speeds" role="group" aria-label="Speed">${[1, 2, 4].map((v) => btn('speed', v + '×', 'small', '', `data-v="${v}" aria-pressed="${speed === v}"`)).join('')}</div>` + btn('stopwatch', 'Stop watching', '', 'stop')
  } else if (phase === 'done') {
    const r = result
    const kick = retry ? 'Just for fun' : mode === 'practice' ? 'Practice' : prettyDay(day)
    const verdict = r.all ? (r.left >= 60 ? 'Champion dog' : 'All penned') : r.penned >= 9 ? 'Nearly there' : r.penned ? 'Some strays' : 'Sheep everywhere'
    html = `<p class="kicker ${r.all ? '' : 'gold'}">${kick} · ${mmss(r.herd.tick)}</p><h2>${verdict}</h2>
<div class="ledger"><div><span>Sheep penned · ${r.penned} × ${PEN_POINTS}</span><span>${r.penned * PEN_POINTS}</span></div><div><span>${r.all ? 'Time to spare · ' + r.left + ' s × ' + TIME_POINTS : 'Time bonus · needs all ' + r.of}</span><span>${r.left * TIME_POINTS}</span></div>${
      field.stubborn ? `<div><span>Black sheep penned${r.black ? '' : ' · still out'}</span><span>${r.black * BLACK_POINTS}</span></div>` : ''
    }<div class="sum"><span>Total</span><span>${r.score}</span></div>${
      retry && counted?.done ? `<div><span>Your counted run</span><span>${counted.score}</span></div>` : ''
    }${target != null ? `<div><span>To beat</span><span>${target}</span></div>` : ''}</div>${bestLine()}<p class="lede">${advice(field, r)}</p>${mode === 'daily' ? board.line(day) + nextMachine('herd', day, { today }) : ''}`
    controls = `<div class="row">${btn('share', 'Share', 'primary', 'share')}${btn('picture', 'Picture', '', 'image')}</div><div class="row">${r.log ? btn('watchmine', 'Watch', '', 'eye') : ''}${btn('retry', 'Try again', '', 'retry')}</div>`
    if (mode === 'practice') controls += btn('newpractice', 'New field', '', 'next')
    else if (shared) controls += btn('watchshared', 'Watch their run', '', 'eye')
    note = mode === 'daily' ? `<span>A new flock at midnight. ${retry ? 'Only your first run counts.' : ''}</span>` : ''
  }
  $('#call').innerHTML = html
  $('#controls').innerHTML = controls
  $('#note').innerHTML = note
  $('#note').hidden = !note
}

function bestLine() {
  const old = beaten()
  return old ? `<p class="best">${icon('star')}<span><b>Your best yet!</b> ${counted.score - old.score} more than on ${prettyDay(old.day)}.</span></p>` : ''
}

// Where the two and a half minutes went, as a strip cut up at each gate.
function timeStrip(r) {
  if (!r.gates) return ''
  const cut = legs(r)
  const spare = r.left * TPS
  const part = (cls, name, ticks) => `<div class="${cls}" style="flex-grow:${slice(ticks).toFixed(1)}">${name}<b>${mmss(ticks)}</b></div>`
  return `<div class="strip">${cut.map((l, i) => part('leg-' + i + (l.done ? '' : ' cut'), l.name, l.ticks)).join('')}${spare ? part('spare', 'Spare', spare) : ''}</div>`
}

// ---------- sharing, sheets, toasts ----------

// The run as a picture, to save or share: the map as it ended, framed.
let picturing = false
async function showPicture() {
  if (picturing || !result) return
  picturing = true
  const pic = await makePicture({
    source: canvas,
    title: ['H', 'erd'],
    accent: '#9be36b',
    logo: 'herd',
    heading: (mode === 'daily' ? 'Trial of ' + prettyDay(day) : 'Practice field'),
    score: result.score,
    unit: 'PTS',
    detail: [result.penned + ' of ' + result.of + ' penned', result.all ? 'All in by ' + mmss(result.herd.tick) : 'Time ran out'],
    file: 'herd-' + (mode === 'daily' ? day : 'practice-' + seedId) + '.png',
    alt: 'The field with the flock where it ended, and ' + result.score + ' points.',
    text: 'Herd · ' + (mode === 'daily' ? prettyDay(day) : 'Practice'),
  }).catch(() => null)
  picturing = false
  if (!pic) return toast('Could not draw the picture.')
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>The field, framed</h2>${pic.img}`, pic.buttons(btn('close', 'Close')))
}

function shareRun() {
  const base = location.origin + location.pathname
  const code = encodeLog(result.log)
  const check = play(field, decodeLog(code) || [])
  const url = base + (mode === 'daily' ? '#day/' + day : '#practice/' + seedId) + '/' + result.score + (check?.score === result.score ? '/' + code : '')
  const text = shareText({
    title: mode === 'daily' ? prettyDay(day) : 'Practice',
    penned: result.penned,
    of: result.of,
    time: result.all ? mmss(result.herd.tick) : null,
    score: result.score,
    url,
  })
  share(text).then((how) => {
    if (how === 'copied') toast('Copied! Paste it to a friend.')
    else if (how === 'failed') open(`<h2 id="sheet-title" tabindex="-1" autofocus>Share</h2><p>Copy this:</p><textarea class="copy" readonly rows="6">${esc(text)}</textarea>`)
  })
}

const sheet = $('#sheet')
function open(html, buttons = btn('close', 'Got it', 'primary')) {
  pauseRun(true) // no reading against the clock
  $('#sheet-body').innerHTML = html + (buttons ? '<div class="row" style="margin-top:14px">' + buttons + '</div>' : '')
  if (!sheet.open) sheet.showModal()
  sheet.scrollTop = 0
}
sheet.addEventListener('click', (e) => {
  if (e.target === sheet) sheet.close()
})

function help() {
  write('herd:seen-help', true)
  const show = steps(esc(field.dogName), coarse)
  const sp = special()
  open(
    howTo(
      show,
      `${sp ? `<p><b>${sp.name}.</b> ${sp.blurb} She runs only when ${esc(field.dogName)} is inside her own blue ring. Pen her for ${BLACK_POINTS} extra.</p>` : ''}
<p><b>Bring the flock home.</b> Twelve sheep graze at the bottom of the field. Get them through both gates and into the pen at the top. You only steer the dog.</p>
<p><b>Steer.</b> Hold the mouse button on the field and she runs to the pointer. A finger works too: she runs to just above it, so you can see her. Let go and she lies down. The arrow keys or WASD steer her as well. Fences stop sheep; she hops over.</p>
<p><b>Bark</b> (Space, the right mouse button, a second finger, or the Bark button) to put the wind up every sheep near her and push them away. She needs a couple of seconds between barks.</p>
<p><b>Sheep.</b> They run from the dog when she comes within the dotted circle, and they try to stay together. Come at them from behind to drive them forward; come from the side to turn them. Go too hard and they scatter. An arrow points out anyone left on their own.</p>
<p><b>Scoring.</b> ${PEN_POINTS} points for every sheep in the pen. Pen all twelve and every second left on the clock is worth ${TIME_POINTS} more. You have 2½ minutes, from first light to dusk.</p>
<p><b>Daily.</b> Everyone gets the same field each day, and only your first try counts. Practice fields never run out.</p>
<p><b>Keys.</b> Arrows or WASD run, Space barks, Esc or P pauses.</p>`,
    ),
  )
  playSteps($('#sheet-body'), show)
}

function stats() {
  const past = pastDays()
  const best = past.reduce((n, p) => Math.max(n, p.score), 0)
  const full = past.filter((p) => p.penned >= 12).length
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>Your record</h2>
<div class="stats"><div><strong>${past.length}</strong><span>Days</span></div><div><strong>${streak(
    past.map((p) => p.day),
    today,
  )}</strong><span>Streak</span></div><div><strong>${best}</strong><span>Best</span></div></div>
${
  past.length
    ? `<p>You penned the whole flock on <b>${full}</b> of ${past.length} day${past.length === 1 ? '' : 's'}.</p><div class="ledger">` +
      past
        .slice(0, 7)
        .map((p) => `<div><span>${prettyDay(p.day)} · ${p.penned}/12</span><span>${p.score}</span></div>`)
        .join('') +
      '</div>'
    : '<p>Finish a day’s flock to start your record.</p>'
}`)
}

function toast(text) {
  const el = $('#toast')
  if (!text) return (el.hidden = true)
  el.textContent = text
  el.hidden = false
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => (el.hidden = true), 2400)
}

const pressSound = soundButton($('nav [data-act=sound]'), { cue: () => sound('tick'), old: 'herd:sound' })

// ---------- actions ----------

// The Bark button barks as it goes down. A click would come late, and never at
// all from a second finger while the first is steering; nor would Pause.
document.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return
  const act = e.target.closest('[data-act]')?.dataset.act
  if (act === 'pause' && pointer) return pauseRun(true)
  if (act !== 'bark') return
  unlock()
  bark()
})

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]')
  if (!b) return
  unlock()
  switch (b.dataset.act) {
    case 'bark':
      return e.detail ? undefined : bark() // from the keyboard, or a screen reader
    case 'pause':
      return pauseRun(true)
    case 'resume':
      return pauseRun(false)
    case 'speed':
      speed = Number(b.dataset.v)
      return renderPanel()
    case 'skipintro':
      return toReady()
    case 'picture':
      return showPicture()
    case 'share':
      return shareRun()
    case 'watchmine':
      return result?.log && watch({ log: result.log }, 'Your run')
    case 'watchshared':
      return shared && watch(shared, 'Their run')
    case 'stopwatch':
      return stopWatching()
    case 'retry':
      retry = mode === 'daily'
      resetEffects()
      reset()
      return toReady()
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
  if (e.repeat && held.has(e.code) && !live()) return e.preventDefault()
  if (KEY_DIRS[e.code] && live()) {
    e.preventDefault()
    keys.add(e.code)
    held.add(e.code)
    begin()
  } else if (e.code === 'Space' && live()) {
    // Before the off, Space still presses whichever button has the focus.
    if (phase !== 'run' && e.target.closest?.('button, a, summary')) return
    e.preventDefault()
    held.add(e.code)
    if (!e.repeat) bark()
  } else if ((e.code === 'Escape' || e.code === 'KeyP') && (phase === 'run' || phase === 'paused')) {
    e.preventDefault()
    pauseRun(phase === 'run')
  }
})
document.addEventListener('keyup', (e) => {
  keys.delete(e.code)
  held.delete(e.code)
})
window.addEventListener('blur', () => {
  held.clear()
  keys.clear()
  pointer = null
  pauseRun(true)
})
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return
  pauseRun(true)
  if (phase === 'paused') saveRun()
})
window.addEventListener('pagehide', () => (phase === 'run' || phase === 'paused') && saveRun())

// Her breath, filling back up along the bottom of the button. It's never
// disabled: that would drop the keyboard's focus, and a tap a moment early counts.
function renderBarkButton() {
  const b = $('#bark-btn')
  if (!b) return
  b.classList.toggle('spent', herd.dog.cool > 0)
  b.style.setProperty('--breath', (1 - herd.dog.cool / BARK_COOL).toFixed(2))
}

function tick() {
  const ms = msToMidnight()
  const h = Math.floor(ms / 3600000),
    m = Math.floor((ms % 3600000) / 60000)
  $('#reset').textContent = 'New flock in ' + (h ? h + 'h ' : '') + m + 'm'
  if (dayOf() !== today && mode === 'daily' && day === today && phase !== 'run' && phase !== 'paused') load()
}

// A run picked on the hi-score board loads like a friend's link, then plays.
function loadAndWatch() {
  load()
  const who = takeWatch()
  if (who && shared) watch(shared, who + "'s run")
}
const board = makeBoard({ game: 'herd', onChange: () => phase === 'done' && renderPanel(), empty: 'Nobody has penned today’s flock yet.' })

listenForNext()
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
if (!read('herd:seen-help')) {
  if (poweringOn) setTimeout(() => sheet.open || help(), 1150)
  else help()
}

// For tests and the curious.
window.__herd = {
  state: () => ({ phase, mode, day, tick: herd.tick, gate: herd.gate, log: rec.log.length, penned: herd.sheep.filter((s) => s.penned).length, score: result?.score ?? null, dog: [herd.dog.x, herd.dog.y] }),
  drive: (fn) => (wantedHook = fn),
  bark: () => bark(),
  field: () => field,
  herd: () => herd,
}

// Shrink saves from long ago (see arcade/tidy.js).
setTimeout(() => tidy(), 5000)
