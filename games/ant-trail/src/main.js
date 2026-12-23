// Ant Trail: game flow, drawing the scent trails, panels, saving and sharing.
import { makeField, blockedAt, AW, AH, ANTS, FOODS } from './field.js'
import { newColony, setTrail, step, play, scoreOf, TPS, LIMIT, MAX_POINTS } from './colony.js'
import { encodeSteps, decodeSteps, simplify } from './codec.js'
import { paintGround } from './paint.js'
import { draw, updateEffects, resetEffects, settled, floatText, burst, lightning, crumbOf } from './render.js'
import { STEPS } from './steps.js'
import { forecast, troubles, inWords, clock, review, heldUp, wayRound } from './insight.js'
import { NAMES, ends, near, checkTrail, foodName, isArrow, nudge, under, bearing } from './pen.js'
import { ctx2d, clamp, easeOut } from './pixel.js'
import { dayOf, parseHash, prettyDay, msToMidnight, randomId } from './rng.js'
import { read, write, keyFor, validSave, finishedSave, history as pastDays, streak, shareText, share } from './store.js'
import { sound, unlock, rain as rainSound, thunder } from './audio.js'
import { soundButton } from '../../../arcade/lib/soundbutton.js'
import { makeBoard, takeWatch } from '../../../arcade/board.js'
import { specialOn } from '../../../arcade/specials.js'
import { makePicture } from '../../../arcade/card.js'
import { nextMachine, listenForNext, howTo, playSteps } from '../../../arcade/lib/parts.js'

const $ = (s) => document.querySelector(s)
const canvas = $('#map')
const g = ctx2d(canvas)
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches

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
  ant: ['.#.....#.', '..#...#..', '...###...', '#..###..#', '.#######.', '#..###..#', '...###...', '.#.###.#.', '#..###..#'],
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
const cap = (s) => s[0].toUpperCase() + s.slice(1)
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// ---------- state ----------

let mode = 'daily',
  today = dayOf(),
  day = today,
  seedId = null,
  target = null,
  shared = null // a friend's afternoon from the link: { steps, result }
let field = null,
  ground = null
let phase = 'intro' // intro · plan · run · done · watch
let colony = null,
  steps = [], // the trails set at each pause so far
  drafts = [[], []],
  strokes = [[], []],
  editing = 0,
  allowed = [0],
  lastStop = null,
  result = null
let acc = 0,
  speed = 2,
  speedPicked = false,
  introLeft = 0
let guess = null, // the ants' own idea of how the trails as drawn will go: { job, w, marks }
  notice = null // a few words across the top of the map: { text, color, until }
let back = null, // looking back over a finished run (insight.js), and what's come of it
  ghost = null, // the better trails, while they're shown on the map
  best = null, // { was } when this run beat every daily before it
  tally = 0 // seconds into adding up the crumbs
let watching = null // { colony, steps, k, label, back }
let counted = null,
  retry = false
let drawing = null,
  dirty = true // something on the map has changed since it was last drawn
let lastFrame = performance.now()
let lastCrumbSound = 0,
  lastJam = 0

// ---------- the garden ----------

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
  resetEffects()
  shared = null
  if (h.digs) {
    const s = decodeSteps(h.digs)
    const res = s && play(field, s)
    if (res?.finished && (target == null || res.score === target)) shared = { steps: s, result: res }
    if (res?.finished && target == null) target = res.score
  }
  retry = false
  watching = null
  back = ghost = best = notice = guess = null
  counted = mode === 'daily' ? read(keyFor(day)) : null
  if (counted && !validSave(counted)) counted = null
  reset()
  if (counted?.steps?.length) {
    // Replay what was already run today.
    const res = play(field, counted.steps)
    if (res) {
      colony = res.colony
      steps = counted.steps.map((s) => s.map(([w, p]) => [w, p.slice()]))
      lastStop = res.stops[res.stops.length - 1]?.why ?? null
      if (res.finished) return finish(res, { quiet: true })
      return toPlan({ quiet: true })
    }
    counted = null
    reset()
  }
  startIntro()
}

function reset() {
  colony = newColony(field)
  steps = []
  lastStop = null
  result = null
  acc = 0
}

function startIntro() {
  phase = 'intro'
  introLeft = reduced ? 0 : 1.6
  if (!introLeft) return toPlan()
  render()
}

function toPlan({ quiet = false } = {}) {
  phase = 'plan'
  drafts = [[], []]
  strokes = [[], []]
  pen = null
  introLeft = 0
  if (!steps.length) allowed = [0]
  else if (lastStop === 'food') allowed = [1]
  else allowed = [0, 1]
  editing = allowed[0]
  if (!quiet && lastStop === 'food') {
    sound('found')
    announce('AN ANT FOUND ' + foodName(field).toUpperCase() + '!', '#ffd9e3', 3)
  } else if (!quiet && lastStop === 'rain') announce('HERE COMES THE RAIN!', '#bfe8ff', 3)
  foresee()
  render()
}

// ---------- drawing a trail ----------

function artXY(e) {
  const r = canvas.getBoundingClientRect()
  return [clamp(((e.clientX - r.left) / r.width) * AW, 0, AW), clamp(((e.clientY - r.top) / r.height) * AH, 0, AH)]
}

