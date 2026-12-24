// Snowplow: game flow, panels, input, saving and sharing.
import { makeTown, edgeEnds, horizontal, NX, NY, EDGES, DIR_NAMES, nodeXY, edgeBetween, dirBetween, neighbour, streetName } from './town.js'
import { cloneRun, move, blocked, drive, simulate, scoreRun, quickest, clock, END, HOME_POINTS, EARLY_POINTS, BUS_POINTS, RESCUE_POINTS, WAIT, unheard } from './plow.js'
import { encodeRoute, decodeRoute } from './codec.js'
import { shifts, busNeeds, reachesGas, keepTo, couldHave, gainOf, rescueNow } from './plan.js'
import { working } from './solver.js'
import { lotXY } from './paint.js'
import { scenery, draw, newEffects, updateEffects, resetEffects, plowAt, floatText, burst, center } from './render.js'
import { STEPS, RULES } from './howto.js'
import { AW, AH, ctx2d, clamp } from './pixel.js'
import { dayOf, parseHash, prettyDay, msToMidnight, randomId } from './rng.js'
import { read, write, keyFor, validSave, finishedSave, history as pastNights, streak, emojiMap, shareText, share } from './store.js'
import { sound, unlock, scrape, whoosh } from './audio.js'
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
  flake: ['....#....', '.#..#..#.', '..#.#.#..', '...###...', '#########', '...###...', '..#.#.#..', '.#..#..#.', '....#....'],
  bus: ['.#######.', '#########', '#.#.#.#.#', '#.#.#.#.#', '#########', '#########', '#########', '.##...##.', '.##...##.'],
  home: ['....#....', '...###...', '..#####..', '.#######.', '#########', '.##...##.', '.##.#.##.', '.##.#.##.', '.#######.'],
  clock: ['..#####..', '.#..#..#.', '#...#...#', '#...#...#', '#...###.#', '#.......#', '#.......#', '.#.....#.', '..#####..'],
  fuel: ['.####....', '.#..#.##.', '.#..#..#.', '.####..#.', '.####.#..', '.####.#..', '.####.#..', '.#####...', '#######..'],
}
ICONS.retry = ICONS.replay.map((row) => [...row].reverse().join(''))
ICONS.radio = ['.......#.', '.......#.', '.#######.', '.#.....#.', '.#######.', '.#.#.#.#.', '.##.#.##.', '.#.#.#.#.', '.#######.']
ICONS.image = ['.........', '#########', '#.......#', '#.....#.#', '#...#...#', '#..###..#', '#.#####.#', '#########', '.........']
ICONS.back = ICONS.next.map((row) => [...row].reverse().join(''))
const iconPaths = {}
for (const [name, rows] of Object.entries(ICONS))
  iconPaths[name] = rows.flatMap((row, y) => [...row].map((c, x) => (c === '#' ? `M${x} ${y}h1v1h-1z` : ''))).join('')
const icon = (name, size = 18) =>
  `<svg class="ico" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 9 9" shape-rendering="crispEdges"><path fill="currentColor" d="${iconPaths[name]}"/></svg>`
const btn = (act, label, cls = '', ico = '', attrs = '') =>
  `<button type="button" class="btn ${cls}" data-act="${act}" ${attrs}>${ico ? icon(ico) : ''}${label}</button>`
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

const STORMS = { easing: 'Snow easing off', building: 'Snow getting heavier', steady: 'Steady snow', squalls: 'Snow squalls' }
const MIN_PER_SEC = 6 // minutes of night per second at 1x

// ---------- state ----------

let mode = 'daily',
  today = dayOf(),
  day = today,
  seedId = null,
  target = null,
  shared = null // a friend's run from the link: { route, result }
let full = null, // the town with the depot's call in it
  heard = true, // whether you've had the call, or there isn't one
  sent = [], // what had been driven when it came: that much can't be redrawn
  town = null, // the town as you know it: no call until you've heard it
  art = null // the town, painted
const fx = newEffects()
let phase = 'intro' // intro · plan · drive · bus · done
let route = [],
  plan = null, // the planned route, driven: { run, stop, why }
  undos = []
let result = null,
  shown = null, // the run on screen while driving: { run, res }
  watching = null, // { back: { phase, T } } while replaying
  T = 0,
  speed = 2,
  speedPicked = false,
  busAnim = null,
  introLeft = 0
let counted = null, // daily: the save of the first finished run
  retry = false
let first = null // the drive up to the call: { sent, until }
let cursor = null,
  ghost = null,
  drawing = null,
  chipFor = 0 // seconds left of the clock tag by the plow
let shakes = [0, 0, 0] // seconds left of each early tag's shudder
let crew = null // the night crew's route here: { town, work, res }
let lastFrame = performance.now(),
  lastDraw = 0,
  dirty = true

const planning = () => phase === 'plan'
const head = () => plan.run.at
const known = () => (heard ? full : unheard(full))
// Standing still for the call is in the route but isn't one of its streets.
const streets = (r) => r.filter((d) => d !== WAIT).length
// Where in the route its first k streets end.
const upTo = (k) => (route.includes(WAIT) && k >= route.indexOf(WAIT) ? k + 1 : k)

// ---------- the town ----------

function load() {
  today = dayOf()
  const h = parseHash(location.hash, today)
  mode = h.mode
  day = h.day
  target = h.target
  seedId = h.mode === 'practice' ? h.id || randomId() : null
  if (h.mode === 'practice' && !h.id) history.replaceState(null, '', '#practice/' + seedId)
  full = makeTown(mode === 'daily' ? day : 'practice:' + seedId)
  heard = !full.call
  sent = []
  town = known()
  art = scenery(town)
  crew = null
  resetEffects(fx)
  shared = null
  if (h.digs) {
    const r = decodeRoute(h.digs)
    const res = r && simulate(full, r)
    if (res && (target == null || res.score === target)) shared = { route: r, result: res }
    if (res && target == null) target = res.score
  }
  retry = false
  watching = null
  busAnim = null
  counted = mode === 'daily' ? read(keyFor(day)) : null
  if (counted && !validSave(counted)) counted = null
  setRoute([])
  undos = []
  if (counted?.done && counted.route) {
    const res = simulate(full, counted.route)
    if (res) hear()
    if (res) return showDone(res, counted.route, { quiet: true })
    counted = null
  }
  // Left after the call came: it's still 5:30, and what was driven stays driven.
  if (!heard && counted?.sent && drive(full, counted.sent).why == null) {
    hear(counted.sent)
    const d = drive(full, counted.draft ?? [])
    const kept = (counted.draft ?? []).slice(0, d.stop)
    setRoute(sent.every((x, i) => x === kept[i]) ? kept : sent.slice())
    return toPlan()
  }
  if (counted?.draft) {
    const d = drive(town, counted.draft)
    setRoute(counted.draft.slice(0, d.stop))
  }
  startIntro()
}

function setRoute(r) {
  route = r
  plan = drive(town, route)
  dirty = true
}

// From here on the call is part of the town.
function hear(driven = []) {
  heard = true
  sent = driven.slice()
  town = full
}

function startIntro() {
  phase = 'intro'
  T = 0
  introLeft = reduced ? 0 : 2.2
  ghost = null
  if (!introLeft) return toPlan()
  whoosh()
  render()
}

