// Lamplighter: game flow, taking turns, the panels, saving and sharing.
import { makeTown, NIGHT, TILE, OX, OY, AW, AH, DIRS, SIDE_NAMES, gustsFor, reach, idx, isStreet, distances, inside } from './town.js'
import { newNight, step, canMove, threat, play, clockAt, score as scoreOf } from './night.js'
import { encodeLog, decodeLog } from './codec.js'
import { stepHints, wayToDark } from './hints.js'
import { storyOf, advice, lostTo } from './report.js'
import { solve } from './solver.js'
import { steps as howSteps } from './howto.js'
import { tileCenter, wayOf, LAMP_UP } from './paint.js'
import { openTown, draw, stepLights, stirring, updateEffects, resetEffects, floatText, sparks, smoke, mote, burst } from './render.js'
import { ctx2d, clamp } from './pixel.js'
import { dayOf, parseHash, prettyDay, msToMidnight, randomId } from './rng.js'
import { read, write, keyFor, validSave, finishedSave, history as pastDays, bestOther, streak, shareText, share } from './store.js'
import { sound, unlock, gust as gustSound, snuff, rain as rainSound } from './audio.js'
import { soundButton } from '../../../arcade/lib/soundbutton.js'
import { makeBoard, takeWatch } from '../../../arcade/board.js'
import { specialOn } from '../../../arcade/specials.js'
import { tidy } from '../../../arcade/tidy.js'
import { makePicture } from '../../../arcade/card.js'
import { howTo, playSteps, nextMachine, listenForNext } from '../../../arcade/lib/parts.js'

const $ = (s) => document.querySelector(s)
const canvas = $('#map')
const g = ctx2d(canvas)
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const coarse = matchMedia('(pointer: coarse)').matches

// 9 x 9 pixel icons.
const ICONS = {
  play: ['..#......', '..##.....', '..###....', '..####...', '..#####..', '..####...', '..###....', '..##.....', '..#......'],
  ff: ['.........', '#...#....', '##..##...', '###.###..', '########.', '###.###..', '##..##...', '#...#....', '.........'],
  eye: ['.........', '..#####..', '.#.....#.', '#...#...#', '#..###..#', '#...#...#', '.#.....#.', '..#####..', '.........'],
  help: ['..#####..', '.##...##.', '.....##..', '....##...', '...##....', '...##....', '.........', '...##....', '...##....'],
  stats: ['.........', '......##.', '......##.', '...##.##.', '...##.##.', '##.##.##.', '##.##.##.', '##.##.##.', '########.'],
  replay: ['...####..', '#.#....#.', '##......#', '###.....#', '........#', '#.......#', '#......#.', '.#....#..', '..####...'],
  share: ['....#....', '...###...', '..#.#.#..', '....#....', '....#....', '#...#...#', '#.......#', '#.......#', '#########'],
  next: ['.........', '.....#...', '.....##..', '########.', '#########', '########.', '.....##..', '.....#...', '.........'],
  arcade: ['...###...', '...###...', '....#....', '....#....', '....#....', '.#######.', '##.....##', '#########', '.........'],
  stop: ['.........', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.#######.', '.........'],
  lamp: ['...###...', '..#####..', '..##.##..', '..#####..', '...###...', '....#....', '....#....', '....#....', '..#####..'],
  up: ['....#....', '...###...', '..#####..', '.###.###.', '###...###', '##.....##', '.........', '.........', '.........'],
  down: ['.........', '.........', '.........', '##.....##', '###...###', '.###.###.', '..#####..', '...###...', '....#....'],
  left: ['....##...', '...###...', '..###....', '.###.....', '###......', '.###.....', '..###....', '...###...', '....##...'],
  right: ['...##....', '...###...', '....###..', '.....###.', '......###', '.....###.', '....###..', '...###...', '...##....'],
  wait: ['.#######.', '..#...#..', '..#####..', '...###...', '....#....', '...#.#...', '..#.#.#..', '..#####..', '.#######.'],
  wind: ['.........', '.######..', '.......#.', '#####..#.', '......#..', '.#####...', '......#..', '..##..#..', '....##...'],
}
ICONS.retry = ICONS.replay.map((row) => [...row].reverse().join(''))
ICONS.undo = ['...#.....', '..##.....', '.######..', '########.', '.######..', '..##...#.', '...#...#.', '......##.', '..#####..']
ICONS.star = ['....#....', '....#....', '...###...', '#########', '.#######.', '..#####..', '..#####..', '.##...##.', '.#.....#.']
ICONS.image = ['.........', '#########', '#.......#', '#.....#.#', '#...#...#', '#..###..#', '#.#####.#', '#########', '.........']
const iconPaths = {}
for (const [name, rows] of Object.entries(ICONS))
  iconPaths[name] = rows.flatMap((row, y) => [...row].map((c, x) => (c === '#' ? `M${x} ${y}h1v1h-1z` : ''))).join('')
const icon = (name, size = 18) =>
  `<svg class="ico" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 9 9" shape-rendering="crispEdges"><path fill="currentColor" d="${iconPaths[name]}"/></svg>`
const btn = (act, label, cls = '', ico = '', attrs = '') =>
  `<button type="button" class="btn ${cls}" data-act="${act}" ${attrs}>${ico ? icon(ico) : ''}${label}</button>`
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many)

// ---------- state ----------

let mode = 'daily',
  today = dayOf(),
  day = today,
  seedId = null,
  target = null,
  shared = null // a friend's run from the link: { log, result }
let town = null
let phase = 'intro' // intro · ready · done · watch
let night = null,
  result = null
let counted = null,
  retry = false