canvas.addEventListener('pointerdown', (e) => {
  unlock()
  if (phase !== 'plan' || e.button !== 0) return
  // One line at a time: a palm or a second finger isn't part of it.
  if (drawing && drawing.id !== e.pointerId) return
  canvas.setPointerCapture(e.pointerId)
  pen = null
  strokes[editing].push(drafts[editing].length)
  drawing = { id: e.pointerId }
  drafts[editing].push(artXY(e))
  e.preventDefault()
})
function followPointer(e) {
  if (!drawing || e.pointerId !== drawing.id) return
  const d = drafts[editing]
  const xy = artXY(e)
  const last = d[d.length - 1]
  if (!last || (xy[0] - last[0]) ** 2 + (xy[1] - last[1]) ** 2 >= 9) d.push(xy)
  if (d.length > 900) d.length = 900
}
canvas.addEventListener('pointermove', followPointer)
function endStroke(e) {
  if (e.pointerId !== drawing?.id) return
  drawing = null
  drawn()
}
canvas.addEventListener('pointerup', endStroke)
canvas.addEventListener('pointercancel', endStroke)
// Chrome drops the map's hold on the mouse once the right button's been pressed
// too. Follow it wherever it goes, or letting go off the map is never heard.
window.addEventListener('pointermove', (e) => drawing?.id === e.pointerId && e.target !== canvas && followPointer(e))
window.addEventListener('pointerup', (e) => e.target !== canvas && endStroke(e))

function undo() {
  if (!strokes[editing].length) return
  // Clearing can be undone too: it keeps what it took.
  const was = strokes[editing].pop()
  if (Array.isArray(was)) drafts[editing] = was
  else drafts[editing].length = was
  sound('undo')
  if (pen) takePen()
  drawn()
}
function clearDraft() {
  if (!drafts[editing].length) return
  strokes[editing].push(drafts[editing])
  drafts[editing] = []
  sound('undo')
  if (pen) takePen()
  drawn()
}
// The trail being drawn has changed.
function drawn() {
  dirty = true
  foresee()
  renderPanel()
}

// ---------- how it'll go ----------

// The trails as they'd be sent now: { step } to send, or the { error } that stops
// it and the trail { w } it's about.
function planned() {
  const step = []
  for (const w of allowed) {
    if (!drafts[w].length) {
      if (allowed.length === 1) return { w, error: '' }
      continue
    }
    const { path, error } = checkTrail(field, w, simplify(drafts[w], 1.5).slice(0, MAX_POINTS))
    if (error) return { w, error }
    step.push([w, path])
  }
  return { step }
}

// What each trail runs into, seen at once. How the ants get on down it takes a
// moment: they're sent out on a copy of the garden, a little every frame.
function foresee() {
  const { step } = planned()
  const marks = [0, 1].map((w) => {
    const path = drafts[w].length > 1 ? drafts[w] : colony.rained ? colony.trails[w] : null
    return path && troubles(field, path, colony.rained)
  })
  // Which trail the news is about: the one drawn last, or the one the rain has cut.
  const w = step?.length ? step[step.length - 1][0] : marks[0]?.wet && !marks[1]?.wet ? 0 : 1
  guess = { marks, job: step ? forecast(field, colony, step) : null, w }
}
// It's come in. If the ants are stuck on a trail after the rain, that's the one to
// draw again.
function foreseen() {
  dirty = true
  const { stuck } = outlook()
  if (stuck && allowed.length > 1 && !drafts[0].length && !drafts[1].length) {
    editing = guess.w = stuck.on
    pen = null
  }
  renderPanel()
}
// The forecast, once it's in.
const outlook = () => guess?.job?.result

// ---------- drawing with the keys ----------

// The pen: { x, y, on, down, held }. `on` is what's under it, as last read out,
// and `down` means there's a line from the trail's last bend to the pen.
let pen = null

// Reads something out without showing it.
let sayTimer = 0
function say(text, wait = 0) {
  clearTimeout(sayTimer)
  sayTimer = setTimeout(() => ($('#say').textContent = text), wait)
}

function takePen() {
  const was = pen
  const d = drafts[editing]
  const [from] = ends(field, editing)
  const [x, y] = d.length ? d[d.length - 1].map(Math.round) : [from.x, from.y]
  pen = { x, y, on: null, down: d.length > 0 && !laid(), held: 0 }
  if (!was) renderPanel()
}
// Is the trail being drawn finished, from one end to the other?
const laid = () => !checkTrail(field, editing, drafts[editing]).error

function movePen(e) {
  if (!pen) takePen()
  pen.held = e.repeat ? pen.held + 1 : 0
  Object.assign(pen, nudge(pen, e.key, { fine: e.shiftKey, held: pen.held }))
  const on = under(field, pen.x, pen.y, colony.rained)
  if (on !== pen.on) say(on[0].toUpperCase() + on.slice(1) + '.', 120)
  pen.on = on
}

// Space: starts the trail, puts a bend in it, or finishes it at the far end.
function dab() {
  if (!pen) takePen()
  const d = drafts[editing]
  const [from, to] = ends(field, editing)
  if (laid()) {
    say('The ' + NAMES[editing].toLowerCase() + ' is laid. Backspace takes back a bend, Enter sends the ants.')
    return sound('nope')
  }
  const last = d[d.length - 1]
  if (last && last[0] === pen.x && last[1] === pen.y) return
  if (!d.length && !near([pen.x, pen.y], from)) {
    sound('nope')
    say('Start at ' + (editing ? foodName(field) : 'the nest') + '. It’s ' + bearing(pen.x, pen.y, from) + '.')
    return
  }
  strokes[editing].push(d.length)
  d.push([pen.x, pen.y])
  pen.down = !laid()
  const goal = editing ? 'The nest' : 'The food'
  if (!pen.down) {
    sound('found')
    say('That’s the ' + NAMES[editing].toLowerCase() + ' laid. Enter sends the ants.')
  } else {
    sound('tick')
    say((d.length === 1 ? 'The trail starts here. ' : 'Bend ' + (d.length - 1) + '. ') + goal + ' is ' + bearing(pen.x, pen.y, to) + '.')
  }
  drawn()
}