function toPlan() {
  phase = 'plan'
  T = 0
  introLeft = 0
  render()
}

// ---------- the route ----------

const REASONS = {
  fuel: 'Out of fuel. Pass the gas station to fill up.',
  time: 'That runs past 7:00. The bus leaves then.',
  long: 'That’s as long as a route can be.',
  closed: 'That street’s closed.',
  edge: '',
  tree: 'There’s a tree down across that street.',
}

// Drive one more street, or say why not.
function step(d, stroke = {}) {
  const why = blocked(town, plan.run, d)
  if (why) {
    // Once a stroke is enough to be told.
    if (REASONS[why] && !stroke.warned) {
      stroke.warned = true
      sound('nope')
      toast(REASONS[why])
    }
    return false
  }
  route.push(d)
  move(town, plan.run, d)
  plan.run.lanes = null
  sound('step')
  dirty = true
  return true
}

function retract() {
  if (route.length <= sent.length) return false
  setRoute(route.slice(0, -1))
  return true
}

// Extend the route to a node by the quickest way there.
function extendTo(n, stroke) {
  if (n === head()) return
  const dirs = quickest(town, plan.run, n)
  if (!dirs) return
  for (const d of dirs) {
    const why = blocked(town, plan.run, d)
    if (why) {
      if (!stroke.warned && REASONS[why]) {
        stroke.warned = true
        sound('nope')
        toast(REASONS[why])
      }
      return
    }
    route.push(d)
    move(town, plan.run, d)
  }
  plan.run.lanes = null
  sound('step')
  dirty = true
}

function changed(before) {
  if (before.length === route.length && before.every((d, i) => d === route[i])) return
  undos.push(before)
  if (undos.length > 80) undos.shift()
  saveDraft()
  ghost = null
  chipFor = 1.6
  render()
}

function undo() {
  if (!undos.length) return
  setRoute(undos.pop())
  saveDraft()
  sound('undo')
  ghost = null
  render()
}

function stepBack() {
  const before = route.slice()
  if (retract()) {
    sound('undo')
    changed(before)
  }
}

function clearRoute() {
  if (route.length <= sent.length) return
  const before = route.slice()
  setRoute(sent.slice())
  sound('undo')
  changed(before)
}

function saveDraft() {
  if (mode === 'daily' && !retry && !counted?.done && !finishedSave(day)) write(keyFor(day), sent.length ? { draft: route, sent } : { draft: route })
}

// Art pixel under the pointer, and the intersection near it.
function artXY(e) {
  const r = canvas.getBoundingClientRect()
  return [((e.clientX - r.left) / r.width) * AW, ((e.clientY - r.top) / r.height) * AH]
}
function nodeNear([x, y], reach) {
  const i = clamp(Math.round((x - 24) / 32), 0, NX - 1),
    j = clamp(Math.round((y - 24) / 32), 0, NY - 1)
  const [nx, ny] = nodeXY(j * NX + i)
  return Math.max(Math.abs(x - nx), Math.abs(y - ny)) <= reach ? j * NX + i : null
}

canvas.addEventListener('pointerdown', (e) => {
  unlock()
  if (!planning() || e.button !== 0 || drawing) return
  const xy = artXY(e)
  const n = nodeNear(xy, 16)
  if (n == null) return
  canvas.setPointerCapture(e.pointerId)
  drawing = { id: e.pointerId, before: route.slice(), last: n, xy, from: cloneRun(plan.run) }
  // A corner the line already goes through is either a tap (drive there) or the
  // start of a drag that picks the line up from there. Wait and see.
  const back = n === head() ? -1 : keepTo(plan.run, n, town.depot)
  // What's already been driven can't be picked up.
  const keep = back >= streets(sent) ? back : -1
  if (keep >= 0) drawing.grab = keep
  else extendTo(n, drawing)
  cursor = keep >= 0 ? n : null
  ghost = null
  dirty = true
  e.preventDefault()
})
function followPointer(e) {
  if (!planning()) return
  const xy = artXY(e)
  if (!drawing) {
    const n = e.pointerType === 'mouse' ? nodeNear(xy, 13) : null
    if (n !== cursor) {
      cursor = n
      ghost = n != null && n !== head() ? ghostTo(n) : null
      dirty = true
    }
    return
  }
  if (e.pointerId !== drawing.id) return
  // A quick finger skips corners between two events: go over the ground it covered.
  const [x0, y0] = drawing.xy
  const far = Math.max(1, Math.ceil(Math.max(Math.abs(xy[0] - x0), Math.abs(xy[1] - y0)) / 4))
  for (let k = 1; k <= far; k++) drawOver([x0 + ((xy[0] - x0) * k) / far, y0 + ((xy[1] - y0) * k) / far])
  drawing.xy = xy
}
canvas.addEventListener('pointermove', followPointer)
function drawOver(xy) {
  const n = nodeNear(xy, 10)
  if (n == null || n === drawing.last) return
  drawing.last = n
  if (drawing.grab != null) {
    // Picked up partway along: the line goes on from there.
    const cut = streets(route) - drawing.grab
    setRoute(route.slice(0, upTo(drawing.grab)))
    drawing.grab = null
    drawing.from = cloneRun(plan.run)
    cursor = null
    if (cut > 1) toast('Picked up your line at ' + clock(plan.run.t) + '. Undo puts it back.')
  }
  const moves = plan.run.moves
  const d = dirBetween(head(), n)
  if (moves.length && route.length > sent.length && n === moves[moves.length - 1].from) {
    // Dragging back along the last street takes it back off the route.
    retract()
    sound('undo')
  } else if (n === head()) return
  else if (d >= 0) step(d, drawing)
  else extendTo(n, drawing)
  renderMeters()
  renderRibbon()
}
function endStroke(tapped) {
  if (!drawing) return
  const { before, grab, last } = drawing
  if (grab != null && tapped) extendTo(last, drawing)
  drawing = null
  cursor = null
  dirty = true
  changed(before)
}
const liftPointer = (e) => drawing?.id === e.pointerId && endStroke(true)
canvas.addEventListener('pointerup', liftPointer)
canvas.addEventListener('pointercancel', (e) => drawing?.id === e.pointerId && endStroke(false))
// Chrome drops the map's hold on the mouse once the right button's been pressed
// too. Follow it wherever it goes, or letting go off the map is never heard.
window.addEventListener('pointermove', (e) => drawing?.id === e.pointerId && e.target !== canvas && followPointer(e))
window.addEventListener('pointerup', (e) => e.target !== canvas && liftPointer(e))
canvas.addEventListener('pointerleave', () => {
  if (drawing) return
  cursor = null
  ghost = null
  dirty = true
})

// A pale preview of the quickest way from the plow to a corner: when it gets
// there, and what the streets on the way are worth.
function ghostTo(n) {
  const dirs = quickest(town, plan.run, n)
  if (!dirs) return null
  const run = cloneRun(plan.run)
  const nodes = [run.at]
  let bad = null
  for (const d of dirs) {
    bad = blocked(town, run, d)
    if (bad) break
    move(town, run, d)
    nodes.push(run.at)
  }
  const gain = gainOf(town, plan.run, run)
  return { nodes, text: clock(run.t), note: bad === 'fuel' ? 'NO FUEL' : bad ? 'TOO LATE' : gain ? '+' + gain : '', bad: !!bad }
}

