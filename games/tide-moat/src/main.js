// Tide Moat: game flow, digging, the waves, panels, saving and sharing.
import { makeBeach, AW, AH, GW, WAVES, WAVE_TICKS, TRENCH_R, CELL } from './beach.js'
import { newTide, dig, step, play, preview, flood, standing, partsLeft, validStep, TPS, MAX_LINES, SPADE } from './tide.js'
import { trench, cost, touches, sidesHit, foresee, outlook, leansOn, whereabouts, STEP, MIN_TRENCH } from './plan.js'
import { newLog, dug, note, replay, summary, worst, advice } from './report.js'
import { encodeSteps, decodeSteps } from './codec.js'
import { paintBeach } from './paint.js'
import { draw, updateEffects, resetEffects, busyAir, floatText, clearFloats, crumbs, splash, collapse, bunting, dig as flick } from './render.js'
import { ctx2d, clamp } from './pixel.js'
import { dayOf, parseHash, prettyDay, msToMidnight, randomId } from './rng.js'
import { read, write, keyFor, validSave, finishedSave, history as pastDays, bestOther, streak, shareText, share } from './store.js'
import { sound, unlock, surf, wash, crunch } from './audio.js'
import { steps as howSteps } from './howto.js'
import { soundButton } from '../../../arcade/lib/soundbutton.js'
import { howTo, playSteps, nextMachine, listenForNext } from '../../../arcade/lib/parts.js'
import { makeBoard, takeWatch } from '../../../arcade/board.js'
import { specialOn } from '../../../arcade/specials.js'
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
  castle: ['#.#...#.#', '###...###', '###.#.###', '###.#.###', '#########', '###...###', '###...###', '###.#.###', '#########'],
  spade: ['......##.', '.....##..', '....##...', '...##....', '..##.....', '.###.....', '####.....', '###......', '.#.......'],
  drop: ['....#....', '....#....', '...###...', '..#####..', '..#####..', '.##.####.', '.##.####.', '..#####..', '...###...'],
  ok: ['.........', '........#', '.......##', '......##.', '#....##..', '##..##...', '.####....', '..##.....', '.........'],
  warn: ['....#....', '...###...', '...#.#...', '..##.##..', '..##.##..', '.###.###.', '.#######.', '####.####', '#########'],
  star: ['....#....', '....#....', '...###...', '#########', '.#######.', '..#####..', '..#####..', '.##...##.', '.#.....#.'],
  wave: ['.........', '..###....', '.#...#...', '#..##.#..', '..#..#.#.', '.#....#.#', '#.....#..', '..##.#..#', '##..#.##.'],
}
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
const SHORT = ['Back left', 'Back right', 'Front left', 'Front right', 'Keep']

// ---------- state ----------

let mode = 'daily',
  today = dayOf(),
  day = today,
  seedId = null,
  target = null,
  shared = null // a friend's tide from the link: { steps, result }
let beach = null,
  base = null
let phase = 'intro' // intro · plan · run · done · watch
let tide = null,
  log = null, // what the tide has done to the castle, wave by wave (report.js)
  steps = [], // the trenches dug before each wave so far
  drafts = [], // trenches drawn at this pause, not yet dug
  past = [], // the plan before each change to it, for Undo
  look = null, // the beach with the plan dug in, and what the water will do to it
  result = null,
  isBest = false
let acc = 0,
  lead = 1, // 0..1: the first swell of a wave on its way in, before its clock starts
  speed = 2,
  speedPicked = false,
  introLeft = 0
let watching = null // { tide, log, steps, k, label, back }
let counted = null,
  retry = false
let drawing = null // a trench being drawn: { id, points, path, fresh, warned }, or { pins, … } from the keys
let cursor = null // the keyboard's spade, [x, y], once a key has moved it
let lastFrame = performance.now()
let lastSlump = 0,
  shouted = -1, // the surge that last came over a wall, so it's only called out once
  thumped = -1,
  cheerUntil = 0

// ---------- the beach ----------

function load() {
  today = dayOf()
  const h = parseHash(location.hash, today)
  mode = h.mode
  day = h.day
  target = h.target
  seedId = h.mode === 'practice' ? h.id || randomId() : null
  if (h.mode === 'practice' && !h.id) history.replaceState(null, '', '#practice/' + seedId)
  beach = makeBeach(mode === 'daily' ? day : 'practice:' + seedId)
  base = paintBeach(beach)
  resetEffects()
  shared = null
  if (h.digs) {
    const s = decodeSteps(h.digs)
    const res = s && play(beach, s)
    if (res?.finished && (target == null || res.score === target)) shared = { steps: s, result: res }
    if (res?.finished && target == null) target = res.score
  }
  retry = false
  watching = null
  counted = mode === 'daily' ? read(keyFor(day)) : null
  if (counted && !validSave(counted)) counted = null
  reset()
  const kept = Array.isArray(counted?.drafts) && validStep(counted.drafts) ? counted.drafts : []
  if (counted?.steps?.length) {
    // Replay what was already dug today.
    const res = replay(beach, counted.steps)
    if (res) {
      tide = res.tide
      log = res.log
      steps = counted.steps.map((s) => s.map((p) => p.slice()))
      if (res.finished) return finish(res, { quiet: true })
      return toPlan({ quiet: true, kept })
    }
    counted = null
    reset()
  }
  if (kept.length) return toPlan({ quiet: true, kept })
  startIntro()
}

function reset() {
  tide = newTide(beach)
  log = newLog(beach, tide)
  steps = []
  drafts = []
  past = []
  result = null
  isBest = false
  drawing = null
  acc = 0
  lead = 1
  look = null
  shouted = thumped = -1
}

function startIntro() {
  phase = 'intro'
  introLeft = reduced ? 0 : 1.6
  if (!introLeft) return toPlan({ quiet: true })
  render()
}