let anim = null // the turn being shown: see takeTurn
let shown = null // which lamps look lit right now
let me = { at: [0, 0], way: 's', step: 0, brace: false, pole: null }
let ahead = null // what the next two turns hold: see lookAhead
let bump = null // a nudge at a wall
let cheer = null // big words over the town for a moment: { text, left }
let allLit = false // the night they all burned at once
let story = null // the finished night, told for the results
let isBest = false
let dawnAt = -1e9 // when the sun started coming up on the results
let par = null // what a careful night here makes
let queued = [] // steps asked for while one plays out
let watching = null // { night, log, label, back, wait }
let speed = 1
let introLeft = 0
let hover = null // the step the pointer is over, as a move
let lastFrame = performance.now(),
  drawnAt = 0,
  stale = true // something on the map has changed since it was drawn

const cur = () => (watching ? watching.night : night)

// ---------- the town ----------

function load() {
  today = dayOf()
  const h = parseHash(location.hash, today)
  mode = h.mode
  day = h.day
  target = h.target
  seedId = h.mode === 'practice' ? h.id || randomId() : null
  if (h.mode === 'practice' && !h.id) history.replaceState(null, '', '#practice/' + seedId)
  town = makeTown(mode === 'daily' ? day : 'practice:' + seedId)
  openTown(town)
  par = null
  shared = null
  if (h.moves) {
    const log = decodeLog(h.moves)
    const res = log != null && play(town, log)
    if (res?.finished && (target == null || res.score === target)) shared = { log, result: res }
    if (res?.finished && target == null) target = res.score
  }
  retry = false
  watching = null
  anim = null
  queued = []
  counted = mode === 'daily' ? read(keyFor(day)) : null
  if (counted && !validSave(counted)) counted = null
  reset()
  if (counted?.log) {
    const res = play(town, counted.log)
    if (res) {
      night = res.night
      settle()
      // Done, or closed while the last step was still playing out.
      if (res.finished) return finish(res, { quiet: true })
      phase = 'ready'
      render()
      if (night.t > 0) toast('Your night picks up where you left it.')
      return
    }
    counted = null
    reset()
  }
  startIntro()
}

function reset() {
  night = newNight(town)
  result = null
  allLit = false
  cheer = null
  settle()
}

// Where she stands on a tile: the middle, or beside the lamp if there's one there.
function spotOn(x, y) {
  const [cx, cy] = tileCenter(x, y)
  return town.lampAt[idx(x, y)] >= 0 ? [cx + 8, cy + 1] : [cx, cy]
}

// Show the state as it stands, with no animation running.
function settle(atOnce = true) {
  const n = cur()
  shown = n.lit.slice()
  me = { at: spotOn(n.x, n.y), way: me.way || 's', step: 0, brace: false, pole: null }
  if (atOnce) stepLights(shown, 0, true)
  lookAhead()
  stale = true
}

// Everything the map marks for the next two turns, worked out once a turn.
function lookAhead() {
  const n = cur()
  ahead = null
  if (n.t >= NIGHT) return
  const soon = threat(town, n)
  const later = gustsFor(town, n.t + 2).map((gst) => ({ ...gst, ...reach(town, gst) }))
  const lean = town.lamps.map(() => null)
  for (const gst of soon.gusts) for (const i of gst.hits) lean[i] = wayOf(gst.from)
  const next = soon.gusts[0] || later[0]
  ahead = {
    threat: soon,
    later,
    lean,
    breeze: next ? wayOf(next.from) : null,
    nextRain: rainTiles(n.t + 1),
    laterRain: rainTiles(n.t + 2),
    steps: watching ? null : stepHints(town, n),
    way: watching ? null : wayToDark(town, n),
  }
}

const INTRO = 1.9 // seconds from sunset to dusk
function startIntro() {
  phase = 'intro'
  introLeft = reduced ? 0 : INTRO
  if (!introLeft) return toReady()
  render()
}

function toReady() {
  phase = 'ready'
  introLeft = 0
  if (!night.t) sound('start')
  render()
}

// ---------- turns ----------

// Takes a turn on `n` and sets up its animation: she walks, her pole goes up to
// each lamp that catches, then every gust sweeps in as far as it gets and the
// lamps in its way go out.
function takeTurn(n, m) {
  const before = n.lit.slice()
  const res = step(town, n, m)
  if (!res) return null
  if (m !== 'z') me.way = m
  cheer = null
  const walk = reduced ? 0 : m === 'z' ? 0.08 : 0.2
  const reaching = reduced || !res.lit.length ? 0 : 0.2
  const windy = res.gusts.length || res.rain.length
  const blow = reduced || !windy ? 0 : 0.46
  const streaks = res.gusts.map(streakFor)
  // When each lamp the wind takes goes out, as a fraction of the gust, and which
  // way its smoke goes.
  const outAt = new Map(),
    blown = new Map()
  res.gusts.forEach((gst, k) => {
    const s = streaks[k]
    for (const i of gst.hits) {
      const [lx, ly] = tileCenter(...town.lamps[i])
      const d = Math.abs(lx - s.x0) * Math.abs(s.dx) + Math.abs(ly - s.y0) * Math.abs(s.dy)
      const at = clamp(d / Math.max(1, s.len), 0, 1)
      if (at < (outAt.get(i) ?? 2)) outAt.set(i, at), blown.set(i, [s.dx, s.dy])
    }
  })
  for (const i of res.out) if (!outAt.has(i)) outAt.set(i, 0.35) // the rain
  const rain = rainTiles(n.t)
  anim = { t: 0, walk: walk + reaching, stride: walk, blow, from: me.at.slice(), to: spotOn(...res.to), res, streaks, outAt, blown, rain, before, lit: false, gone: new Set(), sounded: false, n }
  shown = before
  return res
}