// Keyboard: arrows drive a street, Backspace takes one back.
const ARROWS = { ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3 }
function planKey(e) {
  if (e.key in ARROWS) {
    const before = route.slice()
    const d = ARROWS[e.key]
    const from = head()
    if (step(d)) say(`${DIR_NAMES[d]} on ${streetName(edgeBetween(from, neighbour(from, d)))}. ${clock(plan.run.t)}, ${plan.run.fuel} fuel, ${scoreRun(town, plan.run).score} points.`)
    changed(before)
  } else if (e.key === 'Backspace') {
    stepBack()
    say(`One street back. ${clock(plan.run.t)}, ${plan.run.fuel} fuel.`)
  } else return
  e.preventDefault()
}
function say(text) {
  $('#say').textContent = text
}

// ---------- driving ----------

// Only the first run of a day counts, so ask before a half-made plan is spent.
function unfinished() {
  if (mode !== 'daily' || retry || counted?.done) return ''
  const { left } = busNeeds(town, plan.run)
  const minutes = END - plan.run.t
  if (left.length) return `The bus can’t get to school yet: ${left.length} street${left.length === 1 ? '' : 's'} on its way ${left.length === 1 ? 'is' : 'are'} still snowed in. Getting it through is worth ${BUS_POINTS} points.`
  if (minutes >= 24 && plan.run.fuel >= 3) return `Your route’s done by ${clock(plan.run.t)}. There’s time to clear more streets before 7:00.`
  return ''
}
// Whether this run is the one that counts. If another tab got there first,
// that run stands and this one's for fun.
function firstToFinish() {
  if (mode !== 'daily' || retry || counted?.done) return false
  const first = finishedSave(day)
  if (!first) return true
  counted = first
  retry = true
  return false
}
function go(sure = false) {
  if (!planning() || drawing) return // Enter, with the line still in hand
  unlock()
  if (!route.length) {
    sound('nope')
    toast('Draw a route first: drag from the plow along the streets.')
    return
  }
  if (!heard) return setOff()
  const why = sure !== true && unfinished()
  if (why) return open(`<h2 id="sheet-title" tabindex="-1" autofocus>Set off already?</h2><p>${why}</p><p>Only your first run of the day counts.</p>`, btn('close', 'Keep planning', 'primary') + btn('sure', 'Set off'))
  // A wait with nothing driven after it was no wait at all.
  if (route[route.length - 1] === WAIT) setRoute(route.slice(0, -1))
  const res = simulate(town, route)
  if (!res) return
  result = res
  if (firstToFinish()) {
    counted = { route: route.slice(), done: true, score: res.score, homes: res.homes, of: res.of, bus: res.bus.onTime, early: res.earlyCount }
    write(keyFor(day), counted)
  }
  sound('go')
  // After the call, the night picks up from where the plow was standing.
  startDrive(res, sent.length ? drive(town, sent).run.t : 0)
}

// The first half of the night. Nobody knows yet, but the depot is going to
// call: the plow hears it at the first corner after 5:30, and the rest of the
// route can be drawn again from there.
function setOff() {
  firstToFinish()
  const before = route.slice(0, plan.run.moves.filter((m) => m.t0 < full.call.at).length)
  if (drive(town, before).run.t < full.call.at) before.push(WAIT)
  // Saved as sent already, so opening the page again doesn't get the night back.
  if (mode === 'daily' && !retry && !counted?.done) write(keyFor(day), { draft: route, sent: before })
  first = { sent: before, until: drive(full, before).run.t }
  sound('go')
  startDrive({ ...scoreRun(town, plan.run), run: plan.run })
}
function theCall() {
  const drawn = route
  hear(first.sent)
  first = null
  const d = drive(town, drawn)
  // The old line stays as far as it can still be driven, to change or keep.
  setRoute(sent.includes(WAIT) ? sent.slice() : drawn.slice(0, d.stop))
  undos = []
  phase = 'plan'
  T = 0
  shown = null
  resetEffects(fx)
  saveDraft()
  sound('radio')
  render()
  showMap()
  const { title, text } = callWords()
  say(title + '. ' + text)
}

// A street and the one it meets, so it can be found on the map.
function whereabouts(e) {
  const [a] = edgeEnds(e)
  const flat = horizontal(e)
  for (const d of flat ? [0, 2] : [1, 3]) if (neighbour(a, d) >= 0) return streetName(e) + ' at ' + streetName(edgeBetween(a, neighbour(a, d)))
}
function callWords() {
  const c = full.call
  if (c.kind === 'tree') return { title: 'A tree’s come down', text: `It’s across ${whereabouts(c.edge)}, and it’s staying there till morning. Neither you nor the bus can get past.` }
  const x = rescueNow(full, drive(full, sent).run)
  if (x.state === 'ok') return { title: 'The hospital’s calling', text: `An ambulance needs ${whereabouts(c.edge)}, and you’ve opened it already: +${RESCUE_POINTS}.` }
  return { title: 'The hospital’s calling', text: `An ambulance needs ${whereabouts(c.edge)} open by ${clock(c.by)}, for ${RESCUE_POINTS} points.` }
}

function startDrive(res, from = 0) {
  if (watching) town = full
  shown = { run: res.run, res }
  resetEffects(fx)
  shakes = [0, 0, 0]
  phase = 'drive'
  T = from
  callCrew()
  busAnim = null
  ghost = null
  cursor = null
  if (!speedPicked) speed = 2
  render()
  showMap()
}

// Buttons further down the page start things on the map: bring it back in sight.
function showMap() {
  if (canvas.getBoundingClientRect().top < 0) scrollTo(0, 0)
}

function startBus() {
  const bus = shown.res.bus
  phase = 'bus'
  T = Math.max(T, END)
  busAnim = { path: bus.path, k: 0, onTime: bus.onTime, end: bus.onTime ? bus.path.length - 1 : (bus.stuckAt ?? 0) + 0.35, wait: 0 }
  sound('horn')
  render()
}

function finishBus() {
  if (watching) return stopWatching()
  showDone(result, route)
}

function showDone(res, r, { quiet = false } = {}) {
  result = res
  setRoute(r.slice())
  shown = { run: res.run, res }
  phase = 'done'
  T = Math.max(END, res.end)
  busAnim = res.bus.onTime ? { path: res.bus.path, k: res.bus.path.length - 1, onTime: true, end: res.bus.path.length - 1, wait: 0 } : null
  if (!res.bus.onTime) {
    const b = res.bus
    busAnim = { path: b.path, k: (b.stuckAt ?? 0) + 0.35, onTime: false, end: (b.stuckAt ?? 0) + 0.35, wait: 9 }
  }
  if (!quiet) sound(bestYet() ? 'best' : res.bus.onTime && res.homes / res.of >= 0.4 ? 'good' : res.bus.onTime ? 'okay' : 'bad')
  callCrew()
  render()
  if (mode === 'daily' && counted?.done) board.finished(day, encodeRoute(counted.route))
}