function toPlan({ quiet = false, kept = [] } = {}) {
  phase = 'plan'
  drafts = []
  past = []
  drawing = null
  introLeft = 0
  // Trenches drawn before the page was closed, as long as they still fit.
  for (const p of kept) if (cost(p) <= spadeLeft() + 0.5 && drafts.length < MAX_LINES) drafts.push(p)
  updateLook()
  render()
}

// The beach as it'll be once the plan is dug, where the next wave reaches, and,
// a little at a time, where the stream runs.
function updateLook() {
  dirty = true
  if (!tide || tide.wave >= WAVES) return (look = null)
  const lines = drawing?.path ? [...drafts, drawing.path] : drafts
  const p = preview(beach, tide, lines)
  const reach = flood(p.height, beach.tide[tide.wave].peak, beach)
  look = { ...p, reach, hit: touches(beach, tide.castle, reach), leans: leansOn(p.heap, reach), stream: foresee(beach, tide, lines) }
}
// Works on the stream's forecast for a few milliseconds at a time.
function seeStream() {
  const f = look?.stream
  if (!f || f.left <= 0) return
  const stop = performance.now() + 3
  do f.run(12)
  while (f.left > 0 && performance.now() < stop)
  dirty = true
  if (f.left <= 0) showOutlook()
}

const spadeLeft = () => tide.spade - tide.dug - drafts.reduce((n, p) => n + cost(p), 0)
const leftNow = () => Math.max(0, spadeLeft() - (drawing?.path ? cost(drawing.path) : 0))

// ---------- digging ----------

function artXY(e) {
  const r = canvas.getBoundingClientRect()
  return [clamp(((e.clientX - r.left) / r.width) * AW, 0, AW), clamp(((e.clientY - r.top) / r.height) * AH, 0, AH)]
}

// Whether there's a trench left in the spade. Says why, if not.
function canDig() {
  if (spadeLeft() < MIN_TRENCH) {
    sound('nope')
    toast(tide.wave < WAVES - 1 ? 'Your spade’s done for now. You get more before the next wave.' : 'No digging left. Let the tide come in!')
    return false
  }
  if (drafts.length >= MAX_LINES) {
    sound('nope')
    toast('That’s a lot of trenches. Undo one first.')
    return false
  }
  return true
}

canvas.addEventListener('pointerdown', (e) => {
  unlock()
  if (phase === 'run' && e.button === 0) return toast('You can dig again once this wave is out.')
  // One finger digs. A second one, or the other mouse button, changes nothing.
  if (phase !== 'plan' || e.button !== 0 || drawing?.id != null) return
  cursor = null
  drawing = null
  if (!canDig()) return
  canvas.setPointerCapture(e.pointerId)
  drawing = { id: e.pointerId, touch: e.pointerType === 'touch', points: [artXY(e)], path: null, sand: 0 }
  e.preventDefault()
})
function followPointer(e) {
  if (drawing?.id !== e.pointerId) return
  const pts = drawing.points
  const xy = artXY(e)
  const last = pts[pts.length - 1]
  if ((xy[0] - last[0]) ** 2 + (xy[1] - last[1]) ** 2 < 9 || pts.length > 600) return
  pts.push(xy)
  drawing.fresh = true
}
const liftPointer = (e) => drawing?.id === e.pointerId && endStroke()
canvas.addEventListener('pointermove', followPointer)
canvas.addEventListener('pointerup', liftPointer)
// Chrome drops the beach's hold on the mouse once the right button's been pressed
// too. Follow it wherever it goes, or letting go off the beach is never heard.
window.addEventListener('pointermove', (e) => e.target !== canvas && followPointer(e))
window.addEventListener('pointerup', (e) => e.target !== canvas && liftPointer(e))
canvas.addEventListener('pointercancel', (e) => drawing?.id === e.pointerId && dropStroke())
canvas.addEventListener('contextmenu', (e) => e.preventDefault())

// Works out the trench under the finger, or up to the keyboard's spade, and
// what it would do. Once a frame at most, however fast the finger moves.
function shapeStroke() {
  if (!drawing?.fresh) return
  drawing.fresh = false
  const had = drawing.path ? cost(drawing.path) : 0
  drawing.path = trench(drawing.pins ? [...drawing.pins, cursor] : drawing.points, spadeLeft())
  const now = drawing.path ? cost(drawing.path) : 0
  if (now > had) {
    drawing.sand = (drawing.sand || 0) + now - had
    if (drawing.sand > 26) {
      drawing.sand = 0
      crunch(0.4)
      const end = drawing.path[drawing.path.length - 1]
      if (!reduced) flick(end[0], end[1])
    }
  }
  if (leftNow() < 1 && !drawing.warned) {
    drawing.warned = true
    sound('nope')
  }
  updateLook()
  showSpade()
}

function endStroke() {
  if (!drawing) return
  shapeStroke()
  const p = drawing.path
  drawing = null
  if (!p) {
    updateLook()
    showSpade()
    return toast(cursor ? 'Move the spade along first, then press Enter.' : 'Drag to dig a trench.')
  }
  changePlan([...drafts, p])
  crunch()
  say(`Trench planned. ${Math.round(spadeLeft())} of digging left.`)
}
// Never mind.
function dropStroke() {
  if (!drawing) return
  drawing = null
  updateLook()
  showSpade()
}