// A gust's path in art pixels: in from the edge, along the middle of its line,
// to where it stopped.
function streakFor(gst) {
  const [dx, dy] = wayOf(gst.from)
  const x0 = dx > 0 ? 0 : dx < 0 ? AW - 1 : OX + gst.i * TILE + TILE / 2
  const y0 = dy > 0 ? 0 : dy < 0 ? AH - 1 : OY + gst.i * TILE + TILE / 2
  let len
  if (gst.stop) {
    const [sx, sy] = tileCenter(...gst.stop)
    const edge = gst.by === 'you' ? 12 : TILE / 2
    len = dx ? Math.abs(sx - x0) - edge : Math.abs(sy - y0) - edge
  } else len = dx ? AW : AH
  return { x0, y0, dx, dy, len: Math.max(4, len), progress: 0, by: gst.by }
}

const count = (lit) => lit.reduce((a, b) => a + b, 0)
const lantern = (i) => {
  const [x, y] = tileCenter(...town.lamps[i])
  return [x, y - LAMP_UP]
}

function tickAnim(dt) {
  const a = anim
  a.t += dt
  // The walk.
  const w = a.stride ? clamp(a.t / a.stride, 0, 1) : 1
  me.at = [a.from[0] + (a.to[0] - a.from[0]) * w, a.from[1] + (a.to[1] - a.from[1]) * w]
  me.step = w < 1 && a.res.m !== 'z' ? 1 + (Math.floor(w * 4) % 4) : 0
  if (w >= 1 && !a.arrived) {
    a.arrived = true
    if (a.res.m !== 'z') sound('step')
  }
  // The pole goes up to each lamp in reach.
  const reaching = a.walk - a.stride
  if (w >= 1 && reaching) {
    const k = Math.min(a.res.lit.length - 1, Math.floor(((a.t - a.stride) / reaching) * a.res.lit.length))
    me.pole = a.t < a.walk + 0.12 ? lantern(a.res.lit[k]) : null
  }
  if (a.t >= a.walk - reaching * 0.4 && !a.lit) {
    a.lit = true
    shown = a.before.slice()
    for (const i of a.res.lit) {
      shown[i] = 1
      if (!reduced) sparks(...lantern(i))
    }
    if (a.res.lit.length) sound('light')
    if (count(shown) === town.lamps.length) everyLamp()
  }
  if (a.t < a.walk) return false
  // The wind.
  const u = a.blow ? (a.t - a.walk) / a.blow : 1.5
  if (!a.sounded && a.blow) {
    a.sounded = true
    if (a.res.gusts.length) gustSound()
    if (a.res.rain.length) rainSound()
  }
  for (const s of a.streaks) s.progress = u
  me.brace = a.res.gusts.some((gst) => gst.by === 'you') && u > 0.3 && u < 1.4
  for (const [i, at] of a.outAt)
    if (u >= at && !a.gone.has(i)) {
      a.gone.add(i)
      shown[i] = 0
      if (!reduced) smoke(...lantern(i), a.blown.get(i))
      snuff()
    }
  if (u >= 1 && !a.saved) {
    a.saved = true
    // Lamps behind her that the gust would have reached.
    const n = a.n
    let saved = 0
    for (const gst of a.res.gusts) {
      if (gst.by !== 'you') continue
      const free = reach(town, gst, null).cells
      const k = free.findIndex(([x, y]) => x === n.x && y === n.y)
      for (const [x, y] of free.slice(k)) {
        const i = town.lampAt[idx(x, y)]
        if (i >= 0 && n.lit[i]) saved++
      }
    }
    if (saved) {
      floatText(me.at[0], me.at[1] - 24, 'SAVED ' + saved, '#bfe6ff')
      sound('shield')
    }
    // Every lamp still burning adds one. The first few times it says so.
    if (!reduced && !watching)
      n.lit.forEach((on, i) => {
        if (!on) return
        const [x, y] = lantern(i)
        if (n.glow <= 12) floatText(x, y - 14, '+1', '#ffd36b')
        else mote(x, y - 6)
      })
  }
  return u >= 1.45
}

// All of them at once: it doesn't happen every night.
function everyLamp() {
  if (allLit) return
  allLit = true
  cheer = { text: 'EVERY LAMP LIT!', left: 2.4 }
  sound('all')
  if (!reduced) town.lamps.forEach((_, i) => burst(...lantern(i)))
}

function endAnim() {
  anim = null
  settle(false)
  if (watching) return
  if (night.t >= NIGHT) return finish({ ...scoreOf(town, night) })
  render()
  while (queued.length && !anim) move(queued.shift())
}

// Every press of the pad or a key is a step, however quick. A key held down
// only ever has one waiting, or she'd walk on after it's let go; and a tap on the
// map says where to go, so the newest one stands.
function move(m, { held = false, newest = false } = {}) {
  unlock()
  if (phase === 'intro') toReady()
  if (phase !== 'ready') return
  if (anim) {
    if (newest) queued = [m]
    else if (!held || !queued.length) queued.push(m)
    return
  }
  if (!canMove(town, night, m)) {
    me.way = m
    bump = { way: DIRS[m], left: reduced ? 0 : 0.14 }
    stale = true
    sound('nope')
    return
  }
  takeTurn(night, m)
  saveRun() // at once: a page closed while it plays out mustn't take the step back
  render()
}

// Practice only: takes back the last step, dawn's included.
const canUndo = () => mode === 'practice' && (phase === 'ready' || phase === 'done') && night.t > 0
function undo() {
  if (!canUndo()) return
  night = play(town, night.log.slice(0, -1)).night
  anim = null
  queued = []
  result = null
  allLit = false
  phase = 'ready'
  resetEffects()
  settle()
  sound('undo')
  render()
}

function saveRun() {
  if (mode !== 'daily' || retry || counted?.done || !night.t || finishedSave(day)) return
  write(keyFor(day), { log: night.log })
}