// Whether the counted run beats every daily before it. The first ever has nothing to beat.
function bestYet() {
  if (mode !== 'daily' || retry || !counted?.done) return false
  const others = pastNights().filter((p) => p.day !== day)
  return others.length > 0 && counted.score > Math.max(...others.map((p) => p.score))
}

// The night crew takes the same town on while you watch, a few milliseconds at a
// time, so the results can say how your night compares.
const CREW_TRIES = 6
function callCrew() {
  if (crew?.town === full) return
  const mine = (crew = { town: full, res: null })
  const work = working(full, { tries: CREW_TRIES })
  const go = () => {
    if (crew !== mine) return
    const stop = Date.now() + 5
    while (Date.now() < stop) {
      const { done, value } = work.next()
      if (!done) continue
      mine.res = value
      return void (phase === 'done' && renderPanel())
    }
    setTimeout(go, 12)
  }
  go()
}

// Things that happen as the clock passes them: streets cleared, homes dug
// out, early shifts made or missed, fuel stops.
function events(before, now) {
  const run = shown.run
  const call = town.call
  if (call && call.at > before && call.at <= now) {
    const [x, y] = call.kind === 'tree' ? middle(call.edge) : tagAt(call.lot)
    floatText(fx, x, y - 14, call.kind === 'tree' ? 'TREE DOWN' : 'AMBULANCE', '#ff9a8a', true)
    sound('radio')
  }
  if (call?.kind === 'rescue') {
    const at = run.firstAt[call.edge]
    const [x, y] = tagAt(call.lot)
    // Open before anyone asked counts from when they do.
    const when = at < 0 || at > call.by ? call.by : Math.max(at, call.at + 1)
    if (when > before && when <= now) {
      const ok = at >= 0 && at <= call.by
      floatText(fx, x, y - 14, ok ? '+' + RESCUE_POINTS : 'TOO LATE', ok ? '#7cf5c4' : '#ff9a8a', ok)
      if (ok && !reduced) burst(fx, x, y, ['#ff6a5a', '#ffffff', '#7cf5c4'], 24)
      sound(ok ? 'early' : 'nope')
    }
  }
  for (const m of run.moves) {
    if (m.t1 > before && m.t1 <= now) {
      if (m.fresh) {
        scrape()
        const homes = town.houses[m.e]
        const [x, y] = center(m.to),
          [fx0, fy0] = center(m.from)
        if (homes) {
          floatText(fx, (x + fx0) / 2, (y + fy0) / 2 - 8, '+' + homes * HOME_POINTS, '#ffe9a8')
          sound('home')
        }
        town.early.forEach((x, i) => {
          if (x.edge !== m.e) return
          const [px, py] = tagAt(x.lot)
          if (m.t1 > x.by) return void (shakes[i] = 0.5)
          floatText(fx, px, py - 14, '+' + EARLY_POINTS, '#7cf5c4', true)
          if (!reduced) burst(fx, px, py, ['#7cf5c4', '#ffd77a', '#ffffff'], 18)
          sound('early')
        })
      }
      if (m.refuel) {
        const [x, y] = center(m.to)
        floatText(fx, x, y - 20, 'FULL TANK', '#ffd24a')
        if (!reduced) burst(fx, x, y, ['#ffb52e', '#ffe98a'], 12, 26)
        sound('fuel')
      }
    }
  }
  town.early.forEach((x, i) => {
    if (x.by > before && x.by <= now && !(run.firstAt[x.edge] >= 0 && run.firstAt[x.edge] <= x.by)) {
      const [px, py] = tagAt(x.lot)
      floatText(fx, px, py - 14, 'TOO LATE', '#ff9a8a')
      shakes[i] = 0.7
      sound('nope')
    }
  })
}
function middle(e) {
  const [a, b] = edgeEnds(e).map(center)
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
}
// The middle of an early shift's tag.
function tagAt(lot) {
  const [x, y] = lotXY(lot)
  return [x + 5, y + ((lot & 3) < 2 ? 17 : -7)]
}

// ---------- the loop ----------

let panelTimer = 0
function frame(now) {
  requestAnimationFrame(frame)
  // Nothing much moves while there's a plan to think over: a dozen frames a
  // second will do, or none at all under a sheet or for someone who'd rather
  // nothing moved. Whatever's just been drawn or pressed shows at once.
  const lively = phase === 'drive' || phase === 'bus'
  if (!dirty && (sheet.open || now - lastDraw < (lively ? 0 : reduced && phase !== 'intro' && !(chipFor > 0) ? 400 : 80))) {
    if (sheet.open) lastFrame = now
    return
  }
  const dt = sheet.open ? 0 : Math.min(0.1, (now - lastFrame) / 1000)
  lastFrame = lastDraw = now
  dirty = false
  if (dt) turn(dt)
  const view = viewNow(reduced ? 0 : now / 1000)
  updateEffects(fx, dt, view)
  draw(g, view)
}
function turn(dt) {
  chipFor = Math.max(0, chipFor - dt)
  shakes = shakes.map((s) => Math.max(0, s - dt))
  if (phase === 'intro') {
    introLeft -= dt
    if (introLeft <= 0) toPlan()
  } else if (phase === 'drive') {
    const before = T
    const end = shown.run.t
    // Once the plow has finished, the clock hurries on to 7:00.
    T += dt * MIN_PER_SEC * (T >= end ? Math.max(8, speed * 4) : speed)
    if (first) T = Math.min(T, first.until)
    events(before, Math.min(T, END))
    if (first && T >= first.until) return theCall()
    if (T >= END) {
      T = END
      startBus()
    }
  } else if (phase === 'bus') {
    const b = busAnim
    if (b.k < b.end) b.k = Math.min(b.end, b.k + dt * 3.2 * Math.max(1, speed / 2))
    else {
      if (!b.wait) busArrives(b)
      b.wait += dt
      if (b.wait > 1.5) return finishBus()
    }
    T = Math.min(T + dt * 6, END + 20)
  }
  if (phase === 'drive' || phase === 'bus') {
    panelTimer -= dt
    if (panelTimer <= 0) {
      panelTimer = 0.25
      renderBoard()
      renderRibbon()
      renderCall()
      renderMeters()
    }
  }
}
function busArrives({ onTime, path, k }) {
  sound(onTime ? 'bell' : 'bad')
  const i = Math.min(Math.floor(k), Math.max(0, path.length - 2)),
    a = center(path[i]),
    b = center(path[Math.min(i + 1, path.length - 1)])
  const x = a[0] + (b[0] - a[0]) * (k - i),
    y = a[1] + (b[1] - a[1]) * (k - i)
  floatText(fx, x, y - 20, onTime ? '+' + BUS_POINTS : 'STUCK', onTime ? '#ffd24a' : '#ff9a8a', true)
  if (reduced) return
  if (onTime) burst(fx, x, y - 4, ['#ffd24a', '#7cf5c4', '#ff8fb0', '#8fd0ff', '#ffffff'], 40, 46)
  else burst(fx, x, y, ['#ffffff', '#c3d3f8'], 22, 26)
}