function changePlan(next) {
  past.push(drafts)
  drafts = next
  planChanged()
}
function planChanged() {
  updateLook()
  savePlan()
  showSpade()
  showButtons()
}
function undo() {
  if (drawing) return dropStroke()
  if (!past.length && !drafts.length) return
  drafts = past.length ? past.pop() : drafts.slice(0, -1)
  sound('undo')
  planChanged()
  say(`Undone. ${drafts.length || 'No'} ${drafts.length === 1 ? 'trench' : 'trenches'} planned.`)
}
function clearDrafts() {
  if (!drafts.length) return
  drawing = null
  changePlan([])
  sound('undo')
  say('All cleared. Undo brings them back.')
}
// Keeps the plan, so a page closed by mistake comes back as it was.
// If another tab has finished the day since, that tide stands and this one's for fun.
function counts() {
  if (mode !== 'daily' || retry || counted?.done) return false
  const first = finishedSave(day)
  if (!first) return true
  counted = first
  retry = true
  return false
}
function savePlan() {
  if (counts()) write(keyFor(day), { steps, drafts })
}

// ---------- digging with the keys ----------

// Arrows move a spade over the beach. Space starts a trench where it stands,
// and sets a bend; Enter digs it. The line it makes goes through the same hands
// as a drawn one, so what's saved and shared looks no different.
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
function moveSpade([dx, dy], far) {
  if (drawing?.id != null) return
  if (!cursor) cursor = [(beach.castleBox.x0 + beach.castleBox.x1 + 1) * 2, beach.castleBox.y0 * CELL - 32]
  else cursor = [clamp(cursor[0] + dx * STEP * (far ? 4 : 1), 0, AW), clamp(cursor[1] + dy * STEP * (far ? 4 : 1), 0, AH)]
  if (drawing) drawing.fresh = true
  dirty = true
  // Once it comes to rest, for whoever's listening.
  clearTimeout(moveSpade.timer)
  moveSpade.timer = setTimeout(() => cursor && phase === 'plan' && say(cap(whereabouts(beach, cursor)) + (drawing ? `. ${Math.round(leftNow())} of digging left.` : '')), 500)
}
const cap = (s) => s[0].toUpperCase() + s.slice(1)
function pressSpade() {
  if (drawing?.id != null) return
  if (!cursor) return moveSpade([0, 0])
  if (!drawing) {
    if (!canDig()) return
    drawing = { pins: [cursor.slice()], path: null, sand: 0 }
    sound('pin')
    say(`Trench started ${whereabouts(beach, cursor)}. Move, press Space for a bend, Enter to dig it.`)
  } else {
    shapeStroke()
    const last = drawing.pins[drawing.pins.length - 1]
    if (last[0] === cursor[0] && last[1] === cursor[1]) return
    if (leftNow() < 1 || !drawing.path) return sound('nope')
    drawing.pins.push(cursor.slice())
    sound('pin')
    say('Bend.')
  }
  dirty = true
}
function takeBack() {
  if (!drawing?.pins) return undo()
  if (drawing.pins.length < 2) return dropStroke()
  cursor = drawing.pins.pop()
  drawing.fresh = true
  sound('undo')
}

// ---------- the waves ----------

function go() {
  if (phase !== 'plan') return
  unlock()
  if (drawing) endStroke()
  const now = drafts.map((p) => p.slice())
  if (!dig(beach, tide, now)) {
    sound('nope')
    toast('Those trenches need more spade than you have.')
    return
  }
  dug(log, tide)
  steps.push(now)
  if (counts()) write(keyFor(day), { steps })
  drafts = []
  past = []
  look = null
  cursor = null
  acc = 0
  lead = reduced ? 1 : 0
  shouted = thumped = -1
  phase = 'run'
  if (!speedPicked) speed = 2
  toast(null)
  clearFloats()
  sound('go')
  render()
}

// Advance a tide by whole ticks, with sounds, spray and words.
function advance(t, l, ticks, onPause, loud = true) {
  for (let k = 0; k < ticks; k++) {
    const at = t.tick - t.wave * WAVE_TICKS
    if (loud && at % (WAVE_TICKS / 3) === 0) {
      surf(0.6 + t.wave * 0.25)
      if (at === 0) wash()
    }
    const why = step(beach, t)
    note(beach, t, l)
    if (loud) react(t, l)
    t.events.length = 0
    l.news.length = 0
    if (why) {
      onPause(why)
      return true
    }
  }
  return false
}

const TOWER = ['BACK LEFT TOWER', 'BACK RIGHT TOWER', 'FRONT LEFT TOWER', 'FRONT RIGHT TOWER', 'THE KEEP']
function react(t, l) {
  const surge = Math.floor((t.tick - 1) / (WAVE_TICKS / 3))
  for (const n of l.news) {
    if (n.type === 'hit') {
      if (!reduced && Math.random() < 0.6) splash(n.x, n.y)
      if (thumped !== surge) sound('thump')
      thumped = surge
    } else if (n.type === 'over') {
      if (!reduced) splash(n.x, n.y, 2)
      if (shouted !== surge) {
        floatText(n.x, n.y - 12, 'OVER THE WALL!', '#bfefff')
        sound('over')
      }
      shouted = surge
    } else if (n.type === 'gone') crumbs(n.x, n.y, reduced ? 0 : 3)
    else if (n.type === 'tower') {
      if (!reduced) collapse(n.x, n.y)
      floatText(n.x, n.y - 26, TOWER[n.part] + (n.gone ? (n.part === 4 ? '’S GONE!' : ' GONE!') : n.part === 4 ? '’S SLIPPING!' : ' SLIPPING!').replace('’', "'"), n.gone ? '#ff9a8c' : '#ffe9b8', 2)
      sound('tower')
    }
  }
  for (const e of t.events)
    if (e.type === 'slump') {
      if (!reduced) crumbs(e.x, e.y)
      if (performance.now() - lastSlump > 400) {
        lastSlump = performance.now()
        sound('slump')
      }
    }
}