// Whether this night is the one that counts. If another tab got there first,
// that night stands and this one was for fun.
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
  phase = 'done'
  queued = []
  if (firstToFinish()) {
    counted = { log: res.night.log, done: true, score: res.score, burning: res.burning, of: res.of }
    write(keyFor(day), counted)
  }
  isBest = !!beaten()
  story = storyOf(town, res.night.log)
  par ??= solve(town, { beam: 60 }).score // ten milliseconds or so
  dawnAt = quiet || reduced ? -1e9 : lastFrame
  resetEffects() // or the last turn's words would be in the picture
  cheer = null
  if (!quiet) today = dayOf() // one that ran past midnight keeps its results on show
  if (!quiet) sound(isBest ? 'best' : res.burning >= res.of - 1 ? 'good' : res.burning >= res.of / 2 ? 'okay' : 'bad')
  render()
  if (mode === 'daily' && counted?.done && counted.log) board.finished(day, encodeLog(counted.log))
}

// The best of the other days, if this one's counted night has beaten it.
function beaten() {
  if (mode !== 'daily' || retry || !counted?.done) return null
  const old = bestOther(day)
  return old && counted.score > old.score ? old : null
}

// ---------- watching a run ----------

function watch(run, label) {
  watching = { night: newNight(town), log: run.log, label, back: phase, wait: 0.5 }
  anim = null
  allLit = false
  resetEffects()
  settle()
  phase = 'watch'
  speed = 1
  render()
}
function tickWatch(dt) {
  const w = watching
  if (anim) return
  w.wait -= dt * speed
  if (w.wait > 0) return
  const i = w.night.t
  if (i >= w.log.length) return stopWatching()
  takeTurn(w.night, w.log[i])
  w.wait = 0.35
}
function stopWatching() {
  const back = watching.back
  watching = null
  anim = null
  cheer = null
  phase = back
  settle()
  render()
}

// ---------- input ----------

const KEYS = { ArrowUp: 'n', KeyW: 'n', ArrowDown: 's', KeyS: 's', ArrowLeft: 'w', KeyA: 'w', ArrowRight: 'e', KeyD: 'e', Space: 'z', Enter: 'z', KeyZ: 'z', Period: 'z' }

function artXY(e) {
  const r = canvas.getBoundingClientRect()
  return [((e.clientX - r.left) / r.width) * AW, ((e.clientY - r.top) / r.height) * AH]
}
const tileAt = ([x, y]) => [Math.floor((x - OX) / TILE), Math.floor((y - OY) / TILE)]

// A tap: on her, she waits; next to her, she steps there; further off, she
// takes one step along the way.
function moveToward([x, y]) {
  const n = night
  if (x === n.x && y === n.y) return 'z'
  if (inside(x, y) && isStreet(town, x, y)) {
    const dist = distances(town.grid, [x, y])
    let best = null,
      bd = Infinity
    for (const m of 'nesw') {
      const [dx, dy] = DIRS[m]
      if (!canMove(town, n, m)) continue
      const d = dist[idx(n.x + dx, n.y + dy)]
      if (d >= 0 && d < bd) {
        bd = d
        best = m
      }
    }
    if (best) return best
  }
  // Somewhere she can't walk to: head that way if she can.
  const dx = x - n.x,
    dy = y - n.y
  const order = Math.abs(dx) >= Math.abs(dy) ? [dx > 0 ? 'e' : 'w', dy > 0 ? 's' : 'n'] : [dy > 0 ? 's' : 'n', dx > 0 ? 'e' : 'w']
  return order.find((m) => canMove(town, n, m)) || null
}

// A swipe steps as soon as it's clearly going somewhere; anything shorter is a
// tap, and picks a tile.
const SWIPE = 22
let swipe = null
canvas.addEventListener('pointerdown', (e) => {
  unlock()
  if (e.button !== 0) return
  swipe = { id: e.pointerId, xy: [e.clientX, e.clientY] }
})
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') setHover(tileAt(artXY(e)))
  if (swipe?.id !== e.pointerId || phase !== 'ready') return
  const dx = e.clientX - swipe.xy[0],
    dy = e.clientY - swipe.xy[1]
  if (Math.hypot(dx, dy) < SWIPE) return
  swipe = null
  move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'e' : 'w') : dy > 0 ? 's' : 'n')
})
// Letting go anywhere ends it, so a finger can slide off the map.
window.addEventListener('pointerup', (e) => {
  if (swipe?.id !== e.pointerId) return
  swipe = null
  if (e.target !== canvas) return
  if (phase === 'intro') return toReady()
  if (phase !== 'ready') return
  const m = moveToward(tileAt(artXY(e)))
  if (m) move(m, { newest: true })
  else sound('nope')
})
window.addEventListener('pointercancel', () => (swipe = null))
canvas.addEventListener('pointerleave', () => setHover(null))

// The step a click here would take, so the map can point it out first.
function setHover(tile) {
  const m = tile && phase === 'ready' && inside(...tile) ? moveToward(tile) : null
  if (m === hover) return
  hover = m
  stale = true
}

// ---------- the loop ----------

const DAWN = 1.9 // seconds the sun takes to come up
let panelDirty = false
function frame(now) {
  requestAnimationFrame(frame)
  const dt = Math.min(0.1, (now - lastFrame) / 1000)
  lastFrame = now
  // Dusk waits for anyone still reading how to play.
  if (phase === 'intro' && !sheet.open) {
    introLeft -= dt
    if (introLeft <= 0) toReady()
  }
  if (phase === 'watch') tickWatch(dt)
  // A step asked for while the last one plays out hurries it along.
  if (anim && tickAnim(dt * (watching ? speed : queued.length ? 1.2 + queued.length : 1))) {
    endAnim()
    panelDirty = true
  }
  if (panelDirty && !anim) {
    panelDirty = false
    renderBoard()
    renderRibbon()
    if (phase === 'watch') renderPanel()
  }
  if (cheer && (cheer.left -= dt) <= 0) cheer = null
  if (bump && (bump.left -= dt) <= 0) bump = null
  // The map is only drawn when it has changed: every frame while something's
  // going on, a dozen times a second for the flames and the smoke, and never
  // just for show if you'd rather nothing moved.
  const busy = anim || phase === 'intro' || phase === 'watch' || stirring() || cheer || bump || now - dawnAt < DAWN * 1000 + 200
  if (!busy && !stale && (reduced || now - drawnAt < 80)) return
  stepLights(shown, Math.min(0.1, (now - drawnAt) / 1000), reduced)
  updateEffects(Math.min(0.1, (now - drawnAt) / 1000))
  drawnAt = now
  stale = false
  draw(g, view(now))
}