function viewNow(sec) {
  const driving = phase === 'drive' || phase === 'bus' || phase === 'done'
  const run = driving ? shown.run : plan.run
  // While planning, the town is shown as it'll be when the plow gets to the end
  // of the line: what's cleared, how deep the rest has got, how light it is.
  const at = driving ? T : phase === 'plan' ? run.t : 0
  const st = plowAt(town, run, at)
  st.fresh = st.cur >= 0 && run.moves[st.cur].fresh
  if (phase === 'intro') {
    // Rolling out of the depot.
    const k = clamp(1 - introLeft / 1.6, 0, 1)
    const [x, y] = center(town.depot)
    Object.assign(st, plowAt(town, { moves: [] }, 0), { pos: [x, y - 14 + 14 * k], d: 2 })
  }
  const early = shifts(town, run, driving ? Math.min(at, END) : at)
  let bus = null
  if (busAnim && (phase === 'bus' || phase === 'done')) {
    const p = busAnim.path
    const k = Math.min(busAnim.k, p.length - 1)
    const i = Math.min(Math.floor(k), Math.max(0, p.length - 2)),
      f = k - i
    const a = center(p[i]),
      b = center(p[Math.min(i + 1, p.length - 1)])
    bus = {
      pos: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f],
      d: p.length > 1 ? Math.max(0, dirBetween(p[i], p[Math.min(i + 1, p.length - 1)])) : 2,
      stuck: !busAnim.onTime && busAnim.k >= busAnim.end,
    }
  }
  const home = !!bus && busAnim.onTime && busAnim.k >= busAnim.end
  let label = null
  if (phase === 'intro') label = { text: '4:00 · ' + town.name.toUpperCase() }
  else if (phase === 'bus' || (phase === 'drive' && T >= shown.run.t && T > END - 30)) label = { text: '7:00 · BUS LEAVES', color: '#ffd24a' }
  else if (phase === 'done' && !shown.res.bus.onTime) label = { text: 'SNOW DAY!', color: '#ffd6cf', bg: '#7a2430' }
  else if (phase === 'done') label = { text: "SCHOOL'S OPEN", color: '#b9ffd0', bg: '#1b5a3a' }
  // The clock by the plow, while there's a line being drawn.
  let chip = null
  if (planning() && ghost) chip = { at: ghost.nodes[ghost.nodes.length - 1], ...ghost }
  else if (planning() && (chipFor > 0 || (drawing && drawing.grab == null)) && route.length) {
    const low = run.fuel <= 3 && run.at !== town.gas && END - run.t >= 10
    const gain = drawing ? gainOf(town, drawing.from, run) : 0
    chip = { at: run.at, text: clock(run.t), note: low ? 'FUEL ' + run.fuel : gain ? '+' + gain : '', bad: low && stranded(run) }
  }
  return {
    art,
    town,
    fx,
    T: at,
    now: sec,
    run,
    plow: st,
    showPlow: true,
    planning: !driving,
    shifts: early,
    hurry: phase === 'drive' ? town.early.map((x) => x.by - at < 15) : null,
    shake: reduced ? null : shakes.map((s) => s > 0),
    bus,
    schoolOpen: home,
    busNeed: planning() || (phase === 'done' && !shown.res.bus.onTime) ? busNeeds(town, run) : null,
    route: planning() || phase === 'drive' ? run : null,
    call: town.call && (!driving || at >= town.call.at) ? { ...town.call, ...(town.call.kind === 'rescue' ? { shift: rescueNow(town, run, driving ? Math.min(at, END) : at) } : {}) } : null,
    routeFrom: planning() ? streets(sent) : phase === 'drive' ? (st.cur >= 0 ? st.cur : at >= run.t ? run.moves.length : run.moves.findIndex((m) => m.t0 >= at)) : 0,
    head: planning() ? run.at : null,
    cursor: planning() ? cursor : null,
    cursorBad: !!ghost?.bad,
    ghost: planning() ? ghost : null,
    chip,
    label,
    overlays: true,
    reduced,
  }
}

// ---------- watching a run ----------

function watch(res, label) {
  watching = { back: { phase }, label }
  startDrive(res)
}

function stopWatching() {
  const back = watching.back
  watching = null
  if (back.phase === 'plan') {
    phase = 'plan'
    town = known()
    T = 0
    busAnim = null
    shown = null
    resetEffects(fx)
    return render()
  }
  showDone(result, route, { quiet: true })
}

// ---------- panels ----------

function render() {
  renderBar()
  renderRibbon()
  renderBoard()
  renderPanel()
  canvas.classList.toggle('locked', !planning())
  dirty = true
}

// Puts words on the page only when they've changed, and keeps the keyboard's
// place if the button it was on has been drawn again.
const said = new Map()
function put(sel, html) {
  if (said.get(sel) === html) return
  said.set(sel, html)
  const el = $(sel)
  const had = el.contains(document.activeElement) ? document.activeElement.dataset : null
  el.innerHTML = html
  if (!had?.act) return
  const same = el.querySelector(`[data-act="${had.act}"]${had.v ? `[data-v="${had.v}"]` : ''}`)
  ;(same || el.querySelector('button'))?.focus({ preventScroll: true })
}

function renderBar() {
  put('#day', icon('flake', 15) + (mode === 'daily' ? 'Snow of ' + prettyDay(day) : 'Practice town'))
  $('#challenge').textContent = target != null ? 'Beat ' + target + (result && phase === 'done' && result.score > target ? ' · done' : '') : ''
  put('#modes', mode === 'daily' ? btn('practice', 'Practice', 'small') : btn('daily', 'Today', 'small') + btn('newpractice', 'New town', 'small'))
}

function renderRibbon() {
  const t = phase === 'intro' ? 0 : phase === 'plan' ? plan.run.t : T
  $('#place').textContent = clock(Math.min(t, END + 20)) + ' · ' + town.name
  // How much salt is left, on a Salt Saturday, then the weather.
  const salt = phase === 'plan' ? plan.run.salt : phase === 'drive' ? town.salt - shown.run.moves.filter((m) => m.salted && m.t1 <= T).length : 0
  $('#clock').textContent = salt > 0 ? `Salt for ${salt} street${salt === 1 ? '' : 's'}` : STORMS[town.storm]
}

// The numbers for the board: from the plan while planning, from the clock while driving.
function tally() {
  if (phase === 'plan' || phase === 'intro') return { ...scoreRun(town, plan.run), live: false }
  const res = shown.res
  if (phase === 'done') return { ...res, live: false }
  const run = shown.run
  let homes = 0
  for (let e = 0; e < EDGES; e++) if (run.firstAt[e] >= 0 && run.firstAt[e] <= T) homes += town.houses[e]
  const early = town.early.map((x) => run.firstAt[x.edge] >= 0 && run.firstAt[x.edge] <= Math.min(T, x.by))
  const earlyCount = early.filter(Boolean).length
  const bus = phase === 'bus' && res.bus.onTime && busAnim.wait > 0
  const saved = T >= END - 0.01 || !town.call ? res.rescue : rescueNow(town, run, T)?.state === 'ok' && T >= town.call.at
  return { ...res, homes, early, earlyCount, score: homes * HOME_POINTS + earlyCount * EARLY_POINTS + (bus ? BUS_POINTS : 0) + (saved ? RESCUE_POINTS : 0), live: true }
}