function onPause(why) {
  clearFloats()
  if (why === 'done') return finish(summary(beach, tide, log))
  toPlan()
  // How that one went.
  const lost = Math.round(log.waves[tide.wave - 1].lost)
  const more = SPADE[tide.wave] + ' more digging for wave ' + (tide.wave + 1) + '.'
  const box = beach.castleBox
  if (lost) floatText((box.x0 + box.x1 + 1) * 2, box.y0 * CELL - 18, '-' + lost + '%', '#ff9a8c', 2.4)
  else {
    floatText((box.x0 + box.x1 + 1) * 2, box.y0 * CELL - 18, 'NOT A GRAIN LOST', '#d8ffe0', 2.4)
    cheerUntil = clock + 2.5
  }
  sound(lost ? 'pause' : 'held')
  toast((lost ? `Wave ${tide.wave} took ${lost}%. ` : `Wave ${tide.wave} took nothing. `) + more)
}

function finish(res, { quiet = false } = {}) {
  result = res
  tide = res.tide
  log = res.log
  phase = 'done'
  if (counts()) {
    counted = { steps, done: true, score: res.score, towers: res.parts.slice(0, 4).filter((p) => p >= 0.8).length }
    write(keyFor(day), counted)
  }
  isBest = !!beaten()
  if (!quiet) {
    today = dayOf() // one that ran past midnight keeps its results on show
    toast(null)
    const beat = target != null && res.score > target
    sound(isBest ? 'best' : beat || res.score >= 85 ? 'good' : res.score >= 55 ? 'okay' : 'bad')
    cheerUntil = clock + 6
    const box = beach.castleBox
    if ((isBest || beat || res.score >= 85) && !reduced) bunting((box.x0 + box.x1 + 1) * 2, box.y0 * CELL)
  } else cheerUntil = 0
  render()
  if (mode === 'daily' && counted?.done) board.finished(day, encodeSteps(counted.steps))
}

// The best of the other days, if this one's counted tide has beaten it.
function beaten() {
  if (mode !== 'daily' || retry || !counted?.done) return null
  const old = bestOther(day)
  return old && counted.score > old.score ? old : null
}

function skipToPause() {
  lead = 1
  if (phase === 'run') advance(tide, log, WAVE_TICKS * WAVES + 10, onPause, false)
  else if (phase === 'watch') while (phase === 'watch') advance(watching.tide, watching.log, WAVE_TICKS * WAVES + 10, watchPause, false)
}

// ---------- watching a tide ----------

function watch(src, label) {
  const t = newTide(beach)
  const l = newLog(beach, t)
  dig(beach, t, src.steps[0] || [])
  dug(l, t)
  drawing = null
  watching = { tide: t, log: l, steps: src.steps, k: 0, label, back: phase }
  resetEffects()
  lead = reduced ? 1 : 0
  acc = 0
  shouted = thumped = -1
  phase = 'watch'
  if (!speedPicked) speed = 4
  render()
}
function watchPause(why) {
  const w = watching
  if (why === 'done') return stopWatching()
  w.k++
  dig(beach, w.tide, w.steps[w.k] || [])
  dug(w.log, w.tide)
  lead = reduced ? 1 : 0
}
function stopWatching() {
  const back = watching.back
  watching = null
  resetEffects()
  lead = 1
  phase = back
  if (back === 'plan') updateLook()
  render()
}

// ---------- the loop ----------

// Nothing's drawn unless something has changed. While a wave runs that's thirty
// times a second; at a pause the sea only laps, six times a second; and with a
// sheet open, or for someone who'd rather nothing moved, not at all.
const RUNNING = 1 / 32,
  LAPPING = 1 / 6
let dirty = true,
  sinceDraw = 0,
  clock = 0, // seconds, for whatever drifts and flaps
  swell = 0, // pixels the swell has rolled
  frames = 0
let panelTimer = 0
function frame(now) {
  requestAnimationFrame(frame)
  const dt = Math.min(0.1, (now - lastFrame) / 1000)
  lastFrame = now
  const running = phase === 'run' || phase === 'watch'
  if (phase === 'intro') {
    introLeft -= dt
    if (introLeft <= 0) toPlan({ quiet: true })
  } else if (running && lead < 1) lead = Math.min(1, lead + (dt * Math.max(1, speed)) / 1.3)
  else if (running) {
    acc += dt * TPS * speed
    const n = Math.floor(acc)
    acc -= n
    if (phase === 'run') advance(tide, log, n, onPause)
    else advance(watching.tide, watching.log, n, watchPause, speed <= 2)
    panelTimer -= dt
    if (panelTimer <= 0) {
      panelTimer = 0.25
      renderBoard()
      renderRibbon()
    }
  } else if (phase === 'plan') {
    shapeStroke()
    seeStream()
  }
  sinceDraw += dt
  const air = busyAir()
  if (!(dirty || (!reduced && !sheet.open && sinceDraw >= (running || air ? RUNNING : LAPPING)) || (reduced && (running || air) && sinceDraw >= RUNNING))) return
  paint(sinceDraw)
}

function paint(dt) {
  dirty = false
  sinceDraw = 0
  frames++
  if (!reduced && !sheet.open) clock += dt
  const running = phase === 'run' || phase === 'watch'
  if (!reduced && !sheet.open) swell += dt * (running ? 13 * Math.sqrt(speed) : 6.2)
  const shown = phase === 'watch' ? watching.tide : tide
  const shownLog = phase === 'watch' ? watching.log : log
  const plan = phase === 'plan' ? look : null
  const view = {
    b: beach,
    base,
    tide: shown,
    parts: partsLeft(beach, shown),
    plan,
    reach: plan?.reach,
    ghost: plan?.stream,
    warn: plan && [...new Set([...sidesHit(plan.hit), ...sidesHit(plan.stream.hit)])],
    nextWave: tide.wave + 1,
    drafts: phase === 'plan' ? drafts : null,
    stroke: drawing?.path ?? null,
    pins: drawing?.pins ?? null,
    cursor: phase === 'plan' ? cursor : null,
    left: drawing ? leftNow() : null,
    touch: drawing?.touch,
    sea: seaNow(shown, running),
    time: clock,
    beat: Math.floor(clock * 5),
    frame: frames,
    mood: moodNow(shown, shownLog, running),
    flagged: phase === 'done' ? sorePoint() : null,
    reduced,
    label: labelNow(),
  }
  updateEffects(dt, view, running)
  draw(g, view)
}