canvas.addEventListener('keydown', penKey)
function penKey(e) {
  if (phase !== 'plan' || drawing || e.ctrlKey || e.metaKey || e.altKey) return
  if (isArrow(e.key)) movePen(e)
  else if (e.key === ' ') dab()
  else if (e.key === 'Backspace') {
    undo()
    say(drafts[editing].length ? 'Took back a bend.' : 'The trail’s gone.')
  } else if (e.key === 'Delete') clearDraft()
  else if (e.key === 'Escape' && pen) pen = null
  else if (e.code === 'KeyT' && allowed.length > 1) {
    editTrail(1 - editing)
    say('Now drawing the ' + NAMES[editing].toLowerCase() + '.')
  } else return
  if (e.key !== 'Escape' && !pen) takePen()
  dirty = true
  e.preventDefault()
}
canvas.addEventListener('blur', () => {
  if (!pen) return
  pen = null
  dirty = true
  renderPanel()
})

function editTrail(w) {
  editing = w
  pen = null
  renderPanel()
}

// ---------- running ----------

function go() {
  if (phase !== 'plan' || drawing) return // Enter, with the line still in hand
  unlock()
  // A line still on its way to the pen counts, if the pen's got there.
  if (pen?.down && near([pen.x, pen.y], ends(field, editing)[1])) dab()
  const { step, error, w } = planned()
  if (!step) {
    editing = w
    sound('nope')
    toast(error || (w === 0 ? 'Draw the trail out first: drag from the nest to the food.' : 'Draw the trail home: drag from the food back to the nest.'))
    return render()
  }
  steps.push(step)
  for (const [w, p] of step) setTrail(colony, w, p)
  if (mode === 'daily' && !retry && !counted?.done && !finishedSave(day)) write(keyFor(day), { steps })
  drafts = [[], []]
  strokes = [[], []]
  pen = null
  guess = null
  notice = null
  acc = 0
  phase = 'run'
  if (!speedPicked) speed = 2
  sound('go')
  render()
}

// Says something across the top of the map for a few seconds.
function announce(text, color, secs = 2.2) {
  notice = { text, color, until: performance.now() + secs * 1000 }
}

const SUPPERS = [
  { at: 60, name: 'A snack' },
  { at: 120, name: 'Well fed' },
  { at: 180, name: 'A feast' },
]

// Advance a colony by whole ticks, with sounds and floating text. Skipping ahead
// does it quietly.
function advance(c, ticks, onPause, { loud = true, show = true } = {}) {
  for (let k = 0; k < ticks; k++) {
    const seen = c.events.length,
      had = c.crumbs
    const why = step(field, c)
    if (show) for (const ev of c.events.slice(seen)) effect(c, ev, loud)
    if (show && c.crumbs > had) stored(c, had, loud)
    if (show && c.tick % 15 === 0) pointOutJam(c)
    if (show && loud && !c.rained && c.tick > field.rain - 5 * TPS && c.tick % TPS === 0) sound('drip')
    if (why) {
      onPause(why)
      return true
    }
  }
  return false
}
function effect(c, ev, loud) {
  if (ev.type === 'bump') {
    floatText(ev.x, ev.y - 10, ev.crumb ? 'DROPPED' : 'BONK', ev.crumb ? '#ff9c8a' : '#8ff0c4', ev.crumb ? 'dropped' : 'bonk')
    burst(ev.x, ev.y, ev.crumb ? [...crumbOf(field.food.kind), '#c9a77c'] : ['#c9a77c', '#8a6746'], ev.crumb ? 9 : 6, 34, reduced)
    if (loud) sound('bonk')
  } else if (ev.type === 'pick') {
    burst(ev.x, ev.y, crumbOf(field.food.kind, ev.sandwich ? 2 : 1), 3, 18, reduced)
    if (ev.sandwich && !c.sandwich) {
      announce('THE SANDWICH IS ALL GONE!', '#ffe38a')
      burst(field.picnic.x, field.picnic.y, ['#fff2cc', '#ffd24a', '#8ed05c', '#e8505a'], 18, 46, reduced)
      if (loud) sound('found')
    }
  } else if (ev.type === 'rain') {
    if (loud) {
      thunder()
      rainSound()
    }
    if (!reduced) lightning()
  }
}
// A crumb or two has just gone down the hole.
function stored(c, had, loud) {
  const { x, y } = field.nest
  floatText(x, y - 20, String(c.crumbs - had), '#ffe38a', 'crumb')
  const supper = SUPPERS.find((s) => had < s.at && c.crumbs >= s.at)
  if (!had || supper) {
    announce(had ? `${supper.name.toUpperCase()}! ${supper.at} CRUMBS HOME` : 'FIRST CRUMB HOME!', '#ffe38a')
    burst(x, y - 4, [...crumbOf(field.food.kind), '#ffe38a', '#ffffff'], had ? 22 : 14, 52, reduced)
    if (loud) sound(had ? 'supper' : 'first')
  } else if (loud && performance.now() - lastCrumbSound > 90) {
    lastCrumbSound = performance.now()
    sound('crumb')
  }
}
function pointOutJam(c) {
  if (c.tick - lastJam <= 75 && c.tick >= lastJam) return
  const jammed = c.ants.filter((a) => a.mode !== 'nest' && a.jam > 1.4 && !a.stun)
  if (jammed.length < 5) return
  const mid = (k) => jammed.reduce((s, a) => s + a[k], 0) / jammed.length
  floatText(mid('x'), mid('y') - 8, 'JAM!', '#ffb3c7')
  lastJam = c.tick
}