// The depot's call, on the board once it's come.
function callRow() {
  const c = town.call
  const live = phase === 'drive' || phase === 'bus'
  if (!c || (live && T < c.at)) return ''
  if (c.kind === 'tree') return `<li><span class="lbl">Radio</span><span class="busstate stuck">${icon('radio', 14)} Tree down on ${streetName(c.edge)}</span></li>`
  const x = rescueNow(town, live ? shown.run : plan.run, live ? Math.min(T, END) : undefined)
  return `<li><span class="lbl">Ambulance</span><span class="busstate ${x.state === 'ok' ? 'ok' : x.state === 'wait' ? 'todo' : 'stuck'}">${icon('radio', 14)} ${streetName(c.edge)}, ${shiftText(x)}</span></li>`
}

const minutes = (n) => n + ' min'
// How an early shift is doing, in a few words.
function shiftText(x) {
  if (x.state === 'ok') return x.spare ? minutes(x.spare) + ' early' : 'just in time'
  if (x.state === 'late') return minutes(-x.spare) + ' late'
  if (x.state === 'gone') return phase === 'done' ? 'never got out' : 'too late now'
  return 'by ' + clock(x.by)
}
function shiftsNow() {
  const live = phase === 'plan' || phase === 'intro'
  const run = live ? plan.run : shown.run
  return shifts(town, run, live ? run.t : Math.min(T, END))
}

function renderBoard() {
  const s = tally()
  const pct = Math.round((s.homes / s.of) * 100)
  const people = shiftsNow()
    .map((x) => `<div class="shift ${x.state}"><b>${clock(x.by)}</b><span>${esc(x.job)}<small>${x.state === 'wait' ? streetName(x.edge) : shiftText(x)}</small></span></div>`)
    .join('')
  const known = phase !== 'drive' && phase !== 'bus'
  const left = known ? busNeeds(town, phase === 'done' ? shown.run : plan.run).left.length : 0
  const busText = !known ? 'Leaves at 7:00' : phase === 'done' ? (left ? 'Stuck in the snow' : 'Made it to school') : left ? `${left} street${left === 1 ? '' : 's'} still to clear` : 'Clear all the way'
  // The results say all of it, with the points.
  $('#board').hidden = phase === 'done'
  put(
    '#board',
    `<div class="board-head"><span>${esc(town.name)}</span><strong>${s.score}<small>pts</small></strong></div>
<ul>
<li><span class="lbl">Homes</span><span class="bar"><i style="width:${pct}%"></i></span><b>${s.homes}<small>/${s.of}</small></b></li>
<li><span class="lbl">Early shifts</span><div class="shifts">${people}</div></li>
${callRow()}<li><span class="lbl">School bus</span><span class="busstate ${!known ? '' : left ? (phase === 'done' ? 'stuck' : 'todo') : 'ok'}">${icon('bus', 14)} ${busText}</span></li>
</ul>`,
  )
}

// The clock and the tank: at the end of the line while planning, right now while driving.
function metersHtml() {
  const live = phase === 'drive' || phase === 'bus'
  const run = live ? shown.run : plan.run
  const t = live ? Math.min(T, END) : run.t
  let fuel = run.fuel
  if (live) {
    fuel = town.tank
    for (const m of run.moves) if (m.t1 <= T) fuel = m.fuel
  }
  const low = !live && stranded(run)
  const marks = shiftsNow()
    .map((x) => `<s class="${x.state}" style="left:${(x.by / END) * 100}%"></s>`)
    .join('')
  return `<div class="meter"><span>${icon('clock', 14)} ${live ? 'Time' : 'Done by'}</span><span class="bar time"><i style="width:${Math.round((t / END) * 100)}%"></i>${marks}</span><b>${clock(t)}</b></div>
<div class="meter ${low ? 'low' : ''}"><span>${icon('fuel', 14)} Fuel</span><span class="blocks">${'<i class="on"></i>'.repeat(fuel)}${'<i></i>'.repeat(town.tank - fuel)}</span><b>${fuel}</b></div>`
}
function renderMeters() {
  if ($('#call .meters')) put('#call .meters', metersHtml())
}

const speedRow = () =>
  `<div class="row speeds" role="group" aria-label="Speed">${[1, 2, 4]
    .map((v) => btn('speed', v + '×', 'small', '', `data-v="${v}" aria-pressed="${speed === v}"`))
    .join('')}${btn('skip', 'Skip', 'small', 'ff')}</div>`

function renderCall() {
  if (phase !== 'drive') return
  const left = Math.max(0, Math.ceil(shown.run.t - T))
  $('#call .lede').textContent = first && T >= shown.run.t ? 'Route finished. Engine running, radio on.' : T >= shown.run.t ? 'Route finished. Waiting for the bus at 7:00.' : `${left} minute${left === 1 ? '' : 's'} of route to go.`
}

// Today's special, if it's a special day.
function specialTip() {
  const sp = mode === 'daily' && town.salt ? specialOn('snowplow', day) : null
  return sp ? `<p class="tip special"><b>${sp.name}.</b> It’s snowing harder, but the first ${town.salt} streets you clear are salted and stay clear till morning.</p>` : ''
}

// Whether the tank runs out short of the gas station, with enough night left to mind.
const stranded = (run) => END - run.t >= 10 && !reachesGas(town, run)

// What to say while planning: how to begin, then whatever wants attention most.
function planTip() {
  const run = plan.run
  if (!run.moves.length) return '<p class="lede">Drag from the plow along the streets. Clear streets to dig out homes, and get the bus a way to school by 7:00.</p>'
  if (stranded(run)) return `<p class="tip"><b>Not enough fuel to reach the gas station.</b> The plow stops when the tank’s empty.</p>`
  if (run.fuel <= 3 && run.at !== town.gas && END - run.t >= 15) return `<p class="tip"><b>Fuel’s low.</b> Swing by the gas station to fill the tank.</p>`
  return '<p class="lede">This is the town as the plow will leave it at the end of your line. Pick the line up anywhere to change it.</p>'
}

// The night in a sentence or two: what would have scored more.
function lessons(run) {
  const the = (x) => 'the ' + x.job.toLowerCase()
  const say = {
    bus: (h) => `<b>${h.streets === 1 ? 'One more street' : h.streets + ' more streets'} and the bus gets through:</b> +${BUS_POINTS}. ${h.streets === 1 ? 'It’s' : 'They’re'} dotted on the map.`,
    rescue: (h) => (h.x.state === 'late' ? `<b>The ambulance needed you ${minutes(-h.x.spare)} sooner</b> on ${streetName(h.x.edge)}: +${RESCUE_POINTS}.` : `<b>The ambulance never got through.</b> ${streetName(h.x.edge)} by ${clock(h.x.by)} was +${RESCUE_POINTS}.`),
    early: (h) => `<b>${cap(the(h.x))} needed you ${minutes(h.by)} sooner</b> on ${streetName(h.x.edge)}: +${EARLY_POINTS}.`,
    missed: (h) => `<b>${cap(the(h.x))} never got out.</b> ${streetName(h.x.edge)} by ${clock(h.x.by)} was +${EARLY_POINTS}.`,
    time: (h) => `<b>You were done at ${clock(run.t)},</b> with time for ${h.streets} or so more streets.`,
    again: (h) => `<b>${h.streets} of ${h.of} streets were already clear.</b> Loops reach more homes.`,
  }
  const top = couldHave(town, run).slice(0, 2)
  return `<div class="tip more">${top.length ? top.map((h) => `<p>${say[h.kind](h)}</p>`).join('') : '<p><b>Everyone who needed out got out.</b> Now it’s all about the homes.</p>'}</div>`
}
const cap = (x) => x[0].toUpperCase() + x.slice(1)