function view(now) {
  const n = cur()
  const planning = !anim && ahead && (phase === 'ready' || phase === 'watch')
  const mine = planning && phase === 'ready'
  const u = (now - dawnAt) / (DAWN * 1000)
  const push = bump ? Math.sin((bump.left / 0.14) * Math.PI) * 3 : 0
  return {
    town,
    now: reduced ? 0 : now / 1000,
    t: phase === 'intro' ? -6 * (introLeft / INTRO) : anim ? n.t - 1 + clamp(anim.t / 0.6, 0, 1) : n.t,
    me: push ? { ...me, at: [me.at[0] + bump.way[0] * push, me.at[1] + bump.way[1] * push] } : me,
    anim,
    under: planning,
    threat: ahead?.threat,
    later: ahead?.later,
    lean: planning ? ahead.lean : null,
    breeze: ahead?.breeze,
    nextRain: ahead?.nextRain,
    laterRain: ahead?.laterRain,
    clouds: anim ? anim.rain : phase === 'intro' || phase === 'done' ? [] : ahead?.nextRain,
    steps: mine ? ahead.steps : null,
    // Until her first lamp, the way to the nearest one.
    way: mine && !n.glow ? ahead.way : null,
    here: mine && !n.t,
    hover: mine ? hover : null,
    dawn: phase === 'done' && !anim ? clamp(u, 0, 1) : null,
    burned: phase === 'done' && !anim && u >= 1 ? story?.lamps : null,
    banner: bannerNow(),
  }
}

// The top-left tile of each shower over the town during turn t.
function rainTiles(t) {
  const out = []
  for (const s of town.showers) {
    const k = t - s.start
    if (k >= 0 && k < s.path.length) out.push(s.path[k])
  }
  return out
}

function bannerNow() {
  if (cheer) return { text: cheer.text, color: '#2a1c00', back: reduced || Math.floor(cheer.left * 5) % 2 ? '#ffd36b' : '#fff2b8', y: 140, big: true }
  if (phase === 'intro') return { text: town.name.toUpperCase(), big: true, y: 140 }
  if (phase === 'done' && !anim) return { text: 'DAWN', color: '#ffe9c8', back: '#5a3a5a' }
  return null
}

// ---------- panels ----------

function render() {
  renderBar()
  renderRibbon()
  renderBoard()
  renderPanel()
  canvas.classList.toggle('locked', phase !== 'ready')
}

function renderBar() {
  $('#day').innerHTML = icon('lamp', 15) + (mode === 'daily' ? 'Night of ' + prettyDay(day) : 'Practice town')
  $('#challenge').textContent = target != null ? 'Beat ' + target + (result && phase === 'done' && result.score > target ? ' · done' : '') : ''
  $('#modes').innerHTML = mode === 'daily' ? btn('practice', 'Practice', 'small') : btn('daily', 'Today', 'small') + btn('newpractice', 'New town', 'small')
}

// Over the map: how it's going, for a phone whose board is out of sight below.
function renderRibbon() {
  const n = cur()
  $('#place').textContent = watching ? watching.label : town.name
  $('#tally').innerHTML = `<b>${count(n.lit)}</b>/${town.lamps.length} lit<i></i><b>${n.glow}</b> glow`
  $('#clock').textContent = n.t >= NIGHT ? 'Dawn' : clockAt(n.t)
}

// The same numbered signs as on the map: 1 is the wind after this step, 2 the
// step after that.
const sign = (n) => `<i class="sign ${n === 1 ? 'soon' : ''}" aria-hidden="true">${n}</i>`
function windWords(t) {
  const sides = (at) => [...new Set(gustsFor(town, at).map((gst) => SIDE_NAMES[gst.from]))].join(' and ')
  const next = sides(t + 1),
    then = sides(t + 2)
  if (!next && !then) return 'Calm for now'
  return (next ? `<span>${sign(1)}<span class="hush">After this step, </span>from the ${next}</span>` : '') + (then ? `<span>${sign(2)}<span class="hush">The step after, </span>from the ${then}</span>` : '')
}

function renderBoard() {
  const n = cur()
  const burning = count(n.lit)
  const lamps = town.lamps.map((_, i) => `<i class="lampdot ${n.lit[i] ? 'on' : ''}"></i>`).join('')
  const pct = Math.round((n.t / NIGHT) * 100)
  setHTML(
    '#board',
    `<div class="board-head"><span>${esc(town.name)}</span><strong>${n.glow}<small>glow</small></strong></div>
<ul>
<li><span class="lbl">Lamps</span><span class="lamps" role="img" aria-label="${burning} of ${town.lamps.length} burning">${lamps}</span><b>${burning}<small>/${town.lamps.length}</small></b></li>
<li><span class="lbl">Night</span><span class="bar time"><i style="width:${pct}%"></i></span><b>${n.t >= NIGHT ? 'Dawn' : clockAt(n.t)}</b></li>
<li><span class="lbl">Wind</span><span class="wind">${n.t >= NIGHT ? 'Dropped' : windWords(n.t)}</span></li>
</ul>`,
  )
}