// How the sea looks just now: rolling, with a big one on its way in, or rushing
// up the sand. Three to a wave, going by the same clock as the tide.
function seaNow(t, running) {
  const s = { scroll: Math.floor(swell), rush: 0, breaker: null }
  if (!running) return s
  if (lead < 1) return { ...s, breaker: lead }
  const k = t.tick - t.wave * WAVE_TICKS
  const n = Math.floor(k / (WAVE_TICKS / 3)),
    u = (k % (WAVE_TICKS / 3)) / (WAVE_TICKS / 3)
  s.rush = u < 0.3 ? 1 : Math.max(0, 1 - (u - 0.3) * 4)
  if (u > 0.5 && n < 2 && !reduced) s.breaker = (u - 0.5) * 2
  return s
}

function moodNow(t, l, running) {
  if (running) return l.waves[Math.min(WAVES - 1, t.wave)].lost > 1 ? 'fret' : 'look'
  if (phase === 'done') return result.score < 40 ? 'sad' : result.score < 70 ? 'fret' : clock < cheerUntil ? 'cheer' : 'stand'
  return clock < cheerUntil ? 'cheer' : 'stand'
}

// On the finished map: which wave did the damage, and where.
function sorePoint() {
  const bad = worst(log)
  if (!bad) return null
  const box = beach.castleBox
  const mx = (box.x0 + box.x1 + 1) * 2,
    my = (box.y0 + box.y1 + 1) * 2
  const [x, y] = { front: [mx, (box.y1 + 1) * CELL + 8], back: [mx, box.y0 * CELL - 24], left: [box.x0 * CELL - 28, my], right: [(box.x1 + 1) * CELL + 28, my] }[bad.side]
  return { x, y, text: `WAVE ${bad.wave}: -${bad.lost}%`, color: '#ff9a8c' }
}

function labelNow() {
  if (phase === 'intro') return { text: beach.name.toUpperCase() }
  if (phase === 'done') return { text: 'HIGH TIDE · ' + result.score + '% STANDING', color: '#ffe9b8' }
  if (phase === 'watch') return { text: watching.label.toUpperCase() + ' · WAVE ' + (watching.tide.wave + 1) }
  if (phase === 'run') return { text: 'WAVE ' + (tide.wave + 1) + ' OF ' + WAVES, color: '#bfefff' }
  return null
}

// ---------- panels ----------

function render() {
  dirty = true
  // A button that's about to be replaced hands its focus on, so the keys carry on working.
  const had = document.activeElement?.closest?.('#controls [data-act]')?.dataset
  renderBar()
  renderRibbon()
  renderBoard()
  renderPanel()
  canvas.classList.toggle('locked', phase !== 'plan')
  if (had) (document.querySelector(`#controls [data-act="${had.act}"]${had.v ? `[data-v="${had.v}"]` : ''}:enabled`) || canvas).focus({ preventScroll: true })
}

function renderBar() {
  $('#day').innerHTML = icon('castle', 15) + (mode === 'daily' ? 'Beach of ' + prettyDay(day) : 'Practice beach')
  $('#challenge').textContent = target != null ? 'Beat ' + target + '%' + (result && phase === 'done' && result.score > target ? ' · done' : '') : ''
  $('#modes').innerHTML = mode === 'daily' ? btn('practice', 'Practice', 'small') : btn('daily', 'Today', 'small') + btn('newpractice', 'New beach', 'small')
}

function renderRibbon() {
  const t = phase === 'watch' ? watching.tide : tide
  $('#place').textContent = beach.name
  const w = Math.min(WAVES, t.wave + (phase === 'run' || phase === 'watch' ? 1 : 0))
  $('#clock').textContent = phase === 'done' ? 'High tide' : phase === 'run' || phase === 'watch' ? 'Wave ' + w + ' / ' + WAVES : 'Before wave ' + (t.wave + 1)
}

function renderBoard() {
  const t = phase === 'watch' ? watching.tide : tide
  const parts = partsLeft(beach, t)
  const pct = Math.round(standing(t))
  const left = phase === 'plan' ? leftNow() : t.spade - t.dug
  const status = (p) => (p >= 0.8 ? '' : p >= 0.35 ? 'slumped' : 'gone')
  const inWave = phase === 'run' || phase === 'watch' ? (t.tick - t.wave * WAVE_TICKS) / WAVE_TICKS : 0
  $('#board').innerHTML = `<div class="board-head"><span>${esc(beach.builder)}’s castle</span><strong>${pct}<small>% standing</small></strong></div>
<ul>
<li><span class="lbl">Towers</span><span class="parts">${parts
    .slice(0, 5)
    .map((p, i) => `<i class="part ${status(p)}">${SHORT[i]}</i>`)
    .join('')}</span></li>
${
    phase === 'done'
      ? '</ul>'
      : `<li><span class="lbl">Spade</span>${spadeBar(left)}</li>
<li><span class="lbl">Tide</span><span class="bar tide"><i style="width:${Math.round(((Math.min(WAVES, t.wave) + inWave) / WAVES) * 100)}%"></i></span><b>${Math.min(WAVES, t.wave + (inWave ? 1 : 0))}/${WAVES}</b></li>
</ul>`
  }`
}