// How the night crew got on in the same town.
function crewLine(score) {
  const res = crew?.res
  if (!res) return ''
  const by = score - res.score
  const words = by > 0 ? `<b>You beat the night crew</b> by ${by}: they scored ${res.score} here.` : by === 0 ? `<b>Level with the night crew,</b> who scored ${res.score} here too.` : `<b>The night crew scored ${res.score} here,</b> ${-by} more than you.`
  return `<div class="tip crew"><p>${words}</p>${btn('watchcrew', 'Watch them', 'small', 'eye')}</div>`
}

function renderPanel() {
  let html = '',
    controls = '',
    note = ''
  const meters = '<div class="meters" aria-live="off"></div>'
  if (phase === 'intro') {
    html = `<p class="kicker">4:00 AM · ${STORMS[town.storm]}</p><h2>Snowed in</h2><p class="lede">${esc(town.name)} woke up under ${avgDepth()} centimetres of snow, and it’s still coming down. The school bus leaves at 7:00.</p>${specialTip()}`
    controls = btn('skipintro', 'Skip', '', 'ff')
  } else if (phase === 'plan') {
    const challenge = shared ? `<p class="tip"><b>Beat ${shared.result.score}.</b> A friend dug out ${shared.result.homes} homes here.</p>` : ''
    const said = town.call ? callWords() : null
    const onRadio = said ? `<p class="tip special"><b>${said.title}.</b> ${said.text}</p>` : ''
    html = sent.length
      ? `<p class="kicker gold">${clock(drive(town, sent).run.t)} AM · Depot on the radio</p><h2>${said.title}</h2><p class="lede">${said.text} The night so far is done, but you can redraw the rest of the line.</p>${stranded(plan.run) ? planTip() : ''}${meters}`
      : `<p class="kicker">4:00 AM · ${STORMS[town.storm]}</p><h2>Plan the plow’s route</h2>${planTip()}${onRadio}${plan.run.salt > 0 ? specialTip() : ''}${challenge}${meters}`
    controls = btn('go', sent.length ? 'Carry on' : 'Start plowing', 'primary', 'play') + `<div class="row">${btn('undo', 'Undo', '', 'undo')}${btn('back', 'Back', '', 'back', 'title="Take one street off the end. Hold to keep going."')}${btn('clear', 'Clear', '', 'trash')}</div>`
    if (shared && !sent.length) controls += btn('watchshared', 'Watch their run', '', 'eye')
    note = `<div class="legend"><span><i class="plowed"></i>Clear: 2 min</span><span><i class="snowy"></i>Snow: 4</span><span><i class="drifts"></i>Drifts: 6</span><span><i class="busline"></i>Bus’s way</span></div>`
  } else if (phase === 'drive') {
    html = `<p class="kicker">${watching ? esc(watching.label) : 'Plowing'}</p><h2>${watching ? 'Replay' : 'Out on the roads'}</h2><p class="lede" aria-live="off"></p>${meters}`
    controls = speedRow() + (watching ? btn('stopwatch', 'Stop watching', '', 'stop') : '')
  } else if (phase === 'bus') {
    html = `<p class="kicker gold">7:00 AM</p><h2>The bus leaves</h2><p class="lede">${shown.res.bus.onTime ? 'Clear road all the way to school.' : 'The road to school is still snowed in.'}</p>${meters}`
    controls = speedRow() + (watching ? btn('stopwatch', 'Stop watching', '', 'stop') : '')
  } else if (phase === 'done') {
    const r = result
    const best = bestYet()
    const kick = retry ? 'Just for fun' : mode === 'practice' ? 'Practice' : best ? 'Your best night yet' : '7:00 AM · ' + prettyDay(day)
    const pct = Math.round((r.homes / r.of) * 100)
    const verdict = !r.bus.onTime ? 'Snow day!' : pct >= 45 && r.earlyCount === 3 ? 'Town’s open' : pct >= 40 ? 'Roads clear' : 'The bus made it'
    const line = (what, points, cls = '') => `<div class="${cls}"><span>${what}</span><span>${points}</span></div>`
    html = `<p class="kicker ${best ? 'gold' : r.bus.onTime ? '' : 'bad'}">${kick}</p><h2 class="verdict">${verdict}<span>${r.score}<small>pts</small></span></h2>
<div class="ledger">${line(`Homes dug out · ${r.homes} × ${HOME_POINTS}`, r.homes * HOME_POINTS)}${shifts(town, r.run, END)
      .map((x) => line(`<i class="by ${x.state}">${clock(x.by)}</i> ${esc(x.job)} · ${shiftText(x)}`, x.state === 'ok' ? EARLY_POINTS : 0, x.state === 'ok' ? '' : 'none'))
      .join('')}${r.rescue == null ? '' : line(`<i class="by ${r.rescue ? 'ok' : 'gone'}">${clock(town.call.by)}</i> Ambulance · ${shiftText(rescueNow(town, r.run, END))}`, r.rescue ? RESCUE_POINTS : 0, r.rescue ? '' : 'none')}${line(`School bus ${r.bus.onTime ? 'on time' : 'stuck'}`, r.bus.onTime ? BUS_POINTS : 0, r.bus.onTime ? '' : 'none')}${line('Total', r.score, 'sum')}${
      retry && counted?.done ? line('Your counted run', counted.score) : ''
    }${target != null ? line('To beat', target) : ''}</div>${mode === 'daily' ? board.line(day) : ''}${lessons(r.run)}${crewLine(r.score)}${mode === 'daily' ? nextMachine('snowplow', day, { today }) : ''}`
    controls = `<div class="row">${btn('share', 'Share', 'primary', 'share')}${btn('picture', 'Picture', '', 'image')}</div><div class="row">${btn('watchmine', 'Watch', '', 'eye')}${btn('retry', 'Try again', '', 'retry')}</div>`
    if (mode === 'practice') controls += btn('newpractice', 'New town', '', 'next')
    else if (shared) controls += btn('watchshared', 'Watch their run', '', 'eye')
    note = mode === 'daily' ? `<span>A new town snows in at midnight. ${retry ? 'Only your first run counts.' : ''}</span>` : ''
  }
  if (said.get('#call') !== html) said.delete('#call .meters')
  put('#call', html)
  put('#controls', controls)
  put('#note', note)
  $('#note').hidden = !note
  renderCall()
  renderMeters()
}

function avgDepth() {
  let n = 0,
    sum = 0
  for (let e = 0; e < EDGES; e++)
    if (town.open[e]) {
      n++
      sum += town.depth[e]
    }
  return Math.round(sum / n)
}

// ---------- sharing, sheets, toasts ----------