function specialTip() {
  const sp = mode === 'daily' && town.special ? specialOn('lamplighter', day) : null
  return sp ? `<p class="tip special"><b>${sp.name}.</b> ${sp.blurb}</p>` : ''
}

// Only touches the page when the words have changed, so the keyboard's focus
// and a screen reader's place are kept from turn to turn.
const written = {}
function setHTML(where, html) {
  if (written[where] === html) return
  written[where] = html
  $(where).innerHTML = html
}

// The pad: a cross to step with, and Wait beside it on its own. A way that's
// blocked stays pressable, and says so with a bump.
function pad() {
  const way = (m, ico, label) => `<button type="button" class="btn pad" data-act="move" data-m="${m}" aria-label="${label}">${icon(ico)}</button>`
  const key = (k) => (coarse ? '' : `<kbd>${k}</kbd>`)
  return `<div class="pads"><div class="dpad" role="group" aria-label="Step">${way('n', 'up', 'North')}${way('w', 'left', 'West')}<i class="hub" aria-hidden="true"></i>${way('e', 'right', 'East')}${way('s', 'down', 'South')}</div>
<div class="beside"><p class="outlook" aria-hidden="true"></p><div class="row">${mode === 'practice' ? btn('undo', 'Undo' + key('U'), '', 'undo') : ''}${btn('move', 'Wait' + key('Space'), '', 'wait', 'data-m="z"')}</div></div></div>`
}
function updatePad(o) {
  for (const b of document.querySelectorAll('.dpad .btn')) b.setAttribute('aria-disabled', !canMove(town, night, b.dataset.m))
  $('#controls [data-act=undo]')?.setAttribute('aria-disabled', !canUndo())
  const el = $('.outlook')
  if (el) el.innerHTML = o.short
}

// What to know before this step: a heading, a line on it, and the few words
// there's room for on a phone.
function outlook() {
  const n = night
  const th = ahead.threat
  const risk = th.out.length
  const rain = !th.gusts.some((gst) => gst.hits.length)
  const saving = ahead.steps[0].saves.length
  // Until her first lamp: where the nearest one is, and how to light it.
  const first = !n.glow && ahead.way && (ahead.way.path.length > 1 ? { say: 'Follow the dots to the nearest lamp: her pole lights the one she’s at and any beside her.', short: 'Follow the dots to a lamp' } : { say: 'There’s one right beside her: step to it, or wait, and her pole lights it.', short: 'Step to the lamp, or wait' })
  if (first && !n.t) return { head: 'Light the lamps', lede: (coarse ? 'Tap a street to step that way, or swipe. Tap her to wait. ' : 'Arrow keys or WASD to step, Space to wait, or click a street. ') + first.say, short: first.short }
  if (risk)
    return {
      head: rain ? 'Mind the rain' : 'Mind the wind',
      lede: `If she stays put, the ${rain ? 'rain' : 'wind'} takes ${plural(risk, 'lamp')}. ${rain ? 'It spares the lamp she’s standing at.' : 'Gusts stop at houses, and at her: stand in the way to keep the lamps behind her lit.'}`,
      short: `${sign(1)}${rain ? 'Rain' : 'Wind'} takes ${plural(risk, 'lamp')}`,
    }
  if (saving) return { head: 'Standing firm', lede: `She’s keeping ${plural(saving, 'lamp')} lit just by standing there.`, short: `${sign(1)}Shielding ${plural(saving, 'lamp')}` }
  if (th.gusts.length) return { head: 'A gust to nowhere', lede: 'The wind blows after this step, with no lit lamp in its way.', short: sign(1) + 'Gust hits no lamps' }
  if (ahead.later.length) return { head: 'Wind getting up', lede: 'The sign marked 2 shows where it’ll blow the turn after next.', short: sign(2) + 'Wind in two turns' }
  if (first) return { head: 'Light the lamps', lede: first.say, short: first.short }
  return { head: 'All calm', lede: 'No wind for two turns. A flame on a street means a step there lights a lamp.', short: 'Calm for two turns' }
}

// The map in words, for anyone who can't see it.
const WAYS = { n: 'North', e: 'East', s: 'South', w: 'West', z: 'Waiting' }
function inWords() {
  const good = ahead.steps.filter((h) => h.lights.length || h.saves.length).map((h) => `${WAYS[h.m]} ${[h.lights.length && 'lights ' + plural(h.lights.length, 'lamp'), h.saves.length && 'shields ' + plural(h.saves.length, 'lamp')].filter(Boolean).join(' and ')}.`)
  const open = ahead.steps.filter((h) => h.m !== 'z').map((h) => WAYS[h.m].toLowerCase())
  const path = ahead.way?.path
  const first = path?.length > 1 && Object.keys(DIRS).find((m) => DIRS[m][0] === path[1][0] - path[0][0] && DIRS[m][1] === path[1][1] - path[0][1])
  return `Open ways: ${open.join(', ')}. ${first ? `Nearest dark lamp in reach after ${plural(path.length - 1, 'step')}, first ${WAYS[first].toLowerCase()}. ` : ''}${good.join(' ')}`
}

// How many lamps burned each turn, and the turns the wind or the rain took some.
function nightChart() {
  const blows = new Map()
  for (const b of story.blows) blows.set(b.t, [...(blows.get(b.t) || []), b.from ? 'wind' : 'rain'])
  const { wind, rain } = lostTo(story)
  const bars = story.glow.map((n, i) => `<i class="${[...new Set(blows.get(i + 1) || [])].join(' ')}" style="--n:${n}"></i>`).join('')
  const lost = [wind && `the wind took ${wind}`, rain && `the rain took ${rain}`].filter(Boolean).join(', ') || 'nothing went out'
  return `<div class="night"><div class="bars" role="img" aria-label="Lamps burning, turn by turn: ${story.glow.join(', ')}. Over the night ${lost}.">${bars}</div>
<p class="hours" aria-hidden="true"><span>6 PM</span><span>${wind ? `<i class="wind"></i>Wind took ${wind}` : ''}${rain ? `<i class="rain"></i>Rain took ${rain}` : ''}${wind || rain ? '' : 'Nothing went out'}</span><span>Dawn</span></p></div>`
}