// What's left to dig with, on the board and, on a phone, over the buttons.
const ALL = SPADE.reduce((a, b) => a + b, 0)
const spadeBar = (left) => `<span class="bar spade"><i style="width:${Math.min(100, Math.round((Math.max(0, left) / ALL) * 100))}%"></i></span><b class="left">${Math.max(0, Math.round(left))}</b>`
function showSpade() {
  const left = Math.round(leftNow())
  for (const i of document.querySelectorAll('.bar.spade i')) i.style.width = Math.min(100, Math.round((left / ALL) * 100)) + '%'
  for (const b of document.querySelectorAll('b.left')) b.textContent = left
}
function showButtons() {
  for (const [act, on] of [['undo', past.length || drafts.length], ['clear', drafts.length]]) {
    const b = $(`#controls [data-act=${act}]`)
    if (!b) continue
    if (!on && b === document.activeElement) canvas.focus({ preventScroll: true })
    b.disabled = !on
  }
}
// What the water will do as things stand, in words.
function showOutlook() {
  const el = $('#outlook')
  if (!el || !look) return
  const o = outlook(tide.wave + 1, look.hit, look.stream, look.leans)
  const line = (x, pic) => (x ? `<li class="${x.ok ? 'ok' : 'bad'}">${icon(pic, 18)}<span>${x.text}</span>${icon(x.ok ? 'ok' : 'warn', 18)}</li>` : '')
  const html = line(o.wave, 'wave') + line(o.stream || { ok: true, text: 'The stream…' }, 'drop')
  if (o.stream || !el.innerHTML) el.innerHTML = html
}

const speedRow = () =>
  `<div class="row speeds" role="group" aria-label="Speed">${[1, 2, 4]
    .map((v) => btn('speed', v + '×', 'small', '', `data-v="${v}" aria-pressed="${speed === v}"`))
    .join('')}${btn('skip', 'Skip', 'small', 'ff')}</div>`

// Today's special, if it's a special day.
function specialTip() {
  const sp = mode === 'daily' && beach.storm ? specialOn('tide-moat', day) : null
  return sp ? `<p class="tip special"><b>${sp.name}.</b> ${sp.blurb} It comes from the ${beach.storm.side > 0 ? 'right' : 'left'}: the dotted line shows how far.</p>` : ''
}

function renderPanel() {
  let html = '',
    controls = '',
    note = ''
  if (phase === 'intro') {
    html = `<p class="kicker">${esc(beach.name)}</p><h2>Tide’s coming in</h2><p class="lede">${esc(beach.builder)} built a sandcastle right in the stream’s way, and four waves are on their way up the beach.</p>${specialTip()}`
    controls = btn('skipintro', 'Skip', '', 'ff')
  } else if (phase === 'plan') {
    const first = !steps.length
    const w = tide.wave + 1
    const challenge = shared && first ? `<p class="tip"><b>Beat ${shared.result.score}%.</b> A friend saved ${shared.result.score}% of the castle.</p>` : ''
    let head, lede
    if (first) {
      head = 'Grab the spade'
      lede = `${coarse ? 'Drag' : 'Drag, or use the arrow keys and Space,'} to dig a trench. Its sand is heaped into a wall on the side facing the castle. The stream runs downhill all the time.`
    } else if (w < WAVES) {
      head = 'Dig in'
      lede = 'The tide’s higher now, and walls wear down as the water hits them. Shore up the weak spots.'
    } else {
      head = 'The big one'
      lede = `Wave ${WAVES} is high tide. Dig a second trench beside a wall to heap it twice as high.`
    }
    html = `<p class="kicker before">Before wave ${w} of ${WAVES}</p><h2>${head}</h2><ul id="outlook"></ul><p class="lede">${lede}</p>${first ? specialTip() : ''}${challenge}<div class="meter"><span>${icon('spade', 18)}Spade</span>${spadeBar(leftNow())}</div>`
    controls =
      btn('go', first ? 'Bring it on' : w === WAVES ? 'Last wave' : 'Next wave', 'primary', 'play') +
      `<div class="row">${btn('undo', 'Undo', '', 'undo', past.length || drafts.length ? '' : 'disabled')}${btn('clear', 'Clear', '', 'trash', drafts.length ? '' : 'disabled')}</div>`
    if (shared && first) controls += btn('watchshared', 'Watch their tide', '', 'eye')
    note = `<div class="legend"><span><i class="wall"></i>Wall</span><span><i class="trench"></i>Trench</span><span><i class="reach"></i>Wave ${w} gets to here</span><span><i class="ghost"></i>Stream will run here</span></div>`
  } else if (phase === 'run') {
    html = `<p class="kicker">Wave ${tide.wave + 1} of ${WAVES}</p><h2>Here it comes</h2><p class="lede">${
      tide.wave + 1 < WAVES ? 'Three surges, the second one the biggest. Then you can dig some more.' : 'High tide. Hold on to your bucket.'
    }</p>`
    controls = speedRow()
  } else if (phase === 'watch') {
    html = `<p class="kicker">Replay</p><h2>${esc(watching.label)}</h2><p class="lede">All four waves, every trench.</p>`
    controls = speedRow().replace('Skip', 'End') + btn('stopwatch', 'Stop', '', 'stop')
  } else if (phase === 'done') {
    const r = result
    const kick = retry ? 'Just for fun' : mode === 'practice' ? 'Practice' : prettyDay(day)
    const beat = target != null && r.score > target
    const towers = r.parts.slice(0, 4).filter((p) => p >= 0.8).length
    const verdict = beat ? 'Beat it!' : r.score >= 100 ? 'Not a grain lost' : r.score >= 90 ? 'Still standing' : r.score >= 70 ? 'Soggy but proud' : r.score >= 40 ? 'Half a castle' : 'Washed away'
    html = `<p class="kicker">${kick} · high tide</p><h2>${verdict}</h2>
<div class="ledger"><div class="sum"><span>${towers} of 4 towers${r.parts[4] >= 0.8 ? ' and the keep' : ''}</span><span>${r.score}%</span></div>${
      retry && counted?.done ? `<div><span>Your counted tide</span><span>${counted.score}%</span></div>` : ''
    }${target != null ? `<div><span>To beat</span><span>${target}%</span></div>` : ''}</div>${waveStrip(r.log)}${bestLine()}<p class="lede">${advice(r, tide.spade - tide.dug)}</p>${mode === 'daily' ? board.line(day) + nextMachine('tide-moat', day, { today }) : ''}`
    controls = `<div class="row">${btn('share', 'Share', 'primary', 'share')}${btn('picture', 'Picture', '', 'image')}</div><div class="row">${btn('watchmine', 'Watch', '', 'eye')}${btn('retry', 'Try again', '', 'retry')}</div>`
    if (mode === 'practice') controls += btn('newpractice', 'New beach', '', 'next')
    else if (shared) controls += btn('watchshared', 'Watch their tide', '', 'eye')
    note = mode === 'daily' ? `<span>A new beach at midnight. ${retry ? 'Only your first try counts.' : ''}</span>` : ''
  }
  $('#call').innerHTML = html
  $('#controls').innerHTML = controls
  $('#note').innerHTML = note
  $('#note').hidden = !note
  if (phase === 'plan') showOutlook()
}