// The run as a picture, to save or share: the map as it ended, framed.
let picturing = false
async function showPicture() {
  if (picturing || !result) return
  picturing = true
  const pic = await makePicture({
    source: canvas,
    title: ['Snow', 'plow'],
    accent: '#ffd36b',
    logo: 'snowplow',
    heading: (mode === 'daily' ? 'Snow day of ' + prettyDay(day) : 'Practice town'),
    score: result.score,
    unit: 'PTS',
    detail: [result.homes + ' of ' + result.of + ' homes dug out', result.bus.onTime ? 'Bus on time' : 'Bus late'],
    file: 'snowplow-' + (mode === 'daily' ? day : 'practice-' + seedId) + '.png',
    alt: 'The town after the plow, and ' + result.score + ' points.',
    text: 'Snowplow · ' + (mode === 'daily' ? prettyDay(day) : 'Practice'),
  }).catch(() => null)
  picturing = false
  if (!pic) return toast('Could not draw the picture.')
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>The town, framed</h2>${pic.img}`, pic.buttons(btn('close', 'Close')))
}

function shareRun() {
  const base = location.origin + location.pathname
  const code = encodeRoute(route)
  const check = simulate(town, decodeRoute(code) || [])
  const url = base + (mode === 'daily' ? '#day/' + day : '#practice/' + seedId) + '/' + result.score + (check?.score === result.score ? '/' + code : '')
  const text = shareText({
    title: mode === 'daily' ? prettyDay(day) : 'Practice',
    homes: result.homes,
    of: result.of,
    bus: result.bus.onTime,
    early: result.earlyCount,
    score: result.score,
    map: emojiMap(town, result.run),
    url,
  })
  share(text).then((how) => {
    if (how === 'copied') toast('Copied! Paste it to a friend.')
    else if (how === 'failed') open(`<h2 id="sheet-title" tabindex="-1" autofocus>Share</h2><p>Copy this:</p><textarea class="copy" readonly rows="9">${esc(text)}</textarea>`)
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
  write('snowplow:seen-help', true)
  open(howTo(STEPS, RULES))
  playSteps($('#sheet-body'), STEPS)
}

function stats() {
  const past = pastNights()
  const best = past.reduce((n, p) => Math.max(n, p.score), 0)
  const buses = past.filter((p) => p.bus).length
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>Your record</h2>
<div class="stats"><div><strong>${past.length}</strong><span>Nights</span></div><div><strong>${streak(
    past.map((p) => p.day),
    today,
  )}</strong><span>Streak</span></div><div><strong>${best}</strong><span>Best</span></div></div>
${
  past.length
    ? `<p>The bus made it on <b>${buses}</b> of your ${past.length} night${past.length === 1 ? '' : 's'}.</p><div class="ledger">` +
      past
        .slice(0, 7)
        .map((p) => `<div><span>${prettyDay(p.day)} · ${p.homes} homes${p.bus ? '' : ' · bus stuck'}</span><span>${p.score}</span></div>`)
        .join('') +
      '</div>'
    : '<p>Finish a night’s plowing to start your record.</p>'
}`)
}

function toast(text) {
  const el = $('#toast')
  el.textContent = text
  el.hidden = false
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => (el.hidden = true), 2400)
}

const pressSound = soundButton($('nav [data-act=sound]'), { cue: () => sound('tick'), old: 'snowplow:sound' })

// ---------- actions ----------

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]')
  if (!b) return
  unlock()
  switch (b.dataset.act) {
    case 'go':
      return go()
    case 'sure':
      sheet.close()
      return go(true)
    case 'undo':
      return undo()
    case 'back':
      // A long press has already done its work.
      return held ? void (held = false) : stepBack()
    case 'clear':
      return clearRoute()
    case 'speed':
      speed = Number(b.dataset.v)
      speedPicked = true
      return renderPanel()
    case 'skip':
      if (phase === 'drive' && first) theCall()
      else if (phase === 'drive') {
        T = END
        startBus()
      } else if (phase === 'bus') busAnim.k = busAnim.end
      dirty = true
      return
    case 'skipintro':
      return toPlan()
    case 'picture':
      return showPicture()
    case 'share':
      return shareRun()
    case 'watchmine':
      return watch(result, 'Your run')
    case 'watchshared':
      if (!shared) return
      if (phase === 'plan') {
        // Watching from the planning screen comes back to it.
        watching = { back: { phase: 'plan' }, label: 'Their run' }
        return startDrive(shared.result)
      }
      return watch(shared.result, 'Their run')
    case 'watchcrew':
      return crew?.res && watch(crew.res, 'The night crew')
    case 'stopwatch':
      return stopWatching()
    case 'retry':
      retry = mode === 'daily'
      resetEffects(fx)
      busAnim = null
      result = null
      sent = [] // you know what's coming now, so plan the whole night at once
      setRoute([])
      undos = []
      toPlan()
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

// Holding Back keeps taking streets off.
let held = false,
  holding = 0
document.addEventListener('pointerdown', (e) => {
  held = false
  if (e.button !== 0 || !e.target.closest('[data-act=back]')) return
  const again = (wait) => {
    holding = setTimeout(() => {
      if (!planning() || !route.length) return
      held = true
      stepBack()
      again(130)
    }, wait)
  }
  again(420)
})
for (const done of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(done, () => clearTimeout(holding))

document.addEventListener('keydown', (e) => {
  if (sheet.open || e.target.closest?.('input, textarea')) return
  if (planning() && !drawing && !e.ctrlKey && !e.metaKey && !e.altKey) planKey(e)
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && planning()) {
    e.preventDefault()
    undo()
  } else if (e.key === 'Enter' && planning() && !e.target.closest?.('button')) {
    e.preventDefault()
    go()
  }
})

function tick() {
  const ms = msToMidnight()
  const h = Math.floor(ms / 3600000),
    m = Math.floor((ms % 3600000) / 60000)
  $('#reset').textContent = 'New town in ' + (h ? h + 'h ' : '') + m + 'm'
  if (dayOf() !== today && mode === 'daily' && day === today && phase !== 'drive' && phase !== 'bus' && !(planning() && sent.length)) load()
}

// A run picked on the hi-score board loads like a friend's link, then plays.
function loadAndWatch() {
  load()
  const who = takeWatch()
  if (!who || !shared) return
  if (phase !== 'plan') return watch(shared.result, who + "'s run")
  watching = { back: { phase: 'plan' }, label: who + "'s run" }
  startDrive(shared.result)
}
const sheetWatch = new MutationObserver(() => (dirty = true))
sheetWatch.observe(sheet, { attributes: true, attributeFilter: ['open'] })
const board = makeBoard({ game: 'snowplow', onChange: () => phase === 'done' && renderPanel(), empty: 'Nobody has plowed today’s town yet.' })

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
if (!read('snowplow:seen-help')) {
  if (poweringOn) setTimeout(() => sheet.open || help(), 1150)
  else help()
}

// For tests and the curious.
window.__snowplow = {
  state: () => ({ phase, T, mode, day, route: route.length, at: plan.run.at, clock: plan.run.t, fuel: plan.run.fuel, score: result?.score ?? null, depot: town.depot, gas: town.gas, garage: town.garage, school: town.school }),
  town: () => town,
  plan: () => scoreRun(town, plan.run),
  route: () => route.slice(),
  sent: () => sent.slice(),
}