function onPause(why) {
  lastStop = why
  // The colony on the map has just lived through it all, so there's no need to run it again.
  if (why === 'done') return finish({ colony, ...scoreOf(colony) })
  toPlan()
}

// Whether this afternoon is the one that counts. If another tab got there first,
// that one stands and this one was for fun.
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
  colony = res.colony
  phase = 'done'
  notice = null
  guess = null
  ghost = null
  best = null
  if (firstToFinish()) {
    // Beaten every day before it? The first day ever has nothing to beat.
    const before = pastDays().filter((p) => p.day !== day)
    const was = Math.max(...before.map((p) => p.score))
    if (before.length && res.score > was) best = { was }
    counted = { steps, done: true, score: res.score, lost: res.lost }
    write(keyFor(day), counted)
  }
  back = review(field, steps, res.score)
  tally = quiet || reduced || !res.score ? Infinity : 0
  if (!quiet) {
    const beat = target != null && res.score > target
    sound(best ? 'best' : beat || res.score >= 120 ? 'good' : res.score >= 60 ? 'okay' : 'bad')
    if (best || beat || res.score >= 120) for (const [dx, n] of [[-60, 14], [0, 24], [60, 14]]) burst(field.nest.x + dx, 150 + Math.abs(dx) / 2, ['#ffe38a', '#ffb3c7', '#7cf5c4', '#ffffff', ...crumbOf(field.food.kind)], best ? n * 2 : n, 80, reduced)
  }
  render()
  if (mode === 'daily' && counted?.done) board.finished(day, encodeSteps(counted.steps))
}

// The crumbs, added up in front of you.
const TALLY = 1.3 // seconds
const added = () => (tally >= TALLY ? result.score : Math.round(result.score * easeOut(tally / TALLY)))
let ticked = 0
function addUp(dt) {
  tally += dt
  const el = $('#tally')
  if (el) el.textContent = added()
  if (tally < TALLY && performance.now() - ticked > 70) {
    ticked = performance.now()
    sound('crumb')
  }
}

function skipToPause() {
  const quiet = { loud: false, show: false }
  if (phase === 'run') advance(colony, LIMIT + 10, onPause, quiet)
  else while (phase === 'watch') advance(watching.colony, LIMIT + 10, watchPause, quiet)
  resetEffects()
}

// ---------- watching an afternoon ----------

function watch(src, label) {
  const c = newColony(field)
  for (const [w, p] of src.steps[0]) setTrail(c, w, p)
  notice = null
  ghost = null
  watching = { colony: c, steps: src.steps, k: 0, label, from: phase }
  resetEffects()
  phase = 'watch'
  if (!speedPicked) speed = 4
  render()
}
function watchPause(why) {
  const w = watching
  if (why === 'done' || w.k + 1 >= w.steps.length) return stopWatching()
  w.k++
  for (const [t, p] of w.steps[w.k]) setTrail(w.colony, t, p)
}
function stopWatching() {
  const { from } = watching
  watching = null
  notice = null
  resetEffects()
  phase = from
  render()
}

// ---------- the loop ----------

let panelTimer = 0,
  drawnAt = 0
function frame(now) {
  requestAnimationFrame(frame)
  const dt = Math.min(0.1, (now - lastFrame) / 1000)
  lastFrame = now
  const live = phase === 'run' || phase === 'watch'
  if (phase === 'intro') {
    introLeft -= dt
    if (introLeft <= 0) toPlan({ quiet: true })
  } else if (live) {
    acc += dt * TPS * speed
    const n = Math.floor(acc)
    acc -= n
    if (phase === 'run') advance(colony, n, onPause)
    else advance(watching.colony, n, watchPause, { loud: speed <= 2 })
    panelTimer -= dt
    if (panelTimer <= 0) {
      panelTimer = 0.2
      renderBoard()
      renderRibbon()
    }
  } else if (phase === 'plan' && !drawing && guess?.job && !outlook() && guess.job.work(5)) foreseen()
  else if (phase === 'done') {
    if (tally < TALLY) addUp(dt)
    else if (!back.done) {
      const { held } = back
      if (back.work(5) || (!held && back.held)) {
        dirty = true
        renderWhy()
      }
    }
  }
  const shown = phase === 'watch' ? watching.colony : colony
  const view = {
    field,
    ground,
    colony: shown,
    now: reduced && !live ? 0 : now / 1000,
    moving: live || phase === 'intro',
    planning: phase === 'plan',
    drafts: phase === 'plan' ? drafts : null,
    marks: phase === 'plan' ? guess?.marks : null,
    outlook: phase === 'plan' && !drawing ? outlook() : null,
    about: guess?.w,
    editing: phase === 'plan' ? editing : null,
    overlays: phase === 'plan' || phase === 'intro',
    reduced,
    label: labelNow(),
    pen: phase === 'plan' && pen && { x: pen.x, y: pen.y, bad: blockedAt(field, pen.x, pen.y, colony.rained), from: pen.down ? drafts[editing].at(-1) : null },
    ghost: phase === 'done' ? ghost : null,
    held: phase === 'done' ? back?.held : null,
  }
  // A finished garden only needs drawing when something in it changes, and one
  // that's waiting for you to draw only shimmers: a dozen frames a second will do.
  const stirring = live || phase === 'intro' || drawing || !settled(view)
  const label = view.label?.text
  if (label !== lastLabel) dirty = true
  lastLabel = label
  if (!stirring && !dirty && (phase === 'done' ? !ghost || reduced : reduced)) return
  if (!stirring && !dirty && now - drawnAt < 1000 / (colony.rained ? 20 : 13)) return
  updateEffects(Math.min(0.1, (now - drawnAt) / 1000), view)
  drawnAt = now
  dirty = false
  draw(g, view)
}
let lastLabel