// What each wave took, side by side, the worst of them picked out.
function waveStrip(log) {
  const bad = worst(log)
  return `<ol class="waves" aria-label="What each wave took">${log.waves
    .map((w, i) => {
      const lost = Math.round(w.lost)
      return `<li class="${lost ? (bad?.wave === i + 1 ? 'worst' : 'some') : 'held'}">Wave ${i + 1}<b>${lost ? '−' + lost + '%' : 'Held'}</b></li>`
    })
    .join('')}</ol>`
}

function bestLine() {
  const old = isBest && beaten()
  return old ? `<p class="best">${icon('star')}<span><b>Your best yet!</b> Up from ${old.score}% on ${prettyDay(old.day)}.</span></p>` : ''
}

// ---------- sharing, sheets, toasts ----------

// The run as a picture, to save or share: the map as it ended, framed.
let picturing = false
async function showPicture() {
  if (picturing || !result) return
  picturing = true
  const pic = await makePicture({
    source: canvas,
    title: ['Tide ', 'Moat'],
    accent: '#62e2d0',
    logo: 'tide-moat',
    heading: (mode === 'daily' ? 'Tide of ' + prettyDay(day) : 'Practice beach'),
    score: result.score,
    unit: '%',
    detail: ['of the castle standing', ''],
    file: 'tide-moat-' + (mode === 'daily' ? day : 'practice-' + seedId) + '.png',
    alt: 'The beach at high tide with your trenches, and ' + result.score + '% of the castle standing.',
    text: 'Tide Moat · ' + (mode === 'daily' ? prettyDay(day) : 'Practice'),
  }).catch(() => null)
  picturing = false
  if (!pic) return toast('Could not draw the picture.')
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>The beach, framed</h2>${pic.img}`, pic.buttons(btn('close', 'Close')))
}

function shareRun() {
  const base = location.origin + location.pathname
  const code = encodeSteps(steps)
  const check = play(beach, decodeSteps(code) || [])
  const url = base + (mode === 'daily' ? '#day/' + day : '#practice/' + seedId) + '/' + result.score + (code && check?.score === result.score ? '/' + code : '')
  const text = shareText({ title: mode === 'daily' ? prettyDay(day) : 'Practice', score: result.score, parts: result.parts, url })
  share(text).then((how) => {
    if (how === 'copied') toast('Copied! Paste it to a friend.')
    else if (how === 'failed') open(`<h2 id="sheet-title" tabindex="-1" autofocus>Share</h2><p>Copy this:</p><textarea class="copy" readonly rows="6">${esc(text)}</textarea>`)
  })
}

const sheet = $('#sheet')
function open(html, buttons = btn('close', 'Got it', 'primary')) {
  $('#sheet-body').innerHTML = html + (buttons ? '<div class="row" style="margin-top:14px">' + buttons + '</div>' : '')
  if (!sheet.open) sheet.showModal()
  sheet.scrollTop = 0
}
sheet.addEventListener('click', (e) => {
  if (e.target === sheet) sheet.close()
})

function help() {
  write('tide-moat:seen-help', true)
  const show = howSteps(coarse)
  open(
    howTo(
      show,
      `${specialTip()}
<p><b>Save the sandcastle.</b> Someone built it right where the stream runs down the beach, and the tide is coming in: four waves, each higher than the last. Your score is how much of it is still standing, in per cent.</p>
<p><b>Dig.</b> Drag to dig a trench. The sand from it is heaped into a wall along the side facing the castle. You get some digging before each wave, and what you don’t use carries over.</p>
<p><b>The stream</b> runs all the time, and water runs downhill. The faint contour lines show the slope, and the blue dots where the stream will go. A trench that keeps going downhill carries it away, but if it pools against the castle, the castle melts.</p>
<p><b>Waves.</b> Before each one, the striped part of the beach is what its biggest surge will cover. A wave comes over a wall only if it’s higher than the wall, so dig a second trench beside a wall to heap it twice as high. Walls are sand too, and wear down as the water hits them. A warning triangle marks each side of the castle that water’s going to reach.</p>
<p><b>Daily.</b> Everyone gets the same beach each day, and only your first try counts. Practice beaches never run out.</p>
<p><b>Keys.</b> Arrows move the spade (hold Shift for longer steps). Space starts a trench and sets a bend, Enter digs it, Backspace takes back a bend and Esc drops it. Ctrl+Z undoes a trench. With no trench on the go, Enter sends in the next wave. While it runs, 1, 2 and 4 set the speed and S skips.</p>`,
    ),
  )
  playSteps($('#sheet-body'), show)
}

function stats() {
  const past = pastDays()
  const best = past.reduce((n, p) => Math.max(n, p.score), 0)
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>Your record</h2>
<div class="stats"><div><strong>${past.length}</strong><span>Days</span></div><div><strong>${streak(
    past.map((p) => p.day),
    today,
  )}</strong><span>Streak</span></div><div><strong>${best}%</strong><span>Best</span></div></div>
${
  past.length
    ? '<div class="ledger">' +
      past
        .slice(0, 7)
        .map((p) => `<div><span>${prettyDay(p.day)}${p.towers != null ? ' · ' + p.towers + ' tower' + (p.towers === 1 ? '' : 's') : ''}</span><span>${p.score}%</span></div>`)
        .join('') +
      '</div>'
    : '<p>Finish a day’s beach to start your record.</p>'
}`)
}