function bestLine() {
  const old = isBest && beaten()
  return old ? `<p class="best">${icon('star')}<span><b>Your best yet!</b> ${counted.score - old.score} more than on ${prettyDay(old.day)}.</span></p>` : ''
}

function renderPanel() {
  let html = '',
    controls = '',
    note = '',
    now = null
  if (phase === 'intro') {
    html = `<p class="kicker">${esc(town.name)}</p><h2>Light the town</h2><p class="lede">Eight lamps, one night, and the wind does its rounds. Every lamp still burning after a turn adds to your glow.</p>${specialTip()}`
    controls = btn('skipintro', 'Skip', '', 'ff')
  } else if (phase === 'ready') {
    const n = night
    const fresh = n.t === 0
    if (!anim) now = outlook()
    const challenge = shared && fresh ? `<p class="tip"><b>Beat ${shared.result.score}.</b> A friend ended with ${shared.result.burning} of ${shared.result.of} lamps burning.</p>` : ''
    // While a step plays out, the words stay as they were.
    if (now) html = `<p class="kicker">${n.t + 1 < NIGHT ? 'Turn ' + (n.t + 1) + ' of ' + NIGHT : 'Last turn'} · ${clockAt(n.t)}</p><h2>${now.head}</h2><p class="lede">${now.lede}</p><p class="hush">${inWords()}</p>${fresh ? specialTip() : ''}${challenge}`
    controls = pad()
    if (shared && fresh) controls += btn('watchshared', 'Watch their night', '', 'eye')
    note = `<div class="legend"><span>${sign(1)}After this step</span><span>${sign(2)}The next</span><span><i class="risk">!</i>Goes out</span></div>`
  } else if (phase === 'watch') {
    html = `<p class="kicker">Replay · ${clockAt(watching.night.t)}</p><h2>${esc(watching.label)}</h2><p class="lede">The whole night, step by step.</p>`
    controls = `<div class="row speeds" role="group" aria-label="Speed">${[1, 2, 4].map((v) => btn('speed', v + '×', 'small', '', `data-v="${v}" aria-pressed="${speed === v}"`)).join('')}</div>` + btn('stopwatch', 'Stop watching', '', 'stop')
  } else if (phase === 'done') {
    const r = result
    const kick = retry ? 'Just for fun' : mode === 'practice' ? 'Practice' : prettyDay(day)
    const verdict = r.burning === r.of ? 'Every lamp lit' : r.score >= par ? 'As bright as it gets' : r.burning >= r.of - 2 ? 'A bright town' : r.burning >= r.of / 2 ? 'Half lit' : r.burning ? 'A dim dawn' : 'Dark till dawn'
    html = `<p class="kicker ${r.burning >= r.of - 2 || r.score >= par ? '' : 'gold'}">${kick} · dawn</p><h2>${verdict}</h2>
<div class="ledger"><div class="sum"><span>Glow, all night</span><span>${r.score}</span></div><div><span>Burning at dawn</span><span>${r.burning}/${r.of}</span></div><div><span>Most lit at once</span><span>${r.best}/${r.of}</span></div>${
      retry && counted?.done ? `<div><span>Your counted night</span><span>${counted.score}</span></div>` : ''
    }${target != null ? `<div><span>To beat</span><span>${target}</span></div>` : ''}</div>${bestLine()}${nightChart()}<p class="lede">${advice(town, story, r.score, par)}</p>${mode === 'daily' ? board.line(day) + nextMachine('lamplighter', day, { today }) : ''}`
    controls = `<div class="row">${btn('share', 'Share', 'primary', 'share')}${btn('picture', 'Picture', '', 'image')}</div><div class="row">${btn('watchmine', 'Watch', '', 'eye')}${btn('retry', 'Try again', '', 'retry')}</div>`
    if (mode === 'practice') controls += `<div class="row">${btn('undo', 'Undo last step', '', 'undo')}${btn('newpractice', 'New town', '', 'next')}</div>`
    else if (shared) controls += btn('watchshared', 'Watch their night', '', 'eye')
    note = `<span>The tags on the map say how many turns each lamp burned. ${mode !== 'daily' ? '' : retry ? 'Only your first night counts.' : 'A new town at midnight.'}</span>`
  }
  if (html) setHTML('#call', html)
  setHTML('#controls', controls)
  setHTML('#note', note)
  $('#note').hidden = !note
  if (now) updatePad(now)
}

// ---------- sharing, sheets, toasts ----------