function labelNow() {
  if (notice && performance.now() < notice.until) return notice
  notice = null
  if (phase === 'run' || phase === 'watch') {
    const c = phase === 'watch' ? watching.colony : colony
    const secs = Math.ceil((field.rain - c.tick) / TPS)
    if (!c.rained && secs <= 8) return { text: 'RAIN IN ' + secs, color: '#bfe8ff', bg: '#34506b' }
  }
  if (phase === 'intro') return { text: field.name.toUpperCase() }
  if (phase === 'done') return { text: 'SUNSET · ' + result.score + ' CRUMBS', color: '#ffe38a' }
  if (phase === 'watch') return { text: watching.label.toUpperCase() }
  return null
}

// ---------- panels ----------

function render() {
  renderBar()
  renderRibbon()
  renderBoard()
  renderPanel()
  canvas.classList.toggle('locked', phase !== 'plan')
  dirty = true
}

function renderBar() {
  $('#day').innerHTML = icon('ant', 15) + (mode === 'daily' ? 'Garden of ' + prettyDay(day) : 'Practice garden')
  $('#challenge').textContent = target != null ? 'Beat ' + target + (result && phase === 'done' && result.score > target ? ' · done' : '') : ''
  $('#modes').innerHTML = mode === 'daily' ? btn('practice', 'Practice', 'small') : btn('daily', 'Today', 'small') + btn('newpractice', 'New garden', 'small')
}

function renderRibbon() {
  const c = phase === 'watch' ? watching.colony : colony
  const wait = phase === 'run' || phase === 'watch' ? field.rain - c.tick : 0
  $('#place').textContent = wait > 0 ? 'Rain in ' + clock(wait) : field.name
  $('#clock').textContent = clock(c.tick) + ' / ' + clock(LIMIT)
}

function renderBoard() {
  // The results say it all, and better.
  $('#board').hidden = phase === 'done'
  if (phase === 'done') return
  const c = phase === 'watch' ? watching.colony : colony
  const out = c.ants.filter((a) => a.mode === 'out').length,
    home = c.ants.filter((a) => a.carry).length,
    nest = c.ants.filter((a) => a.mode === 'nest').length
  const left = LIMIT - c.tick
  const rainLeft = field.rain - c.tick
  const next = SUPPERS.find((s) => c.crumbs < s.at)
  $('#board').innerHTML = `<div class="board-head"><span>${esc(field.name)}</span><strong>${c.crumbs}<small>crumbs</small></strong></div>
<ul>
<li><span class="lbl">${next ? next.name : 'A feast'}</span><span class="bar"><i style="width:${next ? Math.round((c.crumbs / next.at) * 100) : 100}%"></i></span><b>${next ? next.at : 'Yes!'}</b></li>
<li><span class="lbl">Ants</span><span class="ants"><i class="out"></i>${out} out <i class="home"></i>${home} carrying${nest ? ` <i class="nest"></i>${nest} to go` : ''}</span></li>
${c.lost ? `<li><span class="lbl">Beetle</span><span class="soft">${c.lost} crumb${c.lost === 1 ? '' : 's'} knocked away</span></li>` : ''}
${c.rained ? '' : `<li><span class="lbl">Rain</span><span class="soft">In ${clock(rainLeft)}</span></li>`}
<li><span class="lbl">Sunset</span><span class="bar time"><i style="width:${Math.round((left / LIMIT) * 100)}%"></i></span><b>${clock(left)}</b></li>
</ul>`
}

const speedRow = () =>
  `<div class="row speeds" role="group" aria-label="Speed">${[1, 2, 4]
    .map((v) => btn('speed', v + '×', 'small', '', `data-v="${v}" aria-pressed="${speed === v}"`))
    .join('')}${btn('skip', 'Skip', 'small', 'ff')}</div>`

// Today's special, if it's a special day.
function specialTip() {
  const sp = mode === 'daily' && field.picnic ? specialOn('ant-trail', day) : null
  return sp ? `<p class="tip special"><b>${sp.name}.</b> ${sp.blurb} Run the trail out past it and ants take a sandwich crumb straight home, while the ${field.picnic.crumbs} last.</p>` : ''
}