function toast(text) {
  const el = $('#toast')
  clearTimeout(toast.timer)
  if (!text) return void (el.hidden = true)
  el.textContent = text
  el.hidden = false
  toast.timer = setTimeout(() => (el.hidden = true), 2800)
}
// For screen readers only: what the keys have just done. The newest word wins
// over where the spade had come to rest.
function say(text) {
  clearTimeout(moveSpade.timer)
  $('#say').textContent = text
}

const pressSound = soundButton($('nav [data-act=sound]'), { cue: () => sound('tick'), old: 'tide-moat:sound' })

// ---------- actions ----------

function setSpeed(v) {
  speed = v
  speedPicked = true
  for (const b of document.querySelectorAll('#controls [data-act=speed]')) b.setAttribute('aria-pressed', Number(b.dataset.v) === v)
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]')
  if (!b) return
  unlock()
  switch (b.dataset.act) {
    case 'go':
      return go()
    case 'undo':
      return undo()
    case 'clear':
      return clearDrafts()
    case 'speed':
      return setSpeed(Number(b.dataset.v))
    case 'skip':
      return skipToPause()
    case 'skipintro':
      return toPlan({ quiet: true })
    case 'picture':
      return showPicture()
    case 'share':
      return shareRun()
    case 'watchmine':
      return watch({ steps }, 'Your tide')
    case 'watchshared':
      return shared && watch(shared, 'Their tide')
    case 'stopwatch':
      return stopWatching()
    case 'retry':
      retry = mode === 'daily' && !!counted?.done
      resetEffects()
      reset()
      return toPlan({ quiet: true })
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

document.addEventListener('keydown', (e) => {
  const on = e.target.closest?.('button, a, summary, input, textarea, select')
  if (sheet.open || document.querySelector('dialog[open]') || e.altKey || e.target.closest?.('input, textarea')) return
  if (e.ctrlKey || e.metaKey) {
    if (e.key.toLowerCase() !== 'z' || phase !== 'plan') return
    e.preventDefault()
    return undo()
  }
  if (phase === 'run' || phase === 'watch') {
    if (['1', '2', '4'].includes(e.key)) setSpeed(Number(e.key))
    else if (e.key.toLowerCase() === 's') skipToPause()
    return
  }
  if (phase !== 'plan') return
  if (ARROWS[e.key]) {
    if (on) canvas.focus({ preventScroll: true })
    moveSpade(ARROWS[e.key], e.shiftKey)
  } else if (on && (e.key === ' ' || e.key === 'Enter')) return // the button's own
  else if (e.key === ' ') pressSpade()
  else if (e.key === 'Enter') {
    // The press that dug a trench, held a moment too long, mustn't send the wave in.
    if (drawing?.pins) endStroke()
    else if (!drawing && !e.repeat) go()
  } else if (e.key === 'Backspace') takeBack()
  else if (e.key === 'Escape' && drawing) dropStroke()
  else return
  e.preventDefault()
})

function tick() {
  const ms = msToMidnight()
  const h = Math.floor(ms / 3600000),
    m = Math.floor((ms % 3600000) / 60000)
  $('#reset').textContent = 'New beach in ' + (h ? h + 'h ' : '') + m + 'm'
  // Midnight: on to the new beach, unless there's a tide half played here.
  if (dayOf() !== today && mode === 'daily' && day === today && phase !== 'run' && !(phase === 'plan' && steps.length)) load()
}

// A run picked on the hi-score board loads like a friend's link, then plays.
function loadAndWatch() {
  load()
  const who = takeWatch()
  if (who && shared) watch(shared, who + "'s moat")
}
const board = makeBoard({ game: 'tide-moat', onChange: () => phase === 'done' && renderPanel(), empty: 'Nobody has held back today’s tide yet.' })

window.addEventListener('hashchange', loadAndWatch)
listenForNext()
$('#to-arcade').innerHTML = icon('arcade', 20)
$('nav [data-act=help]').innerHTML = icon('help', 20)
$('nav [data-act=stats]').innerHTML = icon('stats', 20)
loadAndWatch()
tick()
setInterval(tick, 30000)
requestAnimationFrame(frame)

const poweringOn = document.documentElement.classList.contains('crt-on') && !reduced
if (!read('tide-moat:seen-help')) {
  if (poweringOn) setTimeout(() => sheet.open || help(), 1150)
  else help()
}

// For tests and the curious.
window.__tide = {
  state: () => ({ phase, mode, day, tick: tide.tick, wave: tide.wave, steps: steps.length, drafts: drafts.length, spade: Math.round(spadeLeft()), standing: Math.round(standing(tide)), score: result?.score ?? null }),
  beach: () => beach,
  tide: () => tide,
  log: () => log,
  drafts: () => drafts,
  look: () => look,
}