let picturing = false
async function showPicture() {
  if (picturing || !result) return
  picturing = true
  const pic = await makePicture({
    source: canvas,
    title: ['Lamp', 'lighter'],
    accent: '#f4a640',
    logo: 'lamplighter',
    heading: mode === 'daily' ? 'Night of ' + prettyDay(day) : 'Practice town',
    score: result.score,
    unit: 'GLOW',
    detail: [result.burning + ' of ' + result.of + ' lamps at dawn', 'Most at once: ' + result.best],
    file: 'lamplighter-' + (mode === 'daily' ? day : 'practice-' + seedId) + '.png',
    alt: town.name + ' at dawn, with ' + result.burning + ' lamps still burning and ' + result.score + ' glow.',
    text: 'Lamplighter · ' + (mode === 'daily' ? prettyDay(day) : 'Practice'),
  }).catch(() => null)
  picturing = false
  if (!pic) return toast('Could not draw the picture.')
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>The town, framed</h2>${pic.img}`, pic.buttons(btn('close', 'Close')))
}

function shareRun() {
  const base = location.origin + location.pathname
  const code = encodeLog(result.night.log)
  const url = base + (mode === 'daily' ? '#day/' + day : '#practice/' + seedId) + '/' + result.score + '/' + code
  const text = shareText({ title: mode === 'daily' ? prettyDay(day) : 'Practice', score: result.score, burning: result.burning, of: result.of, url })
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
  write('lamplighter:seen-help', true)
  const show = howSteps(coarse)
  open(
    howTo(
      show,
      `<p><b>Light the town.</b> Eight lamps stand dark at dusk. Walk the streets and keep as many burning as you can until dawn, ${NIGHT} turns later.</p>
<p><b>One step a turn.</b> Step north, south, east or west, or wait. Her pole lights the lamp she’s at and any lamp right beside her. A flame on a street means a step there lights a lamp.</p>
<p><b>Then the wind takes its turn.</b> Each gust blows in from the edge of town along one street, putting out every lit lamp in its way, until it hits a house. Water doesn’t stop it.</p>
<p><b>You can see it coming.</b> The sign marked 1 is the gust after this step, and the lamps it’ll put out wear an exclamation mark. The sign marked 2 is the step after that.</p>
<p><b>Stand in the way.</b> A gust stops at her, so every lamp behind her stays lit, and so does the one she’s standing at. A shield on a street means a step there saves a lamp.</p>
<p><b>Glow.</b> After every turn, each lamp still burning adds one. Light them early and keep them lit.</p>
<p><b>Daily.</b> Everyone gets the same town and the same wind each day, and only your first night counts. Practice towns never run out, and there you can take a step back.</p>
<p><b>Keys.</b> Arrows or WASD step, Space waits, and U takes a step back in practice.</p>`,
    ),
  )
  playSteps($('#sheet-body'), show)
}

function stats() {
  const past = pastDays()
  const best = past.reduce((n, p) => Math.max(n, p.score), 0)
  const bright = past.filter((p) => p.burning >= p.of - 2).length
  open(`<h2 id="sheet-title" tabindex="-1" autofocus>Your record</h2>
<div class="stats"><div><strong>${past.length}</strong><span>Nights</span></div><div><strong>${streak(
    past.map((p) => p.day),
    today,
  )}</strong><span>Streak</span></div><div><strong>${best}</strong><span>Best</span></div></div>
${
  past.length
    ? `<p>The town was bright at dawn on <b>${bright}</b> of ${plural(past.length, 'night')}.</p><div class="ledger">` +
      past
        .slice(0, 7)
        .map((p) => `<div><span>${prettyDay(p.day)} · ${p.burning}/${p.of} lit</span><span>${p.score}</span></div>`)
        .join('') +
      '</div>'
    : '<p>Finish a night to start your record.</p>'
}`)
}

function toast(text) {
  const el = $('#toast')
  el.textContent = text
  el.hidden = false
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => (el.hidden = true), 2400)
}

const pressSound = soundButton($('nav [data-act=sound]'), { cue: () => sound('tick') })

// ---------- actions ----------

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]')
  if (!b) return
  unlock()
  switch (b.dataset.act) {
    case 'move':
      return move(b.dataset.m, { held: !e.detail && pressing })
    case 'undo':
      return undo()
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
      return result && watch({ log: result.night.log }, 'Your night')
    case 'watchshared':
      return shared && watch(shared, 'Their night')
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

const taken = new Set() // keys the night has used, until they're let go
let pressing = false // whether Enter is being held down on a button
document.addEventListener('keydown', (e) => {
  pressing = e.repeat
  if (sheet.open || e.target.closest?.('input, textarea')) return
  // Still held from the last step: it mustn't scroll the results away.
  if (e.repeat && taken.has(e.code) && phase !== 'ready') return e.preventDefault()
  if (e.code === 'KeyU' || e.code === 'Backspace' || (e.code === 'KeyZ' && (e.ctrlKey || e.metaKey))) {
    if (!canUndo()) return
    e.preventDefault()
    return undo()
  }
  const m = KEYS[e.code]
  if (!m || e.ctrlKey || e.metaKey || e.altKey) return
  // Space and Enter on a focused button press that button instead.
  if (m === 'z' && e.code !== 'KeyZ' && e.code !== 'Period' && e.target.closest?.('button, a, summary')) return
  if (phase === 'intro') {
    e.preventDefault()
    return toReady()
  }
  if (phase !== 'ready') return
  e.preventDefault()
  taken.add(e.code)
  if (!e.repeat || m !== 'z') move(m, { held: e.repeat })
})
document.addEventListener('keyup', (e) => taken.delete(e.code))
window.addEventListener('blur', () => taken.clear())

function tick() {
  const ms = msToMidnight()
  const h = Math.floor(ms / 3600000),
    m = Math.floor((ms % 3600000) / 60000)
  $('#reset').textContent = 'New town in ' + (h ? h + 'h ' : '') + m + 'm'
  if (dayOf() !== today && mode === 'daily' && day === today && phase !== 'ready') load()
}

// A run picked on the hi-score board loads like a friend's link, then plays.
function loadAndWatch() {
  load()
  const who = takeWatch()
  if (who && shared) watch(shared, who + "'s night")
}
const board = makeBoard({ game: 'lamplighter', onChange: () => phase === 'done' && renderPanel(), empty: 'Nobody has lit today’s town yet.' })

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
if (!read('lamplighter:seen-help')) {
  if (poweringOn) setTimeout(() => sheet.open || help(), 1150)
  else help()
}

// For tests and the curious.
window.__lamplighter = {
  state: () => ({ phase, mode, day, t: night.t, log: night.log, glow: night.glow, lit: [...night.lit], at: [night.x, night.y], score: result?.score ?? null, busy: !!anim }),
  move: (m) => move(m),
  town: () => town,
}

// Shrink saves from long ago (see arcade/tidy.js).
setTimeout(() => tidy(), 5000)