let shownControls = ''
function renderPanel() {
  let html = '',
    controls = '',
    note = ''
  const treat = FOODS[field.food.kind].name
  if (phase === 'intro') {
    html = `<p class="kicker">${esc(field.name)}</p><h2>Something tasty</h2><p class="lede">${ANTS} ants, one nest, and ${treat} at the top of the garden. Lay a scent trail and they’ll follow it.</p>${specialTip()}`
    controls = btn('skipintro', 'Skip', '', 'ff')
  } else if (phase === 'plan') {
    const first = !steps.length
    const challenge = shared && first ? `<p class="tip"><b>Beat ${shared.result.score}.</b> A friend’s ants brought home ${shared.result.score} crumbs.</p>` : ''
    const says = forecastHTML()
    const { stuck, arrive } = outlook() || { arrive: 0 }
    const doomed = stuck ? stuck.on === guess.w : arrive == null
    let kick, head, lede
    if (first) {
      kick = 'Trail out'
      head = 'Lay the trail'
      lede = `Drag from the nest to ${treat}. Ants follow it, wobbling. Narrow gaps make them queue, grass slows them, and the beetle bowls them over.`
    } else if (lastStop === 'food') {
      kick = 'Trail home'
      head = 'Now the way back'
      lede = `Drag from the food back to the nest. Ants coming the other way jam up badly, so keep the two trails apart where you can.`
    } else {
      kick = 'After the rain'
      head = 'Fix the trails'
      lede = `New puddles have cut the ground. Redraw either trail, or carry on as they are.`
    }
    html = `<p class="kicker">${kick} · ${clock(colony.tick)}</p><h2>${head}</h2>${says || `<p class="lede">${lede}</p>`}${first ? specialTip() : ''}${challenge}`
    if (allowed.length > 1)
      controls += `<div class="row tabs" role="group" aria-label="Which trail">${allowed
        .map((w) => btn('edit', (drafts[w].length ? '✎ ' : '') + NAMES[w], 'small tab-' + w, '', `data-v="${w}" aria-pressed="${editing === w}"`))
        .join('')}</div>`
    controls +=
      btn('go', doomed ? 'Go anyway' : first ? 'Send ants' : lastStop === 'food' ? 'Bring it home' : 'Carry on', 'primary', 'play') +
      `<div class="row">${btn('undo', 'Undo', '', 'undo', strokes[editing].length ? '' : 'disabled')}${btn('clear', 'Clear', '', 'trash', drafts[editing].length ? '' : 'disabled')}</div>`
    if (shared && first) controls += btn('watchshared', 'Watch their ants', '', 'eye')
    note = pen
      ? '<span>Arrows move the pen, Space puts in a bend, Backspace takes one back, Enter sends the ants.</span>'
      : `<div class="legend"><span><i class="out"></i>Trail out</span><span><i class="home"></i>Trail home</span><span><i class="rain"></i>Puddles after rain</span></div>`
  } else if (phase === 'run') {
    html = `<p class="kicker">Out foraging</p><h2>Off they go</h2><p class="lede">${
      colony.trails[1] ? 'Watch for jams. The garden pauses when the rain comes.' : 'The garden pauses when the first ant reaches the food.'
    }</p>`
    controls = speedRow()
  } else if (phase === 'watch') {
    html = `<p class="kicker">Replay</p><h2>${esc(watching.label)}</h2><p class="lede">The whole afternoon, every trail.</p>`
    controls = speedRow().replace('Skip', 'End') + btn('stopwatch', 'Stop watching', '', 'stop')
  } else if (phase === 'done') {
    const r = result
    const kick = retry ? 'Just for fun' : mode === 'practice' ? 'Practice' : prettyDay(day)
    const beat = target != null && r.score > target
    const verdict = beat ? 'Beat it!' : r.score >= 180 ? 'A feast' : r.score >= 120 ? 'Well fed' : r.score >= 60 ? 'A snack' : 'Hungry tonight'
    const row = (what, n, cls = '') => `<div class="${cls}"><span>${what}</span><span>${n}</span></div>`
    const two = back.held?.sandwiches || 0
    html = `<p class="kicker">${kick} · sunset</p><h2>${verdict}</h2>
${best ? `<p class="best">Your best garden yet! It was ${best.was}.</p>` : ''}
<div class="ledger">${row(cap(field.food.kind) + ' crumbs', r.crumbs - two * 2)}${field.picnic ? row(`Sandwich crumbs, ${two} at 2 each`, two * 2) : ''}${row('Knocked away by the beetle', r.lost)}<div class="sum"><span>Score</span><span><span class="unseen">${r.score}</span><span id="tally" aria-hidden="true">${added()}</span></span></div>${
      retry && counted?.done ? row('Your counted afternoon', counted.score) : ''
    }${target != null ? row('To beat', target) : ''}</div>
<div id="why">${whyHTML()}</div>${mode === 'daily' ? nextMachine('ant-trail', day, { today }) + board.line(day) : ''}`
    controls = `<div class="row">${btn('share', 'Share', 'primary', 'share')}${btn('picture', 'Picture', '', 'image')}</div><div class="row">${btn('watchmine', 'Watch', '', 'eye')}${btn('retry', 'Try again', '', 'retry')}</div>`
    if (mode === 'practice') controls += btn('newpractice', 'New garden', '', 'next')
    else if (shared) controls += btn('watchshared', 'Watch their ants', '', 'eye')
    note = mode === 'daily' ? `<span>A new garden at midnight. ${retry ? 'Only your first try counts.' : ''}</span>` : ''
  }
  if ($('#call').innerHTML !== html) $('#call').innerHTML = html
  // The buttons are drawn afresh, so whoever's on one with the keyboard stays on it.
  const { act, v } = $('#controls').contains(document.activeElement) ? document.activeElement.dataset : {}
  // If nothing's changed they stay put: one of them may be halfway through a click.
  if (controls !== shownControls) $('#controls').innerHTML = shownControls = controls
  if (act) ($(`#controls [data-act="${act}"]${v ? `[data-v="${v}"]` : ''}:not(:disabled)`) || (phase === 'plan' ? canvas : $('#controls .btn:not(:disabled)')))?.focus({ preventScroll: true })
  $('#note').innerHTML = note
  $('#note').hidden = !note
}

// What held them up, and what would have done better: tried out behind the
// scenes once the crumbs are added up.
function whyHTML() {
  const { held, better, done } = back
  if (!held) return '<p class="lede">Hearing how it went…</p>'
  const spent = [['queue', 'Queueing'], ['grass', 'In grass'], ['beetle', 'Bowled over'], ['astray', 'Lost']].map(([k, name]) => [k, name, held[k]])
  spent.unshift(['walk', 'Walking', Math.max(0, 1 - spent.reduce((n, s) => n + s[2], 0))])
  const shown = spent.filter((s) => s[2] >= 0.015)
  return `<div class="hours" aria-hidden="true">${shown.map(([k, , v]) => `<i class="${k}" style="flex-grow:${v}"></i>`).join('')}</div>
<div class="legend spent">${shown.map(([k, name, v]) => `<span><i class="${k}"></i>${name} ${Math.round(v * 100)}%</span>`).join('')}</div>
<p class="lede">${heldUp(field, held, result)}</p>
${
  better
    ? `<p class="tip"><b>${better.score - result.score} more?</b> ${esc(wayRound(field, better))}: we tried it, and it brings in ${better.score}.${done ? ` <button type="button" class="link" data-act="ghost" aria-pressed="${!!ghost}">${ghost ? 'Hide it' : 'Show me'}</button>` : ''}</p>`
    : done
      ? `<p class="tip"><b>Hard to beat.</b> We tried a few other ways round, and none did better.</p>`
      : '<p class="tip">Trying a few other ways round…</p>'
}`
}
function renderWhy() {
  const el = $('#why')
  if (el && back) {
    const held = el.contains(document.activeElement)
    el.innerHTML = whyHTML()
    if (held) el.querySelector('button')?.focus({ preventScroll: true })
  }
  if (field.picnic && back?.held) renderPanel()
}

// The forecast for the trails as drawn, or what they still need.
function forecastHTML() {
  const { step, error } = planned()
  const d = drafts[editing]
  if (!d.length && !(step && colony.rained)) return ''
  let list
  if (!step) list = [{ kind: 'todo', text: error }]
  else if (!outlook()) list = [{ kind: 'todo', text: 'Asking the ants…' }]
  else list = inWords(field, guess.w, outlook(), guess.marks[guess.w], colony.rained).slice(0, 3)
  return `<ul class="says">${list.map((l) => `<li class="${l.kind}">${esc(l.text)}</li>`).join('')}</ul>`
}

// ---------- sharing, sheets, toasts ----------

// The run as a picture, to save or share: the map as it ended, framed.
let picturing = false
async function showPicture() {
  if (picturing || !result) return
  picturing = true
  const pic = await makePicture({
    source: canvas,
    title: ['Ant ', 'Trail'],
    accent: '#ff9fb2',
    logo: 'ant-trail',
    heading: (mode === 'daily' ? 'Garden of ' + prettyDay(day) : 'Practice garden'),
    score: result.score,
    unit: 'CRUMBS',
    detail: [result.crumbs + ' crumbs home', result.lost ? result.lost + ' lost to the beetle' : 'None lost'],
    file: 'ant-trail-' + (mode === 'daily' ? day : 'practice-' + seedId) + '.png',
    alt: 'The garden with your ant trail, and ' + result.score + ' crumbs home.',
    text: 'Ant Trail · ' + (mode === 'daily' ? prettyDay(day) : 'Practice'),
  }).catch(() => null)
  picturing = false
  if (!pic) return toast('Could not draw the picture.')
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>The garden, framed</h2>${pic.img}`, pic.buttons(btn('close', 'Close')))
}

function shareRun() {
  const base = location.origin + location.pathname
  const code = encodeSteps(steps)
  const check = play(field, decodeSteps(code) || [])
  const url = base + (mode === 'daily' ? '#day/' + day : '#practice/' + seedId) + '/' + result.score + (check?.score === result.score ? '/' + code : '')
  const text = shareText({ title: mode === 'daily' ? prettyDay(day) : 'Practice', crumbs: result.crumbs, lost: result.lost, kind: field.food.kind, url })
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
// Back to the garden, so the arrow keys draw without hunting for it first.
sheet.addEventListener('close', () => {
  if (document.activeElement === document.body) canvas.focus({ preventScroll: true })
})

const KEYS = '<p><b>Keys.</b> With the garden selected, the arrows move the pen (Shift for a pixel at a time). Space starts the trail and puts in each bend; get to the far end and press Space there to finish. Backspace takes back a bend, Delete clears the lot, T swaps trails after the rain, and Enter sends the ants.</p>'
function help() {
  write('ant-trail:seen-help', true)
  open(howTo(STEPS, `<p><b>Feed the nest.</b> Forty ants live in the mound at the bottom of the garden, and there’s something tasty at the top. Carry home as many crumbs as you can before sunset.</p>
<p><b>Two trails.</b> The garden pauses when the first ant reaches the food, so you can lay the trail home. Ants carry a crumb back, then head out again.</p>
<p><b>Before you send them,</b> the ants tell you how it’ll go: when the first one arrives, where they’ll queue, and where they’d get stuck. Anything your trail runs into shows red.</p>
<p><b>Traffic.</b> Ants slow down behind other ants, and slow right down for ants coming the other way. Grass is slow going.</p>
<p><b>The beetle</b> walks to and fro on its beat. Any ant it meets is bowled over and drops its crumb.</p>
<p><b>Rain.</b> A shower comes partway through and leaves new puddles. The garden pauses so you can fix either trail.</p>
<p><b>Daily.</b> Everyone gets the same garden each day, and only your first try counts. Practice gardens never run out.</p>
${KEYS}`))
  playSteps($('#sheet-body'), STEPS)
}

function stats() {
  const past = pastDays()
  const best = past.reduce((n, p) => Math.max(n, p.score), 0)
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>Your record</h2>
<div class="stats"><div><strong>${past.length}</strong><span>Days</span></div><div><strong>${streak(
    past.map((p) => p.day),
    today,
  )}</strong><span>Streak</span></div><div><strong>${best}</strong><span>Best</span></div></div>
${
  past.length
    ? '<div class="ledger">' +
      past
        .slice(0, 7)
        .map((p) => `<div><span>${prettyDay(p.day)}${p.lost ? ' · ' + p.lost + ' lost' : ''}</span><span>${p.score}</span></div>`)
        .join('') +
      '</div>'
    : '<p>Finish a day’s garden to start your record.</p>'
}`)
}

function toast(text) {
  const el = $('#toast')
  el.textContent = text
  el.hidden = false
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => (el.hidden = true), 2800)
}

const pressSound = soundButton($('nav [data-act=sound]'), { cue: () => sound('tick'), old: 'ant-trail:sound' })

// ---------- actions ----------

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]')
  if (!b) return
  unlock()
  switch (b.dataset.act) {
    case 'go':
      return go()
    case 'edit':
      return editTrail(Number(b.dataset.v))
    case 'undo':
      return undo()
    case 'clear':
      return clearDraft()
    case 'speed':
      speed = Number(b.dataset.v)
      speedPicked = true
      return renderPanel()
    case 'skip':
      return skipToPause()
    case 'skipintro':
      return toPlan({ quiet: true })
    case 'picture':
      return showPicture()
    case 'share':
      return shareRun()
    case 'watchmine':
      return watch({ steps }, 'Your ants')
    case 'watchshared':
      return shared && watch(shared, 'Their ants')
    case 'stopwatch':
      return stopWatching()
    case 'retry':
      retry = mode === 'daily'
      resetEffects()
      back = ghost = best = notice = null
      reset()
      return toPlan({ quiet: true })
    case 'ghost':
      ghost = ghost ? null : back.better.steps.slice(0, 2)
      dirty = true
      renderWhy()
      if (ghost) canvas.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' })
      return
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
  if (sheet.open || e.target.closest?.('input, textarea')) return
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && phase === 'plan') {
    e.preventDefault()
    undo()
  } else if (e.key === 'Enter' && phase === 'plan' && !e.target.closest?.('a, button')) {
    e.preventDefault()
    // Still held from the last button: that's not a yes to these trails.
    if (!e.repeat) go()
  } else if (isArrow(e.key) && phase === 'plan' && document.activeElement === document.body) {
    canvas.focus({ preventScroll: true })
    penKey(e)
  }
})

function tick() {
  const ms = msToMidnight()
  const h = Math.floor(ms / 3600000),
    m = Math.floor((ms % 3600000) / 60000)
  $('#reset').textContent = 'New garden in ' + (h ? h + 'h ' : '') + m + 'm'
  if (dayOf() !== today && mode === 'daily' && day === today && phase !== 'run') load()
}

// A run picked on the hi-score board loads like a friend's link, then plays.
function loadAndWatch() {
  load()
  const who = takeWatch()
  if (who && shared) watch(shared, who + "'s ants")
}
const board = makeBoard({ game: 'ant-trail', onChange: () => phase === 'done' && renderPanel(), empty: 'Nobody has fed today’s colony yet.' })

listenForNext()
window.addEventListener('hashchange', loadAndWatch)
$('#to-arcade').innerHTML = icon('arcade', 20)
$('nav [data-act=help]').innerHTML = icon('help', 20)
$('nav [data-act=stats]').innerHTML = icon('stats', 20)
loadAndWatch()
tick()
setInterval(tick, 30000)
requestAnimationFrame(frame)

const poweringOn = document.documentElement.classList.contains('crt-on') && !reduced
if (!read('ant-trail:seen-help')) {
  if (poweringOn) setTimeout(() => sheet.open || help(), 1150)
  else help()
}

// For tests and the curious.
window.__ants = {
  state: () => ({ phase, mode, day, tick: colony.tick, steps: steps.length, editing, allowed: allowed.slice(), drafts: drafts.map((d) => d.length), crumbs: colony.crumbs, lost: colony.lost, rained: colony.rained, score: result?.score ?? null }),
  field: () => field,
  colony: () => colony,
}
